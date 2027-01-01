package httpapi

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"

	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/adapters/wire"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/app/hub"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/domain/area"
)

const site = "https://siaga.test"

type rig struct {
	hub *hub.Hub
	api *Server
	url string
}

func newRig(t *testing.T, ready bool, change func(*Options, *hub.Options)) rig {
	t.Helper()
	opts, limits := DefaultOptions([]string{site}), hub.DefaultOptions()
	if change != nil {
		change(&opts, &limits)
	}
	h := hub.New(wire.Encoder{}, limits)
	h.Rebase("e", 0)
	if ready {
		h.CaughtUp()
	}
	api := New(h, opts, map[string]Check{"history": func() error {
		if !h.Ready() {
			return errors.New("memuat")
		}
		return nil
	}}, func() any { return h.Snapshot() }, slog.New(slog.DiscardHandler))
	srv := httptest.NewServer(api.Handler())
	t.Cleanup(func() { api.Stop(); srv.Close(); api.Wait() })
	return rig{h, api, srv.URL}
}

func (r rig) publish(seq uint64, lat, lon float64) {
	r.hub.Publish(hub.Event{
		Seq: seq, At: time.Now(), HazardID: "h", Area: &area.Footprint{Center: area.Point{Lat: lat, Lon: lon}, RadiusKm: 1},
		Data: fmt.Appendf(nil, `{"hazard":{"revision":%d}}`, seq),
	})
}

// get menutup body saat test selesai, jadi pemanggil tidak perlu menutupnya.
func (r rig) get(t *testing.T, path string, head map[string]string) *http.Response {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	t.Cleanup(cancel)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, r.url+path, nil)
	if err != nil {
		t.Fatal(err)
	}
	for k, v := range head {
		req.Header.Set(k, v)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = res.Body.Close() })
	return res
}

func (r rig) dial(t *testing.T) (*websocket.Conn, context.Context) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	t.Cleanup(cancel)
	c, res, err := websocket.Dial(ctx, r.url+"/v1/ws", &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {site}}})
	if res != nil && res.Body != nil {
		_ = res.Body.Close()
	}
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = c.CloseNow() })
	return c, ctx
}

func read(t *testing.T, ctx context.Context, c *websocket.Conn) string {
	t.Helper()
	_, b, err := c.Read(ctx)
	if err != nil {
		t.Fatal(err)
	}
	return strings.ReplaceAll(string(b), " ", "")
}

func send(t *testing.T, ctx context.Context, c *websocket.Conn, s string) {
	t.Helper()
	if err := c.Write(ctx, websocket.MessageText, []byte(s)); err != nil {
		t.Fatal(err)
	}
}

func TestWebSocket(t *testing.T) {
	r := newRig(t, true, nil)
	c, ctx := r.dial(t)
	send(t, ctx, c, "halo")
	if got := read(t, ctx, c); !strings.Contains(got, `"error"`) {
		t.Fatal(got)
	}
	if err := c.Write(ctx, websocket.MessageBinary, []byte{1}); err != nil {
		t.Fatal(err)
	}
	if got := read(t, ctx, c); !strings.Contains(got, `"error"`) {
		t.Fatal(got)
	}
	send(t, ctx, c, `{"subscribe":{"cells":["868c1479fffffff"]}}`)
	if got := read(t, ctx, c); got != `{"eventId":"e-0","ready":{}}` {
		t.Fatal(got)
	}
	r.publish(1, 3, 98) // Medan
	r.publish(2, -6.9, 107.6)
	if got := read(t, ctx, c); got != `{"hazard":{"revision":2}}` {
		t.Fatal(got)
	}
	// Geser peta ke seluruh wilayah sambil meminta yang terlewat.
	send(t, ctx, c, `{"subscribe":{"lastEventId":"e-0"}}`)
	for _, want := range []string{`{"hazard":{"revision":1}}`, `{"hazard":{"revision":2}}`, `{"eventId":"e-2","ready":{"replayed":2}}`} {
		if got := read(t, ctx, c); got != want {
			t.Fatalf("%s, ingin %s", got, want)
		}
	}
	_ = c.Close(websocket.StatusNormalClosure, "")
	for deadline := time.Now().Add(5 * time.Second); len(r.hub.Snapshot().Clients) != 0; time.Sleep(5 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatal("klien yang menutup koneksi masih terdaftar")
		}
	}
}

func TestWebSocketClosedForAbuseAndShutdown(t *testing.T) {
	r := newRig(t, true, func(o *Options, _ *hub.Options) {
		o.SubscribeTimeout, o.MessageBurst, o.MessageEvery = 50*time.Millisecond, 3, time.Hour
	})
	status := func(c *websocket.Conn, ctx context.Context) websocket.StatusCode {
		for {
			if _, _, err := c.Read(ctx); err != nil {
				return websocket.CloseStatus(err)
			}
		}
	}
	idle, ctx := r.dial(t)
	if got := status(idle, ctx); got != websocket.StatusPolicyViolation {
		t.Fatalf("tanpa langganan: %v", got)
	}
	noisy, ctx := r.dial(t)
	for range 4 {
		send(t, ctx, noisy, `{"subscribe":{}}`)
	}
	if got := status(noisy, ctx); got != websocket.StatusPolicyViolation {
		t.Fatalf("terlalu sering: %v", got)
	}
	calm, ctx := r.dial(t)
	send(t, ctx, calm, `{"subscribe":{}}`)
	read(t, ctx, calm)
	r.api.Stop()
	if got := status(calm, ctx); got != websocket.StatusGoingAway {
		t.Fatalf("layanan berhenti: %v", got)
	}
	if res := r.get(t, "/v1/events", nil); res.StatusCode != http.StatusServiceUnavailable {
		t.Fatalf("koneksi baru saat berhenti: %d", res.StatusCode)
	}
}

func TestServerSentEvents(t *testing.T) {
	r := newRig(t, true, nil)
	r.publish(1, -6.9, 107.6)
	r.publish(2, -6.9, 107.6)
	// Header menang atas parameter yang sudah basi.
	res := r.get(t, "/v1/events?cells=868c1479fffffff&last_event_id=e-0", map[string]string{"Origin": site, "Last-Event-ID": "e-1"})
	if res.StatusCode != http.StatusOK || res.Header.Get("Content-Type") != "text/event-stream" || res.Header.Get("Access-Control-Allow-Origin") != site {
		t.Fatalf("%d %v", res.StatusCode, res.Header)
	}
	in := bufio.NewScanner(res.Body)
	expect := func(lines ...string) {
		t.Helper()
		for _, want := range lines {
			if !in.Scan() || strings.ReplaceAll(in.Text(), " ", "") != want {
				t.Fatalf("%q, ingin %q", in.Text(), want)
			}
		}
	}
	expect("id:e-2", `data:{"hazard":{"revision":2}}`, "", "id:e-2", `data:{"eventId":"e-2","ready":{"replayed":1}}`, "")
	r.publish(3, -6.9, 107.6)
	expect("id:e-3", `data:{"hazard":{"revision":3}}`, "")
	r.hub.Beat()
	expect("id:e-3", `data:{"eventId":"e-3","heartbeat":{}}`, "")
	r.api.Stop()
	if in.Scan() {
		t.Fatalf("masih ada %q setelah layanan berhenti", in.Text())
	}
}

func TestRejections(t *testing.T) {
	r := newRig(t, true, func(_ *Options, o *hub.Options) { o.MaxClients = 0 })
	for name, c := range map[string]struct {
		path, origin string
		want         int
	}{
		"sel rusak":      {"/v1/events?cells=x", "", http.StatusBadRequest},
		"asal lain":      {"/v1/events", "https://lain.test", http.StatusForbidden},
		"asal null":      {"/v1/events", "null", http.StatusForbidden},
		"asal lain (ws)": {"/v1/ws", "https://siaga.test.lain.test", http.StatusForbidden},
		"penuh":          {"/v1/events", site, http.StatusServiceUnavailable},
	} {
		head := map[string]string{}
		if c.origin != "" {
			head["Origin"] = c.origin
		}
		res := r.get(t, c.path, head)
		body, _ := io.ReadAll(res.Body)
		if res.StatusCode != c.want || res.Header.Get("Content-Type") != "application/problem+json" || !strings.Contains(string(body), `"detail"`) {
			t.Errorf("%s: %d %s", name, res.StatusCode, body)
		}
	}
	// Permintaan biasa ke /v1/ws ditolak tanpa meninggalkan klien terdaftar.
	r = newRig(t, true, nil)
	if res := r.get(t, "/v1/ws", nil); res.StatusCode != http.StatusUpgradeRequired {
		t.Errorf("bukan WebSocket: %d", res.StatusCode)
	}
	if n := len(r.hub.Snapshot().Clients); n != 0 {
		t.Errorf("%d klien tersisa", n)
	}
}

func TestHealth(t *testing.T) {
	r := newRig(t, false, nil)
	for path, want := range map[string]int{"/healthz": 200, "/readyz": 503, "/status": 200, "/v1/events": 503} {
		if res := r.get(t, path, nil); res.StatusCode != want {
			t.Errorf("%s sebelum siap: %d, ingin %d", path, res.StatusCode, want)
		}
	}
	r.hub.CaughtUp()
	if res := r.get(t, "/readyz", nil); res.StatusCode != 200 {
		t.Errorf("/readyz sesudah siap: %d", res.StatusCode)
	}
}
