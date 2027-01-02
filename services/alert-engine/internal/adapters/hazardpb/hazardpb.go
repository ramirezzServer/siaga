// Package hazardpb membaca pesan hazard.<jenis>.created|updated menjadi
// kejadian domain.
package hazardpb

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"google.golang.org/protobuf/proto"

	commonv1 "github.com/ramirezzServer/siaga/libs/go/contracts/gen/siaga/common/v1"
	hazardv1 "github.com/ramirezzServer/siaga/libs/go/contracts/gen/siaga/hazard/v1"
	"github.com/ramirezzServer/siaga/libs/go/contracts/streams"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/geo"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/plan"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/rule"
)

// ErrDecode menandai pesan yang tidak bisa dibaca; mengulangnya tidak berguna.
var ErrDecode = errors.New("pesan hazard tidak valid")

// Decode membaca satu pesan. Jenis tanpa aturan per lokasi (kualitas udara)
// dan transisi selain created/updated menghasilkan ok=false.
func Decode(subject string, data []byte) (e plan.Event, ok bool, err error) {
	var h *hazardv1.Hazard
	switch streams.Transition(subject[strings.LastIndexByte(subject, '.')+1:]) {
	case streams.Created:
		var m hazardv1.HazardCreated
		err = proto.Unmarshal(data, &m)
		h = m.GetHazard()
	case streams.Updated:
		var m hazardv1.HazardUpdated
		err = proto.Unmarshal(data, &m)
		h = m.GetHazard()
	case streams.Expired:
		return e, false, nil
	default:
		err = errors.New("transisi tidak dikenal")
	}
	if err == nil && h == nil {
		err = errors.New("tanpa kejadian")
	}
	if err == nil && h.GetKind() == hazardv1.HazardKind_HAZARD_KIND_AIR_QUALITY {
		return e, false, nil
	}
	if err == nil {
		e, err = event(h)
	}
	if err != nil {
		return plan.Event{}, false, fmt.Errorf("%w: %s: %w", ErrDecode, subject, err)
	}
	return e, true, nil
}

func event(h *hazardv1.Hazard) (plan.Event, error) {
	id, err := uuid.Parse(h.GetId())
	if err != nil {
		return plan.Event{}, fmt.Errorf("ID kejadian: %w", err)
	}
	if h.GetOccurredAt().CheckValid() != nil || h.GetExpiresAt().CheckValid() != nil {
		return plan.Event{}, errors.New("waktu kejadian atau kedaluwarsa kosong")
	}
	if h.GetLocation() == nil || h.GetRevision() == 0 || h.GetRevision() > 1<<30 {
		return plan.Event{}, errors.New("lokasi atau revisi kosong")
	}
	e := plan.Event{
		ID: id, Revision: int(h.GetRevision()), OccurredAt: h.GetOccurredAt().AsTime(), ExpiresAt: h.GetExpiresAt().AsTime(),
		// Salah satu tanda sudah cukup: latihan yang lolos sebagai kejadian nyata
		// jauh lebih buruk daripada sebaliknya.
		Drill: h.GetDrill() || h.GetPrimarySource() == hazardv1.Source_SOURCE_DRILL,
		Event: rule.Event{Level: rule.Level(h.GetLevel()), Location: point(h.GetLocation())},
	}
	switch d := h.GetDetail().(type) {
	case *hazardv1.Hazard_Earthquake:
		e.Kind = rule.Quake
		e.Magnitude, e.FeltRadiusKm, e.Tsunami = d.Earthquake.GetMagnitude(), d.Earthquake.GetFeltRadiusKm(), d.Earthquake.GetTsunamiPotential()
	case *hazardv1.Hazard_Weather:
		e.Kind = rule.Weather
		if e.Area, err = area(h.GetAreaGeojson()); err != nil {
			return plan.Event{}, err
		}
	case *hazardv1.Hazard_Flood:
		e.Kind, e.Site = rule.Flood, d.Flood.GetSiteId()
	case *hazardv1.Hazard_Fire:
		e.Kind = rule.Fire
		for _, m := range d.Fire.GetDetections() {
			if m.GetLocation() != nil {
				e.Detections = append(e.Detections, point(m.GetLocation()))
			}
		}
	default:
		return plan.Event{}, errors.New("tanpa detail")
	}
	return e, e.Validate()
}

func point(p *commonv1.Point) geo.Point {
	return geo.Point{Lat: p.GetLatitude(), Lon: p.GetLongitude()}
}

func area(s string) (geo.MultiPolygon, error) {
	var g struct {
		Type        string          `json:"type"`
		Coordinates json.RawMessage `json:"coordinates"`
	}
	if err := json.Unmarshal([]byte(s), &g); err != nil {
		return nil, fmt.Errorf("area: %w", err)
	}
	var multi [][][][2]float64
	var err error
	switch g.Type {
	case "MultiPolygon":
		err = json.Unmarshal(g.Coordinates, &multi)
	case "Polygon":
		multi = make([][][][2]float64, 1)
		err = json.Unmarshal(g.Coordinates, &multi[0])
	default:
		err = fmt.Errorf("jenis %q", g.Type)
	}
	if err != nil {
		return nil, fmt.Errorf("area: %w", err)
	}
	out := make(geo.MultiPolygon, 0, len(multi))
	for _, poly := range multi {
		var p geo.Polygon
		for _, ring := range poly {
			l := make(geo.Line, 0, len(ring))
			for _, c := range ring {
				l = append(l, geo.Point{Lat: c[1], Lon: c[0]})
			}
			p = append(p, l)
		}
		out = append(out, p)
	}
	return out, nil
}
