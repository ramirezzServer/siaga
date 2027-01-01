// Package httpapi menyajikan aliran perubahan kejadian lewat WebSocket
// (/v1/ws) dan SSE (/v1/events), serta endpoint kesehatan.
package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"

	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/adapters/wire"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/app/hub"
)

// Options mengatur server.
type Options struct {
	// Origins adalah asal halaman web yang boleh menyambung, misal
	// "https://siaga.example". Permintaan tanpa Origin (curl, k6, aplikasi)
	// diterima: datanya publik dan tidak memakai cookie.
	Origins          []string
	WriteTimeout     time.Duration
	SubscribeTimeout time.Duration // batas menunggu Subscribe pertama di WebSocket
	MessageEvery     time.Duration // laju pesan klien setelah jatah awal habis
	MessageBurst     int
}

// DefaultOptions adalah batas bawaan.
func DefaultOptions(origins []string) Options {
	return Options{Origins: origins, WriteTimeout: 10 * time.Second, SubscribeTimeout: 10 * time.Second, MessageEvery: time.Second, MessageBurst: 10}
}

// 512 sel × 18 byte ditambah ruang untuk sisa pesan.
const maxClientMessage = 16 << 10

// Check melaporkan kesiapan satu dependensi; nil berarti siap.
type Check func() error

// Server adalah handler HTTP gateway.
type Server struct {
	hub    *hub.Hub
	opts   Options
	checks map[string]Check
	status func() any
	log    *slog.Logger
	// closing ditutup saat layanan berhenti, supaya koneksi panjang selesai
	// dengan rapi dan klien menyambung ke instance lain.
	closing chan struct{}
	once    sync.Once
	conns   sync.WaitGroup
}

// New membuat server.
func New(h *hub.Hub, opts Options, checks map[string]Check, status func() any, log *slog.Logger) *Server {
	return &Server{hub: h, opts: opts, checks: checks, status: status, log: log, closing: make(chan struct{})}
}

// Stop meminta semua koneksi panjang menutup diri dan menolak yang baru.
// Panggil sebelum http.Server.Shutdown, yang menunggu SSE selesai.
func (s *Server) Stop() { s.once.Do(func() { close(s.closing) }) }

// Wait menunggu koneksi WebSocket, yang tidak ikut ditunggu Shutdown. Panggil
// setelah Shutdown, saat tidak ada lagi permintaan baru.
func (s *Server) Wait() { s.conns.Wait() }

// Handler membangun mux.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /v1/ws", s.webSocket)
	mux.HandleFunc("GET /v1/events", s.events)
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { text(w, http.StatusOK, "ok") })
	mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, _ *http.Request) {
		if _, ok := s.dependencies(); !ok {
			text(w, http.StatusServiceUnavailable, "belum siap")
			return
		}
		text(w, http.StatusOK, "siap")
	})
	mux.HandleFunc("GET /status", func(w http.ResponseWriter, _ *http.Request) {
		deps, ok := s.dependencies()
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"now": time.Now().UTC(), "ready": ok, "dependencies": deps, "status": s.status()})
	})
	return mux
}

func text(w http.ResponseWriter, code int, body string) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.WriteHeader(code)
	_, _ = w.Write([]byte(body + "\n"))
}

func (s *Server) dependencies() (map[string]string, bool) {
	out, ok := map[string]string{}, true
	for name, check := range s.checks {
		out[name] = "ok"
		if err := check(); err != nil {
			out[name], ok = err.Error(), false
		}
	}
	return out, ok
}

// problem menulis galat sebagai Problem Details (RFC 9457), sama dengan core-api.
func problem(w http.ResponseWriter, code int, detail string) {
	w.Header().Set("Content-Type", "application/problem+json")
	w.Header().Set("Cache-Control", "no-store")
	if code == http.StatusServiceUnavailable {
		w.Header().Set("Retry-After", "5")
	}
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(map[string]any{"type": "about:blank", "title": http.StatusText(code), "status": code, "detail": detail})
}

// admit memeriksa asal halaman dan mendaftarkan klien.
func (s *Server) admit(w http.ResponseWriter, r *http.Request, transport string) (*hub.Client, bool) {
	if origin := r.Header.Get("Origin"); origin != "" && !s.allowed(origin) {
		problem(w, http.StatusForbidden, "asal halaman tidak diizinkan")
		return nil, false
	}
	select {
	case <-s.closing:
		problem(w, http.StatusServiceUnavailable, "layanan sedang berhenti")
		return nil, false
	default:
	}
	c, err := s.hub.Join(transport)
	if err != nil {
		problem(w, http.StatusServiceUnavailable, err.Error())
		return nil, false
	}
	return c, true
}

func (s *Server) allowed(origin string) bool {
	u, err := url.Parse(origin)
	if err != nil || u.Host == "" {
		return false
	}
	for _, o := range s.opts.Origins {
		if strings.EqualFold(o, u.Scheme+"://"+u.Host) {
			return true
		}
	}
	return false
}

// events adalah jalur SSE: ?cells=a,b&last_event_id=…, atau header
// Last-Event-ID yang dikirim EventSource sendiri saat menyambung ulang.
func (s *Server) events(w http.ResponseWriter, r *http.Request) {
	s.conns.Add(1)
	defer s.conns.Done()
	q := r.URL.Query()
	var cells []string
	if v := q.Get("cells"); v != "" {
		cells = strings.Split(v, ",")
	}
	// Header menang: EventSource memakai URL yang sama seterusnya, jadi
	// parameternya sudah basi saat menyambung ulang.
	last := r.Header.Get("Last-Event-ID")
	if last == "" {
		last = q.Get("last_event_id")
	}
	sub, err := wire.NewSubscription(cells, last)
	if err != nil {
		problem(w, http.StatusBadRequest, err.Error())
		return
	}
	c, ok := s.admit(w, r, "sse")
	if !ok {
		return
	}
	defer s.hub.Leave(c)
	head := w.Header()
	head.Set("Content-Type", "text/event-stream")
	head.Set("Cache-Control", "no-store, no-transform")
	head.Set("X-Accel-Buffering", "no")
	if origin := r.Header.Get("Origin"); origin != "" {
		head.Set("Access-Control-Allow-Origin", origin)
		head.Set("Vary", "Origin")
	}
	w.WriteHeader(http.StatusOK)
	s.hub.Subscribe(c, sub.Cells, sub.LastEventID)
	ctl := http.NewResponseController(w)
	var buf []byte
	for {
		select {
		case <-r.Context().Done():
			return
		case <-s.closing:
			return
		case <-c.Done():
			return
		case batch := <-c.Out():
			// JSON Protobuf tidak pernah memuat baris baru mentah, jadi satu
			// pesan selalu satu baris data.
			buf = buf[:0]
			for _, m := range batch {
				buf = append(buf, "id: "...)
				buf = append(buf, m.ID...)
				buf = append(buf, "\ndata: "...)
				buf = append(buf, m.Data...)
				buf = append(buf, "\n\n"...)
			}
			if err := errors.Join(ctl.SetWriteDeadline(time.Now().Add(s.opts.WriteTimeout)), write(w, buf), ctl.Flush()); err != nil {
				return
			}
		}
	}
}

func write(w http.ResponseWriter, b []byte) error {
	_, err := w.Write(b)
	return err
}

// webSocket adalah jalur utama: klien mengirim Subscribe (boleh berkali-kali
// saat peta digeser), gateway mengirim ServerMessage.
func (s *Server) webSocket(w http.ResponseWriter, r *http.Request) {
	s.conns.Add(1)
	defer s.conns.Done()
	c, ok := s.admit(w, r, "ws")
	if !ok {
		return
	}
	defer s.hub.Leave(c)
	// Asal halaman sudah diperiksa admit. Kompresi mati: pesannya kecil dan
	// konteks kompresi per koneksi memakan memori.
	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{InsecureSkipVerify: true, CompressionMode: websocket.CompressionDisabled})
	if err != nil {
		return // Accept sudah menulis balasan galatnya
	}
	defer func() { _ = conn.CloseNow() }()
	conn.SetReadLimit(maxClientMessage)
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	go func() {
		defer cancel()
		s.read(ctx, conn, c)
	}()
	for {
		select {
		case <-ctx.Done():
			return
		case <-s.closing:
			_ = conn.Close(websocket.StatusGoingAway, "layanan berhenti, sambungkan ulang")
			return
		case <-c.Done():
			_ = conn.Close(websocket.StatusTryAgainLater, "klien terlalu lambat, sambungkan ulang")
			return
		case batch := <-c.Out():
			for _, m := range batch {
				if err := s.writeFrame(ctx, conn, m.Data); err != nil {
					return
				}
			}
		}
	}
}

func (s *Server) writeFrame(ctx context.Context, conn *websocket.Conn, data []byte) error {
	ctx, cancel := context.WithTimeout(ctx, s.opts.WriteTimeout)
	defer cancel()
	return conn.Write(ctx, websocket.MessageText, data)
}

// read memproses pesan klien sampai koneksi putus. Klien yang tidak pernah
// berlangganan atau mengirim terlalu sering diputus.
func (s *Server) read(ctx context.Context, conn *websocket.Conn, c *hub.Client) {
	timer := time.AfterFunc(s.opts.SubscribeTimeout, func() {
		_ = conn.Close(websocket.StatusPolicyViolation, "tidak ada langganan")
	})
	defer timer.Stop()
	tokens, lastSeen := float64(s.opts.MessageBurst), time.Now()
	for {
		kind, data, err := conn.Read(ctx)
		if err != nil {
			return
		}
		now := time.Now()
		tokens = min(float64(s.opts.MessageBurst), tokens+float64(now.Sub(lastSeen))/float64(s.opts.MessageEvery))
		lastSeen = now
		if tokens < 1 {
			_ = conn.Close(websocket.StatusPolicyViolation, "terlalu banyak pesan")
			return
		}
		tokens--
		if kind != websocket.MessageText {
			s.hub.Reject(c, "pesan harus berupa teks JSON")
			continue
		}
		sub, err := wire.DecodeClient(data)
		if err != nil {
			s.hub.Reject(c, err.Error())
			continue
		}
		timer.Stop()
		s.hub.Subscribe(c, sub.Cells, sub.LastEventID)
	}
}
