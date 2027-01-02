// Package engine mencocokkan kejadian bahaya dengan lokasi tersimpan dan
// menyimpan peringatannya (ADR 0049).
package engine

import (
	"context"
	"log/slog"
	"time"

	"github.com/google/uuid"

	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/geo"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/plan"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/rule"
)

// Tx adalah satu transaksi database untuk satu kejadian.
type Tx interface {
	// Current melaporkan revisi kejadian di database dan apakah masih aktif.
	Current(ctx context.Context, event uuid.UUID) (revision int, active bool, err error)
	// Targets mengambil semua lokasi di dalam kotak.
	Targets(ctx context.Context, kind rule.Kind, box geo.Box) ([]plan.Target, error)
	// Histories mengambil riwayat peringatan akun-akun yang disebut.
	Histories(ctx context.Context, e plan.Event, window time.Duration, accounts []uuid.UUID) (map[uuid.UUID]plan.History, error)
	// Save menyimpan notifikasi dan antrean kirimnya; yang sudah ada dilewati.
	// Mengembalikan jumlah baris baru.
	Save(ctx context.Context, e plan.Event, list []plan.Notification) (int, error)
}

// Store menjalankan fn dalam satu transaksi, bergiliran antarinstance.
type Store interface {
	InTx(ctx context.Context, fn func(context.Context, Tx) error) error
}

// Result adalah ringkasan pemrosesan satu kejadian.
type Result struct {
	// Skipped berisi alasan bila kejadian tidak dinilai.
	Skipped string
	// Targets adalah lokasi yang dinilai, Saved notifikasi baru, Pushed yang dikirim.
	Targets, Saved, Pushed int
}

// Engine adalah use case pencocokan.
type Engine struct {
	store  Store
	geo    rule.Geography
	policy rule.Policy
	opts   plan.Options
	now    func() time.Time
	log    *slog.Logger
}

// New membuat Engine.
func New(store Store, g rule.Geography, policy rule.Policy, opts plan.Options, now func() time.Time, log *slog.Logger) *Engine {
	return &Engine{store: store, geo: g, policy: policy, opts: opts, now: now, log: log}
}

// Process menilai satu kejadian. Aman diulang: hasilnya sama walau pesannya
// datang dua kali, terlambat, atau layanan mati di tengah jalan.
func (en *Engine) Process(ctx context.Context, e plan.Event) (Result, error) {
	now := en.now()
	if !e.Active(now) {
		return Result{Skipped: "sudah berakhir"}, nil
	}
	box, ok := plan.Bounds(e, en.policy, en.geo)
	if !ok {
		return Result{Skipped: "tidak menjangkau siapa pun"}, nil
	}
	var res Result
	err := en.store.InTx(ctx, func(ctx context.Context, tx Tx) error {
		res = Result{}
		// Database lebih baru daripada pesan: gempa yang magnitudonya sudah
		// dikoreksi turun, ditarik, atau digabung tidak boleh mengirim
		// peringatan dari angka lamanya. Revisi terbarunya punya pesan sendiri.
		rev, active, err := tx.Current(ctx, e.ID)
		switch {
		case err != nil:
			return err
		case !active:
			res.Skipped = "tidak aktif lagi"
			return nil
		case rev > e.Revision:
			res.Skipped = "ada revisi yang lebih baru"
			return nil
		}
		targets, err := tx.Targets(ctx, e.Kind, box)
		if err != nil {
			return err
		}
		res.Targets = len(targets)
		picked := plan.Select(e, en.policy, en.geo, targets)
		if len(picked) == 0 {
			return nil
		}
		accounts := make([]uuid.UUID, len(picked))
		for i, n := range picked {
			accounts[i] = n.AccountID
		}
		past, err := tx.Histories(ctx, e, en.opts.AftershockWindow, accounts)
		if err != nil {
			return err
		}
		out := make([]plan.Notification, 0, len(picked))
		for _, n := range picked {
			if d, ok := en.opts.Decide(e, n, past[n.AccountID], now); ok {
				out = append(out, d)
				if d.Push() {
					res.Pushed++
				}
			}
		}
		if len(out) == 0 {
			return nil
		}
		res.Saved, err = tx.Save(ctx, e, out)
		return err
	})
	if err != nil {
		return Result{}, err
	}
	// Tanpa ID akun atau nama lokasi: log dikirim ke Grafana Cloud.
	en.log.InfoContext(ctx, "kejadian dinilai", slog.String("event", e.ID.String()), slog.String("kind", string(e.Kind)),
		slog.Int("revision", e.Revision), slog.Bool("drill", e.Drill), slog.String("skipped", res.Skipped),
		slog.Int("targets", res.Targets), slog.Int("saved", res.Saved), slog.Int("pushed", res.Pushed))
	return res, nil
}
