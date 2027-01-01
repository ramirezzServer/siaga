package area

import (
	"errors"
	"math"
	"testing"
)

const bandung = `{"type":"Polygon","coordinates":[[[107.5,-7.0],[107.7,-7.0],[107.7,-6.8],[107.5,-6.8],[107.5,-7.0]],[[107.58,-6.92],[107.62,-6.92],[107.62,-6.88],[107.58,-6.88],[107.58,-6.92]]]}`

func mustNew(t *testing.T, c Point, r float64, g string) Footprint {
	t.Helper()
	f, err := New(c, r, g)
	if err != nil {
		t.Fatal(err)
	}
	return f
}

func TestNearCircle(t *testing.T) {
	quake := mustNew(t, Point{-7.5, 107.5}, 50, "")
	if !quake.Near(Point{-7.0, 107.5}, 6) { // 55,6 km <= 50 + 6
		t.Error("sel di tepi radius dirasakan harus cocok")
	}
	if quake.Near(Point{-7.0, 107.5}, 5) {
		t.Error("sel di luar radius dirasakan tidak boleh cocok")
	}
	if p := mustNew(t, Point{-7, 107}, -3, ""); p.RadiusKm != 0 {
		t.Error("radius negatif harus menjadi nol")
	}
}

func TestNearPolygon(t *testing.T) {
	// Titik kejadian sengaja jauh: bila ada poligon, poligonnya yang dipakai.
	f := mustNew(t, Point{0, 100}, 9999, bandung)
	for name, c := range map[string]struct {
		at   Point
		r    float64
		want bool
	}{
		"di dalam":                    {Point{-6.95, 107.55}, 0.1, true},
		"di dalam lubang":             {Point{-6.90, 107.60}, 0.1, false},
		"lubang, lingkaran sampai":    {Point{-6.90, 107.60}, 4.2, true},
		"luar, lingkaran sampai tepi": {Point{-6.77, 107.60}, 4.2, true},
		"luar, tidak sampai":          {Point{-6.70, 107.60}, 4.2, false},
		"jauh, lingkaran besar":       {Point{-2, 107.6}, 600, true},
		"jauh":                        {Point{-2, 107.6}, 200, false},
	} {
		if got := f.Near(c.at, c.r); got != c.want {
			t.Errorf("%s: %v, ingin %v", name, got, c.want)
		}
	}
	multi := mustNew(t, Point{}, 0, `{"type":"MultiPolygon","coordinates":[[[[106,-7],[106.1,-7],[106.1,-6.9]]],[[[108,-7],[108.1,-7],[108.1,-6.9]]]]}`)
	if !multi.Near(Point{-6.98, 108.08}, 1) || multi.Near(Point{-6.98, 107}, 5) {
		t.Error("MultiPolygon: poligon kedua harus cocok, celahnya tidak")
	}
}

func TestNewRejects(t *testing.T) {
	for name, g := range map[string]string{
		"bukan JSON": "{", "jenis lain": `{"type":"Point","coordinates":[1,2]}`,
		"koordinat rusak": `{"type":"Polygon","coordinates":[1]}`, "multi rusak": `{"type":"MultiPolygon","coordinates":{}}`,
		"cincin pendek": `{"type":"Polygon","coordinates":[[[1,2],[3,4]]]}`, "titik pendek": `{"type":"Polygon","coordinates":[[[1],[3,4],[5,6]]]}`,
	} {
		if _, err := New(Point{}, 0, g); !errors.Is(err, ErrGeometry) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

// Properti: memperbesar lingkaran tidak pernah menghilangkan kecocokan, dan
// titik di dalam jejak selalu cocok berapa pun radiusnya.
func FuzzNearMonotone(f *testing.F) {
	f.Add(-6.95, 107.55, 1.0, 3.0)
	f.Add(-6.0, 106.0, 80.0, 1.0)
	fp, err := New(Point{}, 0, bandung)
	if err != nil {
		f.Fatal(err)
	}
	f.Fuzz(func(t *testing.T, lat, lon, r, more float64) {
		if math.IsNaN(lat+lon+r+more) || math.Abs(lat) > 80 || math.Abs(lon) > 180 || r < 0 || r > 1500 || more < 0 || more > 1500 {
			return
		}
		c := Point{lat, lon}
		if fp.Near(c, r) && !fp.Near(c, r+more) {
			t.Fatalf("cocok pada %v km tetapi tidak pada %v km", r, r+more)
		}
	})
}

func TestEqual(t *testing.T) {
	a, b := mustNew(t, Point{1, 2}, 3, bandung), mustNew(t, Point{1, 2}, 3, bandung)
	c, d := mustNew(t, Point{1, 2}, 3, ""), mustNew(t, Point{1, 2}, 4, bandung)
	if !a.Equal(&b) || a.Equal(&c) || a.Equal(&d) {
		t.Fatal("Equal salah")
	}
}
