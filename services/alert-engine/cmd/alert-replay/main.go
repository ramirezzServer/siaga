// Command alert-replay memutar gempa historis lewat aturan peringatan dan
// menulis laporannya ke docs/calibration (make alert-replay, PRD T3).
package main

import (
	"encoding/csv"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/ramirezzServer/siaga/services/alert-engine/internal/adapters/geodata"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/app/replay"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/geo"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/plan"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/rule"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "alert-replay:", err)
		os.Exit(1)
	}
}

func run() error {
	catalog := flag.String("katalog", "", "katalog BMKG 2008-2023 (katalog_gempa.csv)")
	dyfi := flag.String("dyfi", "", "dirasakan-dyfi.csv")
	places := flag.String("titik", "", "titik-kabkota-32.csv")
	out := flag.String("keluar", "", "berkas laporan Markdown")
	flag.Parse()
	g, err := geodata.Load()
	if err != nil {
		return err
	}
	o := replay.Options{Policy: rule.DefaultPolicy(), Plan: plan.DefaultOptions(), Geo: g}

	var quakes []replay.Quake
	err = rows(*catalog, func(r row) error {
		at, err := time.Parse("2006/01/02 15:04:05.999", r.s("tgl")+" "+r.s("ot"))
		q := replay.Quake{At: at, Point: geo.Point{Lat: r.f("lat"), Lon: r.f("lon")}, Magnitude: r.f("mag"), DepthKm: r.f("depth")}
		quakes = append(quakes, q)
		return err
	})
	if err != nil {
		return err
	}
	var spots []replay.Place
	err = rows(*places, func(r row) error {
		spots = append(spots, replay.Place{Code: r.s("kode"), Name: r.s("nama"), Point: geo.Point{Lat: r.f("lintang"), Lon: r.f("bujur")}})
		return nil
	})
	if err != nil {
		return err
	}
	var cells []replay.Felt
	err = rows(*dyfi, func(r row) error {
		c := geo.Point{Lat: r.f("lintang_sel"), Lon: r.f("bujur_sel")}
		if c.Lat < -7.9 || c.Lat > -5.7 || c.Lon < 106.3 || c.Lon > 108.9 || r.s("mencurigakan") != "0" {
			return nil
		}
		at, err := time.Parse(time.RFC3339, r.s("waktu_utc"))
		cells = append(cells, replay.Felt{
			Quake: replay.Quake{At: at, Point: geo.Point{Lat: r.f("lintang"), Lon: r.f("bujur")}, Magnitude: r.f("magnitudo"), DepthKm: r.f("kedalaman_km")},
			ID:    r.s("usgs_id"), Cell: c, CDI: r.f("cdi"), Responses: int(r.f("laporan")),
		})
		return err
	})
	if err != nil {
		return err
	}
	if len(quakes) == 0 || len(spots) != 27 || len(cells) == 0 {
		return fmt.Errorf("masukan tidak lengkap: %d gempa, %d titik, %d sel", len(quakes), len(spots), len(cells))
	}
	return os.WriteFile(*out, []byte(report(quakes, spots, cells, o)), 0o644) //nolint:gosec // laporan publik di repo
}

func report(quakes []replay.Quake, spots []replay.Place, cells []replay.Felt, o replay.Options) string {
	var b strings.Builder
	p := func(f string, a ...any) { fmt.Fprintf(&b, f, a...) }
	first, last := quakes[0].At, quakes[0].At
	for _, q := range quakes {
		if q.At.Before(first) {
			first = q.At
		}
		if q.At.After(last) {
			last = q.At
		}
	}
	years := last.Sub(first).Hours() / 24 / 365.25
	counts, invalid := replay.Frequency(quakes, spots, o)
	p("# Replay peringatan gempa\n\nDibuat `make alert-replay` (ADR 0050). Jangan diedit manual.\n\n")
	p("Aturan diputar dengan kode alert-engine yang sebenarnya, termasuk penggabungan gempa dalam 10 menit. Ambang pribadi: bawaan (Waspada ke atas).\n\n")
	p("## Seberapa sering satu lokasi diperingatkan\n\nKatalog BMKG %s sampai %s (%.1f tahun, %d gempa, %d tidak valid). Satu titik wakil per kabupaten/kota. Angka adalah push per tahun.\n\n",
		first.Format("2006-01-02"), last.Format("2006-01-02"), years, len(quakes), invalid)
	p("| Kode | Kabupaten/kota | Waspada | Siaga | Bahaya | Semua | Susulan digabung |\n| --- | --- | ---: | ---: | ---: | ---: | ---: |\n")
	for _, c := range counts {
		y := func(n int) float64 { return float64(n) / years }
		p("| %s | %s | %.1f | %.2f | %.2f | %.1f | %.1f |\n", c.Code, c.Name, y(c.Waspada), y(c.Siaga), y(c.Bahaya), y(c.Waspada+c.Siaga+c.Bahaya), y(c.Merged))
	}
	p("\n## Apakah Siaga dan Bahaya salah sasaran (T3)\n\nDibandingkan dengan laporan warga DYFI USGS 2000–2026 di Jawa Barat, per sel 10 km. Salah sasaran: bertingkat Siaga ke atas, tetapi intensitasnya dilaporkan di bawah 2 (tidak dirasakan). Lemah: 2 sampai 3,5.\n")
	names := map[rule.Level]string{rule.Info: "Info", rule.Waspada: "Waspada", rule.Siaga: "Siaga", rule.Bahaya: "Bahaya"}
	for _, n := range []int{1, 3} {
		by, wrong := replay.Compare(cells, n, o)
		p("\n### Sel dengan minimal %d laporan\n\n| Tingkat | Sel | Tidak dirasakan | Lemah |\n| --- | ---: | ---: | ---: |\n", n)
		for _, a := range by {
			p("| %s | %d | %d | %d |\n", names[a.Level], a.Cells, a.NotFelt, a.Weak)
		}
		if n == 1 {
			continue
		}
		p("\nSiaga/Bahaya yang dilaporkan tidak dirasakan: %d sel.\n", len(wrong))
		if len(wrong) > 0 {
			p("\n| Kejadian | Waktu (UTC) | M | Kedalaman (km) | Jarak (km) | CDI | Laporan |\n| --- | --- | ---: | ---: | ---: | ---: | ---: |\n")
		}
		for _, w := range wrong {
			p("| %s | %s | %.1f | %.0f | %.0f | %.1f | %d |\n", w.ID, w.At.Format("2006-01-02 15.04"), w.Magnitude, w.DepthKm, geo.DistanceKm(w.Point, w.Cell), w.CDI, w.Responses)
		}
	}
	return b.String()
}

type row struct {
	cols map[string]int
	rec  []string
	err  *error
}

func (r row) s(name string) string {
	i, ok := r.cols[name]
	if !ok {
		*r.err = fmt.Errorf("kolom %s tidak ada", name)
		return ""
	}
	return r.rec[i]
}

func (r row) f(name string) float64 {
	v, err := strconv.ParseFloat(r.s(name), 64)
	if err != nil && *r.err == nil {
		*r.err = fmt.Errorf("kolom %s: %w", name, err)
	}
	return v
}

func rows(path string, fn func(row) error) error {
	f, err := os.Open(path) //nolint:gosec // jalur dari argumen perintah
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()
	rd := csv.NewReader(f)
	rd.Comment = '#'
	head, err := rd.Read()
	if err != nil {
		return fmt.Errorf("%s: %w", path, err)
	}
	cols := map[string]int{}
	for i, h := range head {
		cols[h] = i
	}
	for {
		rec, err := rd.Read()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err == nil {
			var cell error
			err = errors.Join(fn(row{cols, rec, &cell}), cell)
		}
		if err != nil {
			return fmt.Errorf("%s: %w", path, err)
		}
	}
}
