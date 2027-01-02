package quake

import (
	"bytes"
	"flag"
	"fmt"
	"os"
	"testing"
)

var updateShared = flag.Bool("update", false, "tulis ulang contracts/testdata/tingkat-gempa.csv")

// Tabel tingkat per jarak dipakai bersama alert-engine, yang menghitung tingkat
// per lokasi tersimpan dari pesan hazard.quake.* (ADR 0048). Bila aturan di sini
// berubah, jalankan dengan -update lalu samakan rule.DefaultPolicy di alert-engine.
func TestSharedLevelTable(t *testing.T) {
	const path = "../../../../../contracts/testdata/tingkat-gempa.csv"
	p := DefaultPolicy()
	var b bytes.Buffer
	b.WriteString("# Tingkat gempa per lokasi; ditulis test quake.TestSharedLevelTable di geo-processor (-update).\n")
	b.WriteString("magnitudo,kedalaman_km,radius_permukaan_km,jarak_km,tingkat\n")
	for _, m := range []float64{2.5, 3, 4, 4.4, 4.5, 4.9, 5, 5.5, 5.9, 6, 7, 8.5} {
		for _, h := range []float64{5, 10, 60, 150, 600} {
			_, r := p.FeltRadius(m, h)
			for _, d := range []float64{0, 10, 49.9, 50, 50.1, r * 0.999, r * 1.001, 99.9, 100, 100.1, 400, 999} {
				fmt.Fprintf(&b, "%g,%g,%.6f,%.6f,%d\n", m, h, r, d, p.LevelAt(m, h, d))
			}
		}
	}
	if *updateShared {
		if err := os.WriteFile(path, b.Bytes(), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	want, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(want, b.Bytes()) {
		t.Fatal("aturan tingkat gempa berubah dari tabel bersama; lihat komentar test ini")
	}
}
