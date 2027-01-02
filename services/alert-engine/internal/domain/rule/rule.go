// Package rule menilai satu kejadian bahaya di satu lokasi tersimpan (PRD,
// Aturan bisnis; ADR 0048). Fungsi murni: tanpa database, jaringan, atau jam.
package rule

import (
	"errors"
	"fmt"
	"math"

	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/geo"
)

// Level adalah tingkat peringatan; nol berarti lokasi tidak terjangkau.
type Level int

// Tingkat dari PRD, sama dengan siaga.hazard.v1.AlertLevel.
const (
	None Level = iota
	Info
	Waspada
	Siaga
	Bahaya
)

// Kind adalah jenis bahaya yang punya aturan per lokasi.
type Kind string

// Jenis bahaya, sama dengan hazard.event.kind.
const (
	Quake   Kind = "quake"
	Weather Kind = "weather"
	Flood   Kind = "flood"
	Fire    Kind = "fire"
)

// Event adalah bagian kejadian yang menentukan tingkat per lokasi.
type Event struct {
	Kind Kind
	// Level adalah tingkat kejadian dari geo-processor. Untuk gempa hanya batas
	// kasar; tingkat per lokasi dihitung ulang dari jarak.
	Level    Level
	Location geo.Point
	// Gempa.
	Magnitude    float64
	FeltRadiusKm float64 // radius dirasakan di permukaan
	Tsunami      bool
	// Cuaca: area peringatan CAP.
	Area geo.MultiPolygon
	// Banjir: "river:<titik>" atau "catchment:<sub-DAS>".
	Site string
	// Titik api: semua deteksi kejadian.
	Detections []geo.Point
}

// ErrInvalid menandai kejadian yang tidak lengkap untuk dinilai.
var ErrInvalid = errors.New("kejadian tidak bisa dinilai")

// Validate menolak kejadian yang akan menghasilkan tingkat ngawur. NaN harus
// ditolak di sini: semua perbandingan dengan NaN bernilai salah, sehingga gempa
// besar bisa diam-diam menjadi "tidak terjangkau".
func (e Event) Validate() error {
	bad := func(msg string) error { return fmt.Errorf("%w: %s", ErrInvalid, msg) }
	if e.Level < Info || e.Level > Bahaya {
		return bad("tingkat di luar rentang")
	}
	if !e.Location.Valid() {
		return bad("lokasi tidak valid")
	}
	switch e.Kind {
	case Quake:
		if !(e.Magnitude >= -2 && e.Magnitude <= 10) || !(e.FeltRadiusKm >= 0) || math.IsInf(e.FeltRadiusKm, 0) {
			return bad("magnitudo atau radius dirasakan tidak valid")
		}
	case Weather:
		if _, ok := e.Area.Bounds(); !ok {
			return bad("peringatan cuaca tanpa area")
		}
	case Flood:
		if e.Site == "" {
			return bad("banjir tanpa titik pantau")
		}
	case Fire:
		if len(e.Detections) == 0 {
			return bad("titik api tanpa deteksi")
		}
	default:
		return bad("jenis " + string(e.Kind) + " tidak punya aturan")
	}
	return nil
}

// Geography adalah data tetap yang dibutuhkan aturan banjir dan tsunami.
type Geography interface {
	// Reaches adalah alur sungai yang diwakili titik pantau. Tanpa data alur,
	// berisi titik pantaunya sendiri; kosong bila titiknya tidak dikenal.
	Reaches(site string) []geo.Line
	// InCatchment melaporkan apakah p di dalam sub-DAS.
	InCatchment(site string, p geo.Point) bool
	// CatchmentBounds adalah kotak pembatas sub-DAS.
	CatchmentBounds(site string) (geo.Box, bool)
	// Coastal melaporkan apakah desa/kelurahan (kode adm4) di pesisir.
	Coastal(region string) bool
}

// Policy adalah ambang PRD per lokasi tersimpan.
type Policy struct {
	// Gempa, sama dengan quake.Policy milik geo-processor; kesamaannya dijaga
	// contracts/testdata/tingkat-gempa.csv yang diuji kedua layanan.
	BahayaMinMagnitude, BahayaMaxKm                           float64
	SiagaFeltMinMagnitude, SiagaNearMinMagnitude, SiagaNearKm float64
	// RiverKm adalah jarak lokasi ke alur sungai yang melewati ambang.
	RiverKm float64
	// FireKm adalah jarak lokasi ke deteksi titik api terdekat.
	FireKm float64
	// MaxKm membatasi pencarian (gempa M8+ dirasakan ribuan km).
	MaxKm float64
}

// DefaultPolicy mengembalikan angka PRD.
func DefaultPolicy() Policy {
	return Policy{
		BahayaMinMagnitude: 6, BahayaMaxKm: 100,
		SiagaFeltMinMagnitude: 5, SiagaNearMinMagnitude: 4.5, SiagaNearKm: 50,
		RiverKm: 2, FireKm: 10, MaxKm: 1000,
	}
}

// Place adalah lokasi tersimpan yang dinilai.
type Place struct {
	Point geo.Point
	// Region adalah kode desa/kelurahan (adm4).
	Region string
}

// Verdict adalah hasil penilaian di satu lokasi.
type Verdict struct {
	Level Level
	// DistanceKm adalah jarak yang disebut di pesan: ke episenter, deteksi
	// terdekat, atau alur sungai; nol bila lokasi di dalam area peringatan.
	DistanceKm float64
}

// Evaluate menilai satu lokasi. Kejadian harus sudah lolos Validate.
func (p Policy) Evaluate(e Event, g Geography, at Place) Verdict {
	switch e.Kind {
	case Quake:
		d := geo.DistanceKm(e.Location, at.Point)
		return Verdict{p.quakeLevel(e, d, g.Coastal(at.Region)), d}
	case Weather:
		if e.Area.Contains(at.Point) {
			return Verdict{Level: e.Level}
		}
	case Flood:
		if g.InCatchment(e.Site, at.Point) {
			// Indeks hujan bukan pengukuran: tidak pernah Bahaya (ADR 0020).
			return Verdict{Level: min(e.Level, Siaga)}
		}
		d := math.Inf(1)
		for _, l := range g.Reaches(e.Site) {
			d = min(d, geo.DistanceToLineKm(at.Point, l))
		}
		if d <= p.RiverKm {
			return Verdict{e.Level, d}
		}
	case Fire:
		d := math.Inf(1)
		for _, f := range e.Detections {
			d = min(d, geo.DistanceKm(f, at.Point))
		}
		if d <= p.FireKm {
			// Titik api tidak pernah Bahaya sendirian (PRD).
			return Verdict{min(e.Level, Siaga), d}
		}
	}
	return Verdict{}
}

// quakeLevel menilai gempa di jarak d km dari episenter.
func (p Policy) quakeLevel(e Event, d float64, coastal bool) Level {
	// Toleransi untuk pembulatan, sama dengan geo-processor.
	const eps = 1e-9
	inside := e.FeltRadiusKm > 0 && d <= e.FeltRadiusKm+eps
	atLeast := func(m float64) bool { return e.Magnitude >= m-eps }
	switch {
	case atLeast(p.BahayaMinMagnitude) && d <= p.BahayaMaxKm+eps,
		e.Tsunami && coastal && inside:
		return Bahaya
	case inside && atLeast(p.SiagaFeltMinMagnitude), atLeast(p.SiagaNearMinMagnitude) && d <= p.SiagaNearKm+eps:
		return Siaga
	case inside:
		return Waspada
	default:
		return Info
	}
}

// Reach adalah kotak yang pasti memuat semua lokasi bertingkat Waspada ke
// atas, untuk menyaring lokasi di database; ok=false bila tidak ada.
func (p Policy) Reach(e Event, g Geography) (geo.Box, bool) {
	switch e.Kind {
	case Quake:
		r := e.FeltRadiusKm
		if e.Magnitude >= p.BahayaMinMagnitude-1e-6 {
			r = max(r, p.BahayaMaxKm)
		}
		if e.Magnitude >= p.SiagaNearMinMagnitude-1e-6 {
			r = max(r, p.SiagaNearKm)
		}
		return geo.Around(e.Location, min(r, p.MaxKm)), r > 0
	case Weather:
		return e.Area.Bounds()
	case Flood:
		if b, ok := g.CatchmentBounds(e.Site); ok {
			return b, true
		}
		var points []geo.Point
		for _, l := range g.Reaches(e.Site) {
			points = append(points, l...)
		}
		return around(points, p.RiverKm)
	case Fire:
		return around(e.Detections, p.FireKm)
	}
	return geo.Box{}, false
}

func around(points []geo.Point, km float64) (b geo.Box, ok bool) {
	for _, pt := range points {
		q := geo.Around(pt, km)
		if ok {
			q = b.Union(q)
		}
		b, ok = q, true
	}
	return b, ok
}
