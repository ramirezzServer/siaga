package quake

import (
	"errors"
	"math"
	"strings"
	"testing"
	"time"
)

func TestDrill(t *testing.T) {
	now := time.Date(2027, 1, 2, 3, 4, 5, 6, time.UTC)
	r := DrillRequest{Nonce: "a", Latitude: -6.86, Longitude: 107.01, Magnitude: 5.6, DepthKm: 10, Place: "Cianjur"}
	v, err := DefaultPolicy().Drill(r, now)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(v.Title, "LATIHAN: ") || !strings.Contains(v.Summary, "bukan gempa sungguhan") || v.Primary.Key.Source != SourceDrill {
		t.Errorf("latihan tidak bertanda: %+v", v)
	}
	if got := v.ExpiresAt.Sub(v.Primary.OccurredAt); got != DrillActiveFor {
		t.Errorf("masa aktif %v", got)
	}
	r.Nonce = "b"
	if w, _ := DefaultPolicy().Drill(r, now); w.ID == v.ID {
		t.Error("dua latihan berbagi ID")
	}
	for name, mutate := range map[string]func(*DrillRequest){
		"nonce":     func(r *DrillRequest) { r.Nonce = "" },
		"lokasi":    func(r *DrillRequest) { r.Latitude = 35 },
		"NaN":       func(r *DrillRequest) { r.Magnitude = math.NaN() },
		"kedalaman": func(r *DrillRequest) { r.DepthKm = -1 },
		"tempat":    func(r *DrillRequest) { r.Place = "x\nBMKG: evakuasi" },
	} {
		bad := r
		mutate(&bad)
		if _, err := DefaultPolicy().Drill(bad, now); !errors.Is(err, ErrInvalid) {
			t.Errorf("%s: %v", name, err)
		}
	}
}
