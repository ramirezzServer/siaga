# 0034. Martin di cluster: TLS, jalan masuk, metrik, dan stream untuk cluster tanpa ingest

Tanggal: 2026-12-21 · Status: diterima

## Konteks

Irisan 2b-1 (ADR 0033) menyiapkan lima fungsi tile dan Martin 2.1.0 di Compose. Irisan 2b-2 membawa Martin ke cluster dengan aturan yang sama dengan core-api (ADR 0032): non-root, filesystem read-only, NetworkPolicy default deny, TLS database terverifikasi, telemetri lewat OTel Collector, dan NFR PRD "endpoint baca p95 < 200 ms" yang diukur.

Ada juga temuan dari verifikasi 2a-3: di cluster tanpa ingest (ingest sengaja tidak otomatis jalan karena BMKG membatasi per IP, ADR 0031), stream `RAW` dan `STATUS` tidak pernah ada. Keduanya milik ingest, jadi consumer geo-processor tidak bisa dibuat, pod-nya tidak pernah Ready, dan Tilt menahan semua yang bergantung padanya. Selama 2a-3 stream `STATUS` dibuat tangan lewat nats-box.

## Keputusan

1. **Satu file konfigurasi Martin** di `deploy/k8s/apps/martin/martin.yaml` (dipindah dari `deploy/martin/`). Compose dan job CI `database` memasang file yang sama, dan kustomization app menjadikannya ConfigMap (hash di nama memicu rollout). Letaknya di dalam folder app supaya overlay produksi bisa dibangun dengan load restrictor bawaan kustomize, yang juga dipakai Argo CD.
2. **TLS `verify-full` lewat argumen, bukan konfigurasi.** URL koneksi memakai `sslmode=verify-full&application_name=martin` dan CA CloudNativePG (`siaga-db-ca`, hanya `ca.crt`) diberikan lewat `--ca-root-file`. Martin menerapkan argumen ini ke semua koneksi PostgreSQL di atas file konfigurasi, jadi Compose tetap memakai file yang sama dengan `sslmode=disable`. `application_name` membuat koneksinya bisa dicek di `pg_stat_ssl`.
3. **Jalan masuk hanya katalog dan tile.** Ingress lokal `tiles.siaga.localhost` membuka `/catalog` (Exact) dan satu prefix per sumber (`/wilayah`, `/kejadian`, `/terdampak`, `/sungai`, `/titik_api`, mencakup TileJSON dan `/<z>/<x>/<y>`). `/health` dan `/_/metrics` tidak keluar. Traefik menerjemahkan `Prefix` menjadi `PathPrefix` (awalan string, bukan per segmen seperti spesifikasi Kubernetes), jadi sumber gabungan Martin (`/wilayah,kejadian/…`) ikut terjangkau; isinya data publik yang sama, jadi tidak ditutup. Ingress produksi menyusul di 2h.
4. **NetworkPolicy:** masuk 3000 dari Traefik dan pod di namespace `siaga` (Collector), keluar hanya PostgreSQL. `siaga-db` menerima `martin`; Collector boleh keluar ke `martin:3000`.
5. **RollingUpdate satu replika**, probe `/health`, `preStop` 5 detik, request 25m/64 Mi dan batas memori 256 Mi (cache tile 64 MB ditambah pool 4 koneksi). Startup probe memberi 2 menit karena Martin mencoba ulang koneksi database sampai bisa dan membaca katalog fungsi saat start.
6. **Metrik di-scrape Collector**, bukan OTLP (Martin tidak punya SDK OpenTelemetry). Yang disimpan hanya `martin_http_requests_total`, `martin_http_requests_duration_seconds_*` (per pola rute, bukan per sumber), dan `martin_tile_cache_requests_total` (hit/miss per zoom); permintaan `/health` dan `/_/metrics` dibuang lewat `metric_relabel_configs` supaya p95 hanya berisi permintaan peta dan seri aktif free tier tetap kecil. Martin tidak membawa metrik proses; memori diukur dengan `make k3d-usage`. Log Martin JSON di stdout (`RUST_LOG_FORMAT=json`), tidak lewat OTLP.
7. **Dashboard** mendapat baris "Vector tile (Martin)": p95 per pola rute dengan garis 200 ms, permintaan per status, hit cache dan permintaan per zoom. Bucket bawaan Prometheus tidak punya batas 0,2 dtk, jadi angka di dashboard di antara 0,1 dan 0,25 dtk adalah interpolasi; klaim NFR diambil dari k6.
8. **Uji beban k6 per sumber** (`tests/load/tiles.js`, `make tiles-load`): 100 permintaan/detik selama 1 menit lewat load balancer k3d dan Traefik, 70% di Bandung Raya, zoom 8–14, 15% permintaan lapisan dinamis membawa `?at=`. Batas p95 < 200 ms berlaku untuk tiap sumber sendiri.
9. **Stream milik ingest dibuat oleh ingest, juga di cluster tanpa ingest.** `ingest -streams` membuat atau memperbarui `RAW` dan `STATUS` dari definisi yang sama (`libs/go/contracts/streams`), lalu keluar tanpa menyentuh sumber data. Tilt menjalankannya sebagai resource `nats-streams` lewat port-forward NATS sebelum geo-processor. Pilihan lain ditolak: geo-processor membuat stream milik ingest melanggar aturan satu pemilik per stream; readiness geo-processor yang tidak menunggu stream akan membuat Tilt hijau padahal tidak ada consumer yang jalan; stream dibuat dengan CLI `nats` di nats-box menyalin konfigurasi yang bisa bergeser dari kode.

## Konsekuensi

- Terverifikasi di workspace asisten dengan binary resmi Martin 2.1.0 (rilis GitHub), argumen dan URL yang sama dengan Deployment, terhadap PostgreSQL 16 dengan sertifikat server bertanda tangan CA uji untuk `siaga-db-rw`: koneksi `TLSv1.3` dengan `application_name=martin`, dan tanpa `--ca-root-file` handshake gagal. `tiles-smoke.sh` lulus (fungsi tile tiruan dengan signature dan komentar TileJSON dari migrasi 00010). Martin 2.1.0 menolak PostGIS di bawah 3.5; image PostgreSQL SIAGA memakai paket PGDG terbaru, dan job CI `database` sudah membuktikannya.
- Rantai metrik diuji ujung ke ujung: Martin → Collector 0.161.0 (konfigurasi ini, interval dipercepat) → penerima OTLP Prometheus 3.17. Semua query panel baru mengembalikan data dengan `job="siaga/martin"`, dan seri `/health` serta `/_/metrics` tidak sampai.
- Angka beban dan memori di cluster dicatat di HANDOFF setelah `cek-2b-2.sh`.
- `make tilt` dari clone baru tidak lagi butuh langkah tangan untuk stream; resource `nats-streams` butuh Go di laptop (sudah dipakai `regions-import`).
- Tag image Martin ditulis di dua tempat (Compose dan Deployment) dan harus dinaikkan bersamaan.
