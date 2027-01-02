package quake

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/ramirezzServer/siaga/services/geo-processor/internal/domain/hazard"
)

// DrillActiveFor adalah masa aktif kejadian latihan: cukup untuk demo, lalu
// hilang sendiri dari peta peserta.
const DrillActiveFor = 30 * time.Minute

// DrillRequest adalah gempa simulasi yang diminta operator (US-16).
type DrillRequest struct {
	// Nonce membedakan latihan; permintaan dengan nonce sama adalah latihan yang sama.
	Nonce               string
	Latitude, Longitude float64
	Magnitude, DepthKm  float64
	Place               string
}

// Validate membatasi latihan ke gempa yang masuk akal di sekitar Jawa Barat.
func (r DrillRequest) Validate() error {
	var errs []error
	if r.Nonce == "" || len(r.Nonce) > 64 {
		errs = append(errs, errors.New("nonce kosong atau terlalu panjang"))
	}
	if !(r.Latitude >= -11 && r.Latitude <= -4 && r.Longitude >= 104 && r.Longitude <= 111) {
		errs = append(errs, errors.New("episenter harus di sekitar Jawa Barat (lintang -11..-4, bujur 104..111)"))
	}
	if !(r.Magnitude >= 3 && r.Magnitude <= 9) {
		errs = append(errs, errors.New("magnitudo harus 3..9"))
	}
	if !(r.DepthKm >= 0 && r.DepthKm <= 700) {
		errs = append(errs, errors.New("kedalaman harus 0..700 km"))
	}
	if len(r.Place) > 100 || strings.ContainsFunc(r.Place, func(c rune) bool { return c < ' ' || c == 0x7f }) {
		errs = append(errs, errors.New("nama tempat terlalu panjang atau berisi karakter kontrol"))
	}
	if len(errs) > 0 {
		return fmt.Errorf("%w: latihan: %w", ErrInvalid, errors.Join(errs...))
	}
	return nil
}

// Drill membentuk kejadian latihan. Penandanya ada di judul, ringkasan, sumber,
// dan bendera drill sekaligus, jadi satu tampilan yang lupa memeriksa bendera
// tetap tidak bisa menyajikannya sebagai gempa sungguhan.
func (p Policy) Drill(r DrillRequest, now time.Time) (View, error) {
	if err := r.Validate(); err != nil {
		return View{}, err
	}
	at := now.UTC().Truncate(time.Second)
	v, err := p.Derive(hazard.NewEventID("siaga/hazard/drill", 0, r.Nonce), []Solution{{
		Key:        IdentityKey{Source: SourceDrill, EventID: "drill-" + r.Nonce},
		OccurredAt: at, FirstSeenAt: at, Latitude: r.Latitude, Longitude: r.Longitude, Magnitude: r.Magnitude, DepthKm: r.DepthKm,
		Place: strings.TrimSpace(r.Place),
	}})
	if err != nil {
		return View{}, err
	}
	v.ExpiresAt = at.Add(DrillActiveFor)
	v.Title = "LATIHAN: " + v.Title
	v.Summary = "Ini latihan, bukan gempa sungguhan. " + v.Summary
	return v, nil
}
