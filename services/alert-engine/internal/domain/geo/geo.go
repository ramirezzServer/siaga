// Package geo adalah geometri yang dibutuhkan pencocokan lokasi: jarak titik,
// jarak ke alur sungai, dan titik di dalam poligon. Fungsi murni.
package geo

import "math"

const (
	earthRadiusKm = 6371.0088
	degreeKm      = math.Pi / 180 * earthRadiusKm
)

// Point adalah koordinat WGS84 dalam derajat.
type Point struct{ Lat, Lon float64 }

// Valid melaporkan apakah koordinatnya terhingga dan di dalam rentang WGS84.
func (p Point) Valid() bool {
	return p.Lat >= -90 && p.Lat <= 90 && p.Lon >= -180 && p.Lon <= 180
}

// DistanceKm adalah jarak permukaan bumi (haversine).
func DistanceKm(a, b Point) float64 {
	rad := math.Pi / 180
	dLat, dLon := (b.Lat-a.Lat)*rad/2, (b.Lon-a.Lon)*rad/2
	h := math.Sin(dLat)*math.Sin(dLat) + math.Cos(a.Lat*rad)*math.Cos(b.Lat*rad)*math.Sin(dLon)*math.Sin(dLon)
	return 2 * earthRadiusKm * math.Asin(math.Sqrt(min(1, h)))
}

// Line adalah garis terbuka berurutan (alur sungai).
type Line []Point

// DistanceToLineKm adalah jarak terdekat p ke garis; +Inf bila garis kosong.
// Dihitung di bidang datar sekitar p, cukup untuk jarak puluhan kilometer.
func DistanceToLineKm(p Point, l Line) float64 {
	best := math.Inf(1)
	for i := range l {
		b := l[min(i+1, len(l)-1)]
		best = min(best, segmentKm(p, l[i], b))
	}
	return best
}

func segmentKm(p, a, b Point) float64 {
	sx := degreeKm * math.Cos(p.Lat*math.Pi/180)
	ax, ay := (a.Lon-p.Lon)*sx, (a.Lat-p.Lat)*degreeKm
	dx, dy := (b.Lon-a.Lon)*sx, (b.Lat-a.Lat)*degreeKm
	t := 0.0
	if d := dx*dx + dy*dy; d > 0 {
		t = min(1, max(0, -(ax*dx+ay*dy)/d))
	}
	return math.Hypot(ax+t*dx, ay+t*dy)
}

// Polygon adalah cincin luar diikuti lubang-lubangnya.
type Polygon []Line

// MultiPolygon adalah kumpulan poligon (area peringatan CAP).
type MultiPolygon []Polygon

// Contains melaporkan apakah p di dalam salah satu poligon, di luar lubangnya.
func (m MultiPolygon) Contains(p Point) bool {
	for _, poly := range m {
		if len(poly) == 0 || !inRing(p, poly[0]) {
			continue
		}
		hole := false
		for _, h := range poly[1:] {
			hole = hole || inRing(p, h)
		}
		if !hole {
			return true
		}
	}
	return false
}

// inRing memakai aturan ganjil-genap; cincin boleh tertutup atau tidak.
func inRing(p Point, r Line) bool {
	in := false
	for i, j := 0, len(r)-1; i < len(r); j, i = i, i+1 {
		a, b := r[i], r[j]
		if (a.Lat > p.Lat) != (b.Lat > p.Lat) && p.Lon < (b.Lon-a.Lon)*(p.Lat-a.Lat)/(b.Lat-a.Lat)+a.Lon {
			in = !in
		}
	}
	return in
}

// Box adalah kotak lintang-bujur.
type Box struct{ South, West, North, East float64 }

// Around adalah kotak yang pasti memuat lingkaran berjari-jari km di sekitar p.
func Around(p Point, km float64) Box {
	dLat := km/degreeKm*1.001 + 1e-6
	c := math.Cos(min(89, math.Abs(p.Lat)+dLat) * math.Pi / 180)
	dLon := dLat / c
	return Box{p.Lat - dLat, p.Lon - dLon, p.Lat + dLat, p.Lon + dLon}
}

// Union memperluas kotak supaya memuat o.
func (b Box) Union(o Box) Box {
	return Box{min(b.South, o.South), min(b.West, o.West), max(b.North, o.North), max(b.East, o.East)}
}

// Bounds adalah kotak pembatas poligon; ok=false bila kosong.
func (m MultiPolygon) Bounds() (b Box, ok bool) {
	for _, poly := range m {
		for _, r := range poly {
			for _, p := range r {
				q := Box{p.Lat, p.Lon, p.Lat, p.Lon}
				if ok {
					q = b.Union(q)
				}
				b, ok = q, true
			}
		}
	}
	return b, ok
}
