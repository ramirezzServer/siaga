//go:build integration

package postgres_test

import (
	"bytes"
	"context"
	"math"
	"os"
	"slices"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Fungsi sumber tile Martin (migrasi 00010, ADR 0033). Data uji memakai
// wilayah provinsi 99 dari pool(t), kejadian tahun 2001, dan ID khusus untuk
// titik pantau serta titik panas, jadi data nyata di database dev tidak
// tersentuh. Fungsi dipanggil sebagai siaga_tiles (role Martin), sehingga
// test ini juga memeriksa hak aksesnya.

const (
	tileEventA = "a1e00000-0000-4000-8000-00000000000a" // gempa aktif, Siaga
	tileEventB = "a1e00000-0000-4000-8000-00000000000b" // digabung ke A
	tileEventC = "a1e00000-0000-4000-8000-00000000000c" // ditarik sumber
	tileEventD = "a1e00000-0000-4000-8000-00000000000d" // latihan
	tileEventE = "a1e00000-0000-4000-8000-00000000000e" // cuaca, kedaluwarsa sebelum hari uji
	tileEventF = "a1e00000-0000-4000-8000-00000000000f" // cuaca aktif, Waspada
	tileEventG = "a1e00000-0000-4000-8000-000000000010" // banjir aktif di titik pantau uji

	tileRiverSite = "river:uji-tile"
	tileHotspotIn = "VIIRS_NOAA20_NRT:20010102T0400:-7.00123:107.00456"
	// Lebih dari 24 jam sebelum tileAt.
	tileHotspotOld = "VIIRS_NOAA20_NRT:20010101T0200:-7.00123:107.00456"
)

var (
	tileEventIDs = []string{tileEventA, tileEventB, tileEventC, tileEventD, tileEventE, tileEventF, tileEventG}
	tileAt       = time.Date(2001, 1, 2, 6, 0, 0, 0, time.UTC)
)

// tileXY mengembalikan koordinat tile Web Mercator yang memuat (lon, lat).
func tileXY(lon, lat float64, z int) (x, y int) {
	n := math.Exp2(float64(z))
	x = int((lon + 180) / 360 * n)
	rad := lat * math.Pi / 180
	y = int((1 - math.Log(math.Tan(rad)+1/math.Cos(rad))/math.Pi) / 2 * n)
	return x, y
}

// tilePools menyiapkan data uji lewat siaga_geo dan mengembalikan pool
// siaga_tiles untuk memanggil fungsi tile.
func tilePools(t *testing.T) (geo, tiles *pgxpool.Pool) {
	t.Helper()
	url := os.Getenv("SIAGA_TEST_TILES_DATABASE_URL")
	if url == "" {
		t.Skip("SIAGA_TEST_TILES_DATABASE_URL tidak diisi")
	}
	geo = pool(t) // membersihkan kejadian 2001 dan menyiapkan wilayah 99
	ctx := context.Background()
	clean := func() {
		for _, q := range []struct {
			sql string
			arg any
		}{
			{`DELETE FROM ts.hotspot WHERE id = ANY($1)`, []string{tileHotspotIn, tileHotspotOld}},
			{`DELETE FROM hazard.flood WHERE site_id = $1`, tileRiverSite},
			{`DELETE FROM ts.site WHERE id = $1`, tileRiverSite},
		} {
			if _, err := geo.Exec(ctx, q.sql, q.arg); err != nil {
				t.Fatalf("%s: %v", q.sql, err)
			}
		}
	}
	clean()
	t.Cleanup(func() {
		clean()
		_, _ = geo.Exec(context.Background(), `UPDATE hazard.event SET merged_into = NULL, status = 'expired' WHERE id = ANY($1) AND status = 'merged'`, tileEventIDs)
		_, _ = geo.Exec(context.Background(), `DELETE FROM hazard.event WHERE id = ANY($1)`, tileEventIDs)
	})
	seedTiles(t, geo)

	tiles, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(tiles.Close)
	return geo, tiles
}

func seedTiles(t *testing.T, p *pgxpool.Pool) {
	t.Helper()
	ctx := context.Background()
	const ev = `INSERT INTO hazard.event (id, kind, status, merged_into, level, primary_source, source_event_id,
	  occurred_at, detected_at, expires_at, location, area, title, summary, drill, revision, content_sha256, ended_at)
	VALUES ($1, $2, $3, $4, $5, 'bmkg', $6, $7, $7, $8, ST_SetSRID(ST_MakePoint($9, $10), 4326),
	  CASE WHEN $11::double precision > 0
	    THEN ST_Multi(ST_Buffer(ST_SetSRID(ST_MakePoint($9, $10), 4326)::geography, $11)::geometry) END,
	  $12, '', $13, 1, decode(repeat('ab', 32), 'hex'), $14)`
	h := func(day, hour int) time.Time { return time.Date(2001, 1, day, hour, 0, 0, 0, time.UTC) }
	var null *time.Time
	ended := func(tm time.Time) *time.Time { return &tm }
	rows := [][]any{
		{tileEventA, "quake", "active", nil, 3, "tile-a", h(2, 3), h(3, 3), 107.0, -7.0, 20000.0, "Gempa uji tile", false, null},
		{tileEventB, "quake", "merged", tileEventA, 4, "tile-b", h(2, 3), h(3, 3), 107.001, -7.001, 0.0, "Gempa uji gabungan", false, ended(h(2, 4))},
		{tileEventC, "quake", "retracted", nil, 2, "tile-c", h(2, 1), h(3, 1), 107.0, -7.0, 0.0, "Gempa uji ditarik", false, ended(h(2, 2))},
		{tileEventD, "quake", "active", nil, 4, "tile-d", h(2, 1), h(3, 1), 107.0, -7.0, 0.0, "Latihan uji", true, null},
		{tileEventE, "weather", "expired", nil, 2, "tile-e", time.Date(2000, 12, 31, 12, 0, 0, 0, time.UTC), h(1, 0), 107.0, -7.0, 5000.0, "Cuaca uji lama", false, ended(h(1, 0))},
		{tileEventF, "weather", "active", nil, 2, "tile-f", h(2, 2), h(3, 0), 107.0, -7.0, 5000.0, "Cuaca uji", false, null},
		{tileEventG, "flood", "active", nil, 3, "tile-g", h(2, 0), h(5, 0), 107.005, -6.995, 0.0, "Banjir uji", false, null},
	}
	// B digabung ke A: A harus ada dulu.
	for _, r := range rows {
		if _, err := p.Exec(ctx, ev, r...); err != nil {
			t.Fatalf("kejadian %v: %v", r[0], err)
		}
	}
	for _, q := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO hazard.quake (event_id, magnitude, depth_km, felt_radius_km, tsunami) VALUES ($1, 5.6, 10, 20, 'none')`, []any{tileEventA}},
		{`INSERT INTO hazard.impact_region (event_id, region_code, distance_km, level, within_felt) VALUES
		    ($1, '99.01.01.2001', 0.5, 3, true), ($1, '99.01.01.2002', 40, 2, false),
		    ($2, '99.01.01.2001', 0, 2, false), ($3, '99.01.01.2002', 40, 4, true)`, []any{tileEventA, tileEventF, tileEventB}},
		{`INSERT INTO ts.site (id, kind, name, river, location, first_seen_at)
		    VALUES ($1, 'river', 'Pos Uji Tile', 'Ci Uji', ST_SetSRID(ST_MakePoint(107.005, -6.995), 4326), '2001-01-01T00:00:00Z')`, []any{tileRiverSite}},
		{`INSERT INTO hazard.flood (event_id, indicator, site_id, site_name, river, model, issued_at, outlook_level,
		    possible, peak_date, max_level, opened_at, last_exceeded_at, thresholds)
		  VALUES ($1, 'discharge', $2, 'Pos Uji Tile', 'Ci Uji', 'glofas_v4', '2001-01-02T00:00:00Z', 3, false, '2001-01-03T00:00:00Z', 4,
		    '2001-01-02T00:00:00Z', '2001-01-02T00:00:00Z', '{10,20,30,40}')`, []any{tileEventG, tileRiverSite}},
		{
			`INSERT INTO ts.hotspot (id, detected_at, product, satellite, instrument, location, confidence, brightness_k,
		    frp_mw, scan_km, track_km, daytime, version, first_fetched_at)
		  SELECT id, at, 'VIIRS_NOAA20_NRT', 'N20', 'VIIRS', ST_SetSRID(ST_MakePoint(107.00456, -7.00123), 4326),
		    'nominal', 330, 5.5, 0.4, 0.4, true, '2.0NRT', at + interval '3 hours'
		  FROM (VALUES ($1, '2001-01-02T04:00:00Z'::timestamptz), ($2, '2001-01-01T02:00:00Z'::timestamptz)) v (id, at)`,
			[]any{tileHotspotIn, tileHotspotOld},
		},
	} {
		if _, err := p.Exec(ctx, q.sql, q.args...); err != nil {
			t.Fatalf("%s: %v", q.sql, err)
		}
	}
}

func collect[T any](t *testing.T, p *pgxpool.Pool, sql string, args ...any) []T {
	t.Helper()
	rows, err := p.Query(context.Background(), sql, args...)
	if err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[T])
	if err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
	return out
}

func tileBytes(t *testing.T, p *pgxpool.Pool, sql string, args ...any) []byte {
	t.Helper()
	var b []byte
	if err := p.QueryRow(context.Background(), sql, args...).Scan(&b); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
	return b
}

func TestTileRegion(t *testing.T) {
	_, tiles := tilePools(t)
	type row struct {
		Code     string
		Kind     string
		Level    int16
		HasGeom  bool
		HasLabel bool
	}
	q := `SELECT code, kind, level, geom IS NOT NULL, label IS NOT NULL FROM ref.tile_region_features($1, $2, $3) WHERE code LIKE '99%'`
	for _, tc := range []struct {
		z     int
		level int16
		want  []string
	}{
		{3, 1, []string{"99"}},
		{7, 2, []string{"99.01"}},
		{9, 3, []string{"99.01.01"}},
		{12, 4, []string{"99.01.01.2001"}},
	} {
		x, y := tileXY(107.0, -7.0, tc.z)
		rows := collect[row](t, tiles, q, tc.z, x, y)
		var codes []string
		for _, r := range rows {
			if r.Level != tc.level || !r.HasGeom {
				t.Errorf("z%d: %+v, ingin tingkat %d bergeometri", tc.z, r, tc.level)
			}
			codes = append(codes, r.Code)
		}
		if !slices.Equal(codes, tc.want) {
			t.Errorf("z%d %d/%d: %v, ingin %v", tc.z, x, y, codes, tc.want)
		}
		if tc.z == 12 && (len(rows) != 1 || rows[0].Kind != "desa" || !rows[0].HasLabel) {
			t.Errorf("z12: %+v, ingin desa dengan titik label", rows)
		}
	}
	x, y := tileXY(107.0, -7.0, 12)
	b := tileBytes(t, tiles, `SELECT ref.tile_region($1, $2, $3)`, 12, x, y)
	for _, layer := range []string{"wilayah", "wilayah_label", "99.01.01.2001"} {
		if !bytes.Contains(b, []byte(layer)) {
			t.Errorf("tile wilayah tidak memuat %q (%d byte)", layer, len(b))
		}
	}
}

func TestTileEvent(t *testing.T) {
	_, tiles := tilePools(t)
	type row struct {
		ID        string
		Level     int16
		HasArea   bool
		Magnitude *float64
		Occurred  int64
	}
	q := `SELECT id, level, area IS NOT NULL, magnitude, occurred_at FROM hazard.tile_event_features($1, $2, $3, $4) WHERE id = ANY($5)`
	z := 10
	x, y := tileXY(107.0, -7.0, z)
	ids := func(at *time.Time) []string {
		var out []string
		for _, r := range collect[row](t, tiles, q, z, x, y, at, tileEventIDs) {
			out = append(out, r.ID)
		}
		return out
	}
	at := func(tm time.Time) *time.Time { return &tm }
	for _, tc := range []struct {
		name string
		at   *time.Time
		want []string
	}{
		// Urut naik tingkat lalu waktu: F (Waspada), G (Siaga, 00.00), A (Siaga, 03.00).
		// B digabung, C ditarik, D latihan, E sudah kedaluwarsa.
		{"hari uji", at(tileAt), []string{tileEventF, tileEventG, tileEventA}},
		{"sebelum gempa", at(time.Date(2001, 1, 2, 2, 30, 0, 0, time.UTC)), []string{tileEventF, tileEventG}},
		{"setelah gempa kedaluwarsa", at(time.Date(2001, 1, 3, 4, 0, 0, 0, time.UTC)), []string{tileEventG}},
		{"kejadian kedaluwarsa tetap tampil di masanya", at(time.Date(2000, 12, 31, 18, 0, 0, 0, time.UTC)), []string{tileEventE}},
		{"tanpa waktu (parameter at tidak valid)", nil, nil},
	} {
		if got := ids(tc.at); !slices.Equal(got, tc.want) {
			t.Errorf("%s: %v, ingin %v", tc.name, got, tc.want)
		}
	}
	rows := collect[row](t, tiles, q, z, x, y, tileAt, []string{tileEventA})
	if len(rows) != 1 || !rows[0].HasArea || rows[0].Magnitude == nil || *rows[0].Magnitude != 5.6 ||
		rows[0].Occurred != time.Date(2001, 1, 2, 3, 0, 0, 0, time.UTC).Unix() {
		t.Errorf("gempa A: %+v", rows)
	}

	// Lewat parameter query Martin.
	b := tileBytes(t, tiles, `SELECT hazard.tile_event($1, $2, $3, json_build_object('at', $4::text))`, z, x, y, "2001-01-02T13:00:00+07:00")
	for _, s := range []string{"kejadian", "kejadian_area", tileEventA, "Gempa uji tile"} {
		if !bytes.Contains(b, []byte(s)) {
			t.Errorf("tile kejadian tidak memuat %q (%d byte)", s, len(b))
		}
	}
	for _, bad := range []string{"besok", "2001-01-02", "2001-02-30T00:00:00Z", "2001-01-02T06:00:00"} {
		if b := tileBytes(t, tiles, `SELECT hazard.tile_event($1, $2, $3, json_build_object('at', $4::text))`, z, x, y, bad); len(b) != 0 {
			t.Errorf("at=%q: %d byte, ingin tile kosong", bad, len(b))
		}
	}
}

func TestTileImpact(t *testing.T) {
	_, tiles := tilePools(t)
	type row struct {
		Code       string
		Level      int16
		EventID    string
		Events     int32
		WithinFelt bool
	}
	q := `SELECT code, level, event_id, events, within_felt FROM hazard.tile_impact_features($1, $2, $3, $4) WHERE code LIKE '99.%' ORDER BY code`
	z := 9
	// Desa Pusat: A (Siaga) dan F (Waspada); Desa Selatan: hanya A, karena B sudah digabung.
	// Tile diambil di tiap desa; tile tetangga bisa ikut memuat desa lain
	// karena buffer 64 piksel, jadi yang dicek baris desa itu sendiri.
	for _, tc := range []struct {
		lat  float64
		want row
	}{
		{-7.0, row{"99.01.01.2001", 3, tileEventA, 2, true}},
		{-7.36, row{"99.01.01.2002", 2, tileEventA, 1, false}},
	} {
		x, y := tileXY(107.0, tc.lat, z)
		got := collect[row](t, tiles, q, z, x, y, tileAt)
		i := slices.IndexFunc(got, func(r row) bool { return r.Code == tc.want.Code })
		if i < 0 || got[i] != tc.want {
			t.Errorf("z%d/%d/%d: %+v, ingin memuat %+v", z, x, y, got, tc.want)
		}
	}
	x, y := tileXY(107.0, -7.0, z)
	if got := collect[row](t, tiles, q, z, x, y, time.Date(2001, 1, 3, 4, 0, 0, 0, time.UTC)); len(got) != 0 {
		t.Errorf("setelah semua kejadian berakhir: %+v", got)
	}
	// Di bawah z9 lapisan ini kosong (ribuan poligon per tile).
	if x8, y8 := tileXY(107.0, -7.0, 8); len(collect[row](t, tiles, q, 8, x8, y8, tileAt)) != 0 {
		t.Error("z8 harus kosong")
	}
	b := tileBytes(t, tiles, `SELECT hazard.tile_impact($1, $2, $3, json_build_object('at', $4::text))`, z, x, y, "2001-01-02T06:00:00Z")
	if !bytes.Contains(b, []byte("terdampak")) || !bytes.Contains(b, []byte("Desa Pusat")) {
		t.Errorf("tile terdampak: %d byte", len(b))
	}
}

func TestTileRiver(t *testing.T) {
	_, tiles := tilePools(t)
	type row struct {
		ID           string
		SiteKind     string
		HasThreshold bool
		Level        int16
		EventID      *string
	}
	q := `SELECT id, site_kind, has_threshold, level, event_id FROM hazard.tile_river_features($1, $2, $3, $4) WHERE id = $5`
	z := 10
	x, y := tileXY(107.005, -6.995, z)
	got := collect[row](t, tiles, q, z, x, y, tileAt, tileRiverSite)
	if len(got) != 1 || got[0].SiteKind != "river" || got[0].HasThreshold || got[0].Level != 3 ||
		got[0].EventID == nil || *got[0].EventID != tileEventG {
		t.Errorf("saat banjir: %+v", got)
	}
	got = collect[row](t, tiles, q, z, x, y, time.Date(2001, 1, 6, 0, 0, 0, 0, time.UTC), tileRiverSite)
	if len(got) != 1 || got[0].Level != 0 || got[0].EventID != nil {
		t.Errorf("setelah banjir berakhir: %+v", got)
	}
	b := tileBytes(t, tiles, `SELECT hazard.tile_river($1, $2, $3, json_build_object('at', $4::text))`, z, x, y, "2001-01-02T06:00:00Z")
	if !bytes.Contains(b, []byte("sungai")) || !bytes.Contains(b, []byte("Pos Uji Tile")) {
		t.Errorf("tile sungai: %d byte", len(b))
	}
}

func TestTileHotspot(t *testing.T) {
	_, tiles := tilePools(t)
	type row struct {
		ID       string
		Detected int64
		EventID  *string
	}
	q := `SELECT id, detected_at, event_id FROM ts.tile_hotspot_features($1, $2, $3, $4) WHERE id = ANY($5)`
	z := 10
	x, y := tileXY(107.00456, -7.00123, z)
	ids := []string{tileHotspotIn, tileHotspotOld}
	got := collect[row](t, tiles, q, z, x, y, tileAt, ids)
	if len(got) != 1 || got[0].ID != tileHotspotIn || got[0].EventID != nil ||
		got[0].Detected != time.Date(2001, 1, 2, 4, 0, 0, 0, time.UTC).Unix() {
		t.Errorf("24 jam sebelum %v: %+v", tileAt, got)
	}
	if got := collect[row](t, tiles, q, z, x, y, time.Date(2001, 1, 2, 3, 59, 0, 0, time.UTC), ids); len(got) != 0 {
		t.Errorf("sebelum deteksi: %+v", got)
	}
	b := tileBytes(t, tiles, `SELECT ts.tile_hotspot($1, $2, $3, json_build_object('at', $4::text))`, z, x, y, "2001-01-02T06:00:00Z")
	if !bytes.Contains(b, []byte("titik_api")) || !bytes.Contains(b, []byte(tileHotspotIn)) {
		t.Errorf("tile titik api: %d byte", len(b))
	}
}

// Fungsi tile hanya untuk Martin: role layanan lain tidak boleh memanggilnya.
func TestTileGrants(t *testing.T) {
	geo, _ := tilePools(t)
	for _, fn := range []string{
		"ref.tile_region(integer, integer, integer)",
		"hazard.tile_event(integer, integer, integer, json)",
		"hazard.tile_impact(integer, integer, integer, json)",
		"hazard.tile_river(integer, integer, integer, json)",
		"ts.tile_hotspot(integer, integer, integer, json)",
	} {
		for role, want := range map[string]bool{"siaga_tiles": true, "siaga_core": false, "siaga_alert": false} {
			var ok bool
			if err := geo.QueryRow(context.Background(), `SELECT has_function_privilege($1, $2, 'EXECUTE')`, role, fn).Scan(&ok); err != nil {
				t.Fatal(err)
			}
			if ok != want {
				t.Errorf("%s EXECUTE %s = %v, ingin %v", role, fn, ok, want)
			}
		}
	}
}
