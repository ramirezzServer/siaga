# Perintah harian SIAGA. Jalankan `make help` untuk daftar lengkap.
# Semua target diasumsikan jalan di Linux/WSL2 dari root repo.
SHELL := bash
.SHELLFLAGS := -eu -o pipefail -c
.DEFAULT_GOAL := help

COMPOSE     := docker compose -f deploy/compose/compose.lite.yaml --env-file .env
GO_MODULES  := libs/go/platform libs/go/contracts services/alert-engine services/geo-processor services/ingest services/realtime-gateway
# Image layanan Go (deploy/images/go/Dockerfile): binary per layanan, sama dengan job CI images.
IMAGE_TAG            ?= dev
INGEST_BINARIES      := ingest archive replay backfill
GEO_BINARIES         := geo-processor import-regions latihan
ALERT_BINARIES       := alert-engine
REALTIME_BINARIES    := realtime-gateway
K6_IMAGE             := grafana/k6:2.4.0
KUBECONFORM_IMAGE    := ghcr.io/yannh/kubeconform:v0.7.0
# Image OTel Collector diambil dari manifest supaya validasi memakai versi yang sama.
OTELCOL_IMAGE        := $(shell grep -oE 'otel/opentelemetry-collector-k8s:[0-9.]+' deploy/k8s/platform/otel-collector/deployment.yaml)
PROVINCE    ?= 32

# DATABASE_URL untuk role siaga_geo, dibangun dari .env.
ifneq (,$(wildcard .env))
include .env
export
endif
GEO_DATABASE_URL ?= postgres://siaga_geo:$(SIAGA_GEO_PASSWORD)@localhost:$(POSTGRES_PORT)/$(POSTGRES_DB)?sslmode=disable
# Resep yang memakai URL berisi password diawali @ supaya make tidak mencetaknya;
# gantinya dicetak versi tersamar ini.
# siaga_owner memiliki skema data pengguna dan hanya dipakai migrasi (ADR 0047).
OWNER_DATABASE_URL ?= postgres://siaga_owner:$(SIAGA_OWNER_PASSWORD)@localhost:$(POSTGRES_PORT)/$(POSTGRES_DB)?sslmode=disable
ALERT_DATABASE_URL ?= postgres://siaga_alert:$(SIAGA_ALERT_PASSWORD)@localhost:$(POSTGRES_PORT)/$(POSTGRES_DB)?sslmode=disable
AKUN_DATABASE_URL ?= postgres://siaga_akun:$(SIAGA_AKUN_PASSWORD)@localhost:$(POSTGRES_PORT)/$(POSTGRES_DB)?sslmode=disable
GOOSE_AKUN := go tool goose -dir ../../infra/db/migrations -table core.goose_db_version postgres
GEO_DATABASE_URL_SAFE = postgres://siaga_geo:***@localhost:$(POSTGRES_PORT)/$(POSTGRES_DB)
# core-api memakai role siaga_core: hanya SELECT di skema hazard, ref, ts (ADR 0029).
CORE_DATABASE_URL ?= postgres://siaga_core:$(SIAGA_CORE_PASSWORD)@localhost:$(POSTGRES_PORT)/$(POSTGRES_DB)?sslmode=disable
CORE_DATABASE_URL_SAFE = postgres://siaga_core:***@localhost:$(POSTGRES_PORT)/$(POSTGRES_DB)
# Martin memakai role siaga_tiles: hanya EXECUTE fungsi tile dan SELECT tabel
# yang dibacanya (ADR 0033). Dari laptop dipakai test integrasi.
TILES_DATABASE_URL ?= postgres://siaga_tiles:$(SIAGA_TILES_PASSWORD)@localhost:$(POSTGRES_PORT)/$(POSTGRES_DB)?sslmode=disable
MARTIN_URL ?= http://127.0.0.1:$(or $(MARTIN_PORT),8084)
# Arsip payload mentah ingest di Garage (ADR 0014), dan folder lokal untuk
# rekaman sampel (ingest-record) serta arsip fase 1a–1d sebelum Garage.
INGEST_ARCHIVE_URL ?= s3://$(or $(ARCHIVE_BUCKET),siaga-arsip)/raw?endpoint=http://127.0.0.1:$(or $(GARAGE_S3_PORT),3900)
LOCAL_ARCHIVE_DIR ?= $(CURDIR)/.cache/ingest-archive

.PHONY: help
help: ## Tampilkan daftar perintah
	@grep -hE '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-18s\033[0m %s\n", $$1, $$2}'

##@ Persiapan
.PHONY: doctor env deps hooks
doctor: ## Cek semua prasyarat terpasang
	@scripts/doctor.sh

env: ## Buat .env dengan rahasia acak, atau tambahkan variabel baru ke .env lama
	@scripts/make-env.sh

deps: ## Unduh dependensi Go dan Node, kunci versinya (go.sum, pnpm-lock.yaml)
	@for m in $(GO_MODULES); do (cd $$m && go mod tidy); done
	pnpm install

hooks: ## Pasang git hook (gitleaks, lint, commitlint)
	pnpm exec lefthook install

##@ Lingkungan lokal (Compose lite)
.PHONY: up down reset logs psql obs-up obs-down tiles tiles-down tiles-smoke
up: env ## Jalankan PostgreSQL, NATS, Valkey, Garage, Mailpit
	$(COMPOSE) up -d --build --wait
	@scripts/db-peran.sh

down: ## Hentikan semua layanan, termasuk Grafana lokal, Martin, dan yang tayang ke internet (data tetap)
	$(COMPOSE) --profile obs --profile tiles --profile publik down

reset: ## Hapus semua data lokal lalu mulai ulang dari nol
	$(COMPOSE) --profile obs --profile tiles --profile publik down -v
	$(MAKE) up

obs-up: env ## Jalankan Grafana + Prometheus + Tempo + Loki lokal (~1 GB RAM), dashboard di http://127.0.0.1:3300
	$(COMPOSE) --profile obs up -d --wait lgtm
	@if [[ -z "$${OTEL_EXPORTER_OTLP_ENDPOINT:-}" ]]; then \
	  echo "Telemetri belum dikirim: isi OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318 di .env, lalu jalankan ulang make ingest dan make geo."; \
	else echo "Telemetri dikirim ke $${OTEL_EXPORTER_OTLP_ENDPOINT}"; fi
	@echo "Grafana: http://127.0.0.1:3300 (dashboard SIAGA, Pipa data)"

obs-down: ## Hentikan Grafana lokal (data telemetri tetap)
	$(COMPOSE) --profile obs stop lgtm

tiles: env ## Jalankan Martin (vector tile, butuh `make up migrate`); katalog di http://127.0.0.1:8084/catalog
	$(COMPOSE) --profile tiles up -d --wait martin
	@echo "Martin: $(MARTIN_URL)/catalog (cek: make tiles-smoke)"

tiles-down: ## Hentikan Martin
	$(COMPOSE) --profile tiles stop martin

tiles-smoke: ## Cek Martin: katalog, TileJSON, tile per sumber, parameter at, Cache-Control (MARTIN_URL)
	@scripts/tiles-smoke.sh "$(MARTIN_URL)"

logs: ## Ikuti log semua layanan
	$(COMPOSE) logs -f

psql: ## Buka psql sebagai superuser
	$(COMPOSE) exec postgres psql -U $(POSTGRES_USER) -d $(POSTGRES_DB)

##@ Database
.PHONY: migrate migrate-down migrate-status regions-fetch regions-import seed adm4-list grid-list
# goose dijalankan dengan GOWORK=off: driver bawaannya memicu ambiguous import genproto di workspace mode.
migrate: ## Jalankan migrasi semua layanan
	@echo "goose up ($(GEO_DATABASE_URL_SAFE))"
	@cd services/geo-processor && GOWORK=off go tool goose -dir migrations -table ref.goose_db_version postgres "$(GEO_DATABASE_URL)" up
	@echo "goose up (data pengguna, role siaga_owner)"
	@cd services/geo-processor && GOWORK=off $(GOOSE_AKUN) "$(OWNER_DATABASE_URL)" up

migrate-down: ## Mundurkan satu migrasi geo-processor
	@echo "goose down ($(GEO_DATABASE_URL_SAFE))"
	@cd services/geo-processor && GOWORK=off go tool goose -dir migrations -table ref.goose_db_version postgres "$(GEO_DATABASE_URL)" down

migrate-status: ## Status migrasi
	@cd services/geo-processor && GOWORK=off go tool goose -dir migrations -table ref.goose_db_version postgres "$(GEO_DATABASE_URL)" status
	@cd services/geo-processor && GOWORK=off $(GOOSE_AKUN) "$(OWNER_DATABASE_URL)" status

regions-fetch: ## Unduh data batas wilayah (PROVINCE=32)
	scripts/fetch-region-data.sh $(PROVINCE)

regions-import: regions-fetch ## Import batas wilayah ke ref.region
	@echo "import-regions provinsi $(PROVINCE) ($(GEO_DATABASE_URL_SAFE))"
	@cd services/geo-processor && DATABASE_URL="$(GEO_DATABASE_URL)" go run ./cmd/import-regions \
	  -source ../../.cache/wilayah_boundaries/db -province $(PROVINCE)

seed: migrate regions-import ## Migrasi + import wilayah

adm4-list: regions-fetch ## Bangun ulang daftar kode desa untuk sapuan prakiraan ingest (PROVINCE=32)
	@cd services/geo-processor && go run ./cmd/import-regions -dry-run \
	  -source ../../.cache/wilayah_boundaries/db -province $(PROVINCE) \
	  -adm4-out ../ingest/internal/adapters/regionlist/data/adm4_$(PROVINCE).txt

grid-list: regions-fetch ## Bangun ulang simpul grid 0,25° Open-Meteo ingest (PROVINCE=32)
	@cd services/geo-processor && go run ./cmd/import-regions -dry-run \
	  -source ../../.cache/wilayah_boundaries/db -province $(PROVINCE) \
	  -grid-out ../ingest/internal/adapters/sitelist/data/grid025_$(PROVINCE).txt

##@ Pipa data
.PHONY: web core realtime web-check ingest ingest-record geo calibrate-dedup dedup-labels felt-radius river-snap flood-threshold rain-threshold fire-threshold calibration-copy archive-ls archive-verify archive-upload archive-backup archive-backup-verify archive-restore archive-prune archive-maintain backup-setup replay backfill-openaq
ingest: ## Jalankan ingest (butuh `make up`); arsip ke Garage, status di http://127.0.0.1:8081/status
	cd services/ingest && INGEST_ARCHIVE_URL="$(INGEST_ARCHIVE_URL)" go run ./cmd/ingest

ingest-record: ## Rekam payload semua sumber sekali ke folder lokal, tanpa NATS
	cd services/ingest && INGEST_ARCHIVE_URL="$(LOCAL_ARCHIVE_DIR)" go run ./cmd/ingest -once -publish=false
	@echo "Arsip: $(LOCAL_ARCHIVE_DIR)"

archive-ls: ## Ringkasan arsip Garage per konektor (PREFIX=bmkg-autogempa/2026/09/)
	@cd services/ingest && INGEST_ARCHIVE_URL="$(INGEST_ARCHIVE_URL)" go run ./cmd/archive ls -prefix "$(PREFIX)"

archive-verify: ## Periksa setiap objek arsip: gzip utuh dan SHA-256 cocok dengan kunci
	@cd services/ingest && INGEST_ARCHIVE_URL="$(INGEST_ARCHIVE_URL)" go run ./cmd/archive verify -prefix "$(PREFIX)"

archive-upload: ## Salin arsip lokal (.cache/ingest-archive) ke Garage; aman diulang
	@if [[ -d "$(LOCAL_ARCHIVE_DIR)" ]]; then \
	  cd services/ingest && INGEST_ARCHIVE_URL="$(INGEST_ARCHIVE_URL)" go run ./cmd/archive cp -from "$(LOCAL_ARCHIVE_DIR)"; \
	else echo "Tidak ada arsip lokal di $(LOCAL_ARCHIVE_DIR)"; fi

# Cadangan dan retensi arsip (ADR 0022). Tujuan dari ARCHIVE_BACKUP_URL dan
# ARCHIVE_BACKUP_S3_* di .env; semua perintah aman diulang.
ARCHIVE_CMD = cd services/ingest && INGEST_ARCHIVE_URL="$(INGEST_ARCHIVE_URL)" go run ./cmd/archive

archive-backup: ## Kemas hari UTC yang sudah ditutup ke cadangan (satu tar.zst per konektor per hari)
	@$(ARCHIVE_CMD) backup $(ARGS)

archive-backup-verify: ## Unduh dan periksa bundel cadangan dua hari terbaru yang ada di cadangan (ARGS=-all untuk semua)
	@$(ARCHIVE_CMD) backup-verify $(ARGS)

# Contoh: make archive-restore FROM=2026-09-26 TO=2026-09-27 CONNECTORS=bmkg-prakiraan INTO=/tmp/pulih
archive-restore: ## Pulihkan dari cadangan ke Garage atau INTO (FROM wajib, TO, CONNECTORS)
	@$(ARCHIVE_CMD) restore -from "$(FROM)" -to "$(TO)" -connectors "$(CONNECTORS)" $(if $(INTO),-into "$(INTO)") $(ARGS)

archive-prune: ## Hitung objek kedaluwarsa yang sudah dicadangkan (ARGS=-apply untuk menghapus)
	@$(ARCHIVE_CMD) prune $(ARGS)

backup-setup: ## Buat bucket + key Backblaze B2 untuk cadangan arsip dan isi ARCHIVE_BACKUP_* di .env (sekali)
	@bash scripts/b2-setup.sh

archive-maintain: ## Rawat arsip: backup, verifikasi dua hari terbaru di cadangan, lalu prune -apply
	@$(ARCHIVE_CMD) backup
	@$(ARCHIVE_CMD) backup-verify
	@$(ARCHIVE_CMD) prune -apply

# Contoh: make replay FROM=2026-09-24 TO=2026-09-25 CONNECTORS=bmkg-autogempa,usgs-2.5-day SPEED=60
replay: ## Putar ulang arsip Garage ke NATS (FROM, TO, CONNECTORS, SPEED; ARGS=-publish=false untuk cek saja)
	@cd services/ingest && INGEST_ARCHIVE_URL="$(INGEST_ARCHIVE_URL)" go run ./cmd/replay \
	  -from "$(FROM)" -to "$(TO)" -connectors "$(CONNECTORS)" -speed "$(or $(SPEED),0)" $(ARGS)

backfill-openaq: ## Isi ulang nilai stasiun OpenAQ yang terlewat, maks ±7 hari (FROM wajib, TO, STATIONS; ARGS=-publish=false)
	@cd services/ingest && INGEST_ARCHIVE_URL="$(INGEST_ARCHIVE_URL)" go run ./cmd/backfill openaq \
	  -from "$(FROM)" -to "$(TO)" -stations "$(STATIONS)" $(ARGS)

core: ## Build lalu jalankan core-api (butuh `make up seed`); API di http://127.0.0.1:8083/v1/hazards
	@echo "core-api ($(CORE_DATABASE_URL_SAFE))"
	@pnpm --filter @siaga/core-api... run build >/dev/null
	@cd services/core-api && DATABASE_URL="$(CORE_DATABASE_URL)" LOG_FORMAT=text \
	  CORS_ORIGINS="$(or $(CORE_CORS_ORIGINS),http://localhost:3100)" node dist/main.js

geo: ## Jalankan geo-processor (butuh `make up seed`); status di http://127.0.0.1:8082/status
	@echo "geo-processor ($(GEO_DATABASE_URL_SAFE))"
	@cd services/geo-processor && DATABASE_URL="$(GEO_DATABASE_URL)" go run ./cmd/geo-processor

web: ## Jalankan web; data live bila make core dan make realtime jalan, selain itu data contoh; http://localhost:3100
	@pnpm --filter "@siaga/web^..." run build && pnpm --filter @siaga/web run dev

web-check: ## Periksa apakah web akan mendapat data langsung (core-api, siaran, izin asal halaman)
	@scripts/web-check.sh

alert: ## Jalankan alert-engine (butuh `make up migrate` dan stream HAZARD dari geo-processor); status di http://127.0.0.1:8086/status
	@cd services/alert-engine && DATABASE_URL="$(ALERT_DATABASE_URL)" go run ./cmd/alert-engine

latihan: ## Suntikkan gempa LATIHAN, hanya untuk akun yang ikut mode latihan (ARGS="-magnitudo 5.6 -lat -6.86 -lon 107.01 -tempat Cianjur")
	@cd services/geo-processor && DATABASE_URL="$(GEO_DATABASE_URL)" go run ./cmd/latihan $(ARGS)

alert-replay: ## Putar gempa historis lewat aturan peringatan (PRD T3), tulis docs/calibration/replay-peringatan.md
	@scripts/fetch-calibration-data.sh
	@cd services/alert-engine && go run ./cmd/alert-replay -katalog ../../.cache/calibration/bmkg/katalog_gempa/katalog_gempa.csv \
	  -dyfi ../../docs/calibration/dirasakan-dyfi.csv -titik ../../docs/calibration/titik-kabkota-32.csv -keluar ../../docs/calibration/replay-peringatan.md
	@pnpm exec prettier --write docs/calibration/replay-peringatan.md

ruas-sungai: ## Ambil alur sungai di sekitar titik pantau dari OpenStreetMap untuk peringatan banjir (ADR 0048; butuh internet, ±5 menit)
	@python3 -c 'import shapely' 2>/dev/null || { echo "Pasang dulu: pip install --user shapely (atau sudo apt install python3-shapely)"; exit 1; }
	@python3 scripts/bangun-geodata-peringatan.py sungai

realtime: ## Jalankan realtime-gateway (butuh `make up` dan stream HAZARD dari `make geo`); ws://127.0.0.1:8085/v1/ws, SSE di /v1/events
	@cd services/realtime-gateway && REALTIME_ORIGINS="$(or $(REALTIME_ORIGINS),http://localhost:3100)" go run ./cmd/realtime-gateway

river-snap: ## Pilih sel GloFAS dari reanalisis 2020–2022 (jalan pertama ±10 menit, ±4.300 panggilan Open-Meteo; ulang gratis dari .cache/river-snap); peta cek di .cache/titik-sungai.geojson
	go run ./services/ingest/cmd/river-snap -src docs/calibration/titik-sungai-32.csv \
	  -out services/ingest/internal/adapters/sitelist/data/rivers_32.csv -report docs/calibration/titik-sungai.md \
	  -geojson .cache/titik-sungai.geojson $(ARGS)
	pnpm exec prettier --write --log-level warn docs/calibration/titik-sungai.md

flood-threshold: ## Ambang banjir 38 titik dari reanalisis GloFAS 1997–2024 + uji kejadian (jalan pertama ±8 menit, ±3.100 panggilan Open-Meteo; ulang gratis dari .cache/flood-threshold)
	go run ./services/ingest/cmd/flood-threshold $(ARGS)
	pnpm exec prettier --write --log-level warn docs/calibration/ambang-banjir.md
	@$(MAKE) --no-print-directory calibration-copy

rain-threshold: ## Ambang indeks hujan 7 sub-DAS Citarum Hulu dari arsip ECMWF IFS 2017–2024 (jalan pertama ±3 menit, ±1.000 panggilan Open-Meteo; ulang gratis dari .cache/rain-threshold)
	go run ./services/ingest/cmd/rain-threshold $(ARGS)
	pnpm exec prettier --write --log-level warn docs/calibration/ambang-hujan-sub-das.md
	@$(MAKE) --no-print-directory calibration-copy

# Contoh: make fire-threshold ARGS=-plan (rencana saja), ARGS=-offline (cache saja), ARGS="-max-requests 500"
fire-threshold: ## Kalibrasi titik api dari arsip FIRMS 2012–kemarin (butuh FIRMS_MAP_KEY; jalan pertama ±2.900 request, 1–2 jam; ulang gratis dari .cache/fire-archive)
	go run ./services/ingest/cmd/fire-threshold $(ARGS)
	@for f in docs/calibration/titik-api.md docs/calibration/sumber-panas-tetap-32.geojson; do [ ! -f "$$f" ] || pnpm exec prettier --write --log-level warn "$$f"; done
	@$(MAKE) --no-print-directory calibration-copy
	cd services/ingest && go test ./internal/app/firethreshold -run TestGoldenForGeoProcessor -count=1 -update

calibration-copy: ## Salin daftar sub-DAS, ambang banjir, dan saringan titik api dari docs/calibration ke data yang disematkan ingest dan geo-processor (diperiksa test)
	cp docs/calibration/sub-das-citarum-hulu.csv services/ingest/internal/adapters/sitelist/data/catchments_32.csv
	cp docs/calibration/ambang-banjir-32.csv docs/calibration/ambang-hujan-sub-das.csv docs/calibration/sumber-panas-tetap-32.csv services/geo-processor/internal/adapters/calibration/data/

CALIBRATION_DIR ?= $(CURDIR)/.cache/calibration
calibrate-dedup: ## Ukur ambang deduplikasi gempa dengan katalog BMKG + USGS historis
	scripts/fetch-calibration-data.sh
	cd services/geo-processor && go run ./cmd/calibrate-dedup \
	  -bmkg $(CALIBRATION_DIR)/bmkg/katalog_gempa/katalog_gempa.csv \
	  -usgs $(CALIBRATION_DIR)/usgs/rawdata/query_2008_2015.csv,$(CALIBRATION_DIR)/usgs/rawdata/query_2016_2023.csv \
	  -out ../../docs/calibration/dedup-gempa.md
	pnpm exec prettier --write --log-level warn docs/calibration/dedup-gempa.md

# Contoh: make dedup-labels ARGS=-plan (rencana saja), ARGS=-offline (cache saja), ARGS="-max-requests 50"
dedup-labels: ## Set berlabel T4 dari ISC Bulletin 2021–Okt 2024 lalu ukur ambang deduplikasi (jalan pertama ±200 request, ±1 jam; ulang gratis dari .cache/isc)
	go run ./services/ingest/cmd/dedup-labels $(ARGS)
	@case " $(ARGS) " in *" -plan "*) echo "-plan: kalibrasi dilewati" ;; *) \
	  (cd services/geo-processor && go run ./cmd/calibrate-dedup \
	    -labels ../../docs/calibration/dedup-berlabel.csv,../../docs/calibration/dedup-arsip.csv \
	    -out ../../docs/calibration/dedup-berlabel.md) && \
	  pnpm exec prettier --write --log-level warn docs/calibration/dedup-berlabel.md ;; esac

# Contoh: make felt-radius ARGS=-plan (rencana saja), ARGS=-offline (cache DYFI saja), ARGS="-bmkg-until 2026-11-21"
felt-radius: ## Kalibrasi radius dirasakan gempa dari arsip gempadirasakan BMKG + DYFI USGS (jalan pertama ±4.300 request USGS, ±1 jam; ulang gratis dari .cache/dyfi)
	scripts/fetch-region-data.sh
	scripts/fetch-gazetteer-data.sh
	go run ./services/ingest/cmd/felt-data -archive "$(INGEST_ARCHIVE_URL)" $(ARGS)
	@case " $(ARGS) " in *" -plan "*) echo "-plan: kalibrasi dilewati" ;; *) \
	  (cd services/geo-processor && go run ./cmd/calibrate-felt) && \
	  pnpm exec prettier --write --log-level warn docs/calibration/radius-dirasakan.md ;; esac

##@ Tayang ke internet dari laptop (ADR 0044)
.PHONY: publik-setup publik publik-check publik-down
publik-setup: env ## Sekali: login Cloudflare, buat tunnel, dan pasang Worker pintu (alamat tetap *.workers.dev)
	@scripts/publik.sh setup

publik: env ## Jalankan ingest, geo-processor, core-api, realtime-gateway, dan tunnel sebagai container (pengganti make ingest/geo/core/realtime)
	@scripts/publik.sh up

publik-check: ## Periksa jalur publik dari luar: tunnel, API, siaran, alamat tertutup, izin asal web
	@scripts/publik.sh check

publik-down: ## Turunkan dari internet; PostgreSQL, NATS, dan Garage tetap jalan
	@scripts/publik.sh down

##@ Cadangan database (ADR 0045)
.PHONY: db-peran db-cadangan db-cadangan-info db-cadangan-baru db-cadangan-buang-lama db-kunci db-pulih-uji db-pulih
db-cadangan: ## Cadangkan PostgreSQL sekarang (JENIS=penuh untuk cadangan penuh); tanpa ini tetap berjalan tiap 24 jam
	@scripts/db-cadangan.sh sekarang $(JENIS)

db-cadangan-info: ## Keadaan dan daftar cadangan PostgreSQL
	@scripts/db-cadangan.sh info

db-pulih-uji: ## Uji pulih: pulihkan cadangan ke database sementara, bandingkan dengan yang berjalan, lalu buang
	@scripts/db-cadangan.sh uji

db-pulih: ## Ganti database dengan isi cadangan (WAKTU="2027-01-02 10:00:00+07" untuk titik waktu tertentu)
	@scripts/db-cadangan.sh pulih "$(WAKTU)"

db-cadangan-baru: ## Setelah make reset: cadangkan database yang sekarang sebagai pengganti yang lama
	@scripts/db-cadangan.sh baru

db-peran: ## Samakan role, skema, dan password database dengan .env (sudah ikut make up dan make publik)
	@scripts/db-peran.sh

db-kunci: ## Buat, isi, atau periksa kunci enkripsi cadangan database (ADR 0046)
	@scripts/db-cadangan.sh kunci

db-cadangan-buang-lama: ## Buang cadangan database lama yang belum terenkripsi
	@scripts/db-cadangan.sh buang-lama

##@ Kualitas
.PHONY: gen lint lint-go test test-go test-integration core-load tiles-load realtime-load fuzz check
gen: ## Generate ulang kode dari kontrak (proto + OpenAPI)
	pnpm run gen

lint: lint-go ## Semua lint
	pnpm run lint:proto
	pnpm run lint:openapi
	pnpm run format:check
	pnpm run lint

lint-go:
	@for m in $(GO_MODULES); do (cd $$m && golangci-lint run ./...); done

test: test-go ## Semua unit test
	pnpm run test

test-go:
	@for m in $(GO_MODULES); do (cd $$m && go test -race -count=1 -cover ./...); done

test-integration: ## Test integrasi (butuh `make up migrate`; paket dijalankan berurutan karena berbagi database)
	@echo "test integrasi geo-processor ($(GEO_DATABASE_URL_SAFE))"
	@cd services/geo-processor && SIAGA_TEST_DATABASE_URL="$(GEO_DATABASE_URL)" SIAGA_TEST_TILES_DATABASE_URL="$(TILES_DATABASE_URL)" \
	  go test -race -count=1 -p 1 -tags integration ./...
	@echo "test integrasi alert-engine"
	@cd services/alert-engine && SIAGA_TEST_DATABASE_URL="$(GEO_DATABASE_URL)" SIAGA_TEST_AKUN_DATABASE_URL="$(AKUN_DATABASE_URL)" \
	  SIAGA_TEST_ALERT_DATABASE_URL="$(ALERT_DATABASE_URL)" go test -race -count=1 -tags integration ./cmd/...
	@echo "test hak akses data pengguna (RLS)"
	@$(COMPOSE) exec -T postgres psql -Xq -v ON_ERROR_STOP=1 -U $(POSTGRES_USER) -d $(POSTGRES_DB) < infra/db/tests/akun.sql
	@echo "test integrasi ingest (Garage http://127.0.0.1:$(or $(GARAGE_S3_PORT),3900))"
	@cd services/ingest && SIAGA_TEST_S3_ENDPOINT="http://127.0.0.1:$(or $(GARAGE_S3_PORT),3900)" go test -race -count=1 -tags integration ./internal/adapters/s3archive/
	@echo "test integrasi core-api ($(CORE_DATABASE_URL_SAFE))"
	@pnpm --filter @siaga/core-api^... run build >/dev/null
	@cd services/core-api && SIAGA_TEST_DATABASE_URL="$(GEO_DATABASE_URL)" SIAGA_TEST_CORE_DATABASE_URL="$(CORE_DATABASE_URL)" \
	  pnpm run test:integration

# Cluster: k6 jalan di jaringan k3d dan masuk lewat load balancer + Traefik,
# jalur yang sama dengan produksi. Lokal: ke `make core` di laptop.
ifeq ($(TARGET),lokal)
CORE_LOAD_ARGS = --add-host host.docker.internal:host-gateway -e BASE_URL=http://host.docker.internal:8083
TILES_LOAD_ARGS = --add-host host.docker.internal:host-gateway -e BASE_URL=http://host.docker.internal:$(or $(MARTIN_PORT),8084)
else
CORE_LOAD_ARGS = --network k3d-siaga -e BASE_URL=http://k3d-siaga-serverlb -e HOST_HEADER=api.siaga.localhost
TILES_LOAD_ARGS = --network k3d-siaga -e BASE_URL=http://k3d-siaga-serverlb -e HOST_HEADER=tiles.siaga.localhost
endif
core-load: ## Uji beban core-api dengan k6, NFR p95 < 200 ms per endpoint (TARGET=lokal, RATE=50, DURATION=60s)
	@docker run --rm -i $(CORE_LOAD_ARGS) -e RATE="$(or $(RATE),50)" -e DURATION="$(or $(DURATION),60s)" \
	  $(K6_IMAGE) run --quiet --no-usage-report - < tests/load/core-api.js

tiles-load: ## Uji beban Martin dengan k6, p95 < 200 ms per sumber tile (TARGET=lokal, RATE=100, DURATION=60s)
	@docker run --rm -i $(TILES_LOAD_ARGS) -e RATE="$(or $(RATE),100)" -e DURATION="$(or $(DURATION),60s)" \
	  $(K6_IMAGE) run --quiet --no-usage-report - < tests/load/tiles.js

realtime-load: ## Uji beban realtime-gateway dengan k6: 5.000 koneksi WebSocket tanpa galat, kejadian uji sampai ke semua klien (TARGET=lokal, CONNECTIONS, EVENTS)
	@K6_IMAGE="$(K6_IMAGE)" CONNECTIONS="$(or $(CONNECTIONS),5000)" EVENTS="$(or $(EVENTS),30)" scripts/realtime-load.sh $(TARGET)

fuzz: ## Fuzzing singkat semua target fuzz (30 detik per target)
	@cd services/geo-processor && for t in ./internal/domain/region:FuzzParseCode ./internal/domain/region:FuzzParseLatLngPath ./internal/adapters/cahyadsn:FuzzParseDump ./internal/domain/quake:FuzzClusteringOrderIndependent ./internal/domain/quake:FuzzClusteringInvariantsUnderCrowding ./internal/domain/quake:FuzzApplyOrderIndependent ./internal/domain/quake:FuzzLevelMonotone ./internal/domain/quake:FuzzLevelMonotoneAnySlope ./internal/domain/quake:FuzzParseFelt ./internal/domain/region:FuzzDistanceKm ./internal/domain/gazetteer:FuzzNormalize ./internal/domain/quake:FuzzRuleMatchSymmetric ./internal/app/quakes:FuzzServiceOrderIndependent ./internal/domain/weather:FuzzDeriveOrderIndependent ./internal/app/warnings:FuzzServiceOrderIndependent ./internal/domain/series:FuzzWeatherValidate ./internal/domain/flood:FuzzDayMaxSumMatchesCalibration ./internal/domain/flood:FuzzLevelMonotone ./internal/domain/fire:FuzzLevelMonotone ./internal/app/fires:FuzzServiceOrderIndependent ./internal/domain/sourcestatus:FuzzApplyInvariants; do \
	  go test $${t%%:*} -run='^$$' -fuzz="^$${t##*:}\$$" -fuzztime=30s || exit 1; done
	@cd services/ingest && for t in ./internal/domain/ratelimit:FuzzWindowBound ./internal/domain/ratelimit:FuzzPriorityHeadroom ./internal/domain/ratelimit:FuzzAvailable ./internal/domain/schedule:FuzzNextBounds ./internal/domain/forecast:FuzzOrder ./internal/domain/warning:FuzzParseReferences ./internal/adapters/bmkg:FuzzParse ./internal/adapters/bmkg:FuzzParseCAPDocuments ./internal/adapters/bmkg:FuzzParseForecastDocument ./internal/adapters/usgs:FuzzParse ./internal/adapters/openmeteo:FuzzParse ./internal/domain/airquality:FuzzClean ./internal/adapters/firms:FuzzParseFIRMS ./internal/adapters/openaq:FuzzParseOpenAQ ./internal/domain/archivekey:FuzzParse ./internal/domain/archivebundle:FuzzParse ./internal/domain/retention:FuzzExpiredMonotone ./internal/app/replay:FuzzRunOrdered ./internal/domain/threshold:FuzzDailyMaxSum ./internal/domain/threshold:FuzzLevel ./internal/domain/firecluster:FuzzClusterLinked ./internal/domain/firecluster:FuzzEvaluateMonotone ./internal/adapters/quakeml:FuzzParse ./internal/domain/quakelabel:FuzzBuildOrderIndependent ./internal/adapters/dyfi:FuzzParseCells ./internal/app/capfeed:FuzzReplayRoundTrip; do \
	  go test $${t%%:*} -run='^$$' -fuzz="^$${t##*:}\$$" -fuzztime=30s || exit 1; done
	@cd services/alert-engine && for t in ./internal/domain/rule:FuzzReachCoversLevels ./internal/domain/rule:FuzzQuakeMonotone ./internal/adapters/hazardpb:FuzzDecode; do \
	  go test $${t%%:*} -run='^$$' -fuzz="^$${t##*:}\$$" -fuzztime=30s || exit 1; done
	@cd services/realtime-gateway && for t in ./internal/domain/h3cell:FuzzParse ./internal/domain/area:FuzzNearMonotone; do \
	  go test $${t%%:*} -run='^$$' -fuzz="^$${t##*:}\$$" -fuzztime=30s || exit 1; done
	@cd libs/go/platform && for t in ./otelx:FuzzValidTraceParent; do \
	  go test $${t%%:*} -run='^$$' -fuzz="^$${t##*:}\$$" -fuzztime=30s || exit 1; done

check: lint test ## Semua pemeriksaan sebelum push

##@ Image dan manifest
.PHONY: images images-smoke k8s-check otelcol-check
images: ## Build image ingest, geo-processor, realtime-gateway, dan core-api untuk arsitektur mesin ini (IMAGE_TAG=dev)
	docker buildx build -f deploy/images/go/Dockerfile --target ingest --load \
	  --build-arg SERVICE=ingest --build-arg BINARIES="$(INGEST_BINARIES)" \
	  --build-arg VERSION="$$(git describe --always --dirty)" -t siaga-ingest:$(IMAGE_TAG) .
	docker buildx build -f deploy/images/go/Dockerfile --target geo-processor --load \
	  --build-arg SERVICE=geo-processor --build-arg BINARIES="$(GEO_BINARIES)" \
	  --build-arg VERSION="$$(git describe --always --dirty)" -t siaga-geo-processor:$(IMAGE_TAG) .
	docker buildx build -f deploy/images/go/Dockerfile --target realtime-gateway --load \
	  --build-arg SERVICE=realtime-gateway --build-arg BINARIES="$(REALTIME_BINARIES)" \
	  --build-arg VERSION="$$(git describe --always --dirty)" -t siaga-realtime-gateway:$(IMAGE_TAG) .
	docker buildx build -f deploy/images/go/Dockerfile --target alert-engine --load \
	  --build-arg SERVICE=alert-engine --build-arg BINARIES="$(ALERT_BINARIES)" \
	  --build-arg VERSION="$$(git describe --always --dirty)" -t siaga-alert-engine:$(IMAGE_TAG) .
	docker buildx build -f deploy/images/node/Dockerfile --target core-api --load \
	  --build-arg VERSION="$$(git describe --always --dirty)" -t siaga-core-api:$(IMAGE_TAG) .
	@docker image ls --format '{{.Repository}}:{{.Tag}}  {{.Size}}' | grep -E '^siaga-(ingest|geo-processor|realtime-gateway|alert-engine|core-api):$(IMAGE_TAG) '

images-smoke: images ## Uji asap image: binary jalan, core-api menjawab health check, user nonroot, folder migrasi lengkap
	scripts/image-smoke.sh --ingest siaga-ingest:$(IMAGE_TAG) --geo siaga-geo-processor:$(IMAGE_TAG) --core siaga-core-api:$(IMAGE_TAG) \
	  --realtime siaga-realtime-gateway:$(IMAGE_TAG) --alert siaga-alert-engine:$(IMAGE_TAG)

k8s-check: secrets-check otelcol-check ## Render overlay Kubernetes lokal dan prod lalu validasi skemanya (kubeconform)
	@test -f deploy/k8s/prod/secrets.enc.yaml || { echo "deploy/k8s/prod/secrets.enc.yaml belum ada: jalankan make secrets-prod"; exit 1; }
	@for o in local prod; do \
	  echo "overlay $$o"; \
	  kubectl kustomize --load-restrictor LoadRestrictionsNone deploy/k8s/$$o \
	    | docker run --rm -i $(KUBECONFORM_IMAGE) -strict -summary -ignore-missing-schemas -kubernetes-version 1.33.0 -; \
	done

otelcol-check: ## Validasi config OTel Collector dengan image yang dipakai cluster
	@docker run --rm -v "$(CURDIR)/deploy/k8s/platform/otel-collector:/conf:ro" \
	  -e OTLP_UPSTREAM_ENDPOINT=https://contoh.invalid/otlp -e GARAGE_METRICS_TOKEN=uji -e SIAGA_ENV=uji \
	  "$(OTELCOL_IMAGE)" validate --config=/conf/config.yaml && echo "config OTel Collector valid ($(OTELCOL_IMAGE))"

##@ Secret produksi (SOPS + age)
.PHONY: secrets-prod secrets-grafana secrets-edit secrets-check
secrets-prod: ## Buat/lengkapi secret produksi terenkripsi (kunci age, password acak, token Grafana Cloud)
	@scripts/prod-secrets.sh

secrets-grafana: ## Ganti kredensial Grafana Cloud di secret produksi (rotasi token)
	@scripts/prod-secrets.sh --grafana

secrets-edit: ## Buka secret produksi di editor lewat sops (tersimpan terenkripsi lagi)
	sops edit deploy/k8s/prod/secrets.enc.yaml

secrets-check: ## Pastikan semua file *.enc.yaml benar-benar terenkripsi (tanpa kunci)
	@scripts/sops-check.sh

##@ Kubernetes lokal (k3d + Tilt, profil full)
.PHONY: k3d-up k3d-down tilt k3d-usage k3d-pull
k3d-up: ## Buat cluster k3d "siaga"
	k3d cluster create --config deploy/k3d/cluster.yaml

k3d-down: ## Hapus cluster k3d
	k3d cluster delete siaga

tilt: ## Jalankan Tilt (dashboard di http://localhost:10350)
	tilt up

k3d-usage: ## Memori dan CPU per pod + node k3d (pengganti kubectl top; INTERVAL=15)
	@scripts/k3d-usage.sh

k3d-pull: ## Tarik lewat Docker host image yang gagal ditarik node k3d (ImagePullBackOff), impor ke cluster
	@scripts/k3d-pull.sh
