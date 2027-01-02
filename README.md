# SIAGA

Platform ketahanan wilayah Jawa Barat: peringatan dini bencana (gempa, cuaca ekstrem, banjir, titik api) dan pemantauan serta prediksi kualitas udara (NAPAS) dalam satu peta real-time. Proyek portofolio independen, bukan layanan resmi BMKG, BNPB, atau BPBD. Selaras dengan SDGs 3, 11, dan 13.

> Status: **Fase 2 (peta publik), irisan 2h-2**. Tayang di https://siaga-jabar.vercel.app selama laptop pemilik menyala (data contoh yang ditandai bila mati). Backend berjalan di laptop tanpa domain lewat Cloudflare Tunnel (`make publik`, ADR 0044), dan databasenya dicadangkan terus-menerus ke Backblaze B2 dengan uji pulih di CI (ADR 0045). Web (landing, peta relief bercitra satelit yang menyambung ke jalan dan bangunan 3D, detail kejadian) menampilkan data langsung dari core-api dan realtime-gateway, atau data contoh yang ditandai bila keduanya mati (ADR 0039–0042), dalam bahasa Indonesia dan Inggris (ADR 0043); core-api sudah menyajikan API baca publik (feed kejadian, detail, kelurahan/desa terdampak, wilayah; ADR 0029) dan status setiap sumber data yang tahan restart (ADR 0030), dan Martin menyajikan lapisan peta sebagai vector tile dengan parameter waktu untuk time slider (ADR 0033), dan realtime-gateway menyiarkan perubahan kejadian lewat WebSocket dan SSE menurut sel H3 yang dilihat (ADR 0037, 0038). Yang sudah jalan: ingest menarik data gempa BMKG dan USGS, peringatan dini cuaca BMKG (CAP), prakiraan cuaca BMKG per kelurahan/desa Jawa Barat, prakiraan cuaca dan kualitas udara (CAMS) per simpul grid 0,25°, debit 38 titik pantau sungai (GloFAS), dan hujan per jam 7 sub-DAS Citarum Hulu (ECMWF IFS) dari Open-Meteo, nilai sensor stasiun kualitas udara OpenAQ, dan titik panas satelit NASA FIRMS, lalu menerbitkannya ke NATS JetStream. geo-processor menggabungkan laporan gempa kedua sumber menjadi satu kejadian (deduplikasi terkalibrasi terhadap set berlabel ISC Bulletin, ADR 0025; radius dirasakan terkalibrasi dengan gempa dirasakan BMKG, ADR 0026), menyusun rantai pesan CAP menjadi satu kejadian cuaca, memperkirakan kelurahan/desa terdampak, menilai debit dan indeks hujan terhadap ambang persentil historis menjadi kejadian banjir (ADR 0020–0021), mengelompokkan titik panas di luar sumber panas tetap (industri, suar gas) menjadi kejadian titik api (ADR 0023), menerbitkan `hazard.quake.*`, `hazard.weather.*`, `hazard.flood.*`, serta `hazard.fire.*`, dan menyimpan semua prakiraan, nilai sensor, dan titik panas ke hypertable TimescaleDB schema `ts`.

## Dokumen

- [Arsitektur sistem](https://claude.ai/code/artifact/e641835c-1ce9-4898-822c-3bc4fb4ca343)
- [Product Requirements Document](https://claude.ai/code/artifact/bd22d1a6-1c06-46d0-8c33-e615c8098be0)
- [Keputusan arsitektur (ADR)](docs/adr/)
- [Kontrak event dan subjek NATS](docs/events.md)
- [Status dan langkah berikutnya](docs/HANDOFF.md)

## Mulai cepat

Butuh Linux atau WSL2 (Windows). Panduan Windows: [docs/setup/windows-wsl2.md](docs/setup/windows-wsl2.md).

```bash
make doctor           # cek prasyarat
make deps             # unduh dependensi, kunci versi
make up               # PostgreSQL + NATS + Valkey + Garage + Mailpit (profil lite)
make seed             # migrasi + import 6.612 wilayah Jawa Barat
make adm4-list        # (opsional) bangun ulang daftar kode desa untuk sapuan prakiraan
make grid-list        # (opsional) bangun ulang simpul grid 0,25° Open-Meteo
make ingest           # tarik BMKG, USGS, Open-Meteo, OpenAQ, FIRMS ke NATS, arsip mentah ke Garage (status: :8081/status)
make geo              # gempa + cuaca + banjir → hazard.*, deret waktu → ts.* (status: :8082/status)
make core             # core-api baca-saja: http://127.0.0.1:8083/v1/hazards dan /v1/sources (kontrak: contracts/openapi/core-api.yaml)
make tiles            # Martin, vector tile wilayah/kejadian/terdampak/sungai/titik_api: http://127.0.0.1:8084/catalog (cek: make tiles-smoke)
make realtime         # siaran perubahan kejadian: ws://127.0.0.1:8085/v1/ws, SSE http://127.0.0.1:8085/v1/events (protokol: docs/realtime.md)
make web              # web: http://localhost:3100; data langsung butuh make core dan make realtime
make web-check        # kenapa web menampilkan data contoh atau siarannya terputus
make check            # lint + test
make calibrate-dedup  # ukur ambang deduplikasi dengan katalog historis BMKG + USGS
make dedup-labels     # set berlabel T4 dari ISC Bulletin 2021–Okt 2024 (DJA vs NEIC per kejadian ISC) + arsip real-time → presisi/recall ambang deduplikasi (±200 request sekali, lalu dari .cache/isc, ADR 0024; ambang terpilih ADR 0025)
make felt-radius      # radius dirasakan gempa dari arsip gempadirasakan BMKG (nama wilayah → kode Kemendagri) + DYFI USGS 2000–Okt 2026 (±4.300 request sekali, lalu dari .cache/dyfi, ADR 0026)
make river-snap       # pilih sel GloFAS untuk 38 titik pantau sungai dari reanalisis 2020–2022 (±4.300 panggilan sekali, lalu dari cache), peta cek .cache/titik-sungai.geojson
make flood-threshold  # ambang banjir 38 titik dari reanalisis GloFAS 1997–2024 + uji banjir tercatat (±3.100 panggilan sekali, lalu dari cache)
make rain-threshold   # ambang indeks hujan 7 sub-DAS Citarum Hulu dari arsip ECMWF IFS 2017–2024 (±1.000 panggilan sekali)
make fire-threshold   # arsip FIRMS 2012–kemarin → saringan sumber panas tetap (disematkan ke geo-processor), kejadian per varian aturan, uji kebakaran tercatat (±3.000 request sekali, ADR 0023)
                      # keduanya menyalin hasil ke geo-processor (make calibration-copy); ambang dimuat saat geo-processor start
make archive-ls       # isi arsip payload mentah per konektor; archive-verify memeriksa integritasnya
make archive-maintain # cadangkan arsip ke Backblaze B2, verifikasi, lalu pangkas Garage sesuai retensi (sekali: make backup-setup)
make db-pulih-uji     # pulihkan cadangan PostgreSQL ke database sementara dan bandingkan isinya (docs/setup/cadangan-postgres.md)
make replay FROM=2026-09-24 TO=2026-09-25   # putar ulang arsip ke NATS, urut waktu ambil asli
make replay FROM=2026-11-20 CONNECTORS=bmkg-cap ARGS="-compare raw.weather.bmkg"   # bandingkan replay dengan stream RAW tanpa menerbitkan (ADR 0027)
make backfill-openaq FROM=2026-09-26 TO=2026-09-27   # isi ulang jam OpenAQ yang terlewat (maks ±7 hari)
make obs-up           # Grafana + Prometheus + Tempo + Loki lokal, dashboard di http://127.0.0.1:3300
make images-smoke     # build image ingest, geo-processor, realtime-gateway, core-api dan uji asap (sama dengan CI)
make core-load        # uji beban core-api dengan k6: p95 < 200 ms per endpoint (TARGET=lokal untuk make core)
make tiles-load       # uji beban Martin dengan k6: p95 < 200 ms per sumber tile (TARGET=lokal untuk make tiles)
make realtime-load    # uji beban realtime-gateway dengan k6: 5.000 koneksi WebSocket tanpa galat, kejadian uji sampai ke semua klien (butuh cluster k3d)
make k8s-check        # render manifest Kubernetes lokal + prod, validasi skema, config Collector, dan enkripsi secret
```

OpenAQ dan NASA FIRMS butuh key gratis: isi `OPENAQ_API_KEY` (daftar di explore.openaq.org) dan `FIRMS_MAP_KEY` (firms.modaps.eosdis.nasa.gov/api/map_key) di `.env`. Tanpa key, ingest tetap jalan tanpa kedua konektor itu.

Payload mentah setiap sumber diarsipkan ke Garage (bucket `siaga-arsip`, awalan `raw/`) dan bisa diputar ulang untuk uji replay atau memulihkan stream NATS (ADR 0014; prakiraan BMKG dan OpenAQ sejak ADR 0018, CAP sejak ADR 0027). Arsip lokal dari sebelum fase 1e dipindahkan dengan `make archive-upload`. Setiap hari UTC yang sudah ditutup dikemas menjadi satu bundel `tar.zst` per konektor di Backblaze B2 (10 GB gratis, tanpa kartu kredit; seminggu arsip 95 MiB menjadi beberapa MiB), dan objek Garage yang kedaluwarsa (prakiraan BMKG 14 hari, USGS dan Open-Meteo 30–90 hari, gempa/CAP/FIRMS/OpenAQ selamanya) baru dihapus setelah tercatat di cadangan (ADR 0022, [docs/setup/backblaze-b2.md](docs/setup/backblaze-b2.md)). Jam OpenAQ yang terlewat saat ingest mati diisi ulang dengan `make backfill-openaq` (ADR 0018).

ingest dan geo-processor diinstrumentasi OpenTelemetry: satu gempa bisa dilacak dalam satu trace dari polling sumber, arsip, NATS, query PostgreSQL, sampai `hazard.quake.created` terbit, dan dashboard "SIAGA — Pipa data" menampilkan keterlambatan dan galat tiap sumber, sisa kuota request, antrean NATS, latensi pipa, dan query lambat (ADR 0015). Isi `OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318` di `.env` setelah `make obs-up`, atau arahkan ke Grafana Cloud ([docs/setup/grafana-cloud.md](docs/setup/grafana-cloud.md)).

Profil full (Kubernetes lokal, sama dengan produksi): `make k3d-up && make tilt`; API publik di http://api.siaga.localhost/v1/hazards, vector tile di http://tiles.siaga.localhost/catalog, dan siaran realtime di ws://rt.siaga.localhost/v1/ws lewat Traefik (ADR 0032, 0034, 0038). Image layanan Go (amd64 + arm64, distroless, non-root) dibangun CI dan di `main` didorong ke `ghcr.io/ramirezzserver/siaga-<layanan>` dengan SBOM dan tanda tangan cosign; manifest Kustomize ada di `deploy/k8s` (ADR 0016). Di cluster, ingest mengarsipkan ke Garage (CronJob `archive-maintenance` mencadangkan dan memangkasnya setiap hari), semua telemetri lewat OTel Collector (satu-satunya pemegang token Grafana Cloud, sekaligus pengumpul metrik NATS, Garage, dan Martin), seluruh namespace default deny dengan izin jaringan eksplisit per komponen, dan secret produksi disimpan terenkripsi SOPS + age di repo (`make secrets-prod`, ADR 0017, [docs/setup/secrets.md](docs/setup/secrets.md)).

## Struktur

```text
contracts/          Kontrak: proto (event NATS) dan OpenAPI (API publik)
libs/go/            Library Go bersama (platform, contracts hasil generate)
apps/               Aplikasi web (Next.js: landing, peta relief, detail kejadian)
packages/           Paket TypeScript (contracts, api-client, ui)
services/           Layanan: ingest (pengambil data sumber), geo-processor (wilayah, kejadian bahaya, deret waktu), core-api (REST publik, NestJS), realtime-gateway (WebSocket + SSE)
infra/db/bootstrap  SQL awal database: ekstensi, role, schema
deploy/             Image, Compose, k3d, manifest Kubernetes, dashboard Grafana
scripts/            Skrip pendukung
docs/               ADR, kalibrasi, panduan setup, handoff
```

## Sumber data dan atribusi

Batas wilayah: [cahyadsn/wilayah_boundaries](https://github.com/cahyadsn/wilayah_boundaries) (MIT), mengacu Kepmendagri 2025. Data gempa, peringatan dini cuaca, dan prakiraan cuaca: BMKG (wajib dicantumkan); gempa pembanding: USGS (domain publik). Ketinggian peta relief: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (antara lain SRTM, GMTED2010, ETOPO1). Citra peta: [Sentinel-2 cloudless](https://s2maps.eu) 2023 oleh EOX IT Services GmbH, berisi data Copernicus Sentinel 2023 yang dimodifikasi (CC BY-NC-SA 4.0, nonkomersial). Jalan dan bangunan: [OpenFreeMap](https://openfreemap.org/) © OpenMapTiles, data © kontributor [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL). Prakiraan cuaca grid, kualitas udara (CAMS), dan debit sungai (GloFAS): [Open-Meteo](https://open-meteo.com/) (CC BY 4.0, pemakaian non-komersial). Kalibrasi deduplikasi memakai katalog RepoGempa BMKG yang dikompilasi [kekavigi/repo-gempa](https://github.com/kekavigi/repo-gempa) (kompilasi CC BY 4.0) dan keluaran FDSN USGS yang disimpan di [horankev/quake_data](https://github.com/horankev/quake_data); keduanya hanya diunduh saat kalibrasi, tidak disimpan di repo ini. Kalibrasi radius dirasakan memakai sel intensitas [Did You Feel It?](https://earthquake.usgs.gov/data/dyfi/) USGS (domain publik) dan nama wilayah [cahyadsn/wilayah](https://github.com/cahyadsn/wilayah) (MIT). Sumber lain (OpenAQ, NASA FIRMS, OpenStreetMap) ditambahkan sepanjang fase 1 dengan atribusi di setiap tampilan.

## Lisensi

MIT
