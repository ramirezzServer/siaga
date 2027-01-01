//go:build integration

package postgres_test

import (
	"context"
	"testing"
	"time"

	"github.com/ramirezzServer/siaga/services/geo-processor/internal/adapters/postgres"
	"github.com/ramirezzServer/siaga/services/geo-processor/internal/domain/series"
	"github.com/ramirezzServer/siaga/services/geo-processor/internal/ports"
)

// Transaksi yang menulis baris hypertable tidak boleh memegang ROW EXCLUSIVE
// di ts.site: pembukaan chunk baru butuh SHARE ROW EXCLUSIVE di sana, dan dua
// transaksi yang sama-sama memegangnya saling mengunci (ADR 0035).
//
// Test menahan tulisan di tabel datanya, lalu membaca kunci yang sedang
// dipegang penulis yang tertahan. Urutannya pasti, tidak bergantung pada
// kebetulan dua chunk dibuka bersamaan.
func TestSeriesWriteHoldsNoSiteLock(t *testing.T) {
	p := seriesPool(t)
	store := postgres.NewSeriesStore(p)
	now := time.Now().UTC().Truncate(time.Hour)
	day := now.Truncate(24 * time.Hour)

	run := func(id string, kind series.SiteKind, ds series.Dataset) series.Run {
		loc := series.Point{Lat: -11.5, Lon: 141.5}
		r := series.Run{
			Site: series.Site{ID: id, Kind: kind, Location: loc}, Dataset: ds, Source: series.SourceOpenMeteo,
			Model: "uji", Cell: loc, IssuedAt: now, FetchedAt: now,
		}
		if kind == series.SiteRiver {
			r.Site.Name, r.Site.River = "Titik Uji", "Sungai Uji"
		}
		return r
	}

	for table, save := range map[string]func(context.Context) (ports.SeriesResult, error){
		"ts.weather_forecast": func(ctx context.Context) (ports.SeriesResult, error) {
			return store.SaveWeather(ctx, series.WeatherRun{
				Run: run(gridSite, series.SiteGrid, series.Weather), Steps: []series.WeatherStep{{ValidTime: now, TemperatureC: fp(20)}},
			})
		},
		"ts.aq_forecast": func(ctx context.Context) (ports.SeriesResult, error) {
			return store.SaveAirQuality(ctx, series.AirQualityRun{
				Run: run(gridSite, series.SiteGrid, series.AirQuality), Steps: []series.AirQualityStep{{ValidTime: now, PM25: fp(10)}},
			})
		},
		"ts.river_discharge": func(ctx context.Context) (ports.SeriesResult, error) {
			return store.SaveDischarge(ctx, series.DischargeRun{
				Run: run(riverSite, series.SiteRiver, series.Discharge), Steps: []series.DischargeStep{{ValidDate: day, Discharge: fp(5)}},
			})
		},
	} {
		t.Run(table, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
			defer cancel()
			blocker, err := p.Begin(ctx)
			if err != nil {
				t.Fatal(err)
			}
			defer func() { _ = blocker.Rollback(context.WithoutCancel(ctx)) }()
			if _, err := blocker.Exec(ctx, "LOCK TABLE "+table+" IN SHARE ROW EXCLUSIVE MODE"); err != nil {
				t.Fatal(err)
			}

			type outcome struct {
				res ports.SeriesResult
				err error
			}
			done := make(chan outcome, 1)
			go func() {
				res, err := save(ctx)
				done <- outcome{res, err}
			}()

			// Tunggu sampai penulis tertahan oleh kunci di atas.
			var pid int32
			for pid == 0 {
				select {
				case o := <-done:
					t.Fatalf("penulis selesai sebelum tertahan: %+v", o)
				case <-ctx.Done():
					t.Fatal("penulis tidak pernah tertahan")
				case <-time.After(20 * time.Millisecond):
				}
				if err := blocker.QueryRow(ctx, `SELECT coalesce(max(a.pid), 0) FROM pg_stat_activity a
					WHERE a.datname = current_database() AND pg_backend_pid() = ANY (pg_blocking_pids(a.pid))`).Scan(&pid); err != nil {
					t.Fatal(err)
				}
			}
			var held bool
			if err := blocker.QueryRow(ctx, `SELECT EXISTS (SELECT FROM pg_locks
				WHERE pid = $1 AND granted AND relation = 'ts.site'::regclass AND mode = 'RowExclusiveLock')`, pid).Scan(&held); err != nil {
				t.Fatal(err)
			}
			if held {
				t.Errorf("transaksi yang menulis %s masih memegang ROW EXCLUSIVE di ts.site", table)
			}
			if err := blocker.Rollback(ctx); err != nil {
				t.Fatal(err)
			}
			if o := <-done; o.err != nil || o.res.Inserted != 1 {
				t.Fatalf("simpan %s = %+v", table, o)
			}
		})
	}
}
