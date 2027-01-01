# Profil "full": lingkungan Kubernetes lokal yang identik dengan produksi.
# Prasyarat: make k3d-up. Jalankan: tilt up
#
# Port-forward memakai 1xxxx supaya bisa jalan bersamaan dengan Compose lite
# (`make up`, yang memakai port aslinya): NATS 14222, Valkey 16379, Mailpit
# 18025, Garage 13900, PostgreSQL 15432, ingest 18081, geo-processor 18082,
# core-api 18083 (juga lewat Traefik di http://api.siaga.localhost), Martin
# 18084 (juga lewat Traefik di http://tiles.siaga.localhost), realtime-gateway
# 18085 (juga lewat Traefik di ws://rt.siaga.localhost/v1/ws).
load("ext://helm_resource", "helm_repo", "helm_resource")

allow_k8s_contexts("k3d-siaga")
# helm_resource memakai --wait: pemasangan chart menunggu pod siap, termasuk
# menarik image pertama kali. Batas bawaan Tilt 30 detik selalu terlampaui.
update_settings(k8s_upsert_timeout_secs=600)
# Registry lokal k3d terdeteksi otomatis lewat ConfigMap local-registry-hosting.

# Secret lokal (password database acak, Garage dan key sumber dari .env, tujuan
# OTLP Collector); nama sama dengan secret SOPS produksi. Lihat scripts/dev-secrets.sh.
local_resource("dev-secrets", cmd="scripts/dev-secrets.sh", labels=["platform"])

# Versi chart dikunci (yang terverifikasi di 1f-2: operator CNPG 1.30.2, NATS
# 2.15.3) supaya `make tilt` dari clone baru memasang hal yang sama; naikkan
# dengan sengaja lalu ulangi cek profil full.
CNPG_CHART_VERSION = "0.29.2"
NATS_CHART_VERSION = "2.15.3"

# Operator CloudNativePG.
helm_repo("cnpg-repo", "https://cloudnative-pg.github.io/charts", labels=["platform"])
helm_resource(
    "cnpg-operator",
    "cnpg-repo/cloudnative-pg",
    namespace="cnpg-system",
    flags=["--version=" + CNPG_CHART_VERSION, "--create-namespace", "--wait"],
    resource_deps=["cnpg-repo"],
    labels=["platform"],
)

# NATS JetStream.
helm_repo("nats-repo", "https://nats-io.github.io/k8s/helm/charts/", labels=["platform"])
helm_resource(
    "nats",
    "nats-repo/nats",
    namespace="siaga",
    flags=["--version=" + NATS_CHART_VERSION, "--values=deploy/k8s/base/nats-values.yaml", "--wait"],
    resource_deps=["nats-repo", "dev-secrets"],
    port_forwards=["14222:4222"],
    labels=["platform"],
)

# Image PostgreSQL kustom; Tilt menyuntikkan tag hasil build ke ImageCatalog
# siaga-postgres (CNPG menolak tag tilt-<hash> di spec.imageName Cluster).
docker_build("siaga-postgres", ".", dockerfile="deploy/images/postgres/Dockerfile")
k8s_kind("ImageCatalog", api_version="postgresql.cnpg.io/v1", image_json_path="{.spec.images[0].image}")
k8s_kind("Cluster", api_version="postgresql.cnpg.io/v1")

k8s_yaml(kustomize("deploy/k8s/local", flags=["--load-restrictor=LoadRestrictionsNone"]))
# siaga-db sengaja tidak bergantung pada siaga-db-image: ImageCatalog tidak
# punya pod, jadi Tilt tidak pernah menganggapnya siap (pod_readiness="ignore"
# pun tidak cukup di Tilt 0.37) dan semua yang bergantung pada siaga-db akan
# tertahan. CNPG mengulang rekonsiliasi Cluster sampai ImageCatalog ada.
k8s_resource("siaga-postgres", new_name="siaga-db-image", resource_deps=["cnpg-operator"], labels=["data"])
k8s_resource("siaga-db", resource_deps=["cnpg-operator", "dev-secrets"], labels=["data"])
k8s_resource("valkey", port_forwards=["16379:6379"], labels=["data"])
k8s_resource("mailpit", port_forwards=["18025:8025"], labels=["tools"])

# Garage (arsip payload mentah) dan OTel Collector (telemetri ke Grafana Cloud
# atau Grafana lokal, sesuai OTEL_EXPORTER_OTLP_* di .env). S3 Garage cluster
# di localhost:13900 (3900 dipakai Garage Compose lite).
k8s_resource("garage", resource_deps=["dev-secrets"], port_forwards=["13900:3900"], labels=["data"])
k8s_resource("otel-collector", resource_deps=["dev-secrets"], labels=["platform"])

# Port-forward ke primary PostgreSQL di localhost:15432 (5432 dipakai Compose lite).
local_resource(
    "db-port-forward",
    serve_cmd="kubectl -n siaga wait --for=condition=Ready cluster/siaga-db --timeout=300s && kubectl -n siaga port-forward svc/siaga-db-rw 15432:5432",
    resource_deps=["siaga-db"],
    labels=["data"],
)

# Image layanan Go (deploy/images/go/Dockerfile, sama dengan job CI images).
docker_build(
    "siaga-geo-processor",
    ".",
    dockerfile="deploy/images/go/Dockerfile",
    target="geo-processor",
    build_args={"SERVICE": "geo-processor", "BINARIES": "geo-processor import-regions", "VERSION": "tilt"},
    only=["libs/go", "services/geo-processor"],
)
docker_build(
    "siaga-ingest",
    ".",
    dockerfile="deploy/images/go/Dockerfile",
    target="ingest",
    build_args={"SERVICE": "ingest", "BINARIES": "ingest archive replay backfill", "VERSION": "tilt"},
    only=["libs/go", "services/ingest"],
)
docker_build(
    "siaga-realtime-gateway",
    ".",
    dockerfile="deploy/images/go/Dockerfile",
    target="realtime-gateway",
    build_args={"SERVICE": "realtime-gateway", "BINARIES": "realtime-gateway", "VERSION": "tilt"},
    only=["libs/go", "services/realtime-gateway"],
)

# Image core-api (NestJS, deploy/images/node/Dockerfile).
docker_build(
    "siaga-core-api",
    ".",
    dockerfile="deploy/images/node/Dockerfile",
    target="core-api",
    build_args={"VERSION": "tilt"},
    only=[
        "package.json",
        "pnpm-lock.yaml",
        "pnpm-workspace.yaml",
        "tsconfig.base.json",
        "packages/api-client",
        "services/core-api",
    ],
)

# Migrasi sebagai Job (sama dengan produksi, hook PreSync Argo CD), lalu import
# wilayah lewat port-forward karena data batas wilayah diunduh di laptop.
k8s_resource("geo-processor-migrate", resource_deps=["siaga-db", "dev-secrets"], labels=["pipa-data"])
# Stream RAW dan STATUS dimiliki ingest, sedangkan ingest di cluster tidak
# otomatis jalan (lihat di bawah). Tanpa keduanya consumer geo-processor tidak
# bisa dibuat dan pod-nya tidak pernah Ready (temuan 2b-1). Resource ini
# menjalankan `ingest -streams` lewat port-forward NATS: stream dibuat dengan
# definisi yang sama dengan ingest (libs/go/contracts/streams), lalu keluar
# tanpa menyentuh sumber data. Aman diulang (create-or-update).
local_resource(
    "nats-streams",
    cmd="cd services/ingest && NATS_URL=nats://127.0.0.1:14222 go run ./cmd/ingest -streams",
    deps=["libs/go/contracts/streams"],
    resource_deps=["nats"],
    labels=["platform"],
)
k8s_resource(
    "geo-processor",
    resource_deps=["geo-processor-migrate", "nats-streams", "otel-collector"],
    port_forwards=["18082:8082"],
    labels=["pipa-data"],
)
# core-api hanya membaca; skemanya dibuat Job migrasi geo-processor.
k8s_resource(
    "core-api",
    resource_deps=["geo-processor-migrate", "otel-collector"],
    port_forwards=["18083:8083"],
    links=[link("http://api.siaga.localhost/v1/sources", "lewat Traefik")],
    labels=["api"],
)
# Martin (vector tile, ADR 0033/0034): image resmi, tidak dibangun. Fungsi
# tile dibuat Job migrasi, jadi Martin menunggu migrasi selesai.
k8s_resource(
    "martin",
    resource_deps=["geo-processor-migrate"],
    port_forwards=["18084:3000"],
    links=[link("http://tiles.siaga.localhost/catalog", "lewat Traefik")],
    labels=["api"],
)
# realtime-gateway (ADR 0038) membaca stream HAZARD, yang dibuat geo-processor
# saat start; tanpa stream itu pod-nya hidup tetapi tidak pernah Ready.
k8s_resource(
    "realtime-gateway",
    resource_deps=["geo-processor", "otel-collector"],
    port_forwards=["18085:8085"],
    links=[link("http://rt.siaga.localhost/v1/events", "SSE lewat Traefik")],
    labels=["api"],
)
# ingest tidak otomatis jalan: bila `make ingest` (Compose) juga hidup, kuota
# sumber terpakai dua kali. Nyalakan dari dashboard Tilt atau `tilt trigger
# ingest`; sapuan prakiraan BMKG di cluster dibatasi (overlay local).
k8s_resource(
    "ingest",
    resource_deps=["nats", "garage", "otel-collector", "dev-secrets"],
    port_forwards=["18081:8081"],
    auto_init=False,
    trigger_mode=TRIGGER_MODE_MANUAL,
    labels=["pipa-data"],
)
local_resource(
    "regions-import",
    cmd="scripts/fetch-region-data.sh 32 && cd services/geo-processor && DATABASE_URL=\"$(../../scripts/k8s-db-url.sh geo)\" go run ./cmd/import-regions -source ../../.cache/wilayah_boundaries/db -province 32",
    deps=["services/geo-processor/internal", "services/geo-processor/cmd"],
    resource_deps=["geo-processor-migrate", "db-port-forward"],
    labels=["data"],
)
