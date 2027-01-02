package plan

import (
	"math/rand/v2"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/geo"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/rule"
)

var (
	now     = time.Date(2027, 1, 2, 3, 0, 0, 0, time.UTC)
	bandung = geo.Point{Lat: -6.9147, Lon: 107.6098}
	a, b    = uuid.UUID{15: 1}, uuid.UUID{15: 2}
)

type noGeo struct{}

func (noGeo) Reaches(string) []geo.Line              { return nil }
func (noGeo) InCatchment(string, geo.Point) bool     { return false }
func (noGeo) CatchmentBounds(string) (geo.Box, bool) { return geo.Box{}, false }
func (noGeo) Coastal(string) bool                    { return false }

func event(m float64) Event {
	return Event{
		Event: rule.Event{Kind: rule.Quake, Level: rule.Siaga, Location: bandung, Magnitude: m, FeltRadiusKm: 150},
		ID:    uuid.UUID{1}, Revision: 1, OccurredAt: now.Add(-time.Minute), ExpiresAt: now.Add(6 * time.Hour),
	}
}

func target(acc uuid.UUID, slot int, km float64) Target {
	return Target{
		AccountID: acc, PlaceID: uuid.UUID{0: acc[15], 15: byte(slot & 0xff)}, PlaceName: "Rumah", Slot: slot, Min: rule.Waspada,
		At: rule.Place{Point: geo.Point{Lat: bandung.Lat + km/111.195, Lon: bandung.Lon}},
	}
}

func TestSelect(t *testing.T) {
	strict := target(b, 1, 120)
	strict.Min = rule.Bahaya
	e := event(5.2)
	targets := []Target{target(a, 1, 120), target(a, 2, 60), target(a, 3, 400), strict}
	got := Select(e, rule.DefaultPolicy(), noGeo{}, targets)
	if len(got) != 1 || got[0].Slot != 2 || got[0].Level != rule.Siaga {
		t.Fatalf("satu notifikasi untuk lokasi terdekat, dapat %+v", got)
	}
	// Ambang Bahaya tidak pernah menahan Bahaya.
	strict.At.Point = bandung
	if got = Select(event(6.5), rule.DefaultPolicy(), noGeo{}, []Target{strict}); len(got) != 1 || got[0].Level != rule.Bahaya {
		t.Fatalf("Bahaya tertahan ambang: %+v", got)
	}
	e.Drill = true
	if got = Select(e, rule.DefaultPolicy(), noGeo{}, targets); len(got) != 0 {
		t.Fatalf("latihan sampai ke yang tidak ikut: %+v", got)
	}
	targets[0].Drill = true
	if got = Select(e, rule.DefaultPolicy(), noGeo{}, targets); len(got) != 1 || got[0].Slot != 1 {
		t.Fatalf("latihan untuk peserta: %+v", got)
	}
}

// Urutan lokasi dari database tidak boleh mengubah pilihan.
func TestSelectOrderIndependent(t *testing.T) {
	r := rand.New(rand.NewPCG(1, 2))
	targets := []Target{target(a, 1, 60), target(a, 2, 60), target(a, 3, 10), target(b, 1, 30), target(b, 2, 30)}
	want := Select(event(5.2), rule.DefaultPolicy(), noGeo{}, targets)
	for range 50 {
		r.Shuffle(len(targets), func(i, j int) { targets[i], targets[j] = targets[j], targets[i] })
		got := Select(event(5.2), rule.DefaultPolicy(), noGeo{}, targets)
		if len(got) != 2 || got[0].PlaceID != want[0].PlaceID || got[1].PlaceID != want[1].PlaceID {
			t.Fatalf("berbeda: %+v", got)
		}
	}
}

func TestDecide(t *testing.T) {
	o := DefaultOptions()
	n := Notification{Level: rule.Siaga}
	quake, flood := event(5.2), event(5.2)
	flood.Kind = rule.Flood
	old := event(5.2)
	old.OccurredAt = now.Add(-31 * time.Minute)
	oldFlood := old
	oldFlood.Kind = rule.Flood
	ended := event(5.2)
	ended.ExpiresAt = now
	for name, c := range map[string]struct {
		e      Event
		h      History
		want   Reason
		ok     bool
		within time.Duration
	}{
		"baru":                           {quake, History{}, New, true, 29 * time.Minute},
		"sudah diberitahukan":            {quake, History{Same: rule.Siaga}, "", false, 0},
		"turun tingkat":                  {quake, History{Same: rule.Bahaya}, "", false, 0},
		"naik tingkat":                   {quake, History{Same: rule.Waspada}, Escalated, true, 29 * time.Minute},
		"susulan":                        {quake, History{Nearby: rule.Siaga}, Aftershock, true, 29 * time.Minute},
		"susulan lebih parah":            {quake, History{Nearby: rule.Waspada}, New, true, 29 * time.Minute},
		"laporan ganda yang naik":        {quake, History{Same: rule.Waspada, Nearby: rule.Siaga}, Aftershock, true, 29 * time.Minute},
		"gempa basi":                     {old, History{}, Stale, true, -time.Minute},
		"banjir lama yang masih berlaku": {oldFlood, History{}, New, true, 6 * time.Hour},
		"banjir":                         {flood, History{}, New, true, 6 * time.Hour},
		"sudah berakhir":                 {ended, History{}, "", false, 0},
	} {
		t.Run(name, func(t *testing.T) {
			got, ok := o.Decide(c.e, n, c.h, now)
			if ok != c.ok || got.Reason != c.want {
				t.Fatalf("dapat %q %v", got.Reason, ok)
			}
			if ok && !got.DeliverUntil.Equal(now.Add(c.within)) {
				t.Errorf("tenggat %v", got.DeliverUntil.Sub(now))
			}
			if got.Push() != (got.Reason == New || got.Reason == Escalated) {
				t.Error("push tidak sesuai alasan")
			}
		})
	}
}

func TestBounds(t *testing.T) {
	if _, ok := Bounds(event(5), rule.DefaultPolicy(), noGeo{}); !ok {
		t.Error("gempa dirasakan harus punya kotak pencarian")
	}
	e := event(3)
	e.FeltRadiusKm = 0
	if _, ok := Bounds(e, rule.DefaultPolicy(), noGeo{}); ok {
		t.Error("gempa yang tidak dirasakan tidak perlu mencari lokasi")
	}
}
