// Package hazardfeed membaca stream HAZARD dari NATS JetStream dan
// meneruskannya ke hub: riwayat 72 jam saat start, lalu event baru.
package hazardfeed

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"google.golang.org/protobuf/proto"

	commonv1 "github.com/ramirezzServer/siaga/libs/go/contracts/gen/siaga/common/v1"
	hazardv1 "github.com/ramirezzServer/siaga/libs/go/contracts/gen/siaga/hazard/v1"
	realtimev1 "github.com/ramirezzServer/siaga/libs/go/contracts/gen/siaga/realtime/v1"
	"github.com/ramirezzServer/siaga/libs/go/contracts/streams"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/adapters/wire"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/app/hub"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/domain/area"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/domain/position"
)

// ErrDecode menandai pesan hazard.* yang tidak bisa dibaca.
var ErrDecode = errors.New("event hazard tidak valid")

// Decode mengubah satu pesan hazard.<jenis>.<transisi> menjadi event hub.
func Decode(subject string, data []byte, pos position.Position, storedAt time.Time) (hub.Event, error) {
	var (
		change *realtimev1.HazardChange
		fp     *area.Footprint
		drill  bool
		err    error
	)
	switch streams.Transition(subject[strings.LastIndexByte(subject, '.')+1:]) {
	case streams.Created:
		var m hazardv1.HazardCreated
		if err = proto.Unmarshal(data, &m); err == nil {
			change, fp, err = active(m.GetHazard(), realtimev1.Change_CHANGE_CREATED)
			drill = m.GetHazard().GetDrill()
		}
	case streams.Updated:
		var m hazardv1.HazardUpdated
		if err = proto.Unmarshal(data, &m); err == nil {
			change, fp, err = active(m.GetHazard(), realtimev1.Change_CHANGE_UPDATED)
			drill = m.GetHazard().GetDrill()
			change.PreviousLevel = m.GetPreviousLevel()
		}
	case streams.Expired:
		var m hazardv1.HazardExpired
		if err = proto.Unmarshal(data, &m); err == nil {
			change = &realtimev1.HazardChange{
				Change: realtimev1.Change_CHANGE_EXPIRED, HazardId: m.GetHazardId(), Kind: m.GetKind(), Revision: m.GetRevision(),
				ExpiredAt: m.GetExpiredAt(), Reason: m.GetReason(), MergedIntoHazardId: m.GetMergedIntoHazardId(),
			}
		}
	default:
		err = errors.New("transisi tidak dikenal")
	}
	if err == nil && change.GetHazardId() == "" {
		err = errors.New("tanpa ID kejadian")
	}
	if err != nil {
		return hub.Event{}, fmt.Errorf("%w: %s: %w", ErrDecode, subject, err)
	}
	return hub.Event{
		Seq: pos.Seq, At: storedAt, HazardID: change.GetHazardId(), Area: fp, Hidden: drill,
		Data: wire.Encode(&realtimev1.ServerMessage{
			EventId: pos.String(), Payload: &realtimev1.ServerMessage_Hazard{Hazard: change},
		}),
	}, nil
}

func active(h *hazardv1.Hazard, c realtimev1.Change) (*realtimev1.HazardChange, *area.Footprint, error) {
	out := &realtimev1.HazardChange{
		Change: c, HazardId: h.GetId(), Kind: h.GetKind(), Revision: h.GetRevision(), Level: h.GetLevel(),
		Location: h.GetLocation(), Title: h.GetTitle(), OccurredAt: h.GetOccurredAt(), ExpiresAt: h.GetExpiresAt(),
	}
	if h.GetLocation() == nil {
		return out, nil, errors.New("tanpa lokasi")
	}
	// Gempa: seluruh radius dirasakan. Titik api: semua deteksi anggotanya.
	// Banjir: titik pantaunya. Cuaca: poligon CAP.
	center := point(h.GetLocation())
	radius := h.GetEarthquake().GetFeltRadiusKm()
	for _, d := range h.GetFire().GetDetections() {
		radius = max(radius, area.DistanceKm(center, point(d.GetLocation())))
	}
	fp, err := area.New(center, radius, h.GetAreaGeojson())
	return out, &fp, err
}

func point(p *commonv1.Point) area.Point {
	return area.Point{Lat: p.GetLatitude(), Lon: p.GetLongitude()}
}
