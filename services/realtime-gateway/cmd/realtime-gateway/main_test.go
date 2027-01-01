package main

import (
	"context"
	"log/slog"
	"net"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/nats-io/nats.go"
	"github.com/nats-io/nats.go/jetstream"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"

	commonv1 "github.com/ramirezzServer/siaga/libs/go/contracts/gen/siaga/common/v1"
	hazardv1 "github.com/ramirezzServer/siaga/libs/go/contracts/gen/siaga/hazard/v1"
	realtimev1 "github.com/ramirezzServer/siaga/libs/go/contracts/gen/siaga/realtime/v1"
	"github.com/ramirezzServer/siaga/libs/go/contracts/streams"
	"github.com/ramirezzServer/siaga/libs/go/platform/natsx"
	"github.com/ramirezzServer/siaga/libs/go/platform/natsx/natstest"
)

func lookup(m map[string]string) func(string) (string, bool) {
	return func(k string) (string, bool) { v, ok := m[k]; return v, ok }
}

func TestConfig(t *testing.T) {
	cfg, err := config(lookup(nil))
	if err != nil || cfg.httpAddr != "127.0.0.1:8085" || cfg.origins[0] != "http://localhost:3000" || cfg.hub.MaxClients != 10000 {
		t.Fatalf("%+v %v", cfg, err)
	}
	cfg, err = config(lookup(map[string]string{"REALTIME_ORIGINS": "https://a.test, http://b.test:81", "REALTIME_MAX_CONNECTIONS": "5"}))
	if err != nil || len(cfg.origins) != 2 || cfg.hub.MaxClients != 5 {
		t.Fatalf("%+v %v", cfg, err)
	}
	for k, v := range map[string]string{
		"REALTIME_ORIGINS": "https://a.test/", "REALTIME_MAX_CONNECTIONS": "0", "LOG_LEVEL": "ramai",
	} {
		if _, err := config(lookup(map[string]string{k: v})); err == nil {
			t.Errorf("%s=%s diterima", k, v)
		}
	}
	if _, err := config(lookup(map[string]string{"REALTIME_ORIGINS": "*"})); err == nil {
		t.Error("asal * diterima")
	}
}

// Layanan utuh: NATS asli → gateway → klien WebSocket, termasuk gateway yang
// dimatikan dan dinyalakan lagi di tengah jalan tanpa event yang hilang.
func TestEndToEndAcrossRestart(t *testing.T) {
	url := natstest.RunServer(t)
	nc, err := nats.Connect(url)
	if err != nil {
		t.Fatal(err)
	}
	defer nc.Close()
	js, err := jetstream.New(nc)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	if _, err := natsx.EnsureStream(ctx, js, streams.Hazard, "geo-processor"); err != nil {
		t.Fatal(err)
	}
	publish := func(transition string, m proto.Message) {
		t.Helper()
		b, err := proto.Marshal(m)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := js.Publish(ctx, "hazard.quake."+transition, b); err != nil {
			t.Fatal(err)
		}
	}
	created := func(id string, lat, lon float64) {
		publish("created", &hazardv1.HazardCreated{Hazard: &hazardv1.Hazard{Id: id, Location: &commonv1.Point{Latitude: lat, Longitude: lon}}})
	}
	start := func() (addr string, stop func()) {
		t.Helper()
		cfg, err := config(lookup(map[string]string{"NATS_URL": url}))
		if err != nil {
			t.Fatal(err)
		}
		var lc net.ListenConfig
		ln, err := lc.Listen(ctx, "tcp", "127.0.0.1:0")
		if err != nil {
			t.Fatal(err)
		}
		addr = "http://" + ln.Addr().String()
		run, halt := context.WithCancel(ctx)
		done := make(chan error, 1)
		go func() { done <- serve(run, cfg, ln, slog.New(slog.DiscardHandler)) }()
		for {
			req, err := http.NewRequestWithContext(ctx, http.MethodGet, addr+"/readyz", nil)
			if err != nil {
				t.Fatal(err)
			}
			if res, err := http.DefaultClient.Do(req); err == nil {
				_ = res.Body.Close()
				if res.StatusCode == http.StatusOK {
					break
				}
			}
			select {
			case err := <-done:
				t.Fatalf("layanan berhenti: %v", err)
			case <-time.After(20 * time.Millisecond):
			}
		}
		return addr, func() {
			halt()
			if err := <-done; err != nil {
				t.Errorf("berhenti dengan galat: %v", err)
			}
		}
	}
	connect := func(addr, last string) *websocket.Conn {
		t.Helper()
		c, res, err := websocket.Dial(ctx, addr+"/v1/ws", nil)
		if res != nil && res.Body != nil {
			_ = res.Body.Close()
		}
		if err != nil {
			t.Fatal(err)
		}
		if err := c.Write(ctx, websocket.MessageText, []byte(`{"subscribe":{"cells":["868c1479fffffff"],"lastEventId":"`+last+`"}}`)); err != nil {
			t.Fatal(err)
		}
		return c
	}
	last := ""
	next := func(c *websocket.Conn) string {
		t.Helper()
		_, b, err := c.Read(ctx)
		if err != nil {
			t.Fatal(err)
		}
		var m realtimev1.ServerMessage
		if err := protojson.Unmarshal(b, &m); err != nil {
			t.Fatal(err)
		}
		last = m.GetEventId()
		if h := m.GetHazard(); h != nil {
			return strings.TrimPrefix(h.GetChange().String(), "CHANGE_") + " " + h.GetHazardId()
		}
		return strings.Fields(protojson.Format(&m))[3]
	}

	created("lama", -6.9, 107.6)
	addr, stop := start()
	c := connect(addr, "")
	next(c) // ready: kejadian sebelum menyambung tidak dikirim
	created("medan", 3.6, 98.7)
	created("bandung", -6.9, 107.6)
	if got := next(c); got != "CREATED bandung" {
		t.Fatal(got)
	}
	closed := make(chan error, 1)
	go func() { _, _, err := c.Read(ctx); closed <- err }()
	stop()
	if err := <-closed; websocket.CloseStatus(err) != websocket.StatusGoingAway {
		t.Fatalf("gateway berhenti: %v", err)
	}

	// Selama gateway mati kejadian berubah; semuanya menyusul saat kembali.
	publish("expired", &hazardv1.HazardExpired{HazardId: "bandung"})
	publish("expired", &hazardv1.HazardExpired{HazardId: "medan"})
	created("cimahi", -6.91, 107.61)
	addr, stop = start()
	defer stop()
	c = connect(addr, last)
	defer func() { _ = c.CloseNow() }()
	for _, want := range []string{"EXPIRED bandung", "CREATED cimahi"} {
		if got := next(c); got != want {
			t.Fatalf("%q, ingin %q", got, want)
		}
	}
	next(c)
	created("live", -6.9, 107.6)
	if got := next(c); got != "CREATED live" {
		t.Fatal(got)
	}
}
