package quakes

import (
	"context"
	"fmt"

	"github.com/ramirezzServer/siaga/services/geo-processor/internal/domain/quake"
	"github.com/ramirezzServer/siaga/services/geo-processor/internal/ports"
)

// Drill menyimpan dan mengantrekan satu gempa latihan. Nonce yang sama tidak
// membuat latihan kedua. Latihan tidak pernah ikut deduplikasi gempa nyata:
// pengelompokan hanya membaca laporan sumber, dan latihan tidak punya laporan.
func (s *Service) Drill(ctx context.Context, r quake.DrillRequest) (quake.Assessment, error) {
	var a quake.Assessment
	err := s.store.InTx(ctx, func(tx ports.QuakeTx) error {
		view, err := s.policy.Drill(r, s.now())
		if err != nil {
			return err
		}
		if exists, err := tx.EventExists(ctx, view.ID); err != nil || exists {
			a = quake.Assessment{View: view}
			return err
		}
		p := view.Primary
		regions, err := tx.RegionsWithin(ctx, p.Latitude, p.Longitude, s.policy.QueryRadiusKm(p.Magnitude, p.DepthKm))
		if err != nil {
			return err
		}
		level, impacts := s.policy.Assess(p.Magnitude, p.DepthKm, p.Tsunami, regions)
		a = quake.Assessment{View: view, Level: level, Impacts: impacts}
		if err := tx.SaveEvent(ctx, ports.EventRecord{Assessment: a, Revision: 1, Digest: a.Digest()}); err != nil {
			return err
		}
		msg, err := s.enc.Created(a, 1)
		if err != nil {
			return err
		}
		return tx.Enqueue(ctx, msg)
	})
	if err != nil {
		return quake.Assessment{}, fmt.Errorf("membuat latihan: %w", err)
	}
	return a, nil
}
