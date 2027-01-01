// Package area berisi jejak (footprint) kejadian bahaya di permukaan dan
// pencocokannya dengan sel langganan klien. Fungsi murni, tanpa I/O.
package area

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"slices"
)

// ErrGeometry menandai GeoJSON yang tidak bisa dibaca.
var ErrGeometry = errors.New("geometri area tidak valid")

const kmPerDegree = 111.195

// Point adalah titik WGS84 dalam derajat.
type Point struct{ Lat, Lon float64 }

// Ring adalah cincin luar atau lubang poligon; titik terakhir boleh sama
// dengan yang pertama.
type Ring []Point

// Footprint adalah tempat satu kejadian: lingkaran di sekitar titik, atau
// poligon bila sumber memberinya.
type Footprint struct {
	Center   Point
	RadiusKm float64
	Polygons [][]Ring // tiap poligon: cincin luar lalu lubang
	box      box
}

type box struct{ minLat, minLon, maxLat, maxLon float64 }

// New membentuk jejak. geoJSON boleh kosong; bila terisi harus Polygon atau
// MultiPolygon.
func New(center Point, radiusKm float64, geoJSON string) (Footprint, error) {
	f := Footprint{Center: center, RadiusKm: max(0, radiusKm)}
	if geoJSON == "" {
		return f, nil
	}
	var g struct {
		Type        string          `json:"type"`
		Coordinates json.RawMessage `json:"coordinates"`
	}
	if err := json.Unmarshal([]byte(geoJSON), &g); err != nil {
		return Footprint{}, fmt.Errorf("%w: %w", ErrGeometry, err)
	}
	var polys [][][][]float64
	switch g.Type {
	case "MultiPolygon":
		if err := json.Unmarshal(g.Coordinates, &polys); err != nil {
			return Footprint{}, fmt.Errorf("%w: %w", ErrGeometry, err)
		}
	case "Polygon":
		var one [][][]float64
		if err := json.Unmarshal(g.Coordinates, &one); err != nil {
			return Footprint{}, fmt.Errorf("%w: %w", ErrGeometry, err)
		}
		polys = append(polys, one)
	default:
		return Footprint{}, fmt.Errorf("%w: jenis %q", ErrGeometry, g.Type)
	}
	f.box = box{math.Inf(1), math.Inf(1), math.Inf(-1), math.Inf(-1)}
	for _, p := range polys {
		rings := make([]Ring, 0, len(p))
		for _, r := range p {
			if len(r) < 3 {
				return Footprint{}, fmt.Errorf("%w: cincin berisi %d titik", ErrGeometry, len(r))
			}
			ring := make(Ring, len(r))
			for i, c := range r {
				if len(c) < 2 {
					return Footprint{}, fmt.Errorf("%w: koordinat tidak lengkap", ErrGeometry)
				}
				ring[i] = Point{Lat: c[1], Lon: c[0]}
				f.box = box{min(f.box.minLat, c[1]), min(f.box.minLon, c[0]), max(f.box.maxLat, c[1]), max(f.box.maxLon, c[0])}
			}
			rings = append(rings, ring)
		}
		if len(rings) > 0 {
			f.Polygons = append(f.Polygons, rings)
		}
	}
	return f, nil
}

// Near melaporkan apakah jejak menyentuh lingkaran berpusat di c dengan radius
// r km. Lingkaran itu memuat seluruh sel langganan, jadi hasilnya bisa sedikit
// berlebih di tepi tetapi tidak pernah melewatkan kejadian di dalam sel.
func (f Footprint) Near(c Point, r float64) bool {
	if len(f.Polygons) == 0 {
		return DistanceKm(f.Center, c) <= f.RadiusKm+r
	}
	// Derajat bujur menyempit ke arah kutub; dipakai kosinus terkecil di
	// jangkauan lingkaran supaya kotak saringan tidak terlalu kecil.
	dLat := r / kmPerDegree
	dLon := dLat / math.Max(0.01, math.Cos(math.Min(89, math.Abs(c.Lat)+dLat)*math.Pi/180))
	if c.Lat < f.box.minLat-dLat || c.Lat > f.box.maxLat+dLat || c.Lon < f.box.minLon-dLon || c.Lon > f.box.maxLon+dLon {
		return false
	}
	for _, p := range f.Polygons {
		if near(p, c, r) {
			return true
		}
	}
	return false
}

// Equal melaporkan apakah dua jejak sama persis.
func (f *Footprint) Equal(g *Footprint) bool {
	return f.Center == g.Center && f.RadiusKm == g.RadiusKm && slices.EqualFunc(f.Polygons, g.Polygons, func(a, b []Ring) bool {
		return slices.EqualFunc(a, b, func(x, y Ring) bool { return slices.Equal(x, y) })
	})
}

// near menguji satu poligon di bidang datar lokal berpusat di c (km).
func near(rings []Ring, c Point, r float64) bool {
	inside := false
	scale := kmPerDegree * math.Cos(c.Lat*math.Pi/180)
	for _, ring := range rings {
		prev := ring[len(ring)-1]
		ax, ay := (prev.Lon-c.Lon)*scale, (prev.Lat-c.Lat)*kmPerDegree
		for _, p := range ring {
			bx, by := (p.Lon-c.Lon)*scale, (p.Lat-c.Lat)*kmPerDegree
			if segmentDistance(ax, ay, bx, by) <= r {
				return true
			}
			if (ay > 0) != (by > 0) && ax+(0-ay)*(bx-ax)/(by-ay) > 0 {
				inside = !inside // aturan genap-ganjil, lubang ikut terhitung
			}
			ax, ay = bx, by
		}
	}
	return inside
}

// segmentDistance adalah jarak titik asal ke ruas (ax,ay)-(bx,by).
func segmentDistance(ax, ay, bx, by float64) float64 {
	dx, dy := bx-ax, by-ay
	t := 0.0
	if l := dx*dx + dy*dy; l > 0 {
		t = max(0, min(1, -(ax*dx+ay*dy)/l))
	}
	return math.Hypot(ax+t*dx, ay+t*dy)
}

// DistanceKm adalah jarak lingkaran besar (haversine).
func DistanceKm(a, b Point) float64 {
	const rad = math.Pi / 180
	sLat, sLon := math.Sin((b.Lat-a.Lat)*rad/2), math.Sin((b.Lon-a.Lon)*rad/2)
	h := sLat*sLat + math.Cos(a.Lat*rad)*math.Cos(b.Lat*rad)*sLon*sLon
	return 2 * 6371.0088 * math.Asin(math.Min(1, math.Sqrt(h)))
}
