// Command realtime-gateway menyiarkan perubahan kejadian bahaya (hazard.*)
// dari NATS JetStream ke browser dan aplikasi lewat WebSocket dan SSE,
// menurut sel H3 yang dilihat klien (ADR 0037). Tidak memakai database dan
// tidak menyimpan keadaan di luar memori, jadi instance bisa ditambah bebas.
//
// Konfigurasi lewat environment variable; lihat config() di bawah.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/nats-io/nats.go"
	"github.com/nats-io/nats.go/jetstream"
	"go.opentelemetry.io/otel"

	"github.com/ramirezzServer/siaga/libs/go/platform/envx"
	"github.com/ramirezzServer/siaga/libs/go/platform/logx"
	"github.com/ramirezzServer/siaga/libs/go/platform/natsx"
	"github.com/ramirezzServer/siaga/libs/go/platform/otelx"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/adapters/hazardfeed"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/adapters/httpapi"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/adapters/telemetry"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/adapters/wire"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/app/hub"
)

const service = "realtime-gateway"

// heartbeat di bawah batas diam 100 detik Cloudflare dan 60 detik proxy umum.
const heartbeat = 25 * time.Second

// version diisi saat build image (-ldflags "-X main.version=...").
var version = "dev"

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, service+":", err)
		os.Exit(1)
	}
}

type settings struct {
	natsURL  string
	httpAddr string
	origins  []string
	logLevel slog.Level
	hub      hub.Options
}

func config(lookup envx.Lookup) (settings, error) {
	env := envx.NewReader(lookup)
	s := settings{
		natsURL:  env.Default("NATS_URL", "nats://127.0.0.1:4222"),
		httpAddr: env.Default("REALTIME_HTTP_ADDR", "127.0.0.1:8085"),
		hub:      hub.DefaultOptions(),
	}
	var errs []error
	level, err := logx.ParseLevel(env.Default("LOG_LEVEL", "info"))
	errs = append(errs, err)
	s.logLevel = level
	for o := range strings.SplitSeq(env.Default("REALTIME_ORIGINS", "http://localhost:3000"), ",") {
		o = strings.TrimSpace(o)
		u, err := url.Parse(o)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || o != u.Scheme+"://"+u.Host {
			errs = append(errs, fmt.Errorf("REALTIME_ORIGINS: %q harus berbentuk skema://host[:port]", o))
			continue
		}
		s.origins = append(s.origins, o)
	}
	if v := env.Default("REALTIME_MAX_CONNECTIONS", ""); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			errs = append(errs, fmt.Errorf("REALTIME_MAX_CONNECTIONS: %q harus bilangan bulat positif", v))
		}
		s.hub.MaxClients = n
	}
	errs = append(errs, env.Err())
	return s, errors.Join(errs...)
}

func run() error {
	cfg, err := config(envx.OS)
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	tel, err := otelx.Setup(ctx, otelx.Options{Service: service, Version: version, Log: logx.New(os.Stderr, service, cfg.logLevel)})
	if err != nil {
		return err
	}
	defer func() {
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = tel.Shutdown(shutdownCtx)
	}()
	log := logx.New(os.Stderr, service, cfg.logLevel, tel.LogHandler())
	log.Info("telemetri", slog.Bool("trace", tel.Enabled(otelx.Traces)), slog.Bool("metrics", tel.Enabled(otelx.Metrics)), slog.Bool("logs", tel.Enabled(otelx.Logs)))
	var lc net.ListenConfig
	ln, err := lc.Listen(ctx, "tcp", cfg.httpAddr)
	if err != nil {
		return fmt.Errorf("membuka %s: %w", cfg.httpAddr, err)
	}
	return serve(ctx, cfg, ln, log)
}

// serve merakit dan menjalankan semua komponen sampai ctx selesai.
func serve(ctx context.Context, cfg settings, ln net.Listener, log *slog.Logger) error {
	nc, err := natsx.Connect(cfg.natsURL, service, log)
	if err != nil {
		return err
	}
	defer nc.Close()
	js, err := jetstream.New(nc)
	if err != nil {
		return fmt.Errorf("jetstream: %w", err)
	}
	h := hub.New(wire.Encoder{}, cfg.hub)
	feed, err := hazardfeed.New(js, h, cfg.hub.Retention, log)
	if err != nil {
		return err
	}
	if _, err := telemetry.Observe(otel.GetMeterProvider().Meter(telemetry.Scope), h.Snapshot, feed.Invalid); err != nil {
		return err
	}
	api := httpapi.New(h, httpapi.DefaultOptions(cfg.origins), map[string]httpapi.Check{
		"nats": func() error {
			if nc.Status() != nats.CONNECTED {
				return fmt.Errorf("status %s", nc.Status())
			}
			return nil
		},
		"history": func() error {
			if !h.Ready() {
				return hub.ErrNotReady
			}
			return nil
		},
	}, func() any { return h.Snapshot() }, log)
	srv := &http.Server{Handler: api.Handler(), ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 2 * time.Minute, MaxHeaderBytes: 32 << 10}

	feedCtx, stopFeed := context.WithCancel(ctx)
	defer stopFeed()
	var wg sync.WaitGroup
	wg.Go(func() { feed.Run(feedCtx) })
	wg.Go(func() {
		t := time.NewTicker(heartbeat)
		defer t.Stop()
		for {
			select {
			case <-feedCtx.Done():
				return
			case <-t.C:
				h.Beat()
			}
		}
	})
	failed := make(chan error, 1)
	go func() { failed <- srv.Serve(ln) }()
	log.Info("realtime-gateway berjalan", slog.String("addr", "http://"+ln.Addr().String()), slog.Any("origins", cfg.origins),
		slog.Int("max_connections", cfg.hub.MaxClients))

	select {
	case err = <-failed:
		err = fmt.Errorf("server HTTP: %w", err)
	case <-ctx.Done():
	}
	api.Stop()
	shutdownCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
	defer cancel()
	if shutErr := srv.Shutdown(shutdownCtx); shutErr != nil {
		err = errors.Join(err, srv.Close())
	}
	api.Wait()
	stopFeed()
	wg.Wait()
	log.Info("realtime-gateway berhenti")
	return err
}
