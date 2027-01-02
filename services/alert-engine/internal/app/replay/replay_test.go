package replay

import (
	"math"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/ramirezzServer/siaga/services/alert-engine/internal/adapters/geodata"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/geo"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/plan"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/rule"
)

var (
	t0      = time.Date(2022, 11, 21, 6, 21, 10, 0, time.UTC)
	cianjur = geo.Point{Lat: -6.86, Lon: 107.01}
	bandung = geo.Point{Lat: -6.9147, Lon: 107.6098}
)

func options(t *testing.T) Options {
	t.Helper()
	g, err := geodata.Load()
	if err != nil {
		t.Fatal(err)
	}
	return Options{rule.DefaultPolicy(), plan.DefaultOptions(), g}
}

func TestFeltRadiusMatchesGeoProcessor(t *testing.T) {
	b, err := os.ReadFile("../../../../../contracts/testdata/tingkat-gempa.csv")
	if err != nil {
		t.Fatal(err)
	}
	n := 0
	for _, line := range strings.Split(strings.TrimSpace(string(b)), "\n")[2:] {
		f := strings.Split(line, ",")
		var v [3]float64
		for i := range v {
			if v[i], err = strconv.ParseFloat(f[i], 64); err != nil {
				t.Fatal(err)
			}
		}
		if got := FeltRadiusKm(v[0], v[1]); math.Abs(got-v[2]) > 1e-5 {
			t.Errorf("M%g h=%g: %g, geo-processor %g", v[0], v[1], got, v[2])
		}
		n++
	}
	if n < 500 {
		t.Fatalf("hanya %d baris", n)
	}
}

func TestFrequency(t *testing.T) {
	places := []Place{{"32.73", "Bandung", bandung}, {"32.18", "Jauh", geo.Point{Lat: -6.9, Lon: 130}}}
	quakes := []Quake{
		{t0.Add(2 * time.Hour), cianjur, 4, 10},         // Waspada
		{t0, cianjur, 5.6, 10},                          // Siaga
		{t0.Add(5 * time.Minute), cianjur, 4.2, 10},     // susulan, digabung
		{t0.Add(8 * time.Minute), cianjur, 6.1, 10},     // lebih parah: Bahaya
		{t0.Add(3 * time.Hour), cianjur, 2, 10},         // tidak terasa di Bandung
		{t0.Add(4 * time.Hour), cianjur, math.NaN(), 5}, // tidak valid
	}
	got, invalid := Frequency(quakes, places, options(t))
	want := Count{Place: places[0], Waspada: 1, Siaga: 1, Bahaya: 1, Merged: 1}
	if invalid != 1 || got[0] != want || got[1] != (Count{Place: places[1]}) {
		t.Errorf("dapat %+v, tidak valid %d", got, invalid)
	}
}

func TestCompare(t *testing.T) {
	q := Quake{t0, cianjur, 5.6, 10}
	cells := []Felt{
		{q, "a", bandung, 4.5, 9},
		{q, "b", bandung, 1, 5},
		{q, "c", cianjur, 1, 3},
		{q, "d", bandung, 3, 3},
		{q, "e", bandung, 1, 1}, // laporan kurang
		{Quake{t0, cianjur, 3, 10}, "f", bandung, 1, 9},
	}
	by, wrong := Compare(cells, 3, options(t))
	if by[2] != (Accuracy{Level: rule.Siaga, Cells: 4, NotFelt: 2, Weak: 1}) || by[0].Cells != 1 || len(wrong) != 2 || wrong[0].ID != "b" {
		t.Errorf("%+v %+v", by, wrong)
	}
}
