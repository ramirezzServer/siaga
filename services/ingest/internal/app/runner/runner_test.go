package runner

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/ramirezzServer/siaga/services/ingest/internal/app/poll"
	"github.com/ramirezzServer/siaga/services/ingest/internal/ports"
)

// fakeClock maju sendiri saat Sleep dipanggil, jadi loop berjalan tanpa menunggu.
type fakeClock struct {
	mu     sync.Mutex
	now    time.Time
	sleeps []time.Duration
}

func (c *fakeClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

func (c *fakeClock) Sleep(ctx context.Context, d time.Duration) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	c.sleeps = append(c.sleeps, d)
	c.now = c.now.Add(d)
	return nil
}

type step struct {
	res poll.Result
	err error
}

// scriptPoller menjalankan skenario lalu membatalkan ctx setelah langkah terakhir.
type scriptPoller struct {
	name   string
	steps  []step
	calls  int
	cancel context.CancelFunc
	at     []time.Time
	clock  *fakeClock
}

func (p *scriptPoller) Name() string { return p.name }

func (p *scriptPoller) Poll(context.Context) (poll.Result, error) {
	p.at = append(p.at, p.clock.Now())
	s := p.steps[p.calls]
	p.calls++
	if p.calls == len(p.steps) && p.cancel != nil {
		p.cancel()
	}
	return s.res, s.err
}

func newRunner(clk *fakeClock) (*Runner, *bytes.Buffer) {
	var buf bytes.Buffer
	log := slog.New(slog.NewTextHandler(&buf, &slog.HandlerOptions{Level: slog.LevelDebug}))
	return New(clk, log, Options{MaxBackoff: 4 * time.Minute, JitterFrac: 0.1, Rand: func() float64 { return 0.5 }}), &buf
}

func TestLoopBackoffAndRecovery(t *testing.T) {
	clk := &fakeClock{now: time.Date(2026, 9, 24, 0, 0, 0, 0, time.UTC)}
	r, logs := newRunner(clk)
	ctx, cancel := context.WithCancel(context.Background())
	boom := errors.New("sumber mati")
	p := &scriptPoller{name: "uji", clock: clk, cancel: cancel, steps: []step{
		{res: poll.Result{Published: 2, Events: 2}},
		{err: boom},
		{err: boom},
		{err: boom},
		{err: &ports.RetryAfterError{Status: 429, After: 3 * time.Minute}},
		{res: poll.Result{Unchanged: true}},
		{res: poll.Result{
			Published: 1, Rejected: 1, Rejections: []ports.Rejection{{Key: "x", Reason: boom}}, ArchiveErr: boom,
			Failed: 1, Failures: []ports.Rejection{{Key: "y", Reason: boom}}, Recovered: []poll.Recovery{{Key: "z", Retries: 2}},
		}},
	}}
	r.Run(ctx, []Job{{Poller: p, Interval: 30 * time.Second}})

	want := []time.Duration{
		30 * time.Second,                              // sukses
		time.Minute, 2 * time.Minute, 4 * time.Minute, // backoff 2^n
		4 * time.Minute,  // gagal kelima dibatasi MaxBackoff walau Retry-After 3 menit
		30 * time.Second, // pulih
	}
	if !equal(clk.sleeps, want) {
		t.Fatalf("jeda = %v, ingin %v", clk.sleeps, want)
	}
	st := r.Snapshot()
	if len(st) != 1 || st[0].ConsecutiveFailures != 0 || st[0].Published != 3 || st[0].Rejected != 1 || st[0].LastError != "" {
		t.Fatalf("status akhir %+v", st)
	}
	if !st[0].LastChange.Equal(p.at[6]) || !st[0].LastSuccess.Equal(p.at[6]) {
		t.Fatalf("LastChange/LastSuccess %+v", st[0])
	}
	out := logs.String()
	for _, want := range []string{
		"level=WARN msg=\"polling gagal\"", "level=ERROR msg=\"polling gagal\"", "arsip gagal",
		// Kunci record ada di badan pesan, bukan hanya atribut (filter baris Loki).
		"level=WARN msg=\"record ditolak: x\"",
		"level=WARN msg=\"record gagal diambil; dicoba lagi di polling berikutnya: y\"",
		"level=INFO msg=\"record terbit setelah dicoba lagi: z\" connector=uji key=z retries=2",
	} {
		if !strings.Contains(out, want) {
			t.Errorf("log tidak memuat %q", want)
		}
	}
}

func TestRetryAfterLongerThanBackoff(t *testing.T) {
	clk := &fakeClock{now: time.Date(2026, 9, 24, 0, 0, 0, 0, time.UTC)}
	r, _ := newRunner(clk)
	r.opt.MaxBackoff = time.Hour
	ctx, cancel := context.WithCancel(context.Background())
	p := &scriptPoller{name: "uji", clock: clk, cancel: cancel, steps: []step{
		{err: &ports.RetryAfterError{Status: 503, After: 20 * time.Minute}},
		{},
	}}
	r.Run(ctx, []Job{{Poller: p, Interval: 30 * time.Second}})
	if clk.sleeps[0] != 22*time.Minute {
		t.Fatalf("Retry-After harus dihormati dengan kelonggaran 10%%, jeda %v", clk.sleeps[0])
	}
}

// Jitter ke bawah tidak boleh membuat percobaan ulang tiba sebelum blokir
// sumber berakhir (temuan 16 Des 2026: 5m0s dicoba lagi 19 detik terlalu cepat).
func TestJitterNeverShortensRetryAfter(t *testing.T) {
	for _, u := range []float64{0, 0.5, 0.999} {
		clk := &fakeClock{now: time.Date(2026, 12, 16, 0, 0, 0, 0, time.UTC)}
		r, _ := newRunner(clk)
		r.opt.Rand = func() float64 { return u }
		ctx, cancel := context.WithCancel(context.Background())
		p := &scriptPoller{name: "uji", clock: clk, cancel: cancel, steps: []step{
			{err: &ports.RetryAfterError{Status: 429, After: 5 * time.Minute}}, {},
		}}
		r.Run(ctx, []Job{{Poller: p, Interval: 30 * time.Second}})
		if clk.sleeps[0] < 330*time.Second {
			t.Errorf("u=%v: jeda %v lebih singkat dari Retry-After + 10%%", u, clk.sleeps[0])
		}
	}
}

func TestSharedLimiterSpacesRequests(t *testing.T) {
	clk := &fakeClock{now: time.Date(2026, 9, 24, 0, 0, 0, 0, time.UTC)}
	r, _ := newRunner(clk)
	lim, err := NewLimiter("bmkg", 60, 1)
	if err != nil || lim.Name() != "bmkg" {
		t.Fatal(err)
	}
	jobs := []Job{
		{Poller: &scriptPoller{name: "a", clock: clk, steps: []step{{}}}, Limiters: []*Limiter{lim}},
		{Poller: &scriptPoller{name: "b", clock: clk, steps: []step{{}}}, Limiters: []*Limiter{lim}},
		{Poller: &scriptPoller{name: "c", clock: clk, steps: []step{{err: errors.New("gagal")}}}, Limiters: []*Limiter{lim}},
	}
	err = r.RunOnce(context.Background(), jobs)
	if err == nil || !strings.Contains(err.Error(), "gagal") {
		t.Fatalf("RunOnce harus meneruskan galat: %v", err)
	}
	if !equal(clk.sleeps, []time.Duration{time.Second, time.Second}) {
		t.Fatalf("anggaran 60/menit burst 1 harus memberi jeda 1 detik, jeda %v", clk.sleeps)
	}
	if got := r.Snapshot(); len(got) != 3 || got[0].Connector != "a" || got[2].ConsecutiveFailures != 1 {
		t.Fatalf("snapshot %+v", got)
	}
}

func TestCancelledContextStopsQuietly(t *testing.T) {
	clk := &fakeClock{now: time.Date(2026, 9, 24, 0, 0, 0, 0, time.UTC)}
	r, logs := newRunner(clk)
	lim, _ := NewLimiter("x", 1, 1)
	ctx, cancel := context.WithCancel(context.Background())
	p := &scriptPoller{name: "uji", clock: clk, cancel: cancel, steps: []step{{err: context.Canceled}}}
	r.Run(ctx, []Job{{Poller: p, Interval: time.Second, Limiters: []*Limiter{lim}}})
	if strings.Contains(logs.String(), "polling gagal") {
		t.Fatal("pembatalan saat shutdown tidak boleh dicatat sebagai kegagalan sumber")
	}
	// Anggaran habis dan ctx sudah batal: acquire berhenti tanpa polling.
	if err := r.RunOnce(ctx, []Job{{Poller: p, Limiters: []*Limiter{lim}}}); !errors.Is(err, context.Canceled) {
		t.Fatalf("RunOnce dengan ctx batal: %v", err)
	}
}

func TestNewDefaultsAndLimiterValidation(t *testing.T) {
	r := New(&fakeClock{}, slog.New(slog.DiscardHandler), Options{})
	if r.opt.MaxBackoff != 10*time.Minute || r.opt.Rand == nil {
		t.Fatalf("default tidak terisi: %+v", r.opt)
	}
	if _, err := NewLimiter("x", 0, 1); err == nil {
		t.Fatal("anggaran 0/menit harus ditolak")
	}
}

func equal(a, b []time.Duration) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

func TestGateHighAndLowLanes(t *testing.T) {
	clk := &fakeClock{now: time.Date(2026, 9, 24, 0, 0, 0, 0, time.UTC)}
	shared, _ := NewLimiter("bmkg", 60, 3)
	own, _ := NewLimiter("bmkg-prakiraan", 60, 1)
	g, err := NewGate(clk, own).Low(shared, 2)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := NewGate(clk).Low(shared, 3); err == nil {
		t.Fatal("cadangan melebihi burst-1 harus ditolak")
	}
	// Request rendah pertama langsung jalan; berikutnya menunggu anggaran sendiri (1 dtk)
	// dan cadangan 2 izin di anggaran bersama.
	if err := g.Wait(t.Context()); err != nil || len(clk.sleeps) != 0 {
		t.Fatalf("err=%v jeda=%v", err, clk.sleeps)
	}
	// Request biasa memakai cadangan tanpa menunggu.
	for range 2 {
		if w := shared.reserve(clk.Now()); w != 0 {
			t.Fatalf("request biasa menunggu %v", w)
		}
	}
	if err := g.Wait(t.Context()); err != nil {
		t.Fatal(err)
	}
	// Anggaran sendiri 1 dtk, lalu bersama harus pulih sampai 3 izin (sisa 3 dtk lagi).
	var total time.Duration
	for _, d := range clk.sleeps {
		total += d
	}
	if total != 3*time.Second {
		t.Fatalf("jeda total %v (%v), ingin 3 dtk", total, clk.sleeps)
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if err := g.Wait(ctx); !errors.Is(err, context.Canceled) {
		t.Fatalf("err = %v", err)
	}
	// Cadangan penuh: request rendah menunggu di anggaran bersama lalu dibatalkan.
	g2, _ := NewGate(clk).Low(shared, 2)
	for range 3 {
		_ = shared.reserve(clk.Now())
	}
	ctx2, cancel2 := context.WithCancel(t.Context())
	clk2 := &cancelClock{fakeClock: clk, cancel: cancel2}
	g2.clock = clk2
	if err := g2.Wait(ctx2); !errors.Is(err, context.Canceled) {
		t.Fatalf("err = %v", err)
	}
}

// cancelClock membatalkan ctx pada Sleep pertama.
type cancelClock struct {
	*fakeClock
	cancel context.CancelFunc
}

func (c *cancelClock) Sleep(ctx context.Context, d time.Duration) error {
	c.cancel()
	return c.fakeClock.Sleep(ctx, d)
}

type ctxKey struct{}

func TestObserverWrapsEveryPoll(t *testing.T) {
	clk := &fakeClock{now: time.Date(2026, 9, 25, 0, 0, 0, 0, time.UTC)}
	type seen struct {
		connector string
		res       poll.Result
		err       error
	}
	var got []seen
	var polledWith []any
	boom := errors.New("sumber mati")
	p := &ctxPoller{name: "usgs-2.5-day", results: []step{{res: poll.Result{Published: 2}}, {err: boom}}, got: &polledWith}
	r := New(clk, slog.New(slog.DiscardHandler), Options{
		Rand: func() float64 { return 0.5 },
		Observe: func(ctx context.Context, connector string) (context.Context, func(poll.Result, error)) {
			return context.WithValue(ctx, ctxKey{}, "span-"+connector), func(res poll.Result, err error) {
				got = append(got, seen{connector, res, err})
			}
		},
	})
	err := r.RunOnce(context.Background(), []Job{{Poller: p, Interval: time.Minute}, {Poller: p, Interval: time.Minute}})
	if !errors.Is(err, boom) {
		t.Fatalf("err = %v", err)
	}
	if len(got) != 2 || got[0].res.Published != 2 || !errors.Is(got[1].err, boom) || got[0].connector != "usgs-2.5-day" {
		t.Fatalf("pengamat menerima %+v", got)
	}
	if len(polledWith) != 2 || polledWith[0] != "span-usgs-2.5-day" {
		t.Fatalf("polling tidak memakai context dari pengamat: %v", polledWith)
	}
	st := r.Snapshot()[0]
	if st.Attempts != 2 || st.Failures != 1 || st.ConsecutiveFailures != 1 {
		t.Fatalf("status %+v", st)
	}
}

// ctxPoller mencatat nilai ctxKey dari context yang dipakai polling.
type ctxPoller struct {
	name    string
	results []step
	n       int
	got     *[]any
}

func (p *ctxPoller) Name() string { return p.name }

func (p *ctxPoller) Poll(ctx context.Context) (poll.Result, error) {
	*p.got = append(*p.got, ctx.Value(ctxKey{}))
	s := p.results[p.n]
	p.n++
	return s.res, s.err
}

func TestLimiterStats(t *testing.T) {
	now := time.Date(2026, 9, 25, 0, 0, 0, 0, time.UTC)
	l, err := NewLimiter("bmkg", 60, 3)
	if err != nil {
		t.Fatal(err)
	}
	if st := l.Stats(now); st.Available != 3 || st.Reserved != 0 || st.Burst != 3 || st.PerMinute != 60 || st.Name != "bmkg" {
		t.Fatalf("awal %+v", st)
	}
	_ = l.reserve(now)
	if ok, _ := l.reserveLow(now, 1); !ok {
		t.Fatal("jalur rendah harus dapat izin")
	}
	if ok, _ := l.reserveLow(now, 1); ok {
		t.Fatal("jalur rendah tidak boleh memakai cadangan terakhir")
	}
	if st := l.Stats(now); st.Available != 1 || st.Reserved != 2 {
		t.Fatalf("setelah dua pesanan %+v (pesanan rendah yang ditolak tidak dihitung)", st)
	}
}

// fakeReporter mencatat hasil polling; err dikembalikan ke setiap Report.
type fakeReporter struct {
	got []ports.PollReport
	err error
}

func (f *fakeReporter) Report(_ context.Context, r ports.PollReport) error {
	f.got = append(f.got, r)
	return f.err
}

func TestReportEveryPoll(t *testing.T) {
	clk := &fakeClock{now: time.Date(2026, 11, 24, 15, 0, 0, 0, time.UTC)}
	rep := &fakeReporter{}
	var buf bytes.Buffer
	r := New(clk, slog.New(slog.NewTextHandler(&buf, nil)), Options{Rand: func() float64 { return 0.5 }, Report: rep})
	ctx, cancel := context.WithCancel(context.Background())
	boom := errors.New("sumber mati")
	p := &scriptPoller{name: "bmkg-autogempa", clock: clk, cancel: cancel, steps: []step{
		{res: poll.Result{Published: 1, Events: 1}},
		{res: poll.Result{NotModified: true}},
		{res: poll.Result{Unchanged: true, Published: 1}}, // dokumen yang ditunda terbit
		{err: boom},
		{err: context.Canceled}, // dimatikan: tidak dilaporkan
	}}
	r.Run(ctx, []Job{{Poller: p, Interval: 30 * time.Second, Subject: "raw.quake.bmkg"}})

	if len(rep.got) != 4 {
		t.Fatalf("dilaporkan %d polling, ingin 4: %+v", len(rep.got), rep.got)
	}
	want := []struct{ ok, published bool }{{true, true}, {true, false}, {true, true}, {false, false}}
	for i, w := range want {
		g := rep.got[i]
		if g.OK != w.ok || (g.Published > 0) != w.published || g.Connector != "bmkg-autogempa" || g.Subject != "raw.quake.bmkg" ||
			g.Interval != 30*time.Second || !g.StartedAt.Equal(p.at[i]) || g.FinishedAt.Before(g.StartedAt) {
			t.Errorf("laporan %d = %+v, ingin ok=%v terbit=%v", i, g, w.ok, w.published)
		}
	}
	if rep.got[0].Published != 1 || rep.got[0].StartedAt.Location() != time.UTC {
		t.Fatalf("laporan pertama %+v", rep.got[0])
	}
	if strings.Contains(buf.String(), "gagal diterbitkan") {
		t.Fatal("tidak ada galat penerbitan yang perlu dicatat")
	}
}

func TestReportFailureOnlyLogged(t *testing.T) {
	clk := &fakeClock{now: time.Date(2026, 11, 24, 15, 0, 0, 0, time.UTC)}
	rep := &fakeReporter{err: errors.New("nats putus")}
	var buf bytes.Buffer
	r := New(clk, slog.New(slog.NewTextHandler(&buf, nil)), Options{Report: rep})
	p := &scriptPoller{name: "usgs-2.5-day", clock: clk, steps: []step{{res: poll.Result{Published: 2}}}}
	if err := r.RunOnce(context.Background(), []Job{{Poller: p, Interval: time.Minute, Subject: "raw.quake.usgs"}}); err != nil {
		t.Fatalf("galat penerbitan status tidak boleh menggagalkan polling: %v", err)
	}
	if st := r.Snapshot()[0]; st.ConsecutiveFailures != 0 || st.Published != 2 {
		t.Fatalf("status %+v", st)
	}
	if !strings.Contains(buf.String(), "hasil polling gagal diterbitkan ke stream STATUS") || !strings.Contains(buf.String(), "nats putus") {
		t.Fatalf("log: %s", buf.String())
	}
}

// backwardPoller menggeser jam mundur selama polling, seperti WSL2 saat
// mengoreksi jam dinding (temuan 16 Des 2026, 16.57 WIB).
type backwardPoller struct{ *scriptPoller }

func (p backwardPoller) Poll(ctx context.Context) (poll.Result, error) {
	res, err := p.scriptPoller.Poll(ctx)
	p.clock.mu.Lock()
	p.clock.now = p.clock.now.Add(-10 * time.Second)
	p.clock.mu.Unlock()
	return res, err
}

func TestReportWhenClockStepsBack(t *testing.T) {
	clk := &fakeClock{now: time.Date(2026, 12, 16, 9, 57, 57, 0, time.UTC)}
	rep := &fakeReporter{}
	r := New(clk, slog.New(slog.DiscardHandler), Options{Report: rep})
	p := backwardPoller{&scriptPoller{name: "bmkg-gempadirasakan", clock: clk, steps: []step{{}}}}
	if err := r.RunOnce(t.Context(), []Job{{Poller: p, Interval: time.Minute, Subject: "raw.quake.bmkg"}}); err != nil {
		t.Fatal(err)
	}
	if len(rep.got) != 1 || rep.got[0].FinishedAt.Before(rep.got[0].StartedAt) {
		t.Fatalf("laporan selesai sebelum dimulai: %+v", rep.got)
	}
}
