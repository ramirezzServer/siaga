// Command alert-engine mencocokkan kejadian bahaya (hazard.*) dengan lokasi
// tersimpan dan menyimpan peringatan per pengguna (ADR 0048, 0049).
//
// Konfigurasi lewat environment variable; lihat config() di bawah.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"sync"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nats-io/nats.go"
	"github.com/nats-io/nats.go/jetstream"

	"github.com/ramirezzServer/siaga/libs/go/platform/envx"
	"github.com/ramirezzServer/siaga/libs/go/platform/logx"
	"github.com/ramirezzServer/siaga/libs/go/platform/natsx"
	"github.com/ramirezzServer/siaga/libs/go/platform/otelx"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/adapters/geodata"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/adapters/hazardpb"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/adapters/natsjs"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/adapters/postgres"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/app/engine"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/plan"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/rule"
)

const service = "alert-engine"

// version diisi saat build image (-ldflags "-X main.version=...").
var version = "dev"

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, service+":", err)
		os.Exit(1)
	}
}

type settings struct {
	databaseURL, natsURL, httpAddr string
	logLevel                       slog.Level
}

func config(lookup envx.Lookup) (settings, error) {
	env := envx.NewReader(lookup)
	s := settings{
		databaseURL: env.Required("DATABASE_URL"),
		natsURL:     env.Default("NATS_URL", "nats://127.0.0.1:4222"),
		httpAddr:    env.Default("ALERT_HTTP_ADDR", "127.0.0.1:8086"),
	}
	level, err := logx.ParseLevel(env.Default("LOG_LEVEL", "info"))
	s.logLevel = level
	return s, errors.Join(err, env.Err())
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
	var lc net.ListenConfig
	ln, err := lc.Listen(ctx, "tcp", cfg.httpAddr)
	if err != nil {
		return fmt.Errorf("membuka %s: %w", cfg.httpAddr, err)
	}
	return serve(ctx, cfg, ln, logx.New(os.Stderr, service, cfg.logLevel, tel.LogHandler()))
}

// serve merakit dan menjalankan semua komponen sampai ctx selesai.
func serve(ctx context.Context, cfg settings, ln net.Listener, log *slog.Logger) error {
	areas, err := geodata.Load()
	if err != nil {
		return err
	}
	if sites, reach := areas.Coverage(); reach < sites {
		log.Warn("sebagian titik pantau sungai belum punya alur; peringatannya hanya menjangkau sekitar titiknya",
			slog.Int("titik", sites), slog.Int("punya_alur", reach))
	}
	pool, err := pgxpool.New(ctx, cfg.databaseURL)
	if err != nil {
		return fmt.Errorf("konfigurasi database: %w", err)
	}
	defer pool.Close()
	nc, err := natsx.Connect(cfg.natsURL, service, log)
	if err != nil {
		return err
	}
	defer nc.Close()
	js, err := jetstream.New(nc)
	if err != nil {
		return fmt.Errorf("jetstream: %w", err)
	}
	en := engine.New(postgres.New(pool), areas, rule.DefaultPolicy(), plan.DefaultOptions(), time.Now, log)
	cons, err := natsjs.New(js, handler(en), log)
	if err != nil {
		return err
	}
	srv := &http.Server{Handler: status(nc, pool, cons), ReadHeaderTimeout: 5 * time.Second}
	runCtx, cancel := context.WithCancel(ctx)
	defer cancel()
	var wg sync.WaitGroup
	wg.Go(func() { cons.Run(runCtx) })
	failed := make(chan error, 1)
	go func() { failed <- srv.Serve(ln) }()
	log.Info("alert-engine berjalan", slog.String("addr", "http://"+ln.Addr().String()))
	select {
	case err = <-failed:
		err = fmt.Errorf("server HTTP: %w", err)
	case <-ctx.Done():
	}
	cancel()
	wg.Wait()
	shutdownCtx, done := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer done()
	_ = srv.Shutdown(shutdownCtx)
	log.Info("alert-engine berhenti")
	return err
}

func handler(en *engine.Engine) natsjs.Handler {
	return func(ctx context.Context, subject string, data []byte) error {
		e, ok, err := hazardpb.Decode(subject, data)
		if err != nil {
			return errors.Join(natsjs.ErrPermanent, err)
		}
		if !ok {
			return nil
		}
		if _, err = en.Process(ctx, e); postgres.Permanent(err) {
			return errors.Join(natsjs.ErrPermanent, err)
		}
		return err
	}
}

// status melayani /healthz (proses hidup), /readyz (NATS dan database
// terjangkau), dan /status. Hanya untuk jaringan dalam.
func status(nc *nats.Conn, pool *pgxpool.Pool, cons *natsjs.Consumer) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("ok\n")) })
	mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if nc.Status() != nats.CONNECTED || pool.Ping(ctx) != nil {
			http.Error(w, "belum siap", http.StatusServiceUnavailable)
			return
		}
		_, _ = w.Write([]byte("ok\n"))
	})
	mux.HandleFunc("GET /status", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"version": version, "handled": cons.Stats.Handled.Load(), "retried": cons.Stats.Retried.Load(),
			"dead_lettered": cons.Stats.DeadLettered.Load(), "last_handled_unix": cons.Stats.LastHandled.Load(),
		})
	})
	return mux
}
