package hub

import (
	"errors"
	"fmt"
	"math/rand"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/domain/area"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/domain/h3cell"
)

// plain menulis pesan kendali sebagai teks supaya test mudah dibaca.
type plain struct{}

func (plain) Ready(_ string, n int) []byte         { return fmt.Appendf(nil, "ready:%d", n) }
func (plain) Heartbeat(string) []byte              { return []byte("beat") }
func (plain) Reset(_ string, r ResetReason) []byte { return fmt.Appendf(nil, "reset:%d", r) }
func (plain) Error(_, m string) []byte             { return []byte("error:" + m) }

var t0 = time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC)

const (
	bandungCell  = "868c1479fffffff" // -6,9; 107,6
	sukabumiCell = "868c16b2fffffff"
)

func cell(t testing.TB, s string) h3cell.Cell {
	t.Helper()
	c, err := h3cell.Parse(s)
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func at(lat, lon, r float64) *area.Footprint {
	return &area.Footprint{Center: area.Point{Lat: lat, Lon: lon}, RadiusKm: r}
}

func ev(seq uint64, id string, a *area.Footprint) Event {
	return Event{Seq: seq, At: t0.Add(time.Duration(min(seq, 1<<20)) * time.Minute), HazardID: id, Area: a, Data: fmt.Appendf(nil, "%s@%d", id, seq)}
}

func newHub(t testing.TB, change func(*Options)) *Hub {
	t.Helper()
	o := DefaultOptions()
	if change != nil {
		change(&o)
	}
	h := New(plain{}, o)
	h.Rebase("e", 0)
	h.CaughtUp()
	return h
}

func join(t testing.TB, h *Hub, last string, cells ...h3cell.Cell) *Client {
	t.Helper()
	c, err := h.Join("ws")
	if err != nil {
		t.Fatal(err)
	}
	h.Subscribe(c, cells, last)
	return c
}

// drain mengambil semua pesan yang sudah antre.
func drain(c *Client) string {
	var out []string
	for {
		select {
		case b := <-c.Out():
			for _, m := range b {
				out = append(out, string(m.Data))
			}
		default:
			return strings.Join(out, " ")
		}
	}
}

func expect(t *testing.T, c *Client, want string) {
	t.Helper()
	if got := drain(c); got != want {
		t.Fatalf("diterima %q, ingin %q", got, want)
	}
}

func TestRoutesByArea(t *testing.T) {
	h := newHub(t, nil)
	all, bdg, skb := join(t, h, ""), join(t, h, "", cell(t, bandungCell)), join(t, h, "", cell(t, sukabumiCell))
	idle, err := h.Join("ws") // belum berlangganan
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range []*Client{all, bdg, skb} {
		expect(t, c, "ready:0")
	}
	h.Publish(ev(1, "lokal", at(-6.9, 107.6, 2)))
	h.Publish(ev(2, "besar", at(-7.5, 107.5, 300)))
	h.Publish(ev(3, "jauh", at(3, 98, 100)))
	expect(t, all, "lokal@1 besar@2 jauh@3")
	expect(t, bdg, "lokal@1 besar@2")
	expect(t, skb, "besar@2")
	expect(t, idle, "")

	// Ganti area di koneksi yang sama.
	h.Subscribe(bdg, []h3cell.Cell{cell(t, sukabumiCell)}, "")
	h.Publish(ev(4, "lokal2", at(-6.9, 107.6, 2)))
	expect(t, bdg, "ready:0")
	h.Leave(bdg)
	h.Leave(skb)
	h.Leave(skb)
	if s := h.Snapshot(); s.Cells != 0 || s.Clients["ws"] != 2 || s.Events != 4 || s.Delivered != 7 {
		t.Fatalf("%+v", s)
	}
}

// Kejadian yang bergeser dan kejadian yang berakhir tetap sampai ke klien di
// tempat lamanya; kejadian yang tidak dikenal dikirim ke semua.
func TestFollowsMovedAndExpired(t *testing.T) {
	h := newHub(t, nil)
	c := join(t, h, "", cell(t, bandungCell))
	expect(t, c, "ready:0")
	h.Publish(ev(1, "x", at(-6.9, 107.6, 1)))
	h.Publish(ev(2, "x", at(-8.5, 105, 1)))
	h.Publish(ev(3, "x", nil))
	h.Publish(ev(4, "y", at(-8.5, 105, 1)))
	h.Publish(ev(5, "y", nil))
	h.Publish(ev(6, "tak-dikenal", nil))
	expect(t, c, "x@1 x@2 x@3 tak-dikenal@6")
}

func TestManyPlacesGoToEveryone(t *testing.T) {
	h := newHub(t, nil)
	c := join(t, h, "", cell(t, bandungCell))
	for i := range uint64(maxAreas) {
		h.Publish(ev(2*i+1, "x", at(-8.5, 105+float64(i), 1)))
		h.Publish(ev(2*i+2, "tetap", at(-8.5, 105, 1))) // tempat sama tidak dihitung lagi
	}
	expect(t, c, "ready:0")
	h.Publish(ev(200, "x", at(-8.5, 104, 1)))
	h.Publish(ev(201, "x", nil))
	h.Publish(ev(202, "tetap", nil))
	expect(t, c, "x@200 x@201")
}

func TestDrillNeverSent(t *testing.T) {
	h := newHub(t, nil)
	c := join(t, h, "")
	d := ev(1, "latihan", at(-6.9, 107.6, 5))
	d.Hidden = true
	h.Publish(d)
	h.Publish(ev(2, "latihan", nil)) // expired tidak membawa tanda latihan
	expect(t, c, "ready:0")
	expect(t, join(t, h, "e-0"), "ready:0")
}

func TestReplay(t *testing.T) {
	h := newHub(t, func(o *Options) { o.History, o.MaxReplay = 10, 4 })
	for i := range uint64(20) {
		a := at(-6.9, 107.6, 1)
		if i%2 == 0 {
			a = at(-8.5, 105, 1)
		}
		h.Publish(ev(i+1, fmt.Sprint("k", i+1), a))
	}
	bdg := cell(t, bandungCell)
	for name, c := range map[string]struct {
		last, want string
		cells      []h3cell.Cell
	}{
		"baru":              {"", "ready:0", nil},
		"terkini":           {"e-20", "ready:0", nil},
		"terlewat":          {"e-17", "k18@18 k19@19 k20@20 ready:3", nil},
		"terlewat di area":  {"e-14", "k16@16 k18@18 k20@20 ready:3", []h3cell.Cell{bdg, bdg}},
		"terlalu banyak":    {"e-12", "reset:2 ready:0", nil},
		"terlalu lama":      {"e-9", "reset:1 ready:0", nil},
		"batas riwayat":     {"e-10", "reset:2 ready:0", nil},
		"stream lain":       {"f-18", "reset:3 ready:0", nil},
		"dari masa depan":   {"e-21", "reset:3 ready:0", nil},
		"tidak bisa dibaca": {"???", "reset:3 ready:0", nil},
	} {
		if got := drain(join(t, h, c.last, c.cells...)); got != c.want {
			t.Errorf("%s: %q, ingin %q", name, got, c.want)
		}
	}
	if s := h.Snapshot(); s.History != 10 || s.Resets != 6 || s.Replayed != 6 {
		t.Fatalf("%+v", s)
	}
}

func TestRetentionByAge(t *testing.T) {
	h := newHub(t, func(o *Options) { o.Retention = 10 * time.Minute })
	for _, seq := range []uint64{1, 5, 30, 35} {
		h.Publish(ev(seq, fmt.Sprint("k", seq), at(-6.9, 107.6, 1)))
	}
	if s := h.Snapshot(); s.History != 2 {
		t.Fatalf("riwayat %d, ingin 2", s.History)
	}
	expect(t, join(t, h, "e-5"), "k30@30 k35@35 ready:2")
	expect(t, join(t, h, "e-4"), "reset:1 ready:0")
	if len(h.hazards) != 2 {
		t.Fatalf("%d kejadian masih diingat", len(h.hazards))
	}
}

func TestSlowClientIsCut(t *testing.T) {
	h := newHub(t, func(o *Options) { o.Queue = 2 })
	slow, fast := join(t, h, ""), join(t, h, "")
	expect(t, fast, "ready:0")
	h.Publish(ev(1, "a", at(0, 110, 1)))
	expect(t, fast, "a@1")
	h.Publish(ev(2, "b", at(0, 110, 1)))
	expect(t, fast, "b@2")
	select {
	case <-slow.Done():
	default:
		t.Fatal("klien lambat tidak diputus")
	}
	select {
	case <-fast.Done():
		t.Fatal("klien cepat ikut diputus")
	default:
	}
	h.Subscribe(slow, nil, "") // sesudah diputus tidak berbuat apa-apa
	h.Leave(slow)
	if s := h.Snapshot(); s.Slow != 1 || s.Clients["ws"] != 1 {
		t.Fatalf("%+v", s)
	}
}

func TestRebaseResetsClients(t *testing.T) {
	h := newHub(t, nil)
	c := join(t, h, "")
	h.Publish(ev(9, "a", at(0, 110, 1)))
	h.Publish(ev(9, "ganda", at(0, 110, 1)))
	h.Rebase("baru", 0)
	h.Publish(ev(1, "b", at(0, 110, 1)))
	expect(t, c, "ready:0 a@9 reset:3 b@1")
	if p := h.Position(); p.String() != "baru-1" {
		t.Fatal(p)
	}
}

func TestJoinLimitsAndControl(t *testing.T) {
	h := New(plain{}, Options{MaxClients: 1, Queue: 4, History: 1, Retention: time.Hour, MaxReplay: 1})
	if _, err := h.Join("sse"); !errors.Is(err, ErrNotReady) || h.Ready() {
		t.Fatal(err)
	}
	h.Rebase("e", 7)
	h.CaughtUp()
	c, err := h.Join("sse")
	if err != nil || !h.Ready() {
		t.Fatal(err)
	}
	if _, err := h.Join("ws"); !errors.Is(err, ErrFull) {
		t.Fatal(err)
	}
	h.Beat() // belum berlangganan: tidak dikirimi
	h.Reject(c, "salah")
	h.Subscribe(c, nil, "e-7")
	h.Beat()
	expect(t, c, "error:salah ready:0 beat")
	if s := h.Snapshot(); s.Rejected != 2 || s.Head != "e-7" || s.Clients["sse"] != 1 {
		t.Fatalf("%+v", s)
	}
}

// Properti utama: klien yang putus-sambung di titik acak menerima tepat event
// yang sama, dalam urutan yang sama, dengan klien yang tidak pernah putus.
func TestReconnectLosesNothing(t *testing.T) {
	rng := rand.New(rand.NewSource(1))
	for round := range 50 {
		h := newHub(t, nil)
		cells := []h3cell.Cell{cell(t, bandungCell)}
		steady, flaky := join(t, h, "", cells...), join(t, h, "", cells...)
		var want, got []string
		last := ""
		read := func(c *Client, into *[]string, track bool) {
			for {
				select {
				case b := <-c.Out():
					for _, m := range b {
						if track {
							last = m.ID
						}
						if d := string(m.Data); strings.Contains(d, "@") {
							*into = append(*into, d)
						}
					}
				default:
					return
				}
			}
		}
		for seq := uint64(1); seq <= 200; seq++ {
			a := at(-6.9+rng.Float64()*2-1, 107.6+rng.Float64()*2-1, rng.Float64()*40)
			if rng.Intn(4) == 0 {
				a = nil
			}
			h.Publish(ev(seq, fmt.Sprint("k", rng.Intn(20)), a))
			read(steady, &want, false)
			switch rng.Intn(6) {
			case 0:
				h.Beat()
			case 1:
				read(flaky, &got, true)
			case 2: // putus; yang sudah antre tetapi belum dibaca hilang
				h.Leave(flaky)
				flaky = join(t, h, last, cells...)
			}
		}
		h.Leave(flaky)
		flaky = join(t, h, last, cells...)
		read(flaky, &got, true)
		// Sebelum pesan pertama dibaca tidak ada posisi untuk dilanjutkan.
		if i := slices.Index(want, got[0]); i < 0 || !slices.Equal(want[i:], got) {
			t.Fatalf("putaran %d: klien putus-sambung %d event, klien tetap %d", round, len(got), len(want))
		}
	}
}

func TestConcurrentUse(t *testing.T) {
	h := newHub(t, func(o *Options) { o.Queue = 4 })
	var wg sync.WaitGroup
	stop := make(chan struct{})
	wg.Go(func() {
		for seq := uint64(1); seq <= 2000; seq++ {
			h.Publish(ev(seq, fmt.Sprint(seq%50), at(-6.9, 107.6, 1)))
			if seq%100 == 0 {
				h.Beat()
			}
		}
		close(stop)
	})
	bdg := cell(t, bandungCell)
	for range 16 {
		wg.Go(func() {
			last := ""
			for {
				c, err := h.Join("ws")
				if err != nil {
					t.Error(err)
					return
				}
				h.Subscribe(c, []h3cell.Cell{bdg}, last)
				for range 20 {
					select {
					case b := <-c.Out():
						last = b[len(b)-1].ID
					case <-c.Done():
					case <-stop:
						h.Leave(c)
						return
					}
				}
				h.Leave(c)
			}
		})
	}
	wg.Wait()
	if s := h.Snapshot(); s.Cells != 0 || len(s.Clients) != 0 {
		t.Fatalf("sisa %+v", s)
	}
}

// Satu peringatan CAP 3.000 titik ke 5.000 klien, masing-masing 40 sel.
func BenchmarkPublishWarning(b *testing.B) {
	h := newHub(b, func(o *Options) { o.Queue = b.N + 2 })
	var g strings.Builder
	g.WriteString(`{"type":"Polygon","coordinates":[[`)
	for i := range 3000 {
		lat, lon := -7.0+float64(i%7)*0.01, 106.5+float64(i)*0.0006
		if i >= 1500 {
			lat, lon = -6.5, 107.4-float64(i-1500)*0.0006
		}
		if i > 0 {
			g.WriteByte(',')
		}
		fmt.Fprintf(&g, "[%.4f,%.4f]", lon, lat)
	}
	g.WriteString("]]}")
	fp, err := area.New(area.Point{}, 0, g.String())
	if err != nil {
		b.Fatal(err)
	}
	rng := rand.New(rand.NewSource(1))
	pool := cellsAround(b)
	for range 5000 {
		cells := make([]h3cell.Cell, 40)
		for i := range cells {
			cells[i] = pool[rng.Intn(len(pool))]
		}
		join(b, h, "", cells...)
	}
	b.ResetTimer()
	for i := range b.N {
		h.Publish(ev(uint64(i+1), "w", &fp))
	}
}

// cellsAround adalah semua sel res 6 turunan sel res 3 di sekitar Bandung.
func cellsAround(tb testing.TB) []h3cell.Cell {
	tb.Helper()
	parent := uint64(cell(tb, bandungCell))
	var out []h3cell.Cell
	for i := range uint64(343) {
		v := parent &^ (uint64(0x1ff) << 27)
		v |= (i/49)<<33 | (i/7%7)<<30 | (i%7)<<27
		c, err := h3cell.Parse(fmt.Sprintf("%x", v))
		if err != nil {
			tb.Fatal(err)
		}
		out = append(out, c)
	}
	return out
}
