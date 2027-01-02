// Package postgres membaca lokasi lewat view core.alert_target dan menulis
// alert.notification dengan role siaga_alert (ADR 0047, 0049).
package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/ramirezzServer/siaga/libs/go/platform/otelx"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/app/engine"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/geo"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/plan"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/rule"
)

// lockKey menyerialkan pemrosesan antarinstance ("SIAG" + 3d).
const lockKey = 0x53494147_3d

// Store memenuhi engine.Store.
type Store struct{ pool *pgxpool.Pool }

// New membuat Store di atas pool.
func New(pool *pgxpool.Pool) *Store { return &Store{pool: pool} }

// Permanent melaporkan galat yang akan terulang persis bila pesan dicoba lagi:
// data atau batasan yang dilanggar. Akun yang dihapus di tengah proses (foreign
// key) bukan permanen; percobaan berikutnya tidak menemukannya lagi.
func Permanent(err error) bool {
	var pg *pgconn.PgError
	if !errors.As(err, &pg) || len(pg.Code) != 5 || pg.Code == "23503" {
		return false
	}
	return pg.Code[:2] == "22" || pg.Code[:2] == "23"
}

// InTx menjalankan fn dalam satu transaksi.
func (s *Store) InTx(ctx context.Context, fn func(context.Context, engine.Tx) error) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "SELECT set_config('lock_timeout', '10s', true), pg_advisory_xact_lock($1)", int64(lockKey)); err != nil {
			return fmt.Errorf("menunggu giliran: %w", err)
		}
		return fn(ctx, txn{tx})
	})
}

type txn struct{ tx pgx.Tx }

func (t txn) Current(ctx context.Context, event uuid.UUID) (rev int, active bool, err error) {
	err = t.tx.QueryRow(ctx, "SELECT revision, status = 'active' FROM hazard.event WHERE id = $1", event).Scan(&rev, &active)
	if errors.Is(err, pgx.ErrNoRows) {
		// geo-processor menerbitkan setelah commit, jadi kejadian yang tidak ada
		// berarti databasenya sudah diganti (make reset, make db-pulih).
		return 0, false, nil
	}
	if err != nil {
		return 0, false, fmt.Errorf("membaca kejadian: %w", err)
	}
	return rev, active, nil
}

func (t txn) Targets(ctx context.Context, kind rule.Kind, b geo.Box) ([]plan.Target, error) {
	const q = `SELECT account_id, place_id, place_name::text, slot, ST_Y(geom), ST_X(geom), region_code, drill,
		CASE $5::text WHEN 'quake' THEN min_quake WHEN 'weather' THEN min_weather WHEN 'flood' THEN min_flood WHEN 'fire' THEN min_fire END
		FROM core.alert_target WHERE geom && ST_MakeEnvelope($1, $2, $3, $4, 4326)`
	rows, err := t.tx.Query(ctx, q, b.West, b.South, b.East, b.North, string(kind))
	if err != nil {
		return nil, fmt.Errorf("membaca lokasi: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (t plan.Target, err error) {
		err = r.Scan(&t.AccountID, &t.PlaceID, &t.PlaceName, &t.Slot, &t.At.Point.Lat, &t.At.Point.Lon, &t.At.Region, &t.Drill, &t.Min)
		return t, err
	})
	if err != nil {
		return nil, fmt.Errorf("membaca lokasi: %w", err)
	}
	return out, nil
}

func (t txn) Histories(ctx context.Context, e plan.Event, window time.Duration, accounts []uuid.UUID) (map[uuid.UUID]plan.History, error) {
	// same: kejadian ini dan laporan yang sudah digabung ke sini. nearby: gempa
	// lain yang benar-benar dikirim dan berselang paling lama window; latihan
	// dan kejadian nyata dipisah.
	const q = `WITH same AS (SELECT $1::uuid AS id UNION SELECT id FROM hazard.event WHERE merged_into = $1)
		SELECT account_id, coalesce(max(level) FILTER (WHERE event_id IN (SELECT id FROM same)), 0),
			coalesce(max(level) FILTER (WHERE event_id NOT IN (SELECT id FROM same)), 0)
		FROM alert.notification
		WHERE account_id = ANY($2) AND (event_id IN (SELECT id FROM same)
			OR ($3 AND push AND event_kind = 'quake' AND drill = $4 AND occurred_at BETWEEN $5 AND $6))
		GROUP BY account_id`
	rows, err := t.tx.Query(ctx, q, e.ID, accounts, e.Kind == rule.Quake, e.Drill, e.OccurredAt.Add(-window), e.OccurredAt.Add(window))
	if err != nil {
		return nil, fmt.Errorf("membaca riwayat peringatan: %w", err)
	}
	out := map[uuid.UUID]plan.History{}
	var id uuid.UUID
	var h plan.History
	if _, err := pgx.ForEachRow(rows, []any{&id, &h.Same, &h.Nearby}, func() error {
		out[id] = h
		return nil
	}); err != nil {
		return nil, fmt.Errorf("membaca riwayat peringatan: %w", err)
	}
	return out, nil
}

func (t txn) Save(ctx context.Context, e plan.Event, list []plan.Notification) (int, error) {
	n := len(list)
	accounts, places, names, reasons := make([]uuid.UUID, n), make([]uuid.UUID, n), make([]string, n), make([]string, n)
	levels, distances, push, until := make([]int16, n), make([]float64, n), make([]bool, n), make([]time.Time, n)
	for i, x := range list {
		accounts[i], places[i], names[i], reasons[i] = x.AccountID, x.PlaceID, x.PlaceName, string(x.Reason)
		levels[i], distances[i], push[i], until[i] = int16(x.Level), x.DistanceKm, x.Push(), x.DeliverUntil //nolint:gosec // tingkat 2..4
	}
	var traceparent *string
	if tp := otelx.TraceParent(ctx); tp != "" {
		traceparent = &tp
	}
	const q = `WITH baru AS (
			INSERT INTO alert.notification (account_id, event_id, event_kind, event_revision, level, drill,
				place_id, place_name, distance_km, push, reason, occurred_at, deliver_until)
			SELECT a, $1, $2, $3, l, $4, p, nm, d, ps, r, $5, u
			FROM unnest($6::uuid[], $7::uuid[], $8::text[], $9::text[], $10::smallint[], $11::float8[], $12::bool[], $13::timestamptz[])
				AS x (a, p, nm, r, l, d, ps, u)
			ON CONFLICT ON CONSTRAINT notification_once_per_level DO NOTHING
			RETURNING id, push
		), antre AS (
			INSERT INTO alert.outbox (notification_id, traceparent) SELECT id, $14 FROM baru WHERE push
		)
		SELECT count(*) FROM baru`
	var saved int
	err := t.tx.QueryRow(ctx, q, e.ID, string(e.Kind), e.Revision, e.Drill, e.OccurredAt,
		accounts, places, names, reasons, levels, distances, push, until, traceparent).Scan(&saved)
	if err != nil {
		return 0, fmt.Errorf("menyimpan peringatan: %w", err)
	}
	return saved, nil
}
