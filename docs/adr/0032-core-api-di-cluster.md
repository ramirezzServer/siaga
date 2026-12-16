# 0032. core-api di cluster: image Node, TLS database, telemetri, dan uji beban

Tanggal: 2026-12-16 · Status: diterima

## Konteks

core-api (ADR 0029) sejauh ini hanya jalan lewat `make core`. Irisan 2a-3 membawanya ke cluster dengan aturan yang sama dengan layanan Go (ADR 0016, 0017): image kecil tanpa shell, non-root, filesystem read-only, NetworkPolicy default deny, telemetri lewat OTel Collector, dan NFR PRD "endpoint baca p95 < 200 ms" yang diukur, bukan diperkirakan.

## Keputusan

1. **Dockerfile terpisah untuk layanan Node** (`deploy/images/node/Dockerfile`). Tahap build memasang dependensi dari `pnpm-lock.yaml` (`--frozen-lockfile`, skrip install dimatikan), lalu `pnpm deploy --prod` membuat folder mandiri tanpa dependensi pengembangan. Runtime `gcr.io/distroless/nodejs22-debian13:nonroot`. Semua dependensi murni JavaScript, jadi hasil satu build dipakai untuk amd64 dan arm64 tanpa emulasi; build gagal bila ada addon native (`*.node`). Job CI `images` menambah `core-api` dengan uji asap (tanpa jaringan: `/healthz` 200, `/readyz` 503, berhenti bersih saat SIGTERM), Trivy, SBOM, dan cosign yang sama.
2. **TLS database diverifikasi penuh.** Driver `pg` memperlakukan `sslmode=require` sebagai `verify-full` (berbeda dengan pgx), sedangkan sertifikat CloudNativePG ditandatangani CA cluster sendiri, jadi setelan layanan Go akan gagal di sini. Daripada mematikan verifikasi, sertifikat CA dari Secret `siaga-db-ca` dipasang ke pod (hanya `ca.crt`, bukan private key) dan URL memakai `sslmode=verify-full&sslrootcert=…`.
3. **RollingUpdate, bukan Recreate.** core-api tidak menyimpan keadaan. `maxUnavailable: 0` ditambah jeda `preStop` 5 detik supaya Traefik berhenti mengirim permintaan sebelum proses ditutup. Satu replika cukup untuk Fase 2.
4. **Jalan masuk hanya `/v1` lewat Traefik.** NetworkPolicy menerima Traefik (namespace `kube-system`) dan pod di namespace `siaga`; keluar hanya ke PostgreSQL dan OTel Collector, tanpa internet. Ingress lokal `api.siaga.localhost`; `/healthz` dan `/readyz` tidak dibuka. Ingress produksi dibuat di 2h bersama domain dan Cloudflare Tunnel.
5. **Instrumentasi OpenTelemetry ditulis sendiri, tipis.** Paket auto-instrumentation butuh loader hook untuk ESM dan membawa puluhan dependensi. Yang dibutuhkan hanya tiga titik yang sudah ada: hook Fastify (span server dan `http.server.request.duration` per rute), pembungkus `Db` (span dan `db.client.operation.duration` per ringkasan query, isi pool), dan logger Nest (salinan ke OTLP dengan trace yang aktif). Aturan menyala sama dengan `otelx`: mati sampai endpoint OTLP diisi, salah isi menghentikan start. SDK yang dipakai resmi (`sdk-trace`, `sdk-metrics`, `sdk-logs`, exporter OTLP protobuf).
6. **`traceparent` dari luar diabaikan.** API ini publik; klien tidak boleh menentukan trace mana yang direkam. Probe Kubernetes tidak dibuatkan span maupun metrik durasi.
7. **Batas bucket 0,2 detik** ditambahkan ke histogram durasi HTTP supaya NFR terbaca tepat di dashboard, tanpa interpolasi di antara 0,1 dan 0,25 detik (temuan 1f-1).
8. **Uji beban k6** (`tests/load/core-api.js`, `make core-load`): 50 permintaan/detik selama 1 menit dengan campuran yang meniru peta publik, lewat load balancer k3d dan Traefik. Batas p95 < 200 ms berlaku untuk setiap endpoint sendiri, ditambah galat < 1%.

## Konsekuensi

- Hasil di workspace asisten (2 core, PostgreSQL 16 di mesin yang sama, 5.080 kejadian, 400.000 baris wilayah terdampak, 6.612 wilayah, tanpa TimescaleDB): p95 per endpoint 4,8–53 ms pada 50 permintaan/detik dan 2,7–27 ms pada 100 permintaan/detik, 0 galat. Yang paling lambat feed `status=all&limit=100`. Angka cluster dicatat di HANDOFF setelah diukur.
- RSS core-api ±155 MiB di bawah beban itu, jadi request memori 160 Mi dan batas 320 Mi dengan heap V8 dibatasi 160 MiB. Ini lebih besar daripada seluruh layanan Go digabung dan menjadi pos terbesar kedua setelah PostgreSQL.
- `make core` ikut mengirim telemetri bila `OTEL_EXPORTER_OTLP_ENDPOINT` di `.env` terisi, sama dengan `make ingest` dan `make geo`.
- Semua trace direkam. Sebelum lalu lintas publik (2h), rasio diturunkan lewat `OTEL_TRACES_SAMPLER` supaya kuota Grafana Cloud Free tidak habis.
