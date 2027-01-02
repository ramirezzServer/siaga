// Package replay memutar gempa historis lewat aturan alert-engine yang
// sebenarnya (plan.Select dan plan.Decide) untuk dua pertanyaan PRD: seberapa
// sering satu lokasi diperingatkan, dan apakah Siaga/Bahaya jatuh di tempat
// yang tidak merasakan apa-apa (T3).
package replay

import (
	"cmp"
	"math"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/geo"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/plan"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/rule"
)

// Koefisien radius dirasakan milik geo-processor (ADR 0026); kesamaannya diuji
// terhadap contracts/testdata/tingkat-gempa.csv.
const feltSlope, feltIntercept = 0.35, -0.46

// FeltRadiusKm adalah estimasi radius dirasakan di permukaan.
func FeltRadiusKm(magnitude, depthKm float64) float64 {
	r, h := math.Pow(10, feltSlope*magnitude-feltIntercept), max(depthKm, 0)
	if h >= r {
		return 0
	}
	return math.Sqrt(r*r - h*h)
}

// Quake adalah satu gempa katalog.
type Quake struct {
	At                 time.Time
	Point              geo.Point
	Magnitude, DepthKm float64
}

func (q Quake) event(id uuid.UUID) plan.Event {
	return plan.Event{
		ID: id, Revision: 1, OccurredAt: q.At, ExpiresAt: q.At.Add(6 * time.Hour),
		Event: rule.Event{Kind: rule.Quake, Level: rule.Info, Location: q.Point, Magnitude: q.Magnitude, FeltRadiusKm: FeltRadiusKm(q.Magnitude, q.DepthKm)},
	}
}

// Place adalah satu lokasi yang diamati.
type Place struct {
	Code, Name string
	Point      geo.Point
}

// Count adalah jumlah push per tingkat di satu lokasi, dan susulan yang digabung.
type Count struct {
	Place
	Waspada, Siaga, Bahaya, Merged int
}

// Options adalah aturan yang diputar.
type Options struct {
	Policy rule.Policy
	Plan   plan.Options
	Geo    rule.Geography
}

// Frequency memutar semua gempa untuk setiap lokasi, seolah setiap gempa
// diproses semenit setelah terjadi. Gempa tidak valid dilewati dan dihitung.
func Frequency(quakes []Quake, places []Place, o Options) (out []Count, invalid int) {
	quakes = slices.Clone(quakes)
	slices.SortStableFunc(quakes, func(a, b Quake) int { return a.At.Compare(b.At) })
	type sent struct {
		at    time.Time
		level rule.Level
	}
	out = make([]Count, len(places))
	targets := make([]plan.Target, len(places))
	last := make([][]sent, len(places))
	for i, p := range places {
		out[i].Place = p
		// Slot dipakai sebagai nomor lokasi; setiap lokasi satu akun.
		targets[i] = plan.Target{AccountID: uuid.NewSHA1(uuid.Nil, []byte(p.Code)), Slot: i, Min: rule.Waspada, At: rule.Place{Point: p.Point, Region: p.Code}}
	}
	for _, q := range quakes {
		e := q.event(uuid.UUID{1})
		if e.Validate() != nil {
			invalid++
			continue
		}
		for _, n := range plan.Select(e, o.Policy, o.Geo, targets) {
			i := n.Slot
			// Yang sudah di luar jendela tidak bisa lagi memengaruhi.
			last[i] = slices.DeleteFunc(last[i], func(s sent) bool { return q.At.Sub(s.at) > o.Plan.AftershockWindow })
			var h plan.History
			for _, s := range last[i] {
				h.Nearby = max(h.Nearby, s.level)
			}
			d, ok := o.Plan.Decide(e, n, h, q.At.Add(time.Minute))
			switch {
			case !ok:
				continue
			case !d.Push():
				out[i].Merged++
				continue
			case d.Level == rule.Waspada:
				out[i].Waspada++
			case d.Level == rule.Siaga:
				out[i].Siaga++
			case d.Level == rule.Bahaya:
				out[i].Bahaya++
			}
			last[i] = append(last[i], sent{q.At, d.Level})
		}
	}
	return out, invalid
}

// Felt adalah intensitas yang dilaporkan warga di satu sel (DYFI USGS).
type Felt struct {
	Quake
	ID        string
	Cell      geo.Point
	CDI       float64
	Responses int
}

// Accuracy adalah perbandingan satu tingkat dengan intensitas yang dilaporkan.
type Accuracy struct {
	Level rule.Level
	Cells int
	// NotFelt: CDI < 2, tidak dirasakan. Weak: CDI 2–3, lemah.
	NotFelt, Weak int
}

// Compare menilai setiap sel dengan aturan gempa dan mengelompokkannya per
// tingkat. wrong berisi sel bertingkat Siaga ke atas yang dilaporkan tidak
// dirasakan, terjauh lebih dulu.
func Compare(cells []Felt, minResponses int, o Options) (byLevel []Accuracy, wrong []Felt) {
	byLevel = []Accuracy{{Level: rule.Info}, {Level: rule.Waspada}, {Level: rule.Siaga}, {Level: rule.Bahaya}}
	for _, c := range cells {
		e := c.event(uuid.UUID{1})
		if c.Responses < minResponses || e.Validate() != nil {
			continue
		}
		l := o.Policy.Evaluate(e.Event, o.Geo, rule.Place{Point: c.Cell}).Level
		a := &byLevel[l-rule.Info]
		a.Cells++
		switch {
		case c.CDI < 2:
			a.NotFelt++
			if l >= rule.Siaga {
				wrong = append(wrong, c)
			}
		case c.CDI < 3.5:
			a.Weak++
		}
	}
	slices.SortFunc(wrong, func(a, b Felt) int {
		return cmp.Or(cmp.Compare(geo.DistanceKm(b.Point, b.Cell), geo.DistanceKm(a.Point, a.Cell)), cmp.Compare(a.ID, b.ID))
	})
	return byLevel, wrong
}
