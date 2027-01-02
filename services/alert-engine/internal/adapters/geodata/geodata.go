// Package geodata memuat data geografi aturan peringatan yang disematkan ke
// binary: desa pesisir, sel sub-DAS, titik pantau, dan alur sungai (ADR 0048).
// Dibangun scripts/bangun-geodata-peringatan.py.
package geodata

import (
	"embed"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strconv"
	"strings"

	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/geo"
)

//go:embed data/*.csv
var data embed.FS

// Setengah ukuran sel model ECMWF IFS 9 km (derajat).
const halfLat, halfLon = 0.0352, 0.0380

// Data memenuhi rule.Geography.
type Data struct {
	coastal map[string]bool
	cells   map[string][]geo.Point
	sites   map[string]geo.Point
	reaches map[string][]geo.Line
}

// Load membaca dan memeriksa data yang disematkan. Data rusak menghentikan
// layanan saat start, bukan saat bencana.
func Load() (*Data, error) {
	d := &Data{coastal: map[string]bool{}, cells: map[string][]geo.Point{}, sites: map[string]geo.Point{}, reaches: map[string][]geo.Line{}}
	code := regexp.MustCompile(`^32\.\d{2}\.\d{2}\.\d{4}$`)
	err := errors.Join(
		each("desa-pesisir-32.csv", 4, func(r []string) error {
			if !code.MatchString(r[0]) {
				return errors.New("kode desa tidak valid")
			}
			d.coastal[r[0]] = true
			return nil
		}),
		each("sel-sub-das-32.csv", 4, func(r []string) error {
			p, err := point(r[1], r[2])
			d.cells["catchment:"+r[0]] = append(d.cells["catchment:"+r[0]], p)
			return err
		}),
		each("titik-sungai-32.csv", 5, func(r []string) (err error) {
			d.sites["river:"+r[0]], err = point(r[3], r[4])
			return err
		}),
		each("letak-sungai-32.csv", 4, func(r []string) (err error) {
			if _, ok := d.sites["river:"+r[0]]; !ok {
				return fmt.Errorf("titik tidak dikenal %s", r[0])
			}
			d.sites["river:"+r[0]], err = point(r[1], r[2])
			return err
		}),
		each("ruas-sungai-32.csv", 2, func(r []string) error {
			var l geo.Line
			for pair := range strings.SplitSeq(r[1], ";") {
				lat, lon, _ := strings.Cut(pair, " ")
				p, err := point(lat, lon)
				if err != nil {
					return err
				}
				l = append(l, p)
			}
			d.reaches["river:"+r[0]] = append(d.reaches["river:"+r[0]], l)
			return nil
		}),
	)
	if err != nil {
		return nil, fmt.Errorf("data geografi: %w", err)
	}
	if len(d.coastal) == 0 || len(d.cells) == 0 || len(d.sites) == 0 {
		return nil, errors.New("data geografi kosong")
	}
	for site, lines := range d.reaches {
		at, ok := d.sites[site]
		if !ok {
			return nil, fmt.Errorf("data geografi: alur untuk titik yang tidak dikenal %s", site)
		}
		for _, l := range lines {
			for _, p := range l {
				// Salah tulis satu angka bisa membangunkan kabupaten lain.
				if geo.DistanceKm(at, p) > 10 {
					return nil, fmt.Errorf("data geografi: alur %s lebih dari 10 km dari titiknya", site)
				}
			}
		}
	}
	return d, nil
}

func each(name string, fields int, fn func([]string) error) error {
	f, err := data.Open("data/" + name)
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()
	r := csv.NewReader(f)
	r.Comment, r.FieldsPerRecord = '#', fields
	if _, err := r.Read(); err != nil { // kepala kolom
		return fmt.Errorf("%s: %w", name, err)
	}
	for {
		rec, err := r.Read()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err == nil {
			err = fn(rec)
		}
		if err != nil {
			line, _ := r.FieldPos(0)
			return fmt.Errorf("%s baris %d: %w", name, line, err)
		}
	}
}

func point(lat, lon string) (geo.Point, error) {
	a, err1 := strconv.ParseFloat(lat, 64)
	o, err2 := strconv.ParseFloat(lon, 64)
	p := geo.Point{Lat: a, Lon: o}
	if err1 != nil || err2 != nil || !(a > -8.5 && a < -5 && o > 105.5 && o < 109.5) {
		return p, fmt.Errorf("koordinat %q %q di luar Jawa Barat", lat, lon)
	}
	return p, nil
}

// Coastal melaporkan apakah desa/kelurahan berada di pesisir.
func (d *Data) Coastal(region string) bool { return d.coastal[region] }

// Reaches mengembalikan alur sungai titik pantau, atau titiknya sendiri bila
// alurnya belum tersedia.
func (d *Data) Reaches(site string) []geo.Line {
	if l, ok := d.reaches[site]; ok {
		return l
	}
	if p, ok := d.sites[site]; ok {
		return []geo.Line{{p}}
	}
	return nil
}

// InCatchment melaporkan apakah p di sel hujan milik sub-DAS.
func (d *Data) InCatchment(site string, p geo.Point) bool {
	for _, c := range d.cells[site] {
		if abs(p.Lat-c.Lat) <= halfLat && abs(p.Lon-c.Lon) <= halfLon {
			return true
		}
	}
	return false
}

// CatchmentBounds adalah kotak pembatas semua sel sub-DAS.
func (d *Data) CatchmentBounds(site string) (b geo.Box, ok bool) {
	for _, c := range d.cells[site] {
		q := geo.Box{South: c.Lat - halfLat, West: c.Lon - halfLon, North: c.Lat + halfLat, East: c.Lon + halfLon}
		if ok {
			q = b.Union(q)
		}
		b, ok = q, true
	}
	return b, ok
}

// Coverage adalah jumlah titik pantau dan berapa yang sudah punya alur.
func (d *Data) Coverage() (sites, withReach int) { return len(d.sites), len(d.reaches) }

func abs(v float64) float64 { return max(v, -v) }
