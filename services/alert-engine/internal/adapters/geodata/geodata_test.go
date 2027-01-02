package geodata

import (
	"bytes"
	"os"
	"testing"

	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/geo"
)

func TestEmbedded(t *testing.T) {
	d, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if n, reach := d.Coverage(); n != 38 || (reach != 0 && reach != n) {
		t.Errorf("%d titik pantau, %d punya alur", n, reach)
	}
	// 32.18.05.2001 dan kawan-kawan: kabupaten pesisir harus ada, Kota Bandung tidak.
	prefix := map[string]int{}
	for c := range d.coastal {
		prefix[c[:5]]++
	}
	for _, k := range []string{"32.02", "32.03", "32.05", "32.06", "32.18", "32.09", "32.12", "32.13", "32.15", "32.16", "32.74"} {
		if prefix[k] == 0 {
			t.Errorf("kabupaten/kota pesisir %s kosong", k)
		}
	}
	if len(prefix) != 11 {
		t.Errorf("ada kabupaten/kota yang tidak berpantai: %v", prefix)
	}

	gedungSate, soreang, garut := geo.Point{Lat: -6.9025, Lon: 107.6187}, geo.Point{Lat: -7.0334, Lon: 107.5180}, geo.Point{Lat: -7.2167, Lon: 107.9}
	for _, c := range []struct {
		site string
		p    geo.Point
		want bool
	}{
		{"catchment:cikapundung", gedungSate, true},
		{"catchment:citarik", gedungSate, false},
		{"catchment:ciwidey", soreang, true},
		{"catchment:cirasea", garut, false},
		{"catchment:tidak-ada", gedungSate, false},
	} {
		if got := d.InCatchment(c.site, c.p); got != c.want {
			t.Errorf("%s: %v", c.site, got)
		}
	}
	if len(d.cells) != 7 {
		t.Errorf("%d sub-DAS, seharusnya 7", len(d.cells))
	}
	for site, cells := range d.cells {
		b, ok := d.CatchmentBounds(site)
		for _, c := range cells {
			if !ok || c.Lat < b.South || c.Lat > b.North || c.Lon < b.West || c.Lon > b.East {
				t.Errorf("%s: sel di luar kotak", site)
			}
		}
	}
	// Pusat sel GloFAS bekasi-kota 13 km di utara kota; yang dipakai letak aslinya.
	if p := d.sites["river:bekasi-kota"]; geo.DistanceKm(p, geo.Point{Lat: -6.2383, Lon: 106.9756}) > 3 {
		t.Errorf("bekasi-kota di %+v, jauh dari Kota Bekasi", p)
	}
	if len(d.Reaches("river:citarum-majalaya")) == 0 || d.Reaches("river:tidak-ada") != nil {
		t.Error("alur titik pantau salah")
	}
}

// Titik pantau di sini salinan milik ingest; keduanya harus berubah bersama.
func TestSitesMatchIngest(t *testing.T) {
	want, err := os.ReadFile("../../../../ingest/internal/adapters/sitelist/data/rivers_32.csv")
	if err != nil {
		t.Fatal(err)
	}
	got, err := data.ReadFile("data/titik-sungai-32.csv")
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(want, got) {
		t.Error("titik-sungai-32.csv berbeda dari ingest; jalankan scripts/bangun-geodata-peringatan.py subdas")
	}
}

// Dua sub-DAS tidak pernah berbagi sel, jadi satu lokasi tidak mendapat dua
// peringatan hujan untuk sub-DAS yang berbeda.
func TestCellsDisjoint(t *testing.T) {
	d, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	seen := map[geo.Point]string{}
	for site, cells := range d.cells {
		for _, c := range cells {
			if other, ok := seen[c]; ok {
				t.Errorf("sel %+v milik %s dan %s", c, site, other)
			}
			seen[c] = site
		}
	}
}
