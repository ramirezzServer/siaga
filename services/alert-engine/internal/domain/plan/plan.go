// Package plan memutuskan siapa yang diberi tahu tentang satu kejadian, dan
// dengan cara apa (ADR 0049). Fungsi murni: jam dan riwayat disuntikkan.
package plan

import (
	"cmp"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/geo"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/rule"
)

// Target adalah satu lokasi tersimpan beserta ambang pemiliknya.
type Target struct {
	AccountID, PlaceID uuid.UUID
	PlaceName          string
	Slot               int
	At                 rule.Place
	// Min adalah ambang pemilik untuk jenis bahaya kejadian ini.
	Min rule.Level
	// Drill true bila pemiliknya ikut latihan.
	Drill bool
}

// Event adalah kejadian yang dinilai beserta waktunya.
type Event struct {
	rule.Event
	ID         uuid.UUID
	Revision   int
	Drill      bool
	OccurredAt time.Time
	ExpiresAt  time.Time
}

// History adalah peringatan yang sudah pernah dibuat untuk satu akun.
type History struct {
	// Same adalah tingkat tertinggi untuk kejadian ini (atau kejadian yang sudah
	// digabung ke sini); nol bila belum ada.
	Same rule.Level
	// Nearby adalah tingkat tertinggi yang dikirim untuk gempa lain yang
	// waktunya berdekatan; nol bila tidak ada. Latihan dan kejadian nyata
	// dihitung terpisah: latihan tidak boleh menelan gempa sungguhan.
	Nearby rule.Level
}

// Reason menjelaskan mengapa notifikasi dibuat dan apakah dikirim.
type Reason string

// Alasan, sama dengan alert.notification.reason.
const (
	New        Reason = "new"
	Escalated  Reason = "escalated"
	Stale      Reason = "stale"
	Aftershock Reason = "aftershock"
)

// Notification adalah satu peringatan untuk satu akun.
type Notification struct {
	Target
	Level        rule.Level
	DistanceKm   float64
	Reason       Reason
	DeliverUntil time.Time
}

// Push melaporkan apakah notifikasi dikirim ke kanal, bukan hanya kotak masuk.
func (n Notification) Push() bool { return n.Reason == New || n.Reason == Escalated }

// Options adalah batas waktu dari Rencana Fase 3 bagian 5.
type Options struct {
	// QuakeFresh: gempa yang lebih tua dari ini hanya masuk kotak masuk.
	QuakeFresh time.Duration
	// AftershockWindow: gempa yang berselang sependek ini digabung.
	AftershockWindow time.Duration
}

// DefaultOptions adalah 30 menit dan 10 menit.
func DefaultOptions() Options {
	return Options{QuakeFresh: 30 * time.Minute, AftershockWindow: 10 * time.Minute}
}

// Active melaporkan apakah kejadian masih berlaku pada now.
func (e Event) Active(now time.Time) bool { return now.Before(e.ExpiresAt) }

// Select memilih satu lokasi per akun: tingkat tertinggi, lalu terdekat, lalu
// urutan lokasi. Lokasi di bawah ambang pemiliknya, di bawah Waspada, atau di
// luar mode latihan untuk kejadian latihan tidak ikut.
func Select(e Event, p rule.Policy, g rule.Geography, targets []Target) []Notification {
	best := map[uuid.UUID]Notification{}
	for _, t := range targets {
		if e.Drill && !t.Drill {
			continue
		}
		v := p.Evaluate(e.Event, g, t.At)
		if v.Level < rule.Waspada || v.Level < t.Min {
			continue
		}
		n := Notification{Target: t, Level: v.Level, DistanceKm: v.DistanceKm}
		if old, ok := best[t.AccountID]; !ok || before(n, old) {
			best[t.AccountID] = n
		}
	}
	out := make([]Notification, 0, len(best))
	for _, n := range best {
		out = append(out, n)
	}
	slices.SortFunc(out, func(a, b Notification) int { return slices.Compare(a.AccountID[:], b.AccountID[:]) })
	return out
}

func before(a, b Notification) bool {
	return cmp.Or(cmp.Compare(b.Level, a.Level), cmp.Compare(a.DistanceKm, b.DistanceKm), cmp.Compare(a.Slot, b.Slot),
		slices.Compare(a.PlaceID[:], b.PlaceID[:])) < 0
}

// Decide menentukan alasan dan tenggat kirim; ok=false berarti tidak ada yang
// perlu dibuat (tingkatnya tidak naik dari yang sudah diberitahukan).
func (o Options) Decide(e Event, n Notification, h History, now time.Time) (Notification, bool) {
	if n.Level <= h.Same || !e.Active(now) {
		return Notification{}, false
	}
	n.DeliverUntil = e.ExpiresAt
	if e.Kind == rule.Quake {
		if fresh := e.OccurredAt.Add(o.QuakeFresh); fresh.Before(n.DeliverUntil) {
			n.DeliverUntil = fresh
		}
	}
	switch {
	case !now.Before(n.DeliverUntil):
		n.Reason = Stale
	case n.Level <= h.Nearby:
		n.Reason = Aftershock
	case h.Same > 0:
		n.Reason = Escalated
	default:
		n.Reason = New
	}
	return n, true
}

// Bounds adalah kotak pencarian lokasi untuk kejadian ini.
func Bounds(e Event, p rule.Policy, g rule.Geography) (geo.Box, bool) { return p.Reach(e.Event, g) }
