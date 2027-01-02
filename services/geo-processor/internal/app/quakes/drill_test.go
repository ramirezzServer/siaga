package quakes

import (
	"context"
	"errors"
	"testing"

	"github.com/ramirezzServer/siaga/services/geo-processor/internal/domain/quake"
)

func TestDrillPublishesOnceAndStaysApart(t *testing.T) {
	store := newMemStore()
	s := newService(t, store, fakeEncoder{})
	r := quake.DrillRequest{Nonce: "a", Latitude: -6.86, Longitude: 107.01, Magnitude: 5.6, DepthKm: 10}
	for range 2 {
		if _, err := s.Drill(context.Background(), r); err != nil {
			t.Fatal(err)
		}
	}
	if got := subjects(store); len(got) != 1 {
		t.Fatalf("latihan yang sama terbit %d kali: %v", len(got), got)
	}
	// Gempa nyata di tempat dan waktu yang sama tetap menjadi kejadian sendiri.
	if res := mustProcess(t, s, bmkg("1", 0, -6.86, 107.01, 5.6, 0)); res.Created != 1 {
		t.Errorf("gempa nyata digabung ke latihan: %+v %v", res, subjects(store))
	}
	r.Magnitude = 0
	if _, err := s.Drill(context.Background(), r); !errors.Is(err, quake.ErrInvalid) {
		t.Errorf("latihan tidak valid: %v", err)
	}
}
