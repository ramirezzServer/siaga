// Package h3cell membaca indeks sel H3 dan menghitung titik pusatnya. Hanya
// bagian yang dibutuhkan pencocokan langganan: uber/h3-go memakai cgo, sedang
// image layanan Go dibangun tanpa cgo (ADR 0016). Algoritmenya mengikuti
// cellToLatLng uber/h3 v4 dan diuji terhadap library aslinya (testdata).
package h3cell

import (
	"errors"
	"fmt"
	"math"
	"strconv"
)

// Rentang resolusi yang diterima. Resolusi 6 (±36 km² per sel) adalah satuan
// langganan; yang lebih kasar untuk daftar sel yang dipadatkan (compactCells).
// Lebih kasar dari 2 tidak berguna (satu sel lebih luas dari Jawa Barat) dan
// pencocokan di bidang datar lokal mulai meleset.
const (
	MinResolution = 2
	MaxResolution = 6
)

// ErrInvalid menandai indeks sel yang tidak bisa dipakai.
var ErrInvalid = errors.New("sel H3 tidak valid")

// Cell adalah indeks sel H3 yang sudah diperiksa Parse.
type Cell uint64

// String mengembalikan indeks heksadesimal.
func (c Cell) String() string { return strconv.FormatUint(uint64(c), 16) }

// Resolution mengembalikan resolusi sel.
func (c Cell) Resolution() int { return int(uint64(c) >> 52 & 0xf) }

func (c Cell) base() int       { return int(uint64(c) >> 45 & 0x7f) }
func (c Cell) digit(r int) int { return int(uint64(c) >> (3 * (15 - r)) & 7) }

// Parse membaca indeks heksadesimal, misal "868c1479fffffff". Sel pentagon dan
// turunannya ditolak: semuanya di laut atau jauh dari Indonesia (terdekat
// ±1.950 km dari Bandung), dan perhitungannya butuh kasus khusus.
func Parse(s string) (Cell, error) {
	v, err := strconv.ParseUint(s, 16, 64)
	if err != nil || len(s) != 15 {
		return 0, fmt.Errorf("%w: %.20q bukan indeks 15 digit heksadesimal", ErrInvalid, s)
	}
	c := Cell(v)
	res := c.Resolution()
	switch {
	case v>>59 != 1 || v>>56&7 != 0:
		return 0, fmt.Errorf("%w: %s bukan sel", ErrInvalid, s)
	case res < MinResolution || res > MaxResolution:
		return 0, fmt.Errorf("%w: %s beresolusi %d, harus %d..%d", ErrInvalid, s, res, MinResolution, MaxResolution)
	case c.base() >= len(baseCells):
		return 0, fmt.Errorf("%w: %s bersel dasar %d", ErrInvalid, s, c.base())
	case baseCells[c.base()].pentagon:
		return 0, fmt.Errorf("%w: %s turunan pentagon, di luar cakupan", ErrInvalid, s)
	}
	for r := 1; r <= 15; r++ {
		if unused := c.digit(r) == 7; unused != (r > res) {
			return 0, fmt.Errorf("%w: %s berdigit %d di resolusi %d", ErrInvalid, s, c.digit(r), r)
		}
	}
	return c, nil
}

// Jarak terjauh dari pusat sel ke sudutnya (km) per resolusi: maksimum 5.000
// sel acak sedunia dari library H3, ditambah 2%.
var circumradiusKm = map[int]float64{2: 205, 3: 77.4, 4: 29.3, 5: 11.1, 6: 4.2}

// RadiusKm adalah radius lingkaran yang pasti memuat seluruh sel.
func (c Cell) RadiusKm() float64 { return circumradiusKm[c.Resolution()] }

const (
	sin60        = 0.8660254037844386467637231707529361834714
	invSqrt7     = 0.3779644730092272272145165362341800608157
	ap7Rotation  = 0.333473172251832115336090755351601070065900389
	res0Gnomonic = 0.38196601125010500003
	epsilon      = 1e-16
)

// Sisi segitiga muka dan skala satuan per resolusi Class II (genap).
var (
	maxDimension = map[int]int{2: 14, 4: 98, 6: 686}
	unitScale    = map[int]int{2: 7, 4: 49, 6: 343}
)

type ijk struct{ i, j, k int }

func (a ijk) add(b ijk) ijk   { return ijk{a.i + b.i, a.j + b.j, a.k + b.k} }
func (a ijk) scale(f int) ijk { return ijk{a.i * f, a.j * f, a.k * f} }
func (a ijk) sum() int        { return a.i + a.j + a.k }
func (a ijk) onto(i, j, k ijk) ijk {
	return i.scale(a.i).add(j.scale(a.j)).add(k.scale(a.k)).normalize()
}

func (a ijk) normalize() ijk {
	m := min(a.i, a.j, a.k)
	return ijk{a.i - m, a.j - m, a.k - m}
}

// down memindahkan koordinat ke resolusi berikutnya. Class III (ganjil)
// berputar berlawanan arah jarum jam, Class II searah.
func (a ijk) down(classIII bool) ijk {
	if classIII {
		return a.onto(ijk{3, 0, 1}, ijk{1, 3, 0}, ijk{0, 1, 3})
	}
	return a.onto(ijk{3, 1, 0}, ijk{0, 3, 1}, ijk{1, 0, 3})
}

// up adalah kebalikan down ke resolusi Class III.
func (a ijk) up() ijk {
	i, j := float64(a.i-a.k), float64(a.j-a.k)
	return ijk{int(math.Round((2*i + j) / 7)), int(math.Round((3*j - i) / 7)), 0}.normalize()
}

func (a ijk) rotateCCW() ijk { return a.onto(ijk{1, 1, 0}, ijk{0, 1, 1}, ijk{1, 0, 1}) }

// neighbor bergeser ke anak bernomor digit (bit 4 = i, 2 = j, 1 = k).
func (a ijk) neighbor(digit int) ijk {
	return a.add(ijk{digit >> 2 & 1, digit >> 1 & 1, digit & 1}).normalize()
}

// Center mengembalikan titik pusat sel dalam derajat (WGS84).
func (c Cell) Center() (lat, lon float64) {
	b := baseCells[c.base()]
	face, at, res := b.face, b.home, c.Resolution()
	for r := 1; r <= res; r++ {
		at = at.down(r%2 == 1).neighbor(c.digit(r))
	}
	// Sel dasar yang pusatnya tepat di tengah muka tidak pernah keluar muka.
	if b.home != (ijk{}) {
		face, at = crossFace(face, at, res)
	}
	return project(face, at, res)
}

// crossFace memindahkan koordinat yang melewati tepi muka ikosahedron ke muka
// tetangganya.
func crossFace(face int, at ijk, res int) (int, ijk) {
	grid, gridRes := at, res
	if res%2 == 1 {
		grid, gridRes = at.down(false), res+1
	}
	if grid.sum() <= maxDimension[gridRes] {
		return face, at
	}
	quadrant := 1 // IJ
	if grid.k > 0 {
		quadrant = 2 // KI
		if grid.j > 0 {
			quadrant = 3 // JK
		}
	}
	to := faceNeighbors[face][quadrant]
	for range to.ccwRot {
		grid = grid.rotateCCW()
	}
	grid = grid.add(to.move.scale(unitScale[gridRes])).normalize()
	if gridRes != res {
		grid = grid.up()
	}
	return to.face, grid
}

// project mengubah koordinat heksagon di satu muka menjadi lintang dan bujur
// lewat proyeksi gnomonik terbalik.
func project(face int, at ijk, res int) (lat, lon float64) {
	i, j := float64(at.i-at.k), float64(at.j-at.k)
	x, y := i-0.5*j, j*sin60
	lat0, lon0 := faceCenter[face][0], faceCenter[face][1]
	r := math.Hypot(x, y)
	if r < epsilon {
		return degrees(lat0), degrees(lon0)
	}
	theta := math.Atan2(y, x)
	if res%2 == 1 {
		theta += ap7Rotation
	}
	dist := math.Atan(r * math.Pow(invSqrt7, float64(res)) * res0Gnomonic)
	az := faceAxisAz[face] - theta
	sinLat := math.Sin(lat0)*math.Cos(dist) + math.Cos(lat0)*math.Sin(dist)*math.Cos(az)
	phi := math.Asin(max(-1, min(1, sinLat)))
	lambda := lon0 + math.Atan2(math.Sin(az)*math.Sin(dist)*math.Cos(lat0), math.Cos(dist)-math.Sin(lat0)*math.Sin(phi))
	return degrees(phi), math.Remainder(degrees(lambda), 360)
}

func degrees(rad float64) float64 { return rad * 180 / math.Pi }
