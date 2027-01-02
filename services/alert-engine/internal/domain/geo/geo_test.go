package geo

import (
	"math"
	"testing"
)

func TestDistance(t *testing.T) {
	bandung, jakarta := Point{-6.9147, 107.6098}, Point{-6.1754, 106.8272}
	if d := DistanceKm(bandung, jakarta); math.Abs(d-119.3) > 1 {
		t.Errorf("Bandung–Jakarta %.1f km", d)
	}
	l := Line{{-7, 107}, {-7, 108}}
	for _, c := range []struct {
		p  Point
		km float64
	}{{Point{-7.01, 107.5}, 1.11}, {Point{-7, 107.3}, 0}, {Point{-7, 106.99}, 1.10}, {Point{-7, 108.01}, 1.10}} {
		if d := DistanceToLineKm(c.p, l); math.Abs(d-c.km) > 0.02 {
			t.Errorf("%+v: %.3f km, seharusnya %.2f", c.p, d, c.km)
		}
	}
	if d := DistanceToLineKm(bandung, Line{bandung}); d != 0 {
		t.Errorf("garis satu titik: %g", d)
	}
	if !math.IsInf(DistanceToLineKm(bandung, nil), 1) {
		t.Error("garis kosong harus tak hingga")
	}
}

func TestPolygon(t *testing.T) {
	m := MultiPolygon{{}, {{{0, 0}, {0, 2}, {2, 2}, {2, 0}, {0, 0}}}}
	if !m.Contains(Point{1, 1}) || m.Contains(Point{3, 1}) || m.Contains(Point{1, -1}) {
		t.Error("titik di dalam poligon salah")
	}
	if b, ok := m.Bounds(); !ok || b != (Box{0, 0, 2, 2}) {
		t.Errorf("kotak %+v %v", b, ok)
	}
	if _, ok := (MultiPolygon{}).Bounds(); ok {
		t.Error("poligon kosong tidak punya kotak")
	}
	if (Point{math.NaN(), 1}).Valid() || (Point{1, 181}).Valid() {
		t.Error("koordinat rusak dianggap valid")
	}
}
