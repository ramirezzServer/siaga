package rule

import (
	"bufio"
	"errors"
	"fmt"
	"math"
	"os"
	"strings"
	"testing"

	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/geo"
)

var bandung = geo.Point{Lat: -6.9147, Lon: 107.6098}

type fakeGeo struct {
	reaches map[string][]geo.Line
	basin   geo.Box
	coast   string
}

func (f fakeGeo) Reaches(s string) []geo.Line { return f.reaches[s] }
func (f fakeGeo) Coastal(r string) bool       { return r != "" && r == f.coast }
func (f fakeGeo) InCatchment(s string, p geo.Point) bool {
	return s == "catchment:uji" && p.Lat >= f.basin.South && p.Lat <= f.basin.North && p.Lon >= f.basin.West && p.Lon <= f.basin.East
}
func (f fakeGeo) CatchmentBounds(s string) (geo.Box, bool) { return f.basin, s == "catchment:uji" }

// north adalah titik km kilometer di utara p.
func north(p geo.Point, km float64) geo.Point { return geo.Point{Lat: p.Lat + km/111.195, Lon: p.Lon} }

func quake(m, felt float64) Event {
	return Event{Kind: Quake, Level: Siaga, Location: bandung, Magnitude: m, FeltRadiusKm: felt}
}

// Tabel yang sama diuji geo-processor, jadi kedua layanan tidak bisa berbeda.
func TestQuakeMatchesGeoProcessor(t *testing.T) {
	f, err := os.Open("../../../../../contracts/testdata/tingkat-gempa.csv")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = f.Close() }()
	p, n := DefaultPolicy(), 0
	for sc := bufio.NewScanner(f); sc.Scan(); {
		line := sc.Text()
		if strings.HasPrefix(line, "#") || strings.HasPrefix(line, "magnitudo") {
			continue
		}
		var m, h, r, d float64
		var want Level
		if _, err := fmt.Sscanf(strings.ReplaceAll(line, ",", " "), "%g %g %g %g %d", &m, &h, &r, &d, &want); err != nil {
			t.Fatalf("%s: %v", line, err)
		}
		if got := p.quakeLevel(quake(m, r), d, false); got != want {
			t.Errorf("M%g h=%g r=%.1f d=%.1f: %d, geo-processor %d", m, h, r, d, got, want)
		}
		n++
	}
	if n < 500 {
		t.Fatalf("hanya %d baris terbaca", n)
	}
}

func TestEvaluate(t *testing.T) {
	river := geo.Line{north(bandung, 0), {Lat: bandung.Lat, Lon: bandung.Lon + 0.1}}
	g := fakeGeo{
		reaches: map[string][]geo.Line{"river:uji": {river}},
		basin:   geo.Box{South: -7, West: 107.5, North: -6.8, East: 107.7}, coast: "32.02.01.1001",
	}
	square := geo.MultiPolygon{{
		{{Lat: -7, Lon: 107}, {Lat: -7, Lon: 108}, {Lat: -6, Lon: 108}, {Lat: -6, Lon: 107}},
		{{Lat: -6.5, Lon: 107.5}, {Lat: -6.5, Lon: 107.6}, {Lat: -6.4, Lon: 107.6}, {Lat: -6.4, Lon: 107.5}},
	}}
	tsunami := quake(5.5, 200)
	tsunami.Tsunami = true
	for name, c := range map[string]struct {
		e    Event
		at   Place
		want Level
		km   float64
	}{
		"gempa jauh hanya info":            {quake(4, 70), Place{Point: north(bandung, 80)}, Info, 80},
		"tsunami di pesisir":               {tsunami, Place{north(bandung, 150), "32.02.01.1001"}, Bahaya, 150},
		"tsunami di pedalaman":             {tsunami, Place{north(bandung, 150), "32.73.01.1001"}, Siaga, 150},
		"tsunami di pesisir yang jauh":     {tsunami, Place{north(bandung, 300), "32.02.01.1001"}, Info, 300},
		"cuaca di dalam area":              {Event{Kind: Weather, Level: Bahaya, Area: square}, Place{Point: bandung}, Bahaya, 0},
		"cuaca di lubang area":             {Event{Kind: Weather, Level: Bahaya, Area: square}, Place{Point: geo.Point{Lat: -6.45, Lon: 107.55}}, None, 0},
		"cuaca di luar area":               {Event{Kind: Weather, Level: Bahaya, Area: square}, Place{Point: geo.Point{Lat: -5.9, Lon: 107.5}}, None, 0},
		"banjir dekat alur":                {Event{Kind: Flood, Level: Bahaya, Site: "river:uji"}, Place{Point: geo.Point{Lat: bandung.Lat + 1.9/111.195, Lon: bandung.Lon + 0.05}}, Bahaya, 1.9},
		"banjir jauh dari alur":            {Event{Kind: Flood, Level: Bahaya, Site: "river:uji"}, Place{Point: north(bandung, 2.1)}, None, 0},
		"banjir di titik tidak dikenal":    {Event{Kind: Flood, Level: Bahaya, Site: "river:lain"}, Place{Point: bandung}, None, 0},
		"indeks hujan paling tinggi siaga": {Event{Kind: Flood, Level: Bahaya, Site: "catchment:uji"}, Place{Point: bandung}, Siaga, 0},
		"indeks hujan di luar sub-DAS":     {Event{Kind: Flood, Level: Siaga, Site: "catchment:uji"}, Place{Point: north(bandung, 40)}, None, 0},
		"titik api memakai deteksi terdekat": {
			Event{Kind: Fire, Level: Siaga, Location: north(bandung, 30), Detections: []geo.Point{north(bandung, 30), north(bandung, 9)}},
			Place{Point: bandung},
			Siaga, 9,
		},
		"titik api di luar 10 km": {Event{Kind: Fire, Level: Siaga, Detections: []geo.Point{north(bandung, 10.1)}}, Place{Point: bandung}, None, 0},
	} {
		t.Run(name, func(t *testing.T) {
			got := DefaultPolicy().Evaluate(c.e, g, c.at)
			if got.Level != c.want || math.Abs(got.DistanceKm-c.km) > 0.02 {
				t.Errorf("dapat %+v, seharusnya tingkat %d jarak %g", got, c.want, c.km)
			}
		})
	}
}

func TestValidate(t *testing.T) {
	ok := []Event{
		quake(5, 100),
		{Kind: Weather, Level: Waspada, Location: bandung, Area: geo.MultiPolygon{{{bandung, bandung, bandung}}}},
		{Kind: Flood, Level: Info, Location: bandung, Site: "river:uji"},
		{Kind: Fire, Level: Info, Location: bandung, Detections: []geo.Point{bandung}},
	}
	for _, e := range ok {
		if err := e.Validate(); err != nil {
			t.Errorf("%s: %v", e.Kind, err)
		}
	}
	nan := math.NaN()
	bad := map[string]func(*Event){
		"magnitudo NaN":      func(e *Event) { e.Magnitude = nan },
		"magnitudo 11":       func(e *Event) { e.Magnitude = 11 },
		"radius NaN":         func(e *Event) { e.FeltRadiusKm = nan },
		"radius tak hingga":  func(e *Event) { e.FeltRadiusKm = math.Inf(1) },
		"lokasi NaN":         func(e *Event) { e.Location.Lat = nan },
		"tingkat nol":        func(e *Event) { e.Level = None },
		"tingkat 5":          func(e *Event) { e.Level = 5 },
		"cuaca tanpa area":   func(e *Event) { e.Kind = Weather },
		"banjir tanpa titik": func(e *Event) { e.Kind = Flood },
		"api tanpa deteksi":  func(e *Event) { e.Kind = Fire },
		"jenis asing":        func(e *Event) { e.Kind = "aq" },
	}
	for name, mutate := range bad {
		e := quake(5, 100)
		mutate(&e)
		if err := e.Validate(); !errors.Is(err, ErrInvalid) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

// Kotak pencarian tidak boleh melewatkan lokasi yang bertingkat Waspada ke
// atas: yang terlewat di sini tidak pernah mendapat peringatan.
func FuzzReachCoversLevels(f *testing.F) {
	f.Add(uint8(0), 6.5, 180.0, 0.5, 0.5)
	f.Add(uint8(1), 4.5, 20.0, 0.1, 0.9)
	f.Add(uint8(2), 5.0, 0.0, 0.99, 0.01)
	f.Add(uint8(3), 8.9, 900.0, 0.0, 1.0)
	f.Fuzz(func(t *testing.T, kind uint8, mag, felt, u, v float64) {
		if !(u >= 0 && u <= 1 && v >= 0 && v <= 1) {
			t.Skip()
		}
		at := geo.Point{Lat: -7.9 + u*2.2, Lon: 106.3 + v*2.6}
		g := fakeGeo{reaches: map[string][]geo.Line{"river:uji": {{bandung, north(bandung, 8)}}}, basin: geo.Box{South: -7, West: 107.5, North: -6.8, East: 107.7}}
		e := Event{Level: Bahaya, Location: bandung, Magnitude: mag, FeltRadiusKm: felt}
		switch kind % 5 {
		case 0:
			e.Kind = Quake
		case 1:
			e.Kind, e.Detections = Fire, []geo.Point{bandung, north(bandung, 5)}
		case 2:
			e.Kind, e.Site = Flood, "river:uji"
		case 3:
			e.Kind, e.Site = Flood, "catchment:uji"
		case 4:
			e.Kind, e.Area = Weather, geo.MultiPolygon{{{bandung, north(bandung, 20), {Lat: -6.9, Lon: 108}}}}
		}
		p := DefaultPolicy()
		if e.Validate() != nil || e.FeltRadiusKm > p.MaxKm {
			t.Skip()
		}
		if p.Evaluate(e, g, Place{Point: at}).Level < Waspada {
			return
		}
		b, ok := p.Reach(e, g)
		if !ok || at.Lat < b.South || at.Lat > b.North || at.Lon < b.West || at.Lon > b.East {
			t.Errorf("%s: %+v bertingkat tetapi di luar kotak %+v (%v)", e.Kind, at, b, ok)
		}
	})
}

// Mendekat ke episenter atau magnitudo naik tidak pernah menurunkan tingkat.
func FuzzQuakeMonotone(f *testing.F) {
	f.Add(5.0, 100.0, 60.0, 0.5, 10.0)
	f.Fuzz(func(t *testing.T, m, r, d, dm, dd float64) {
		if !(m >= 0 && m <= 9 && r >= 0 && r <= 2000 && d >= 0 && d <= 2000 && dm >= 0 && dm <= 1 && dd >= 0 && dd <= d) {
			t.Skip()
		}
		p := DefaultPolicy()
		base := p.quakeLevel(quake(m, r), d, false)
		if got := p.quakeLevel(quake(m+dm, r), d-dd, false); got < base {
			t.Errorf("M%g→%g, %g→%g km: tingkat turun %d→%d", m, m+dm, d, d-dd, base, got)
		}
	})
}
