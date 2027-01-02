package engine

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/ramirezzServer/siaga/services/alert-engine/internal/adapters/geodata"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/geo"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/plan"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/rule"
)

var (
	now  = time.Date(2027, 1, 2, 3, 0, 0, 0, time.UTC)
	here = geo.Point{Lat: -6.9, Lon: 107.6}
	errX = errors.New("database mati")
)

type fake struct {
	rev     int
	active  bool
	targets []plan.Target
	past    map[uuid.UUID]plan.History
	saved   []plan.Notification
	fail    string
	calls   []string
}

func (f *fake) InTx(ctx context.Context, fn func(context.Context, Tx) error) error {
	return errors.Join(f.step("tx"), fn(ctx, f))
}

func (f *fake) step(name string) error {
	f.calls = append(f.calls, name)
	if f.fail == name {
		return errX
	}
	return nil
}

func (f *fake) Current(context.Context, uuid.UUID) (int, bool, error) {
	return f.rev, f.active, f.step("current")
}

func (f *fake) Targets(context.Context, rule.Kind, geo.Box) ([]plan.Target, error) {
	return f.targets, f.step("targets")
}

func (f *fake) Histories(context.Context, plan.Event, time.Duration, []uuid.UUID) (map[uuid.UUID]plan.History, error) {
	return f.past, f.step("histories")
}

func (f *fake) Save(_ context.Context, _ plan.Event, l []plan.Notification) (int, error) {
	f.saved = append(f.saved, l...)
	return len(l), f.step("save")
}

func quake() plan.Event {
	return plan.Event{
		Event: rule.Event{Kind: rule.Quake, Level: rule.Siaga, Location: here, Magnitude: 5.2, FeltRadiusKm: 150},
		ID:    uuid.UUID{1}, Revision: 2, OccurredAt: now.Add(-time.Minute), ExpiresAt: now.Add(time.Hour),
	}
}

func run(t *testing.T, f *fake, e plan.Event) (Result, error) {
	t.Helper()
	g, err := geodata.Load()
	if err != nil {
		t.Fatal(err)
	}
	return New(f, g, rule.DefaultPolicy(), plan.DefaultOptions(), func() time.Time { return now }, slog.New(slog.NewTextHandler(io.Discard, nil))).
		Process(context.Background(), e)
}

func TestProcess(t *testing.T) {
	acc := uuid.UUID{9}
	at := []plan.Target{{AccountID: acc, Min: rule.Waspada, At: rule.Place{Point: here}}}
	ended, silent := quake(), quake()
	ended.ExpiresAt = now
	silent.FeltRadiusKm, silent.Magnitude = 0, 3
	for name, c := range map[string]struct {
		f     fake
		e     plan.Event
		want  Result
		calls int
	}{
		"kirim":           {fake{rev: 2, active: true, targets: at}, quake(), Result{Targets: 1, Saved: 1, Pushed: 1}, 5},
		"susulan":         {fake{rev: 2, active: true, targets: at, past: map[uuid.UUID]plan.History{acc: {Nearby: rule.Bahaya}}}, quake(), Result{Targets: 1, Saved: 1}, 5},
		"sudah dikirim":   {fake{rev: 2, active: true, targets: at, past: map[uuid.UUID]plan.History{acc: {Same: rule.Siaga}}}, quake(), Result{Targets: 1}, 4},
		"tanpa lokasi":    {fake{rev: 2, active: true}, quake(), Result{}, 3},
		"revisi lama":     {fake{rev: 3, active: true, targets: at}, quake(), Result{Skipped: "ada revisi yang lebih baru"}, 2},
		"ditarik":         {fake{rev: 2, targets: at}, quake(), Result{Skipped: "tidak aktif lagi"}, 2},
		"berakhir":        {fake{}, ended, Result{Skipped: "sudah berakhir"}, 0},
		"tidak dirasakan": {fake{}, silent, Result{Skipped: "tidak menjangkau siapa pun"}, 0},
	} {
		t.Run(name, func(t *testing.T) {
			got, err := run(t, &c.f, c.e)
			if err != nil || got != c.want {
				t.Errorf("dapat %+v (%v), seharusnya %+v", got, err, c.want)
			}
			if len(c.f.calls) != c.calls {
				t.Errorf("langkah %v", c.f.calls)
			}
		})
	}
	for _, step := range []string{"tx", "current", "targets", "histories", "save"} {
		if _, err := run(t, &fake{rev: 2, active: true, targets: at, fail: step}, quake()); !errors.Is(err, errX) {
			t.Errorf("galat di %s hilang: %v", step, err)
		}
	}
}
