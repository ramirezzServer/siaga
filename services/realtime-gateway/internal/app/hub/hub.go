// Package hub menyiarkan perubahan kejadian bahaya ke klien menurut area
// langganannya dan mengirim ulang yang terlewat saat klien menyambung lagi.
//
// Event terbaru disimpan di memori (diisi ulang dari JetStream saat start),
// jadi menyambung ulang ribuan klien sekaligus tidak menambah beban ke NATS.
// Semua keadaan dijaga satu mutex: pendaftaran dan kirim ulang harus atomik
// terhadap siaran, kalau tidak ada event yang jatuh di celahnya.
package hub

import (
	"errors"
	"slices"
	"sync"
	"time"

	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/domain/area"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/domain/h3cell"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/domain/position"
)

// Message adalah satu pesan siap kirim.
type Message struct {
	ID   string // event_id, untuk baris id: di SSE
	Data []byte
}

// Event adalah satu perubahan kejadian dari stream HAZARD.
type Event struct {
	Seq      uint64
	At       time.Time // waktu simpan di stream
	HazardID string
	// Area kejadian; nil bila pesannya tidak membawa lokasi (expired).
	Area *area.Footprint
	// Hidden: kejadian latihan, tidak disiarkan ke peta publik.
	Hidden bool
	Data   []byte
}

// ResetReason adalah alasan klien harus memuat ulang lewat REST.
type ResetReason int

// Alasan reset.
const (
	ResetTooOld ResetReason = iota + 1
	ResetTooMany
	ResetUnknownEvent
)

// Encoder membentuk pesan kendali.
type Encoder interface {
	Ready(id string, replayed int) []byte
	Heartbeat(id string) []byte
	Reset(id string, reason ResetReason) []byte
	Error(id, message string) []byte
}

// Options adalah batas-batas hub.
type Options struct {
	MaxClients int           // koneksi serentak
	Queue      int           // kiriman tertunda per klien sebelum diputus
	History    int           // event yang disimpan untuk kirim ulang
	Retention  time.Duration // umur event yang disimpan
	MaxReplay  int           // event terbanyak dalam satu kirim ulang
}

// DefaultOptions adalah batas bawaan; 72 jam mengikuti rentang time slider peta.
func DefaultOptions() Options {
	return Options{MaxClients: 10000, Queue: 64, History: 5000, Retention: 72 * time.Hour, MaxReplay: 500}
}

// Galat Join.
var (
	ErrNotReady = errors.New("riwayat event belum selesai dimuat")
	ErrFull     = errors.New("jumlah koneksi sudah penuh")
)

// maxAreas adalah jejak berbeda yang diingat per kejadian; lebih dari itu
// perubahannya dikirim ke semua klien.
const maxAreas = 8

type entry struct {
	Event
	areas []*area.Footprint // semua tempat kejadian ini pernah berada; kosong = kirim ke semua
}

type hazard struct {
	areas  []*area.Footprint
	hidden bool
	refs   int // jumlah entry di riwayat
}

type cellSubs struct {
	center  area.Point
	radius  float64
	clients map[*Client]struct{}
}

// Hub adalah pusat siaran.
type Hub struct {
	enc  Encoder
	opts Options

	mu      sync.Mutex
	ready   bool
	epoch   string
	head    uint64 // nomor urut terakhir yang sudah diproses
	floor   uint64 // semua event sesudah ini ada di riwayat
	history []entry
	hazards map[string]*hazard
	cells   map[h3cell.Cell]*cellSubs
	all     map[*Client]struct{}
	clients map[*Client]struct{}
	stats   Stats
}

// Stats adalah ringkasan untuk /status dan metrik. Penghitung hanya naik.
type Stats struct {
	Ready     bool           `json:"ready"`
	Head      string         `json:"head"`
	History   int            `json:"history"`
	Cells     int            `json:"cells"`
	Clients   map[string]int `json:"clients"`
	Events    int64          `json:"events"`
	Delivered int64          `json:"delivered"`
	Replayed  int64          `json:"replayed"`
	Resets    int64          `json:"resets"`
	Slow      int64          `json:"slow_disconnects"`
	Rejected  int64          `json:"rejected"`
}

// New membuat hub kosong; panggil Rebase lalu CaughtUp sebelum klien diterima.
func New(enc Encoder, opts Options) *Hub {
	return &Hub{
		enc: enc, opts: opts, hazards: map[string]*hazard{}, cells: map[h3cell.Cell]*cellSubs{},
		all: map[*Client]struct{}{}, clients: map[*Client]struct{}{},
	}
}

// Client adalah satu koneksi.
type Client struct {
	transport string
	out       chan []Message
	done      chan struct{}
	cells     []h3cell.Cell
	active    bool // sudah berlangganan
}

// Out mengalirkan kiriman; satu kiriman bisa berisi beberapa pesan berurutan.
func (c *Client) Out() <-chan []Message { return c.out }

// Done tertutup bila hub memutus klien karena antreannya penuh.
func (c *Client) Done() <-chan struct{} { return c.done }

// Rebase menyetel awal aliran: stream dengan epoch ini, riwayat mulai sesudah
// floor. Bila epoch berubah (stream dibuat ulang), semua klien diminta memuat
// ulang.
func (h *Hub) Rebase(epoch string, floor uint64) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.epoch, h.head, h.floor = epoch, floor, floor
	h.history, h.hazards = nil, map[string]*hazard{}
	for c := range h.clients {
		if c.active {
			h.stats.Resets++
			h.send(c, Message{ID: h.id(), Data: h.enc.Reset(h.id(), ResetUnknownEvent)})
		}
	}
}

// CaughtUp menandai riwayat selesai dimuat; sejak ini klien diterima.
func (h *Hub) CaughtUp() {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.ready = true
}

// Ready melaporkan apakah klien sudah diterima.
func (h *Hub) Ready() bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.ready
}

// Position adalah posisi terakhir yang diproses.
func (h *Hub) Position() position.Position {
	h.mu.Lock()
	defer h.mu.Unlock()
	return position.Position{Epoch: h.epoch, Seq: h.head}
}

func (h *Hub) id() string { return position.Position{Epoch: h.epoch, Seq: h.head}.String() }

// Publish mencatat satu event dan mengirimnya ke klien yang areanya tersentuh.
// Event yang sudah diproses diabaikan.
func (h *Hub) Publish(ev Event) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if ev.Seq <= h.head {
		return
	}
	h.head = ev.Seq
	h.stats.Events++
	e := h.remember(ev)
	if e.Hidden {
		return
	}
	m := []Message{{ID: h.id(), Data: ev.Data}}
	if len(e.areas) == 0 {
		for c := range h.clients {
			if c.active {
				h.deliver(c, m)
			}
		}
		return
	}
	for c := range h.all {
		h.deliver(c, m)
	}
	hit := map[*Client]struct{}{}
	for _, s := range h.cells {
		if touches(e.areas, s.center, s.radius) {
			for c := range s.clients {
				hit[c] = struct{}{}
			}
		}
	}
	for c := range hit {
		h.deliver(c, m)
	}
}

// remember menambah event ke riwayat dan membuang yang kedaluwarsa. Kejadian
// yang berpindah tetap dikirim ke area lamanya, supaya klien di sana tahu;
// begitu juga berakhirnya, yang pesannya tidak membawa lokasi.
func (h *Hub) remember(ev Event) entry {
	hz := h.hazards[ev.HazardID]
	if hz == nil {
		hz = &hazard{}
		h.hazards[ev.HazardID] = hz
	}
	if ev.Area != nil {
		hz.hidden = ev.Hidden
		if len(hz.areas) <= maxAreas && !slices.ContainsFunc(hz.areas, ev.Area.Equal) {
			hz.areas = append(slices.Clip(hz.areas), ev.Area)
		}
	}
	ev.Hidden = hz.hidden
	hz.refs++
	e := entry{Event: ev, areas: hz.areas}
	if len(e.areas) > maxAreas {
		e.areas = nil
	}
	h.history = append(h.history, e)
	drop := max(0, len(h.history)-h.opts.History)
	for drop < len(h.history)-1 && ev.At.Sub(h.history[drop].At) > h.opts.Retention {
		drop++
	}
	for _, old := range h.history[:drop] {
		h.floor = old.Seq
		if o := h.hazards[old.HazardID]; o.refs > 1 {
			o.refs--
		} else {
			delete(h.hazards, old.HazardID)
		}
	}
	h.history = slices.Delete(h.history, 0, drop)
	return e
}

func touches(areas []*area.Footprint, c area.Point, r float64) bool {
	return slices.ContainsFunc(areas, func(a *area.Footprint) bool { return a.Near(c, r) })
}

// deliver mengantrekan kiriman event; send mengantrekan satu pesan kendali.
func (h *Hub) deliver(c *Client, batch []Message) {
	if h.enqueue(c, batch) {
		h.stats.Delivered++
	}
}

func (h *Hub) send(c *Client, m Message) { h.enqueue(c, []Message{m}) }

// enqueue tidak pernah menunggu: klien yang antreannya penuh diputus dan akan
// menyambung ulang dengan last_event_id, daripada menahan klien lain.
func (h *Hub) enqueue(c *Client, batch []Message) bool {
	if _, ok := h.clients[c]; !ok {
		return false
	}
	select {
	case c.out <- batch:
		return true
	default:
		h.stats.Slow++
		h.remove(c)
		close(c.done)
		return false
	}
}

// Join mendaftarkan koneksi baru; event baru mengalir setelah Subscribe.
func (h *Hub) Join(transport string) (*Client, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if !h.ready {
		h.stats.Rejected++
		return nil, ErrNotReady
	}
	if len(h.clients) >= h.opts.MaxClients {
		h.stats.Rejected++
		return nil, ErrFull
	}
	c := &Client{transport: transport, out: make(chan []Message, h.opts.Queue), done: make(chan struct{})}
	h.clients[c] = struct{}{}
	return c, nil
}

// Leave melepas koneksi; aman dipanggil berkali-kali.
func (h *Hub) Leave(c *Client) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.remove(c)
}

func (h *Hub) remove(c *Client) {
	h.unsubscribe(c)
	delete(h.clients, c)
}

func (h *Hub) unsubscribe(c *Client) {
	delete(h.all, c)
	for _, id := range c.cells {
		if s := h.cells[id]; s != nil {
			delete(s.clients, c)
			if len(s.clients) == 0 {
				delete(h.cells, id)
			}
		}
	}
	c.cells, c.active = nil, false
}

// Subscribe mengganti area klien. Tanpa sel berarti semua kejadian. Bila last
// terisi, event sesudahnya yang menyentuh area dikirim ulang, atau Reset bila
// tidak bisa; Ready selalu menutup balasan.
func (h *Hub) Subscribe(c *Client, cells []h3cell.Cell, last string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if _, ok := h.clients[c]; !ok {
		return
	}
	h.unsubscribe(c)
	c.active = true
	if len(cells) == 0 {
		h.all[c] = struct{}{}
	}
	for _, id := range cells {
		s := h.cells[id]
		if s == nil {
			lat, lon := id.Center()
			s = &cellSubs{center: area.Point{Lat: lat, Lon: lon}, radius: id.RadiusKm(), clients: map[*Client]struct{}{}}
			h.cells[id] = s
		}
		if _, dup := s.clients[c]; !dup {
			s.clients[c] = struct{}{}
			c.cells = append(c.cells, id)
		}
	}
	batch, reset := h.missed(c, last)
	replayed := len(batch)
	if reset != 0 {
		h.stats.Resets++
		batch = append(batch, Message{ID: h.id(), Data: h.enc.Reset(h.id(), reset)})
	}
	h.stats.Replayed += int64(replayed)
	h.enqueue(c, append(batch, Message{ID: h.id(), Data: h.enc.Ready(h.id(), replayed)}))
}

// missed mengumpulkan event sesudah last untuk area klien.
func (h *Hub) missed(c *Client, last string) ([]Message, ResetReason) {
	if last == "" {
		return nil, 0
	}
	p, err := position.Parse(last)
	if err != nil || p.Epoch != h.epoch || p.Seq > h.head {
		return nil, ResetUnknownEvent
	}
	if p.Seq < h.floor {
		return nil, ResetTooOld
	}
	var out []Message
	from, _ := slices.BinarySearchFunc(h.history, p.Seq+1, func(e entry, seq uint64) int {
		switch {
		case e.Seq < seq:
			return -1
		case e.Seq > seq:
			return 1
		}
		return 0
	})
	for _, e := range h.history[from:] {
		if e.Hidden || !h.interested(c, e) {
			continue
		}
		if len(out) == h.opts.MaxReplay {
			return nil, ResetTooMany
		}
		out = append(out, Message{ID: position.Position{Epoch: h.epoch, Seq: e.Seq}.String(), Data: e.Data})
	}
	return out, 0
}

func (h *Hub) interested(c *Client, e entry) bool {
	if len(c.cells) == 0 || len(e.areas) == 0 {
		return true
	}
	return slices.ContainsFunc(c.cells, func(id h3cell.Cell) bool {
		s := h.cells[id]
		return touches(e.areas, s.center, s.radius)
	})
}

// Reject memberi tahu klien bahwa pesannya ditolak; langganannya tetap.
func (h *Hub) Reject(c *Client, message string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.send(c, Message{ID: h.id(), Data: h.enc.Error(h.id(), message)})
}

// Beat mengirim tanda hidup ke semua klien yang berlangganan. Posisinya ikut
// maju walau areanya sepi, jadi kirim ulang tetap pendek.
func (h *Hub) Beat() {
	h.mu.Lock()
	defer h.mu.Unlock()
	m := []Message{{ID: h.id(), Data: h.enc.Heartbeat(h.id())}}
	for c := range h.clients {
		if c.active {
			h.enqueue(c, m)
		}
	}
}

// Snapshot mengembalikan statistik saat ini.
func (h *Hub) Snapshot() Stats {
	h.mu.Lock()
	defer h.mu.Unlock()
	s := h.stats
	s.Ready, s.Head, s.History, s.Cells = h.ready, h.id(), len(h.history), len(h.cells)
	s.Clients = map[string]int{}
	for c := range h.clients {
		s.Clients[c.transport]++
	}
	return s
}
