package h3cell

import (
	"encoding/csv"
	"errors"
	"math"
	"os"
	"strconv"
	"testing"
)

// testdata/cells.csv: sel acak resolusi 2–6 (sepertiganya di Jawa Barat)
// beserta pusatnya menurut library H3 4.5 (paket Python h3).
func TestCenterMatchesH3(t *testing.T) {
	f, err := os.Open("testdata/cells.csv")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = f.Close() }()
	rows, err := csv.NewReader(f).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	seen := map[int]int{}
	for _, r := range rows {
		c, err := Parse(r[0])
		if err != nil {
			t.Fatal(err)
		}
		if c.String() != r[0] {
			t.Fatalf("String() = %s, ingin %s", c, r[0])
		}
		lat, lon := c.Center()
		wantLat, _ := strconv.ParseFloat(r[1], 64)
		wantLon, _ := strconv.ParseFloat(r[2], 64)
		if math.Abs(lat-wantLat) > 1e-7 || math.Abs(math.Remainder(lon-wantLon, 360)) > 1e-7 {
			t.Errorf("%s (res %d) = %.9f,%.9f, ingin %s,%s", c, c.Resolution(), lat, lon, r[1], r[2])
		}
		seen[c.Resolution()]++
	}
	for r := MinResolution; r <= MaxResolution; r++ {
		if seen[r] < 50 {
			t.Errorf("hanya %d sel uji di resolusi %d", seen[r], r)
		}
	}
}

func TestParseRejects(t *testing.T) {
	for name, s := range map[string]string{
		"kosong":            "",
		"bukan hex":         "868c1479ffffffz",
		"terlalu pendek":    "868c1479ffffff",
		"terlalu panjang":   "0868c1479fffffff",
		"resolusi 1":        "818c3ffffffffff",
		"resolusi 7":        "878c14799ffffff",
		"bukan mode sel":    "168c1479fffffff",
		"sel dasar 122":     "82f507fffffffff",
		"pentagon":          "820807fffffffff",
		"digit tak terisi":  "868c147ffffffff",
		"sisa tidak kosong": "868c1479ffffff0",
	} {
		if c, err := Parse(s); !errors.Is(err, ErrInvalid) {
			t.Errorf("%s: %q diterima sebagai %v (err %v)", name, s, c, err)
		}
	}
}

func FuzzParse(f *testing.F) {
	f.Add("868c1479fffffff")
	f.Add("820807fffffffff")
	f.Fuzz(func(t *testing.T, s string) {
		c, err := Parse(s)
		if err != nil {
			return
		}
		lat, lon := c.Center()
		if math.IsNaN(lat) || math.Abs(lat) > 90 || math.IsNaN(lon) || math.Abs(lon) > 180 {
			t.Fatalf("%s berpusat di %v,%v", s, lat, lon)
		}
		if r := c.RadiusKm(); r <= 0 {
			t.Fatalf("%s beradius %v", s, r)
		}
	})
}
