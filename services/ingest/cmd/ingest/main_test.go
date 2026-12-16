package main

import (
	"log/slog"
	"maps"
	"slices"
	"testing"
	"time"

	"github.com/ramirezzServer/siaga/services/ingest/internal/adapters/archiveurl"
	"github.com/ramirezzServer/siaga/services/ingest/internal/adapters/nopub"
	"github.com/ramirezzServer/siaga/services/ingest/internal/adapters/pollstatus"
	"github.com/ramirezzServer/siaga/services/ingest/internal/adapters/sysclock"
	"github.com/ramirezzServer/siaga/services/ingest/internal/ports"
)

func lookup(m map[string]string) func(string) (string, bool) {
	return func(k string) (string, bool) { v, ok := m[k]; return v, ok }
}

func TestConfig(t *testing.T) {
	s, err := config(lookup(map[string]string{"INGEST_CONNECTORS": " bmkg-autogempa, ,usgs-2.5-day ", "LOG_LEVEL": "debug"}))
	if err != nil {
		t.Fatal(err)
	}
	if len(s.connectors) != 2 || s.connectors[1] != "usgs-2.5-day" || s.logLevel != slog.LevelDebug || s.natsURL == "" {
		t.Fatalf("%+v", s)
	}
	if _, err := config(lookup(map[string]string{"LOG_LEVEL": "cerewet"})); err == nil {
		t.Fatal("level log salah harus ditolak")
	}
}

func TestConfigArchive(t *testing.T) {
	s, err := config(lookup(map[string]string{
		"INGEST_ARCHIVE_URL":       " s3://siaga-arsip/raw?endpoint=http://127.0.0.1:3900 ",
		"ARCHIVE_S3_ACCESS_KEY_ID": "GK1", "ARCHIVE_S3_SECRET_ACCESS_KEY": " rahasia ",
	}))
	if err != nil || s.archiveURL != "s3://siaga-arsip/raw?endpoint=http://127.0.0.1:3900" ||
		s.archiveCreds.AccessKeyID != "GK1" || s.archiveCreds.SecretAccessKey != "rahasia" {
		t.Fatalf("%+v, %v", s, err)
	}
	// Nama lama fase 1a–1d tetap berlaku sebagai folder.
	if s, err := config(lookup(map[string]string{"INGEST_ARCHIVE_DIR": "/tmp/arsip"})); err != nil || s.archiveURL != "/tmp/arsip" {
		t.Fatalf("%+v, %v", s, err)
	}
	if _, err := config(lookup(map[string]string{"INGEST_ARCHIVE_DIR": "/a", "INGEST_ARCHIVE_URL": "/b"})); err == nil {
		t.Fatal("dua pengaturan arsip sekaligus harus ditolak")
	}
}

func TestOpenArchive(t *testing.T) {
	log := slog.New(slog.DiscardHandler)
	if a, err := openArchive(t.Context(), settings{}, log); err != nil || a != nil {
		t.Fatal(a, err)
	}
	a, err := openArchive(t.Context(), settings{archiveURL: t.TempDir()}, log)
	if err != nil || a == nil {
		t.Fatal(a, err)
	}
	if _, err := openArchive(t.Context(), settings{archiveURL: "s3://siaga-arsip"}, log); err == nil {
		t.Fatal("s3 tanpa endpoint harus gagal")
	}
	// Garage tidak jalan: gagal saat start, bukan diam-diam tanpa arsip.
	bad := settings{archiveURL: "s3://siaga-arsip?endpoint=http://127.0.0.1:1", archiveCreds: archiveurl.Credentials{AccessKeyID: "GK1", SecretAccessKey: "rahasia-uji"}}
	if _, err := openArchive(t.Context(), bad, log); err == nil {
		t.Fatal("bucket yang tidak terjangkau harus gagal")
	}
}

func TestConnectorsAndBudgets(t *testing.T) {
	s, _ := config(lookup(nil))
	lim, err := budgets(defaultBMKGPerMinute)
	if err != nil {
		t.Fatal(err)
	}
	specs := connectors(s)
	names := map[string]bool{}
	for _, c := range specs {
		if names[c.conn.Name()] {
			t.Fatalf("nama konektor ganda %s", c.conn.Name())
		}
		names[c.conn.Name()] = true
		if lim[c.budget] == nil || c.interval <= 0 {
			t.Fatalf("%s tanpa anggaran atau interval", c.conn.Name())
		}
	}
	if len(specs) != 4 {
		t.Fatalf("ingin 4 konektor, dapat %d", len(specs))
	}
	// Anggaran BMKG harus cukup untuk semua konektor BMKG pada intervalnya.
	var perMinute float64
	for _, c := range specs {
		if c.budget == "bmkg" {
			perMinute += float64(60e9) / float64(c.interval)
		}
	}
	if perMinute > minBMKGPerMinute {
		t.Fatalf("konektor BMKG butuh %.1f req/menit, melebihi anggaran", perMinute)
	}
}

func TestConfigWeatherDefaultsAndErrors(t *testing.T) {
	s, err := config(lookup(nil))
	if err != nil {
		t.Fatal(err)
	}
	if s.forecastInterval != 6*time.Hour || s.bmkgPerMinute != 45 || s.forecastLimit != 0 || !slices.Equal(s.capProvinces, []string{"32"}) ||
		!slices.Equal(s.capLanguages, []string{"en"}) || len(s.forecastFocus) != 4 || s.capBaseURL == "" || s.forecastURL == "" {
		t.Fatalf("%+v", s)
	}
	for _, bad := range []map[string]string{
		{"INGEST_FORECAST_INTERVAL": "sebentar"},
		{"INGEST_FORECAST_INTERVAL": "30s"},
		{"INGEST_FORECAST_LIMIT": "-1"},
		{"INGEST_FORECAST_LIMIT": "banyak"},
		{"INGEST_BMKG_PER_MINUTE": "9"},
		{"INGEST_BMKG_PER_MINUTE": "56"},
		{"INGEST_BMKG_PER_MINUTE": "cepat"},
	} {
		if _, err := config(lookup(bad)); err == nil {
			t.Errorf("config(%v) seharusnya gagal", bad)
		}
	}
}

func TestPlan(t *testing.T) {
	lim, err := budgets(defaultBMKGPerMinute)
	if err != nil {
		t.Fatal(err)
	}
	d := deps{clock: sysclock.Clock{}, log: slog.New(slog.DiscardHandler), limiters: lim, pub: &nopub.Publisher{}}
	s, _ := config(lookup(nil))
	jobs, sweepers, err := plan(s, d)
	if err != nil {
		t.Fatal(err)
	}
	byName := map[string]time.Duration{}
	for _, j := range jobs {
		byName[j.Poller.Name()] = j.Interval
	}
	if len(jobs) != 9 || len(sweepers) != 1 || byName["bmkg-cap"] != 2*time.Minute ||
		byName["openmeteo-cuaca"] != time.Hour || byName["openmeteo-udara"] != time.Hour || byName["openmeteo-sungai"] != 6*time.Hour ||
		byName["openmeteo-hujan"] != 3*time.Hour {
		t.Fatalf("%d job, %d sapuan: %v", len(jobs), len(sweepers), byName)
	}
	st := sweepers[0].Snapshot()
	if st.Codes != 5957 || st.Interval != 6*time.Hour {
		t.Fatalf("%+v", st)
	}
	for name, want := range map[string][2]int{
		"bmkg-cap":                      {1, 0},
		"bmkg-prakiraan":                {0, 1},
		"bmkg-autogempa,bmkg-prakiraan": {1, 1},
	} {
		s, _ := config(lookup(map[string]string{"INGEST_CONNECTORS": name, "INGEST_FORECAST_LIMIT": "10"}))
		jobs, sw, err := plan(s, d)
		if err != nil || len(jobs) != want[0] || len(sw) != want[1] {
			t.Fatalf("%s: %d job, %d sapuan, %v", name, len(jobs), len(sw), err)
		}
		if len(sw) == 1 && sw[0].Snapshot().Codes != 10 {
			t.Fatalf("limit tidak dipakai: %+v", sw[0].Snapshot())
		}
	}
	for _, env := range []map[string]string{
		{"INGEST_CONNECTORS": "tidak-ada"},
		{"INGEST_FORECAST_PROVINCES": "99"},
		{"INGEST_OPENMETEO_PROVINCES": "99"},
	} {
		s, _ := config(lookup(env))
		if _, _, err := plan(s, d); err == nil {
			t.Errorf("plan(%v) seharusnya gagal", env)
		}
	}
	// Tanpa provinsi prakiraan: tidak ada sapuan.
	s, _ = config(lookup(map[string]string{"INGEST_FORECAST_PROVINCES": ","}))
	if _, sw, err := plan(s, d); err != nil || len(sw) != 0 {
		t.Fatalf("%d sapuan, %v", len(sw), err)
	}
}

// Sapuan prakiraan hanya memakai sisa anggaran BMKG: request biasa (gempa +
// RSS peringatan dini) harus muat di anggaran bersama dikurangi cadangan
// burst, dan cadangannya valid.
func TestForecastBudgetLeavesRoomForAlerts(t *testing.T) {
	lim, _ := budgets(defaultBMKGPerMinute)
	if forecastHeadroom < 1 || forecastHeadroom > lim["bmkg"].MaxHeadroom() {
		t.Fatalf("cadangan %d di luar 1..%d", forecastHeadroom, lim["bmkg"].MaxHeadroom())
	}
	s, _ := config(lookup(nil))
	perMinute := float64(time.Minute) / float64(capInterval)
	for _, c := range connectors(s) {
		if c.budget == "bmkg" {
			perMinute += float64(time.Minute) / float64(c.interval)
		}
	}
	if perMinute > bmkgReserved {
		t.Fatalf("request biasa BMKG %.1f/menit tidak muat di sisa anggaran", perMinute)
	}
	// Di kedua ujung rentang yang diizinkan, sapuan tetap menyisakan bmkgReserved.
	for _, n := range []int{minBMKGPerMinute, defaultBMKGPerMinute, maxBMKGPerMinute} {
		lim, err := budgets(n)
		if err != nil {
			t.Fatal(err)
		}
		shared, fc := lim["bmkg"].Stats(time.Now()), lim["bmkg-prakiraan"].Stats(time.Now())
		if shared.PerMinute != n || shared.PerMinute-fc.PerMinute != bmkgReserved {
			t.Errorf("INGEST_BMKG_PER_MINUTE=%d: bersama %d, prakiraan %d", n, shared.PerMinute, fc.PerMinute)
		}
	}
}

// Batas BMKG 60/menit harus tetap terjaga walau jam proses 20% lebih cepat
// daripada jam BMKG (ADR 0031), dan satu sapuan Jawa Barat selesai jauh
// sebelum sapuan berikutnya.
func TestBMKGBudgetMargin(t *testing.T) {
	if worst := float64(defaultBMKGPerMinute)*1.2 + bmkgBurst - 1; worst > 60 {
		t.Fatalf("paling banyak %.1f request/menit bila jam 20%% lebih cepat", worst)
	}
	s, _ := config(lookup(nil))
	sweep := time.Duration(5957) * time.Minute / (defaultBMKGPerMinute - bmkgReserved)
	if sweep > s.forecastInterval/2 {
		t.Fatalf("sapuan %v terlalu lama untuk interval %v", sweep, s.forecastInterval)
	}
}

// Kuota Open-Meteo gratis dihitung per lokasi: 600/menit, 5.000/jam,
// 10.000/hari. Polling rutin harus menyisakan kuota untuk river-snap,
// backfill, dan percobaan ulang.
func TestOpenMeteoQuota(t *testing.T) {
	s, _ := config(lookup(nil))
	specs, err := openMeteoConnectors(s, time.Now)
	if err != nil {
		t.Fatal(err)
	}
	// Satu lokasi = satu panggilan: semua permintaan ≤ 14 hari dan ≤ 10
	// variabel (bobot Open-Meteo max(1, hari/14 × variabel/10), temuan 1e-1).
	var perDay, burst float64
	byName := map[string]float64{}
	for _, c := range specs {
		sites := float64(c.conn.(interface{ Sites() int }).Sites())
		calls := sites * float64(24*time.Hour) / float64(c.interval)
		perDay += calls
		burst += sites
		byName[c.conn.Name()] = calls
		if c.budget != "openmeteo" {
			t.Fatalf("%s memakai anggaran %s", c.conn.Name(), c.budget)
		}
	}
	// Cuaca dan udara 70 simpul × 24, sungai 38 × 4, hujan sub-DAS 47 sel × 8
	// (ADR 0020 butir 8): 3.888 dari 10.000 per hari, sisanya untuk kalibrasi.
	if perDay > 6000 || burst > 300 || perDay != 3888 || byName["openmeteo-hujan"] != 376 {
		t.Fatalf("Open-Meteo %.0f lokasi/hari (%v), %.0f lokasi sekaligus", perDay, byName, burst)
	}
	s, _ = config(lookup(map[string]string{"INGEST_OPENMETEO_PROVINCES": ","}))
	if specs, err := openMeteoConnectors(s, time.Now); err != nil || len(specs) != 0 {
		t.Fatalf("tanpa provinsi: %d konektor, %v", len(specs), err)
	}
}

// Konektor ber-key hanya jalan bila key diisi; diminta eksplisit tanpa key
// adalah galat konfigurasi.
func TestPlanKeyedSources(t *testing.T) {
	lim, err := budgets(defaultBMKGPerMinute)
	if err != nil {
		t.Fatal(err)
	}
	d := deps{clock: sysclock.Clock{}, log: slog.New(slog.DiscardHandler), limiters: lim, pub: &nopub.Publisher{}}
	keys := map[string]string{"OPENAQ_API_KEY": "KUNCIUJIKUNCIUJIKUNC", "FIRMS_MAP_KEY": "KUNCIUJIKUNCIUJIKUNCIUJIKUNCIUJI"}
	s, err := config(lookup(keys))
	if err != nil {
		t.Fatal(err)
	}
	jobs, _, err := plan(s, d)
	if err != nil {
		t.Fatal(err)
	}
	byName := map[string]time.Duration{}
	for _, j := range jobs {
		byName[j.Poller.Name()] = j.Interval
	}
	if len(jobs) != 13 || byName["openaq-stasiun"] != 15*time.Minute || byName["firms-viirs-noaa20-nrt"] != 30*time.Minute ||
		byName["firms-modis-nrt"] != 30*time.Minute || byName["firms-viirs-snpp-nrt"] != 0 {
		t.Fatalf("%d job: %v", len(jobs), byName)
	}
	if s.firmsBox.String() != "106.3,-7.9,108.9,-5.7" || s.openAQBox != s.firmsBox {
		t.Fatalf("kotak bawaan %v %v", s.firmsBox, s.openAQBox)
	}

	only := func(env map[string]string) []string {
		s, err := config(lookup(env))
		if err != nil {
			t.Fatal(err)
		}
		jobs, _, err := plan(s, d)
		if err != nil {
			return nil
		}
		var names []string
		for _, j := range jobs {
			names = append(names, j.Poller.Name())
		}
		return names
	}
	if got := only(map[string]string{"INGEST_CONNECTORS": "openaq-stasiun", "OPENAQ_API_KEY": keys["OPENAQ_API_KEY"]}); !slices.Equal(got, []string{"openaq-stasiun"}) {
		t.Fatalf("hanya openaq: %v", got)
	}
	if got := only(map[string]string{"INGEST_CONNECTORS": "firms-modis-nrt"}); got != nil {
		t.Fatalf("FIRMS tanpa key harus gagal, dapat %v", got)
	}
	if got := only(map[string]string{"INGEST_CONNECTORS": "openaq-stasiun"}); got != nil {
		t.Fatalf("OpenAQ tanpa key harus gagal, dapat %v", got)
	}
	for _, bad := range []map[string]string{
		{"INGEST_FIRMS_BBOX": "1,2,3"},
		{"INGEST_OPENAQ_BBOX": "108,-6,107,-7"},
	} {
		if _, err := config(lookup(bad)); err == nil {
			t.Errorf("config(%v) seharusnya gagal", bad)
		}
	}
	s, _ = config(lookup(map[string]string{"FIRMS_MAP_KEY": "pendek"}))
	if _, _, err := plan(s, d); err == nil {
		t.Error("MAP_KEY berformat salah harus ditolak")
	}
}

// Setiap job dan sapuan membawa subjek raw yang benar-benar diisi
// konektornya, karena subjek itu yang menentukan jenis data di status
// sumber publik (ADR 0030).
func TestPlanSubjects(t *testing.T) {
	lim, err := budgets(defaultBMKGPerMinute)
	if err != nil {
		t.Fatal(err)
	}
	rep := pollstatus.New(&nopub.Publisher{})
	d := deps{clock: sysclock.Clock{}, log: slog.New(slog.DiscardHandler), limiters: lim, pub: &nopub.Publisher{}, report: rep}
	s, err := config(lookup(map[string]string{"OPENAQ_API_KEY": "KUNCIUJIKUNCIUJIKUNC", "FIRMS_MAP_KEY": "KUNCIUJIKUNCIUJIKUNCIUJIKUNCIUJI"}))
	if err != nil {
		t.Fatal(err)
	}
	jobs, sweepers, err := plan(s, d)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]string{
		"bmkg-autogempa": "raw.quake.bmkg", "bmkg-gempaterkini": "raw.quake.bmkg", "bmkg-gempadirasakan": "raw.quake.bmkg",
		"usgs-2.5-day": "raw.quake.usgs", "bmkg-cap": "raw.weather.bmkg", "bmkg-prakiraan": "raw.forecast.bmkg",
		"openmeteo-cuaca": "raw.forecast.openmeteo", "openmeteo-udara": "raw.aq.openmeteo",
		"openmeteo-sungai": "raw.flood.openmeteo", "openmeteo-hujan": "raw.rain.openmeteo",
		"openaq-stasiun":         "raw.aq.openaq",
		"firms-viirs-noaa20-nrt": "raw.fire.firms", "firms-viirs-noaa21-nrt": "raw.fire.firms", "firms-modis-nrt": "raw.fire.firms",
	}
	got := map[string]string{}
	for _, j := range jobs {
		got[j.Poller.Name()] = j.Subject
	}
	for _, sw := range sweepers {
		got[sw.Name()] = sw.Subject()
	}
	if !maps.Equal(got, want) {
		t.Fatalf("subjek per konektor\n dapat %v\ningin %v", got, want)
	}
	// Setiap nama konektor bisa menjadi subjek status (misal titik di usgs-2.5-day).
	for name, subject := range got {
		rep := ports.PollReport{Connector: name, Subject: subject, Interval: time.Minute, StartedAt: time.Now(), FinishedAt: time.Now()}
		if _, err := pollstatus.Message(rep); err != nil {
			t.Errorf("%s: %v", name, err)
		}
	}
}
