# Handoff

Dokumen ini adalah titik lanjut untuk sesi kerja berikutnya, termasuk chat baru dengan asisten AI. Perbarui setiap akhir sesi.

## Status: Fase 3; 3a selesai di laptop, 3d tinggal alur sungai, berikutnya login (3b)

Rencana: dokumen proyek "SIAGA — Rencana Fase 3" (irisan 3a sampai 3i). Fase 2 selesai kecuali 2h-3 (menunggu VM).

| Irisan                    | Isi                                                                                                                            | Keadaan                                                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 3a-1 cadangan terenkripsi | `make db-kunci`, enkripsi klien pgBackRest, jalur `postgres/aes`, `make db-cadangan-buang-lama` (ADR 0046)                     | **Selesai 2 Jan 2027**: uji pulih dari B2 lulus (26 tabel, 107 detik), lifecycle B2 14 hari. Sisa: `make db-cadangan-buang-lama` oleh pemilik |
| 3a-2 skema akun           | `siaga_owner`, `siaga_akun`, `siaga_notify`; `infra/db/migrations`; RLS; `make db-peran`; `infra/db/tests/akun.sql` (ADR 0047) | **Selesai 2 Jan 2027**: migrasi terpasang dan role disamakan di laptop                                                                        |
| 3d-1 aturan per lokasi    | `services/alert-engine/internal/domain/rule`, data pesisir dan sub-DAS (ADR 0048)                                              | Aturan dan replay T3 selesai (ADR 0050). **Sisa:** `make ruas-sungai` lalu commit hasilnya                                                    |
| 3d-2 alert-engine         | Consumer `hazard.*`, riwayat, susulan, batas basi, `make alert`, `make latihan` (ADR 0049)                                     | Ditulis, diuji ujung ke ujung. Belum di `make publik`: belum ada akun, dan `alert.outbox` belum ada penerbitnya                               |
| 3b-1, 3b-2 login          | Keycloak, sesi web                                                                                                             | Belum. Butuh proyek Google Cloud dan OAuth client milik pemilik                                                                               |
| 3c, 3e sampai 3i          | Lokasi tersimpan, push, latihan, Telegram, Saya aman, penutup                                                                  | Belum                                                                                                                                         |

Persiapan login di web: terusan `/api/siaga` kini hanya membuka `hazards`, `regions`, dan `sources`, dan CSP menolak `<base>`, plugin, serta formulir ke situs lain. CSP untuk skrip (nonce) dikerjakan bersama halaman akun di 3b-2, karena halaman statis sekarang memakai skrip sebaris.

Sebelum 3b-2 membuka pendaftaran: cadangan harus sudah terenkripsi (`make publik-check` menampilkan sidik kunci) dan cadangan lama sudah dibuang.

Catatan workspace asisten: `proxy.golang.org` ditolak dan `modcache-pecahan/` tertinggal dari `go.mod` (x/net v0.62.0, sedangkan repo v0.64.0). Uji Go di sana memakai go.work sementara dengan versi lama; `go mod tidy` untuk modul baru dijalankan skrip pasang di WSL. `TestRuleMatchBoundaries` di geo-processor gagal di arm64 (pembulatan FMA, jarak 3e-16) dan lulus di amd64.

### Keadaan akhir Fase 2

Fase 0 sampai 1e-3c-3 ter-commit dan terverifikasi, termasuk fix dokumen CAP basi (ADR 0028), lalu gerbang 1f: **1f-1** demo Fase 1 (12 jam Compose lite, lulus) dan **1f-2** profil full k3d dari kondisi bersih (semua pod Ready, pipa data jalan di cluster, pemakaian RAM terukur). Rencana Fase 2 ada di dokumen proyek "SIAGA — Rencana Fase 2" (irisan 2a–2h, ADR 0029 untuk core-api publik read-only). Replay penuh arsip CAP menemukan dokumen basi (file CAP belum ditimpa saat entri RSS baru muncul) yang membuat Poller menerbitkan ulang pesan lama dan melewatkan pesan baru; dua peringatan Jawa Barat (27 Sep, 20 Okt) hilang karenanya. Fase 1e dipecah: **1e-1** arsip Garage + replay, **1e-2a** OpenTelemetry + dashboard, **1e-2b** deploy (**1e-2b-1** image + CI + manifest, **1e-2b-2** Garage dan Collector di cluster, SOPS, default deny, **1e-2b-3** retensi dan backup arsip), **1e-3** backfill + kalibrasi. 1e-3 dipecah lagi: **1e-3a** pengisian ulang OpenAQ, replay prakiraan BMKG + OpenAQ, peta pemeriksaan titik sungai, **1e-3b** reanalisis GloFAS → ambang banjir → `hazard.flood.*` (**1e-3b-1** pemilihan sel dari reanalisis; **1e-3b-2a** alat ambang banjir dan ambang indeks hujan 7 sub-DAS; **1e-3b-2b** konektor hujan sub-DAS, ambang di geo-processor, `hazard.flood.*`), **1e-3c** dipecah (ADR 0023): **1e-3c-1a** arsip FIRMS dan laporan kalibrasi titik api, **1e-3c-1b** saringan dan aturan terpilih, `hazard.fire.*`, **1e-3c-2** set berlabel T4 dan radius dirasakan (ADR 0024: **1e-3c-2a** alat dan set berlabel T4 dari ISC Bulletin; **1e-3c-2c** keputusan ambang, ADR 0025; **1e-3c-2b** radius dirasakan, ADR 0026), **1e-3c-3** replay CAP.

Irisan 2a dipecah: **2a-1** kontrak dan core-api baca publik (selesai, `0d4d20e`), **2a-2** status sumber data yang tahan restart (`/v1/sources`; temuan 1f-1; selesai, terverifikasi 16 Des), **2a-3** core-api di cluster (image, manifest, Tilt, NetworkPolicy, OpenTelemetry, k6; di-push `79c18ad`, CI hijau, terverifikasi di cluster 20 Des).

Irisan 2b dipecah: **2b-1** fungsi tile, Martin di Compose, keputusan basemap (di-push `28503b0`, CI hijau, `make tiles-smoke` lulus di WSL), **2b-2** Martin di cluster (manifest, NetworkPolicy, Ingress `tiles.siaga.localhost`, metrik ke Collector dan dashboard, uji beban k6; di-push `ce12203`, CI hijau, terverifikasi di cluster 21 Des), ditambah `ingest -streams` untuk cluster tanpa ingest.

Irisan 2c dipecah: **2c-1** layanan, protokol, dan test (di-push `9ed4fac`, CI hijau, jalan di WSL 1 Jan), **2c-2** gateway di cluster (manifest, NetworkPolicy, Ingress `rt.siaga.localhost`, Tilt, baris dashboard, uji beban k6 5.000 koneksi; di-push `1d78e9a`, terverifikasi di cluster 1 Jan).

### Fase 2h: deploy

Keputusan pemilik: backend di laptop lewat Cloudflare Tunnel, belum ada domain. Irisan 2h dipecah:

- **2h-1** tayang dari laptop tanpa domain: Worker pintu, profil `publik` di Compose, web di Vercel (ADR 0044, `docs/deploy-backend.md`, `docs/deploy-web.md`). **Selesai 2 Jan 2027** (`9b5a452`, CI hijau): web https://siaga-jabar.vercel.app, backend https://siaga-api.ramirezz.workers.dev. `make publik-check` lulus semua, termasuk WebSocket lewat Workers VPC.
- **2h-2** cadangan PostgreSQL ke Backblaze B2 dan uji pulih (ADR 0045, `docs/setup/cadangan-postgres.md`). **Selesai 2 Jan 2027** (`e0f30e2`, CI hijau): cadangan penuh pertama 62 detik, 40 MiB untuk database 243 MB; `make db-pulih-uji` mencocokkan 25 tabel (2.480.435 baris prakiraan cuaca), siap dipakai dalam 100 detik.
- **2h-3** jalur VM dengan k3s (Traefik, cloudflared di cluster, operator SOPS dan CNPG). Menunggu VM tetap.

| Bagian 2h-2 | Isi                                                                                                              |
| ----------- | ---------------------------------------------------------------------------------------------------------------- |
| Image       | pgBackRest dan `deploy/images/postgres/siaga-pgbackrest` (arsip WAL, jadwal, pemulihan, ringkasan)               |
| Compose     | `archive_mode=on` di `postgres`; container `cadangan` ikut `make up`; `compose.ci.yaml` untuk CI                 |
| Laptop      | `scripts/db-cadangan.sh`: `make db-cadangan`, `db-cadangan-info`, `db-pulih-uji`, `db-pulih`, `db-cadangan-baru` |
| CI          | Job `database` memulihkan database hasil impor Jawa Barat dari cadangannya                                       |

B2 menerima hapus menurut nama dari key tanpa `deleteFiles`, dan PostgreSQL 17 dengan TimescaleDB pulih utuh.

Catatan workspace asisten: Docker daemon kini bisa dinyalakan (`dockerd`), tetapi Docker Hub ditolak. Image pengganti dibuat dengan `debootstrap` + paket apt Ubuntu, dan S3 berversi dengan `moto` di belakang `cheroot` ber-TLS.

### Fase 2e-4, 2f, 2g: dua bahasa, putar ulang, dan kriteria rilis R1

Keputusan di ADR 0043. Dikerjakan setelah memeriksa web dengan data asli di laptop pemilik.

| Bagian       | Isi                                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------------------- |
| Bahasa       | `apps/web/src/bahasa`; teks baru ditambahkan di `id.ts` dan `en.ts`, tidak ditulis langsung di komponen |
| Sebutan      | `lib/sebut.ts`: judul, keterangan, angka banjir, pengelompokan per sungai                               |
| Halaman      | `src/halaman` (kerangka kedua bahasa), `app/(id)` dan `app/en` hanya pintu masuk; halaman Tentang baru  |
| Kelurahan    | `public/relief/kelurahan.webp`; bangun ulang: `python3 scripts/bangun-relief.py kelurahan`              |
| Kendali peta | Seret meluncur saat dilepas, cubit mendekat ke jari, klik ganda tidak lagi menjatuhkan pin              |
| Test         | `pnpm --filter @siaga/web run e2e` setelah `build`; hentikan `make core` dan `make realtime` dulu       |
| Pemeriksaan  | `make web-check`: core-api, siaran, dan izin asal halaman                                               |
| Persiapan 2h | `docs/deploy-web.md`, `apps/web/vercel.json`                                                            |

Pendengar peta (`pasangKendali`) tidak boleh dipasang ulang saat data berubah: itu memutus seretan yang sedang berjalan. Callback yang bergantung data lewat ref.

2f dan 2g berbeda dari rencana awal: three.js dan MapLibre menggantikan deck.gl (ADR 0039, 0040), dan beranda statis dengan data yang diambil peramban, bukan ISR, supaya peringatan basi tidak pernah tampil sebagai yang terbaru. ISPU dan jumlah shelter di US-03 menunggu fase 4 dan 5.

Belum ada: penanda "data belum tersedia" di garis waktu (US-04, bukan syarat R1), pengujian di HP sungguhan, dan skor performa Lighthouse di mesin ber-GPU.

### Fase 2e-3: peta tanpa WebGL dan anggaran JS

- Tanpa WebGL, peta SVG kini menampilkan penanda, area cuaca, ruas sungai, dan radius gempa terpilih (`panggung/peta-datar.tsx`); letaknya dihitung CSS dari `--datar-satuan`.
- Fitur motion dimuat belakangan (`LazyMotion`, `panggung/fitur-gerak.ts`). Pakai `m.div` dari `motion/react-m`, bukan `motion.div`; mode `strict` melempar galat bila keliru.
- JS awal beranda turun dari 213 ke 191 KB gzip, dijaga di CI oleh `apps/web/scripts/anggaran-js.mjs`.
- axe-core (WCAG 2.2 AA) di beranda, peta, dan rincian, lebar dan sempit: satu temuan tersisa, penanda yang bertumpuk di layar sempit. Kejadiannya tetap bisa dipilih dari daftar.
- Web juga sudah diuji terhadap core-api asli yang pembaca databasenya diganti data uji: semua respons terbaca benar.

### Fase 2e-2: web tersambung data

Keputusan lengkap di ADR 0042. Urutan menjalankan: `make up`, `make geo`, `make core`, `make realtime`, `make web`. Tanpa `make core`, web menampilkan data contoh dan mengatakannya.

| Bagian    | Isi                                                                                          |
| --------- | -------------------------------------------------------------------------------------------- |
| Penyedia  | `apps/web/src/data/penyedia.tsx`: keadaan, pengambilan berkala, rincian bertahap             |
| Siaran    | `data/siaran.ts`: WebSocket, cadangan SSE, sambung ulang dari `eventId` terakhir             |
| Terdampak | `data/terdampak.ts`: daftar kelurahan dari core-api                                          |
| Halaman   | `/kejadian/{id}` dirender server; `make core` dan `make realtime` kini mengizinkan port 3100 |

Terverifikasi di workspace asisten dengan **server tiruan** sesuai kontrak (feed, rincian, siaran kejadian baru, core-api mati, layar 390 piksel). **Belum diuji dengan database dan gateway sungguhan.**

### Fase 2e-1b: bangunan, pohon, dan kelancaran

Keputusan dan angka terukur di ADR 0041. `apps/web/src/kota/ubin.ts` (bentuk, fungsi murni), `pekerja.ts` (pekerja web), `bangunan.ts` (lapisan WebGL2). Tampilan dan laju bingkai diperiksa dengan data nyata di Chrome pemilik, lewat peta terpisah; aplikasi utuhnya baru diuji dengan ubin sintetis.

### Fase 2e-1: peta nyata

Keputusan lengkap di ADR 0040. `make web`, buka http://localhost:3100/peta, lalu cari kelurahan atau perbesar sampai jalan dan bangunan muncul. Tampilan > Permukaan memilih Satelit atau Lukisan.

| Bagian      | Isi                                                                                                        |
| ----------- | ---------------------------------------------------------------------------------------------------------- |
| Citra       | `apps/web/src/relief/citra.ts`: ubin Sentinel-2 EOX disalin ke tekstur relief, paling banyak 4 per bingkai |
| Peta kota   | `apps/web/src/kota`: `gaya.ts` (gaya MapLibre, fungsi murni) dan `kota.ts` (mengikuti kamera `Adegan`)     |
| Pertukaran  | `relief/kamera.ts`: `lebihUntuk`, `bobotKota`, `keKameraKota`; dijalankan `Adegan.majukanKota`             |
| Atribusi    | `panggung/atribusi.tsx`; wajib terlihat karena lisensi EOX dan OpenStreetMap                               |
| Sumber mati | EOX mati: peta tetap lukisan. OpenFreeMap mati: kamera berhenti di batas relief dan ada pemberitahuan      |

Terverifikasi di workspace asisten (WebGL perangkat lunak, ubin sintetis): relief dan peta kota berimpit saat bertukar, ganti tema/permukaan/lapisan di skala kota, sumber mati, layar 390 piksel. Gaya petanya dicoba dengan data nyata di peramban pemilik: bangunan lengkap di pusat Bandung dan Garut kota, Citarum terwarnai lewat namanya. **Belum diukur: kelancaran aplikasinya di laptop dan HP sungguhan.**

Perbaikan ikutan: mencari kelurahan di `/peta` dulu ditimpa penerbangan "lokasi dari beranda" setengah detik kemudian, dan roda tetikus di atas penanda tidak memperbesar peta.

### Fase 2d: desain UI

Keputusan lengkap di ADR 0039. Jalankan dengan `make web`, lalu buka http://localhost:3100.

| Bagian   | Isi                                                                                                                                                    |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Token    | `packages/ui/src/token.ts` (warna siang/malam, lapisan peta, tingkat, huruf, gerak) → `token.css`; tanda tingkat, ikon bahaya, `KartuPeringatan`       |
| Relief   | `apps/web/src/relief`: adegan three.js, shader, kamera, kendali sentuh/tetikus/papan ketik; aset dari `scripts/bangun-relief.py`                       |
| Halaman  | `/` (landing dengan cerita gempa, sungai, hujan), `/peta` (peta komando, garis waktu 72 jam, cek kelurahan), `/kejadian/[kunci]`, `/kit` (acuan token) |
| Data     | `apps/web/src/contoh`: gempa asli BMKG/USGS, sisanya contoh bertanda; bentuknya `HazardDetail`                                                         |
| Cadangan | Tanpa WebGL2: peta SVG dan daftar; `prefers-reduced-motion`: tanpa animasi                                                                             |

Terverifikasi di workspace asisten: lint, tipe, 27 unit test baru, `next build`, axe-core (WCAG 2.2 AA) di lima halaman pada 1440 dan 390 piksel, dan tangkapan layar. Satu temuan axe dibiarkan: penanda yang bertumpuk di peta layar sempit bisa tertutup sebagian; kejadian yang sama selalu ada di daftar. Workspace hanya punya WebGL perangkat lunak, jadi **laju bingkai di GPU sungguhan belum diukur**.

Untuk 2e:

- next-intl id/en; teks antarmuka masih tertulis di komponen.
- Peta SVG tanpa WebGL belum menampilkan penanda kejadian.

### Fase 2c-2: realtime-gateway di cluster

Keputusan lengkap di ADR 0038.

| Bagian    | Isi                                                                                                                                                                                                                    | Terverifikasi di workspace asisten                                                               |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Manifest  | `deploy/k8s/apps/realtime-gateway` (Deployment RollingUpdate, 6.000 koneksi per pod, 512 MiB), Ingress lokal `rt.siaga.localhost` (hanya `/v1/ws` dan `/v1/events`), NATS menerima gateway, overlay prod tanpa Ingress | `kustomize build` local + prod (prod tanpa `LoadRestrictionsNone`), kubeconform 1.33             |
| Tilt      | Image `siaga-realtime-gateway`, port-forward 18085, menunggu geo-processor (pemilik stream `HAZARD`)                                                                                                                   | Belum (tanpa Docker di workspace)                                                                |
| Dashboard | Baris "Siaran realtime (realtime-gateway)": koneksi dan sel, latensi siaran, event dikirim, gangguan klien                                                                                                             | Gateway → Collector 0.161.0 → OTLP Prometheus 3.5: semua query berisi data                       |
| Beban     | `tests/load/realtime.js`, `scripts/realtime-load.sh`, `make realtime-load`                                                                                                                                             | 5.000 koneksi lewat Traefik 3.6.7: 0 galat, 30 kejadian sampai ke semua klien, siaran p95 229 ms |

Penerbit kejadian uji dan k6 dijalankan dengan binary resmi (`nats` 0.3.1, k6 2.4.0); `docker` dan `kubectl` di skrip ditiru, jadi jalur lewat nats-box dan jaringan k3d baru teruji di WSL.

### Langkah di WSL (2c-2)

```bash
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/terapkan-fase-2c-2.sh"   # cek hash, pasang, make check, commit
git push
k3d cluster start siaga && make tilt                                    # tunggu realtime-gateway hijau
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/cek-2c-2.sh"             # jalan masuk, rollout, NetworkPolicy, k6 5.000 koneksi, RAM
```

Impor ulang dashboard (Overwrite) setelahnya. Paket GHCR `siaga-realtime-gateway` perlu publik sebelum 2h.

### Verifikasi 2c-2 di cluster (1 Jan 2027, `2848129`, `cek-2c-2.sh`)

CI hijau. Jalan masuk, asal halaman, rollout (koneksi lama ditutup, posisi berlaku di pod baru), dan NetworkPolicy lulus semua. k6 5.000 koneksi: 0 galat, 0 reset, 30 kejadian sampai ke semua klien, 1.000 klien menyambung ulang tanpa kehilangan, siap p95 85 ms. Memori saat 5.000 koneksi: gateway 336 MiB, Traefik 836 MiB, semua pod 1.773 MiB, node k3d 2.770 MiB.

Satu ambang gagal, siaran p95 1,24 dtk, karena salah ukur: nats CLI 0.5 mengisi `{{.UnixNano}}` sebelum jeda `--sleep`, jadi kejadian uji sudah berumur 1 detik saat terbit (CLI 0.3.1 yang dipakai di workspace asisten tidak). `scripts/realtime-load.sh` kini menjalankan satu proses per kejadian; latensinya diukur ulang dengan `make realtime-load` (`1d78e9a`): semua ambang lulus, 5.000 koneksi 0 galat, siaran p95 **208 ms** (median 90, maksimum 378), siap p95 672 ms.

Push image dari Tilt gagal dengan `error getting credentials` bila Docker Desktop menulis ulang `credsStore` di `~/.docker/config.json`; buang baris itu lalu picu ulang resource-nya.

### Verifikasi 2c-1 (1 Jan 2027, `9ed4fac`)

CI hijau semua, termasuk build image. `make realtime` terhadap data asli: `/v1/events` mengirim `ready` lalu heartbeat tiap 25 detik, `/status` siap dengan 103 kejadian dalam riwayat 72 jam (posisi 3497). Perbaikan BMKG (ADR 0036) dan deadlock (ADR 0035) ikut di-push; log ingest dan geo-processor sesudahnya belum diperiksa.

### Fase 2c-1: realtime-gateway

Keputusan lengkap di ADR 0037, protokol klien di `docs/realtime.md`.

| Bagian  | Isi                                                                                                                                        |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Kontrak | `siaga.realtime.v1` (`ClientMessage`, `ServerMessage`), dikirim sebagai JSON Protobuf                                                      |
| Domain  | `h3cell` (indeks dan pusat sel, Go murni), `area` (jejak kejadian), `position` (`event_id`)                                                |
| Hub     | Langganan per sel, riwayat 72 jam di memori, kirim ulang, klien lambat diputus                                                             |
| Adapter | `hazardfeed` (ordered consumer stream `HAZARD`), `httpapi` (`/v1/ws`, `/v1/events`, `/healthz`, `/readyz`, `/status`), `wire`, `telemetry` |
| Alat    | `make realtime` (port 8085), target image `realtime-gateway`, matrix CI `images`, fuzz `FuzzParse` dan `FuzzNearMonotone`                  |

Terverifikasi di workspace asisten (Go 1.27.5, `-race`, nats-server di dalam proses test): pusat 860 sel acak cocok dengan library H3 4.5 sampai 1e-7 derajat; klien yang putus-sambung acak menerima urutan event yang sama dengan klien yang tidak pernah putus (50 putaran); gateway dimatikan dan dinyalakan lagi di tengah jalan tanpa event hilang; stream yang dihapus lalu dibuat ulang terdeteksi; 5.000 koneksi WebSocket nyata, 50.000 pesan, 0 hilang, p95 69 ms. Coverage domain 100%, hub 98,8%. golangci-lint 2.14.0 bersih (CI memakai 2.15.0).

### Perbaikan sebelum 2c (1 Jan 2027)

Setelah ±11 hari mati, dua masalah terlihat saat layanan dinyalakan lagi.

**Prakiraan BMKG ditolak semua (ADR 0036).** BMKG memindahkan API ke `https://www.bmkg.go.id/publik/cuaca/<kode>` dan membuang curah hujan (`tp`). Alamat bawaan diganti, `precipitation_mm` menjadi opsional di kontrak dan kosong di `ts.weather_forecast`. Penilaian banjir tidak terpengaruh (memakai Open-Meteo). Payload asli 1 Jan menjadi data uji.

**Deadlock 40P01 (ADR 0035).** Dugaan sebelumnya terbukti: transaksi deret memegang `ROW EXCLUSIVE` di `ts.site`, lalu pembukaan chunk TimescaleDB meminta `SHARE ROW EXCLUSIVE` di tabel yang sama. Titik kini di-commit sebelum transaksi deret. Direproduksi dengan TimescaleDB 2.29.3 asli: 204 dari 320 simpan gagal sebelum perbaikan, 0 dari 320 sesudahnya.

Terverifikasi di workspace asisten (Go 1.27.5, PostgreSQL 16 + TimescaleDB 2.29.3 + PostGIS 3.4): semua test unit, golangci-lint 2.14.0, `make test-integration` untuk geo-processor (`-race`, termasuk ujung-ke-ujung lewat NATS) dan core-api (18/18). Yang tidak diuji di sana: PostgreSQL 17, ekstensi h3 dan pgvector, arsip Garage.

Yang dicek di WSL: setelah `make ingest` dan `make geo` dijalankan ulang, log ingest tidak lagi memuat "tanpa nilai tp", dan log geo-processor tidak memuat `40P01`.

### Fase 2b-2: Martin di cluster

Keputusan lengkap di ADR 0034.

| Bagian    | Isi                                                                                                                                                                                                                                                                                            | Terverifikasi di workspace asisten                                                                                                                                                           |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manifest  | `deploy/k8s/apps/martin` (Deployment RollingUpdate, Service, NetworkPolicy, ConfigMap dari `martin.yaml` yang dipindah ke folder ini), Ingress lokal `tiles.siaga.localhost` (hanya `/catalog` dan prefix per sumber), `siaga-db` dan Collector mengizinkan Martin, overlay prod tanpa Ingress | `kustomize build` local + prod (prod juga tanpa `LoadRestrictionsNone`), kubeconform 1.33, Trivy config prod 0 temuan                                                                        |
| TLS       | `sslmode=verify-full&application_name=martin` + `--ca-root-file` CA CloudNativePG                                                                                                                                                                                                              | Binary resmi Martin 2.1.0 dengan argumen yang sama terhadap PostgreSQL 16 bersertifikat `siaga-db-rw`: `TLSv1.3`; tanpa CA handshake gagal; `tiles-smoke.sh` lulus dengan fungsi tile tiruan |
| Metrik    | Scrape `martin:3000/_/metrics` di Collector, probe dan scrape dibuang                                                                                                                                                                                                                          | Martin → Collector 0.161.0 → OTLP Prometheus 3.17: keempat panel baru dan "Target scrape" berisi data `job="siaga/martin"`                                                                   |
| Dashboard | Baris "Vector tile (Martin)": p95 per pola rute (garis 200 ms), status, hit cache dan permintaan per zoom                                                                                                                                                                                      | Impor ulang (Overwrite) di Grafana Cloud                                                                                                                                                     |
| Beban     | `tests/load/tiles.js`, `make tiles-load` (100 tile/dtk, p95 < 200 ms per sumber)                                                                                                                                                                                                               | k6 2.4 ke Martin lokal: lulus (angka tidak berarti, data tiruan)                                                                                                                             |
| Stream    | `ingest -streams` + resource Tilt `nats-streams` sebelum geo-processor                                                                                                                                                                                                                         | Belum: tidak ada modul Go baru di workspace (proxy Go tertutup); diuji `make check` di skrip terapkan dan `cek-2b-2.sh`                                                                      |

### Langkah di WSL (2b-2)

```bash
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/terapkan-fase-2b-2.sh"   # cek hash, pasang, make check, commit
git push                                                                # CI: database (Martin, path config baru), manifests
# Tilt yang masih jalan memuat ulang Tiltfile sendiri; kalau macet: Ctrl+C lalu make tilt
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/cek-2b-2.sh"             # stream, smoke, Traefik, TLS, NetworkPolicy, k6, RAM
```

### Verifikasi 2b-2 di cluster (21 Des, `cek-2b-2.sh` di `ce12203`)

0 GAGAL di run ketiga. Stream `RAW` dan `STATUS` dibuat `nats-streams`, geo-processor Ready tanpa ingest. Tile lewat Traefik 200; `/health`, `/_/metrics`, dan `/` 404. Koneksi Martin `TLSv1.3`. NetworkPolicy menutup 1.1.1.1:443 dan `nats:4222`, membuka `siaga-db-rw:5432`. k6 100 tile/dtk selama 1 menit: 6.002 permintaan, 0 galat, p95 per sumber 5,8–10 ms. Memori Martin 14 MiB, semua pod 844 MiB, node k3d ±2,0 GiB. Metrik Martin terlihat di Grafana Cloud (`up{job="siaga/martin"}` = 1, 1 Jan).

Run pertama gagal karena node k3d tidak bisa menarik image Martin (`make k3d-pull` menyelesaikannya); run kedua macet di skrip ceknya sendiri, bukan di cluster.

### Verifikasi 2a-3 di cluster (20 Des, `cek-2a-3.sh` di `cb9300d`)

0 GAGAL. Tiga API lewat Traefik 200, `/readyz` tidak keluar (404), koneksi core-api `TLSv1.3`, NetworkPolicy menutup 1.1.1.1:443 dan `nats:4222`, telemetri trace/metrics/logs aktif. k6 50/dtk selama 1 menit: 3.002 permintaan, 0 galat, p95 per endpoint 6,4–82 ms (terdampak paling lambat, feed semua 27 ms). Pemakaian: semua pod 763 MiB (PostgreSQL 226, Collector 116, Traefik 99, core-api 78, CNPG 70, NATS 50, CoreDNS 45, geo-processor 23), node k3d 1,9 GiB, CPU node 0,76 core saat k6. Run pertama (21.48) dijalankan saat Tilt masih membangun image; run 23.52 dijalankan setelah fix Tilt `cb9300d`.

Dua temuan dari sesi itu sudah ditangani: siaga-db tertahan menunggu ImageCatalog di sesi Tilt baru (`cb9300d`), dan geo-processor cluster tidak Ready tanpa stream `STATUS` milik ingest (stream dibuat tangan lewat nats-box, lalu diselesaikan di 2b-2 dengan `ingest -streams`). Mailpit `ImagePullBackOff` sejak 4 hari (tidak dipakai; `make k3d-pull` bila perlu).

### Fase 2b-1: sumber tile Martin

Keputusan lengkap di ADR 0033. Lima sumber function source dari migrasi geo-processor 00010, dipanggil Martin 2.1.0 dengan role `siaga_tiles` (satu-satunya role yang punya `EXECUTE`):

| Sumber      | Fungsi               | Lapisan MVT                 | Zoom | Isi                                                                                                         |
| ----------- | -------------------- | --------------------------- | ---- | ----------------------------------------------------------------------------------------------------------- |
| `wilayah`   | `ref.tile_region`    | `wilayah`, `wilayah_label`  | 0–14 | Provinsi (< z5), kabupaten/kota (z5–8), kecamatan (z9–10), kelurahan/desa (≥ z11); label dari `label_point` |
| `kejadian`  | `hazard.tile_event`  | `kejadian`, `kejadian_area` | 0–14 | Kejadian yang tampil pada `at` (bukan gabungan, tarikan, atau latihan); area = radius dirasakan/poligon CAP |
| `terdampak` | `hazard.tile_impact` | `terdampak`                 | 9–14 | Satu fitur per kelurahan/desa: tingkat tertinggi, jumlah kejadian, kejadian penentu                         |
| `sungai`    | `hazard.tile_river`  | `sungai`                    | 6–14 | Titik pantau sungai dan sub-DAS dengan tingkat kejadian banjir pada `at` (0 bila tidak ada)                 |
| `titik_api` | `ts.tile_hotspot`    | `titik_api`                 | 5–14 | Titik panas 24 jam sebelum `at`, ditandai bila anggota kejadian titik api                                   |

Parameter `?at=` (RFC 3339, zona eksplisit) menggeser semua lapisan dinamis ke waktu lain untuk time slider; tidak valid = tile kosong (204). Tile di-cache Martin 30 detik; `Cache-Control` 1 hari untuk wilayah, 30 detik untuk yang lain. Basemap web memakai OpenFreeMap (gaya Dark untuk peta komando), bukan PMTiles self-host, supaya peta tetap terbuka saat backend di laptop mati.

Terverifikasi di workspace asisten (PostgreSQL 16 + PostGIS 3.4, tanpa TimescaleDB, Go 1.27.3 dengan modcache titipan): migrasi 00010 sebagai `siaga_geo`; 6 test integrasi baru (`TestTile*`, data uji provinsi 99 tahun 2001) dan seluruh paket `internal/adapters/postgres` lulus; query penemuan fungsi Martin 2.1.0 (`query_available_function.sql` dari crate resminya) sebagai `siaga_tiles` menemukan tepat lima fungsi; tile didekode dengan `mapbox-vector-tile`; fungsi wilayah pada 5.367 poligon sintetis (±600 titik per poligon) di bawah 12 ms per tile untuk z5–z14. **Belum teruji di workspace:** Martin sendiri (binary 2.1.0 butuh Rust 1.98 untuk dibangun dari sumber, image tidak terjangkau). Martin asli diuji oleh job CI `database` (skrip `tiles-smoke.sh` terhadap wilayah Jawa Barat asli) dan `make tiles-smoke` di WSL.

### Langkah di WSL (2b-1)

```bash
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/terapkan-fase-2b-1.sh"   # cek hash, pasang, make check, commit
git push                                                                # CI: job database menjalankan Martin asli
make migrate                                                            # 00010: fungsi tile (ingest/geo boleh tetap jalan)
make tiles                                                              # Martin di http://127.0.0.1:8084 (tarik image sekali)
TILES_REQUIRE_REGIONS=1 make tiles-smoke                                # katalog, TileJSON, tile per sumber, at, Cache-Control
# hentikan make geo dulu (relay-nya menguras hazard.outbox), lalu
make test-integration                                                   # termasuk TestTile* sebagai siaga_tiles
```

Bila Martin keluar dengan `Illegal instruction`, CPU tidak mendukung x86-64-v3: ganti tag image di `deploy/compose/compose.lite.yaml` dengan `2.1.0-legacycpu`.

### Fase 2a-3: core-api di cluster

Keputusan lengkap di ADR 0032.

| Bagian    | Isi                                                                                                                                                                                                         | Terverifikasi di workspace asisten                                                                                                                                                                                          |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Image     | `deploy/images/node/Dockerfile` (pnpm deploy, distroless Node 22, nonroot), `.dockerignore` mengizinkan `packages/` tanpa `node_modules`/`dist`, `make images`, `image-smoke.sh --core`, matrix CI `images` | Langkah build dijalankan satu per satu tanpa Docker (63 MB, tanpa addon native), hasilnya dipakai untuk semua uji di bawah; hadolint dan actionlint bersih. Build image sendiri baru teruji di CI/Tilt                      |
| Telemetri | `src/telemetry`: rencana sinyal sama dengan `otelx`, hook Fastify, pembungkus `Db`, logger OTLP, metrik proses                                                                                              | 11 test (span query menjadi anak span permintaan, `traceparent` luar diabaikan, log 500 membawa trace); ekspor protobuf ke penerima tiruan; semua query panel baru dijalankan terhadap Prometheus 3.17 dengan penerima OTLP |
| Manifest  | `deploy/k8s/apps/core-api`, Ingress lokal `api.siaga.localhost`, `siaga-db` menerima core-api, overlay prod tanpa Ingress                                                                                   | `kustomize build` + kubeconform 1.33 untuk local dan prod                                                                                                                                                                   |
| TLS       | `sslmode=verify-full` dengan CA CloudNativePG                                                                                                                                                               | 18 test integrasi lewat TLS dengan CA sendiri dan nama host `siaga-db-rw`                                                                                                                                                   |
| Beban     | `tests/load/core-api.js`, `make core-load`                                                                                                                                                                  | k6 2.4: p95 4,8–53 ms per endpoint (50/dtk), RSS ±155 MiB                                                                                                                                                                   |
| Dashboard | Baris "API publik (core-api)": p95 per rute dengan garis 200 ms, status, query, pool, memori                                                                                                                | Impor ulang (Overwrite) di Grafana Cloud                                                                                                                                                                                    |

Ikut diperbaiki: galat DNS `EAI_AGAIN` ke database kini menjadi 503, bukan 500.

### Langkah di WSL (2a-3)

```bash
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/terapkan-fase-2a-3.sh"   # cek hash, pasang, make check, commit
git push
k3d cluster list                                                        # ada tetapi mati: k3d cluster start siaga; belum ada: make k3d-up
make tilt                                                               # terminal sendiri; ingest di cluster jangan dinyalakan
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/cek-2a-3.sh"             # menunggu siap, cek API/TLS/NetworkPolicy, k6, RAM
```

### Fix: ingest diblokir BMKG (HTTP 429, ADR 0031)

Temuan 16 Des 2026 saat semua layanan dinyalakan lagi setelah mati sejak 25 Nov. BMKG memblokir IP ±5 menit berulang kali selama sapuan prakiraan, dan gempa serta CAP ikut terblokir. Keputusan dan bukti lengkap di ADR 0031.

- Anggaran BMKG 55 → 45/menit (sapuan 50 → 40/menit), bisa diatur lewat `INGEST_BMKG_PER_MINUTE`.
- `Retry-After` ditambah 10% dan tidak lagi dipotong jitter; jeda sapuan kembali ke awal setelah ada kode yang berhasil.
- **Verifikasi 2a-2 yang sudah lulus (16 Des):** 13 konektor tampil di `/v1/sources` dan `last_change_at` terisi data baru. Baris `bmkg-prakiraan` menyusul setelah sapuan penuh (lihat di bawah).
- **Deadlock 40P01 di geo-processor saat start** muncul lagi (7 pesan, semua berhasil di percobaan kedua, 0 DLQ), kali ini di hujan, cuaca, kualitas udara, dan OpenAQ. Dugaan dari membaca kode, belum dibuktikan: setiap transaksi menulis `ts.site` dulu, lalu pembuatan chunk hypertable baru butuh kunci lebih kuat di `ts.site` karena foreign key, jadi dua consumer saling menunggu. **Terbukti dan diperbaiki 1 Jan 2027 (ADR 0035).**

Terverifikasi di WSL (`c18a951`, 16 Des): sejak sapuan lanjut 16.57 WIB, 31 menit tanpa 429 baru dan 1.308 dari 5.957 kode terambil (±41/menit); versi lama paling lama ±2,5 menit sebelum diblokir. Sapuan penuh pertama selesai 19.26 WIB (2 jam 30 menit, 5.957 kode, 0 gagal, satu jeda di awal dari blokir lama); `/v1/sources` menampilkan 14 dari 14 konektor `ok`, jadi 2a-2 selesai diverifikasi. CI `ce495a1` hijau semua.

- **Hasil polling hilang saat jam dinding mundur.** Log 16.57.57 WIB: `waktu percobaan tidak valid`. WSL2 mengoreksi jam dinding mundur selama request berjalan, jadi waktu selesai lebih awal daripada waktu mulai dan laporannya ditolak. Runner kini menghitung waktu selesai dari lamanya (jam monotonik); `TestReportWhenClockStepsBack` gagal tanpa perbaikan ini.
- **Trivy `images` merah di `c18a951`.** Log job tidak bisa dibaca tanpa login; dari `vuln.go.dev` dan GitHub Advisory, yang terbit sejak CI hijau terakhir (24 Nov) adalah enam CVE stdlib Go yang diperbaiki 1.27.5 (CVE-2026-97044, -97047, -97048, -97049, -97050, -97053), dua di antaranya juga di `golang.org/x/net` (diperbaiki v0.64.0). Dinaikkan ke keduanya, ditambah `klauspost/compress` v1.20.2 (CVE-2026-116591, HIGH).

### Fase 2a-2: status sumber data yang tahan restart

Keputusan lengkap di ADR 0030. Status sumber yang tampil ke publik kini dihitung dari keadaan di database, bukan dari memori ingest: ingest menerbitkan hasil setiap percobaan ke stream `STATUS`, geo-processor melipatnya ke `ts.source_status`, core-api menghitung status terhadap jamnya sendiri.

| Bagian        | Isi                                                                                                                                                                                                                                                                                  | Terverifikasi di workspace asisten                                                                                                                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kontrak event | `siaga.status.v1.ConnectorPoll`, stream `STATUS` (`status.>`, 2 hari, 64 MiB, milik ingest), subjek `status.connector.<konektor>` (titik di nama konektor menjadi `_`), `subjects.status()` di TS, docs/events.md                                                                    | `buf lint`, generate Go + TS; test subjek `usgs-2.5-day` → `status.connector.usgs-2_5-day` (nama bertitik ini ditemukan test core-api; subjek dengan titik akan memecah token NATS)                                    |
| ingest        | `ports.PollReporter`; runner melaporkan setiap polling (kecuali yang terputus saat berhenti), sapuan melaporkan setiap sapuan selesai (berhasil bila tidak semua kode gagal); adapter `pollstatus` (batas waktu 5 dtk, galat hanya dicatat); subjek raw per konektor di `cmd/ingest` | Test runner, sweep, pollstatus (coverage 98,6/98,9/100%); `TestPlanSubjects` memeriksa subjek raw dan subjek status 13 konektor polling + sapuan                                                                       |
| geo-processor | `domain/sourcestatus` (Validate, Apply: pesan lama/ulangan diabaikan, kegagalan beruntun dan `failing_since`), `app/sources`, `statuspb`, `SourceStatusStore` (`FOR UPDATE` + upsert, pelanggaran constraint → DLQ), consumer `geo-processor-source-status`, migrasi 00009           | Coverage domain 97,7%, app 100%; `FuzzApplyInvariants` (masuk `make fuzz`); test integrasi store + constraint; `TestEndToEnd` kini juga mengirim hasil polling lewat JetStream (ulangan diabaikan, pesan rusak ke DLQ) |
| core-api      | Kontrak 0.3.0 `GET /v1/sources` (urut id, `state` ok/degraded/late, `late_after` = berhasil terakhir + 2 × interval + 10 menit, `hazard_kinds` per konektor), modul `sources` hexagonal, cache 15 dtk                                                                                | 111 test unit (domain sources 100% baris), 18 test integrasi (status 4 konektor uji terhadap jam 2001, termasuk nama bertitik), Ajv terhadap kontrak                                                                   |

Uji asap di workspace (nats-server 2.11.9, BMKG tiruan, binary ingest dan geo-processor, `node dist/main.js`): baris `bmkg-autogempa` muncul setelah polling pertama; sumber dimatikan → 2 kegagalan; ingest dimulai ulang → kegagalan ketiga membuat `/v1/sources` `degraded` dengan waktu berhasil lama, sementara `/status` ingest hanya tahu 1 kegagalan; sumber pulih → `ok`. Uji asap pertama juga menunjukkan "data baru" ikut maju setelah restart (ingest lupa hash payload), jadi definisinya diganti menjadi "ada pesan raw baru yang diterima broker" (ADR 0030 butir 4) dan field `changed` dibuang dari kontrak sebelum dirilis.

### Langkah di WSL (2a-2)

```bash
make archive-maintain                                                     # seperti biasa saat mulai sesi
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/terapkan-fase-2a-2.sh"    # cek hash, pasang, make check, 3 commit
git push
# hentikan make ingest, make geo, dan make core yang sedang jalan (Ctrl+C) sebelum langkah berikut
make migrate                                                              # 00009: ts.source_status
make test-integration                                                     # make geo tetap mati selama test
make ingest                                                               # terminal 1: versi baru membuat stream STATUS
make geo                                                                  # terminal 2: consumer geo-processor-source-status
make core                                                                 # terminal 3
curl -s http://127.0.0.1:8083/v1/sources | python3 -m json.tool | head -60
```

Yang dilaporkan: ringkasan `make test-integration` (core-api `Tests 18 passed`), keluaran `curl` setelah ingest jalan ±3 menit (semua konektor kecuali `bmkg-prakiraan` sudah ada; `bmkg-prakiraan` baru muncul setelah sapuan pertama selesai, ±2 jam), lalu `curl` lagi setelah `make ingest` dihentikan ±1 menit dan dijalankan ulang: baris tetap ada dan `last_success_at` tidak hilang. CI: `dart-client` (skema baru) dan `database` (migrasi up/down/up, test integrasi).

### Fase 2a-1: kontrak OpenAPI 0.2.0 dan core-api modul publik baca-saja

Keputusan lengkap di ADR 0029. core-api (NestJS 12 + Fastify 5, ESM) dimulai di Fase 2 dengan modul `health`, `regions`, `hazards`; role `siaga_core` hanya `SELECT` di `hazard`/`ref`/`ts` dan setiap sesi read-only.

| Bagian       | Isi                                                                                                                                                                                                                                                                                                                                                                     | Terverifikasi di workspace asisten                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kontrak      | `contracts/openapi/core-api.yaml` 0.2.0: `/readyz`, `GET /v1/hazards` (feed: `kind` berulang, `status`, `at`, `since`/`until`, `min_level`, `bbox`, `drill`, kursor keyset), `/v1/hazards/{id}` (detail per jenis, `include=area`), `/v1/hazards/{id}/regions` (estimasi terdampak + induk), wilayah dari Fase 0; Problem dengan `errors[]`; klien TS di-generate ulang | Redocly bersih; klien `@siaga/api-client` dengan tipe baru dan test serialisasi `kind` berulang                                                                                                                                                                                                                                                                                                                            |
| Domain + app | `hazards/domain` (saringan feed, bbox, kursor keyset, DTO per jenis: laporan sumber utama lebih dulu, teks CAP id/en, ambang banjir per jendela, tanggal UTC), `regions/domain`, use case dengan `Clock` disuntikkan                                                                                                                                                    | 96 test unit; coverage domain + app 98% (gerbang 85% di `vitest.config.ts`)                                                                                                                                                                                                                                                                                                                                                |
| HTTP         | Controller Nest, validasi query Zod (pesan bahasa Indonesia), filter Problem (400/404/503 + `Retry-After`/500 tanpa pesan internal), `Cache-Control`, CORS dari `CORS_ORIGINS`                                                                                                                                                                                          | Setiap respons divalidasi Ajv terhadap kontrak; setiap operasi GET di kontrak punya rute; `HazardDetail` (tanpa `allOf`, demi klien Dart) dijaga sama dengan `HazardSummary`                                                                                                                                                                                                                                               |
| Adapter      | SQL berparameter lewat `pg`, baris divalidasi Zod (`RowShapeError`), detail dalam satu transaksi `REPEATABLE READ READ ONLY`; pool `default_transaction_read_only`, `statement_timeout` 5 dtk, UTC                                                                                                                                                                      | 17 test integrasi lulus di PostgreSQL 16 + PostGIS 3.4 + h3 (migrasi 00001–00008 tanpa statement Timescale): feed aktif/all/at, merged tidak muncul, drill, bbox, keyset, detail empat jenis, terdampak urut jarak/cakupan, pencarian salah ketik dan metakarakter LIKE, tulis ditolak 25006 dan 42501. Test ini menemukan urutan daftar wilayah yang salah (panjang nama dipakai walau tanpa pencarian) sebelum di-commit |
| Repo         | `make core` (port 8083), `make test-integration` + job CI `database` menjalankan test integrasi core-api, `turbo lint` menunggu build paket, override `fast-uri@<3.1.9` (lewat fastify, GHSA-333x-w4r6-6crp), ADR 0029, README                                                                                                                                          | `turbo run lint typecheck test build`, `format:check`, `lint:openapi` hijau; klien Dart tidak bisa dicek di workspace (Docker dan Maven tidak terjangkau), jadi job CI `dart-client` yang memastikannya                                                                                                                                                                                                                    |

### Langkah di WSL (2a-1)

```bash
make archive-maintain                                                     # seperti biasa saat mulai sesi
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/terapkan-fase-2a-1.sh"    # cek hash, pasang, pnpm install, make check, commit
git push
make up                                                                   # bila belum jalan
make test-integration                                                     # hentikan make geo dulu; kini juga core-api
make core                                                                 # terminal lain; Ctrl+C untuk berhenti
curl -s "http://127.0.0.1:8083/v1/hazards?status=all&limit=3" | head -c 1500; echo
```

Yang dilaporkan: ringkasan `make test-integration` (baris core-api: `Tests  N passed`), keluaran `curl` di atas, dan bila sempat `curl -s http://127.0.0.1:8083/v1/hazards/<id gempa dari feed>/regions?limit=3`. CI: job `dart-client` hijau berarti kontrak baru tetap menghasilkan klien Dart yang terkompilasi.

### Verifikasi di WSL (2a-1, 2026-11-24)

- 2a-1 di-push `5fc24e1..4830591`, lalu dua perbaikan: `make core` menolak `LOG_LEVEL=info` dari `.env` (core-api kini menerima kosakata Go, `16edba4`), dan seed test integrasi core-api gagal di `cap_message_event_fk` karena sisa data uji 2001 dari test Go (baris yang merujuk kejadian uji kini dihapus lebih dulu, `0d4d20e`).
- `make test-integration` lulus semua (geo-processor, ingest, core-api 17/17). `make core` + `curl /v1/hazards` menyajikan data nyata (kejadian banjir Ciliwung Kota Bogor/Depok, Info). CI `0d4d20e` hijau semua, termasuk `dart-client` dan `database`.
- **Pelajaran: hentikan `make geo` sebelum `make test-integration`.** Relay outbox geo-processor yang sedang jalan menguras `hazard.outbox` di database yang sama, sehingga dua test outbox geo-processor gagal (dan test Go sendiri menghapus seluruh `hazard.outbox`).

### Gerbang 1f: demo Fase 1 dan profil full k3d

**1f-1** (23 Nov 22.00–10.00 WIB, `make ingest` + `make geo`, dashboard "SIAGA — Pipa data" di Grafana Cloud): semua sumber tepat waktu, kegagalan beruntun 0, DLQ 0, memori ingest ±26 MiB dan geo-processor ±24 MiB stabil 12 jam, dua sapuan prakiraan penuh (5.957 terbit, 0 gagal), trace gempa ujung-ke-ujung 22 span dari 2 layanan. Fix CAP basi terbukti di data live (dokumen `CJB20261122008` basi 07.01.35 WIB, pesan baru terbit di polling berikutnya). Rincian dan daftar polesan di Rencana Fase 2.

**1f-2** polesan dari 1f-1 (commit `bcdc7eb`, `52cdfd3`, `32d1dda`): URL panjang diringkas di galat (`ports.Brief`), log "record terbit setelah dicoba lagi: <kunci>", kunci record di badan log WARN, port-forward Tilt 1xxxx supaya profil full jalan bersama Compose lite, sapuan prakiraan di cluster lokal dibatasi 100 kode wilayah, `make k3d-usage` (pengganti `kubectl top`), tiga panel dashboard dirapikan. Perbaikan profil full yang ditemukan saat cluster pertama kali dibuat:

| Bagian         | Temuan                                                                                                                                                               | Perbaikan                                                                                                                                                         |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tilt           | `helm --wait` untuk CNPG dan NATS melewati batas bawaan Tilt 30 detik (tarik image pertama kali)                                                                     | `update_settings(k8s_upsert_timeout_secs=600)`; versi chart dikunci (CNPG 0.29.2 / operator 1.30.2, NATS 2.15.3)                                                  |
| Tarik image    | Node k3d gagal menarik image Docker Hub (DNS Docker Desktop putus-sambung); `k3d image import` gagal dengan containerd image store                                   | `make k3d-pull` (`scripts/k3d-pull.sh`): `docker pull` di host, `docker save --platform` satu platform, `ctr images import` di tiap node, hapus pod yang tertahan |
| PostgreSQL     | Webhook CNPG menolak tag `tilt-<hash>` di `spec.imageName` (versi mayor dibaca dari tag); tag `sha-<commit>` CI akan ditolak juga                                    | `ImageCatalog` `siaga-postgres` (major 17), Cluster memakai `imageCatalogRef`; Tilt menyuntik image ke katalog (resource `siaga-db-image`). Catatan di ADR 0002   |
| Migrasi        | Pod baru ditolak NetworkPolicy kube-router di detik pertama; dengan `restartPolicy: Never` setiap percobaan ulang pod baru yang kalah race yang sama                 | `restartPolicy: OnFailure` di Job `geo-processor-migrate` dan CronJob `archive-maintenance` (`backoffLimit` 3; ketiga langkahnya aman diulang)                    |
| NATS JetStream | Stream RAW 2 GiB + HAZARD 1 GiB + DLQ 256 MiB dipesan penuh saat dibuat, melebihi `max_file_store` 2Gi (= ukuran PVC): ingest crash "insufficient storage resources" | PVC 5Gi. Ukuran PVC StatefulSet tidak bisa diubah di tempat: pasang ulang NATS (docs/setup/windows-wsl2.md bagian 6)                                              |

### Verifikasi di WSL (1f-2, 2026-11-23)

- `cek-1f-2.sh awal` (titipan, Compose lite, `32d1dda`): pesan `…2026.11.23.00.32.008` ada di `hazard.cap_message` dengan `archive_key` `bmkg-cap/2026/11/23/000333Z-d01bb68c4693.xml.gz` (objek ada dan utuh), jadi dokumen yang diambil ulang ikut terarsip. `replay -compare raw.weather.bmkg` 23 Nov 06.00–08.00 WIB cocok 3/3; dokumen basi `…22.23.32.008` ditolak replay ("sudah keluar dari RSS"). Kedua pengecekan terbuka 1f-1 selesai.
- Cluster k3d (k3s v1.35.5, k3d 5.9.0, helm 3.22.0) dibuat dari kondisi bersih; setelah perbaikan di atas `cek-1f-2.sh cluster` 0 GAGAL: siaga-db Ready, migrasi selesai, NATS/Garage/Collector/Valkey/Mailpit/geo-processor/ingest siap, ingest mengarsip ke Garage cluster dan mengirim trace/metrics/logs lewat Collector. Isi DB cluster setelah ±5 menit ingest: `hazard.event` quake 30, flood 12, fire 1, weather 1; `hazard.cap_message` 1; `ref.region` 6.612.
- `cek-1f-2.sh ukur` (ingest cluster jalan 33 menit, 12.34 WIB):

| Ukuran                                                 | Memori    | CPU   |
| ------------------------------------------------------ | --------- | ----- |
| siaga-db (PostgreSQL + ekstensi)                       | 240 MiB   | 13m   |
| otel-collector                                         | 90 MiB    | 6m    |
| traefik (bawaan k3s)                                   | 65 MiB    | 0     |
| coredns                                                | 53 MiB    | 6m    |
| geo-processor                                          | 42 MiB    | 5m    |
| nats                                                   | 40 MiB    | 10m   |
| cnpg-operator                                          | 36 MiB    | 5m    |
| garage                                                 | 32 MiB    | 2m    |
| ingest                                                 | 21 MiB    | 5m    |
| lainnya (local-path, mailpit, valkey, svclb, nats-box) | 60 MiB    | 16m   |
| **semua pod**                                          | 678 MiB   | 69m   |
| **node k3d (pod + k3s)**                               | 2.039 MiB | ±300m |

Registry lokal k3d (158 MiB) hanya ada di laptop. Selisih node dengan semua pod (±1,3 GiB) adalah k3s server (API server, etcd/kine, kubelet, containerd) ditambah cache halaman yang dihitung kubelet; di VM, angka node inilah yang dipakai untuk perkiraan.

### Pilihan VM (dari angka 1f-2)

Fase 2 menambah Martin, realtime-gateway, dan core-api (perkiraan 0,3–0,5 GiB), jadi node sekitar 2,5 GiB ditambah OS: **VM 4 GB cukup untuk Fase 2**, 8 GB baru diperlukan saat Keycloak, ml-service, dan OSRM masuk (Fase 3–5). Arah tetap sama dengan Rencana Fase 2: coba lagi Oracle Always Free (A1, 12 GB, muat semua fase); bila gagal, laptop + Cloudflare Tunnel dengan web di Vercel (mode replay saat backend mati). Keputusan akhir paling lambat di awal 2h; tidak ada irisan sebelum 2h yang bergantung padanya.

### Langkah di WSL (penutup 1f-2)

```bash
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/terapkan-1f-2-akhir.sh"   # cek isi working tree, pin chart + dokumen, make check + k8s-check, 2 commit
git push
```

### Temuan yang perlu ditindaklanjuti (1f-2)

- **Deadlock sesaat di consumer hujan sub-DAS.** Sekali `SQLSTATE 40P01` di `geo-processor-rain-openmeteo` saat profil full jalan (pesan diproses ulang, `retried: 1`, tidak masuk DLQ). Dugaan: dua consumer menulis baris cuaca yang sama bersamaan. **Selesai 1 Jan 2027:** dugaan itu salah; penyebab sebenarnya kunci `ts.site` saat chunk baru dibuka (ADR 0035).
- **Dua ingest di satu IP kena HTTP 429 BMKG.** Saat ingest Compose dan cluster jalan bersamaan, BMKG membalas 429 untuk `gempaterkini` dan sapuan prakiraan; ingest Compose menahan diri sesuai `Retry-After`. Ingest di cluster lokal tetap manual (`auto_init=False`) dan sebaiknya hanya dinyalakan selama pengujian.
- **DNS CoreDNS → Docker Desktop** kadang timeout (log Collector `server misbehaving`); hanya di laptop, Collector mencoba ulang sendiri. Dicatat di docs/setup/windows-wsl2.md.
- **Panel "Platform di cluster" dan tangkapan layar portofolio** (Tilt semua hijau, baris "Platform di cluster", `kubectl get pods -A`) dicek manual saat cluster menyala; bila belum diambil, ambil saat cluster dinyalakan lagi (paling lambat 2h).

### Fix: dokumen CAP basi (ADR 0028)

Keputusan lengkap di ADR 0028. Temuan dari verifikasi 1e-3c-3: di 27 Sep 12.01 UTC dan 20 Okt 12.18 UTC, dokumen bahasa Indonesia masih berisi pesan lama padahal entri RSS dan dokumen bahasa Inggrisnya sudah pesan baru. Poller lama menerbitkan ulang isi pesan lama untuk entri baru dan tidak pernah mengambil dokumen pesan baru.

| Bagian      | Isi                                                                                                                                                                                                                                                    | Terverifikasi di workspace asisten                                                                                                                               |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Poller      | `identifier` ≠ `guid` → `capfeed.ErrStale`: tidak terbit, dicatat sebagai kegagalan, diambil lagi tiap polling sampai `MaxStaleAttempts` (bawaan 30, ±1 jam; terpisah dari `MaxAttempts`); terjemahan basi → pesan terbit tanpa terjemahan lalu revisi | `TestStalePrimaryIsRetriedThenPublished`, `TestStaleTranslationIsRetried`, `TestStaleGivesUp`; coverage capfeed 94,7%                                            |
| Replay      | State entri yang keluar dari RSS dilupakan (yang menunggu terbit dulu), sama dengan Poller; dokumen ber-guid lama ditolak `ErrStale` ("sudah keluar dari RSS"), guid yang belum pernah ada tetap `ErrNoContext`                                        | `TestReplayStaleDocuments` gagal tanpa perubahan replay (terjemahan basi menjadi revisi pesan lama yang tidak pernah terbit)                                     |
| Bolak-balik | Operasi "file ditimpa" di dunia sintetis (identifier baru, entri lama diganti, file masih berisi pesan lama 0–3 request per bahasa); skenario "file ditimpa" dan "file ditimpa menyerah", seed fuzz baru                                               | Dengan Poller lama kedua skenario gagal (2 pesan, harus 3 dan 1); `FuzzReplayRoundTrip` ±47 ribu eksekusi (150 + 60 dtk) tanpa beda                              |
| Pemeriksa   | `cek-cap-basi.sh` + `cek-cap-basi.py` (titipan, tidak di-commit): salin `bmkg-cap` dari Garage, cari dokumen basi, entri RSS yang saat itu menautkan file yang sama, dan apakah dokumen pesan entri itu pernah diambil                                 | Diuji dengan `testdata/arsip` 1 Okt yang diubah (dokumen 11.32.005 disalin ke 12.04.08, dokumen 12.32.005 dibuang)                                               |
| Repo        | ADR 0028, catatan ADR 0009 butir 1 dan ADR 0027                                                                                                                                                                                                        | golangci-lint 2.15.0 bersih di ingest (juga tag integration), semua test ingest `-race`; test integrasi tidak dijalankan (jalur Garage/PostgreSQL tidak berubah) |

### Langkah di WSL (fix dokumen CAP basi)

```bash
make archive-maintain                                                       # seperti biasa saat mulai sesi
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/terapkan-fix-cap-basi.sh"   # cek hash, catat verifikasi 1e-3c-3, terapkan fix, make check, commit
git push
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/cek-cap-basi.sh"            # apakah pesan 27 Sep/20 Okt akhirnya terbit; hasil juga di titipan/cek-cap-basi.txt
make replay CONNECTORS=bmkg-cap ARGS="-publish=false -strict"              # 4 dokumen kini ErrStale "sudah keluar dari RSS"
# hentikan make ingest yang sedang jalan (Ctrl+C), lalu jalankan lagi supaya Poller baru dipakai
make ingest
```

Yang dilaporkan: isi `cek-cap-basi.txt` (atau keluaran skrip) dan tabel `make replay` (baris `bmkg-cap` dan contoh penolakannya). `cek-cap-basi.sh` juga mengemas salinan arsip CAP sebagai `arsip-cap.tar` di titipan untuk diperiksa asisten.

### Verifikasi di WSL (fix dokumen CAP basi, 2026-11-23)

- `terapkan-fix-cap-basi.sh`: `make check` dan hook lulus; commit `ccceab5` (verifikasi 1e-3c-3), `6b6c90e`, `e904e0f`, di-push.
- `cek-cap-basi.sh` atas salinan `bmkg-cap` dari Garage (454 payload: 348 RSS, 106 dokumen, 25 Sep–22 Nov):
  - 27 Sep 12.01.38 UTC: `CJB20260927004_alert.xml` (id) berisi `…09.27.11.32.004`, entri saat itu `…09.27.12.32.004` (di RSS 19.01–19.47 WIB). Dokumen id pesan baru tidak pernah diambil: **pesan tidak terbit**.
  - 20 Okt 12.18.41 UTC: `CJB20261020001_alert.xml` (id) berisi `…10.20.11.32.001`, yang tidak pernah ada di RSS yang diarsipkan (terbit saat ingest mati 2–20 Okt), entri saat itu `…10.20.12.32.001` (di RSS 19.18–19.48 WIB). Skrip tidak menandainya basi karena guid lamanya tidak dikenal, tetapi entri ini muncul di daftar "tanpa dokumen bahasa utama": **pesan tidak terbit**.
  - Dokumen en kedua pesan baru sudah benar (diambil 0–2 dtk setelah dokumen id basi), jadi BMKG menimpa file id dan en tidak bersamaan.
  - Hanya dua entri Jawa Barat tanpa dokumen bahasa Indonesia di seluruh arsip, yaitu kedua pesan itu; tidak ada kegagalan lain yang menghilangkan peringatan.
  - Guid ganda 27 Sep: `…09.27.00.15.001` (Jambi, di luar saringan provinsi) ditautkan ke `CJI20260927001` dan `CJI20260926001` di tiga RSS berturut-turut; `ParseFeed` memakai entri pertama (file 27 Sep). Tidak berdampak ke Jawa Barat.
- `make replay CONNECTORS=bmkg-cap ARGS="-publish=false -strict"`: 454 payload, 51 event, 7 ditolak, 0 rusak, 0 gagal parse. Dokumen id 27 Sep kini `ErrStale` ("sudah keluar dari RSS"); dokumen id 20 Okt tetap `ErrNoContext` (guid lamanya tidak pernah ada di RSS); dua dokumen en pesan baru `ErrNoContext` ("dokumen bahasa utama belum ada"), sesuai Poller yang tidak pernah menerbitkannya.

### Fase 1e-3c-3: replay CAP dan pembanding replay dengan stream RAW

Keputusan lengkap di ADR 0027. Bahan: `sampel-arsip-2026-10-01.tar` (titipan; 53 objek `bmkg-cap`, dua peringatan Jawa Barat). Temuan sebelum kode ditulis: BMKG menimpa file CAP yang sama untuk pesan baru (`…11.32.005` dan `…12.32.005` sama-sama `CJB20261001005_alert.xml`), dan RSS, dokumen id, dan dokumen en bisa berbagi detik kunci arsip dengan dokumen id terurut sebelum RSS-nya.

| Bagian      | Isi                                                                                                                                                                                                                                                                                                                | Terverifikasi di workspace asisten                                                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Replay      | `replay.DeferredFeed` (`Add`/`Due`, `Emission` dengan FetchMeta payload asal, sisa terbit di akhir); contoh penolakan semua feed di laporan                                                                                                                                                                        | Coverage replay 99,0%; `TestRunDeferredFeed` (posisi di antara feed lain, Seen, galat publish)                                                                                 |
| Feed CAP    | `capfeed.Replay`: payload satu detik diolah RSS → dokumen utama → terjemahan, pasangan lewat `identifier` = `guid`, jendela terjemahan 1 menit, revisi untuk terjemahan susulan, `ErrNoContext`; Poller dan replay berbagi `acceptPrimary`/`checkTranslation`/`build`; `bmkg.CAPFeed.Inspect`, `ports.FeedPayload` | Coverage capfeed 94,4%, bmkg 98,0%; arsip asli 1 Okt: 7 payload → 2 pesan id + en dengan FetchMeta dokumen id; `TestInspectRealPayloads` (identifier = guid di rekaman 24 Sep) |
| Bolak-balik | Poller asli menulis arsip dan menerbitkan, replay arsip itu harus menerbitkan pesan sama persis: 6 skenario bernama + `FuzzReplayRoundTrip`                                                                                                                                                                        | ±30 ribu eksekusi fuzz 90 dtk tanpa beda; jendela 3 menit (salah) membuat 2 skenario gagal                                                                                     |
| Pembanding  | `replay -compare <subjek>` (`app/replaycheck`, `adapters/jsread`: consumer berurutan sementara, hanya header), `-compare-lookback` 24 jam, `-cap-languages`                                                                                                                                                        | Coverage replaycheck 100%, jsread 86,1% (nats-server dalam proses); `TestReplayCompare` dengan arsip asli: cocok 2/2, pesan tambahan di stream → galat dan contoh              |
| Repo        | ADR 0027, catatan ADR 0018 butir 8, `docs/events.md`, README, fuzz baru di Makefile dan CI, `testdata/arsip` (7 objek asli, 36 KB)                                                                                                                                                                                 | golangci-lint 2.15.0 bersih di ingest (juga tag integration), semua test ingest `-race`; test integrasi belum dijalankan (tidak ada yang berubah di jalur Garage/PostgreSQL)   |

### Langkah di WSL (1e-3c-3)

```bash
make archive-maintain                                                      # seperti biasa saat mulai sesi
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/terapkan-fase-1e-3c-3.sh"  # cek hash, make check, commit
git push
make replay CONNECTORS=bmkg-cap ARGS="-publish=false -strict"             # seluruh arsip CAP dari Garage
make replay FROM=2026-11-17 CONNECTORS=bmkg-cap ARGS="-compare raw.weather.bmkg"   # butuh make up (NATS); tanpa menerbitkan
```

`-compare` hanya bermakna bila ingest jalan di rentangnya: jalankan `make ingest` beberapa jam dulu (sore WIB paling sering ada peringatan Jawa Barat), lalu pakai `FROM` = waktu ingest start (RFC 3339, misal `2026-11-23T13:00:00+07:00`; paling awal 6 hari lalu karena stream RAW 7 hari). Kolom stream 0 bukan bukti apa pun.

Yang dilaporkan: tabel kedua perintah (baris `bmkg-cap`: payload, event, ditolak, rusak, gagal parse; baris `raw.weather.bmkg`: replay, stream, cocok) dan baris contoh di bawahnya. "Hanya stream" wajar untuk pesan yang terbit saat arsip gagal ditulis; "hanya replay" berarti replay berbeda dengan polling dan perlu dilaporkan beserta contohnya.

### Verifikasi di WSL (1e-3c-3, 2026-11-22)

- `terapkan-fase-1e-3c-3.sh`: `make check` dan hook lulus; commit `4ea8eec`, `5265daf`, di-push. Ingest jalan lagi sejak 22 Nov ±14.05 WIB.
- `make replay CONNECTORS=bmkg-cap ARGS="-publish=false -strict"` (arsip Garage sejak 25 Sep): 447 payload, 50 event, 7 ditolak, 0 rusak, 0 gagal parse. Yang ditolak: 3 entri RSS ber-`guid` ganda (RSS 27 Sep, ditolak `ParseFeed` di polling maupun replay) dan 4 dokumen di tengah arsip (27 Sep 12.01 UTC dan 20 Okt 12.18 UTC): dua dokumen id berisi pesan lama dan dua dokumen en pesan baru tanpa dokumen id.
- `make replay FROM=… CONNECTORS=bmkg-cap ARGS="-compare raw.weather.bmkg"` untuk 22 Nov 14.05–22.20 WIB: replay 10, stream 10, cocok 10.

### Temuan yang perlu ditindaklanjuti (1e-3c-3)

- **Dokumen CAP basi** (diperbaiki, ADR 0028). Keempat dokumen 27 Sep/20 Okt bukan `guid` ≠ `identifier` secara umum: BMKG sudah mengganti entrinya di RSS dengan pesan baru yang menautkan file yang sama, tetapi file itu masih berisi pesan lama. Poller memakai dokumen itu tanpa memeriksa identifier, menerbitkan ulang isi pesan lama, lalu menganggap entri baru selesai, jadi pesan barunya tidak diambil lagi sampai entrinya berubah atau ingest dijalankan ulang. Perlu fix Poller dan pemeriksaan apakah pesan 27 Sep/20 Okt akhirnya terbit.
- `make replay FROM=…` yang menerbitkan (bukan `-compare`) bisa menolak dokumen pertama bila RSS terakhir diarsipkan sebelum `FROM`; mulai satu hari lebih awal, pesan yang sudah ada ditolak broker sebagai duplikat.
- Urutan pesan antarperingatan dalam satu detik tidak bisa diketahui dari kunci arsip (ADR 0027). Tidak berpengaruh ke geo-processor (rantai pesan CAP per identifier).

### Fase 1e-3c-2b: radius dirasakan dari gempa dirasakan BMKG dan DYFI USGS

Keputusan lengkap di ADR 0026, laporan di `docs/calibration/radius-dirasakan.md`. Bahan: `arsip-gempa.tar` (titipan, dipulihkan dari B2 `FROM=2026-09-01`, sha256 35091efe…; 28 payload `gempadirasakan`, 67 gempa), cache DYFI dari browser bawaan (`cache-dyfi.tar` di titipan, 2.174 kejadian; `cache-dyfi-1.tar` dan `-2.tar` adalah bahan mentahnya dan boleh dihapus). `felt-data -offline -bmkg-until 2026-11-21` di workspace menghasilkan CSV di patch.

| Bagian                   | Isi                                                                                                                                                                                                                                                                                                                                                                                                      | Terverifikasi di workspace asisten                                                                                                                                                          |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pasangan arsip real-time | `pasangan-arsip-gempa.py` pada arsip baru: 29 gempa USGS di kotak Indonesia, 10 pasangan BMKG–USGS, semuanya sudah di `dedup-arsip.csv`; tidak ada pasangan baru (ingest hanya jalan ±09.20–14.00 WIB 9 Nov sejak 20 Okt)                                                                                                                                                                                | Arsip baru hanya menambah 1 payload `gempadirasakan` (9 Nov, 15 gempa)                                                                                                                      |
| Ingest                   | `adapters/dyfi` (daftar FDSN, produk DYFI dipangkas ke `cdi_geo.txt`, tiga bentuk kolom `cdi_geo.txt` termasuk jarak episenter lama), `app/feltdata` (loader berurutan + cache `.cache/dyfi`, 429/5xx diulang, 404 jadi berkas kosong; `CollectBMKG` dari arsip `bmkg-gempadirasakan`, revisi dihitung), `cmd/felt-data` (`-plan`, `-offline`, `-max-requests`, `-bmkg-until`), `bmkg.ParseQuakeReports` | Coverage dyfi 97,4%, feltdata 89,9%, cmd 81,0%; `FuzzParseCells`                                                                                                                            |
| Domain geo               | `quake.ParseFelt` (MMI rentang → batas bawah), `region.MultiPolygon.Contains`/`DistanceKm` (jarak ke tepi, tidak pernah lebih besar dari jarak ke sudut), `domain/gazetteer` (normalisasi, lima aturan cocok, alias, nama ganda terdekat, desa memakai batas kecamatan); `quake.CalibratedFeltSlope` 0,35, `CalibratedFeltIntercept` −0,46 di `DefaultPolicy`                                            | Coverage quake 98,5%, region 98,3%, gazetteer 99,3%; `FuzzParseFelt`, `FuzzDistanceKm`, `FuzzNormalize`, `FuzzLevelMonotoneAnySlope` (a > 0 sembarang)                                      |
| Kalibrasi                | `adapters/cahyadsn.ReadNames`/`ReadBoundaries`, `adapters/catalog` (CSV DYFI, BMKG, alias), `app/feltcalib` (regresi kuantil τ 0,9 per gempa dengan grid a, bootstrap 500 benih tetap, skor BMKG/DYFI, per magnitudo, gempa di luar R), `cmd/calibrate-felt`                                                                                                                                             | 141/141 penyebutan cocok (7 alias), 65 gempa; fit a 0,350 b −0,456; layanan 90,8% gempa, 94,0% penyebutan, DYFI dirasakan 57,8%, tidak dirasakan di luar 81,9% (PRD 20,0%/24,7%/8,4%/99,1%) |
| Repo                     | `make felt-radius`, `scripts/fetch-gazetteer-data.sh` (cahyadsn/wilayah `c2eff088`, SHA-256), `docs/calibration/{dirasakan-dyfi,dirasakan-bmkg,dirasakan-bmkg-cocok,gazetir-alias}.csv`, `radius-dirasakan.md`, ADR 0026, catatan ADR 0007 dan 0024, README, fuzz baru di Makefile dan CI                                                                                                                | golangci-lint 2.15.0 bersih di kedua modul (juga tag integration), semua test kedua modul `-race`; test integrasi belum dijalankan di workspace                                             |

PRD di Project diselaraskan 2026-11-22: rumus radius dirasakan terkalibrasi dan contohnya, baris kalibrasi radius di Keputusan lanjutan.

### Langkah di WSL (1e-3c-2b)

```bash
make archive-maintain                                                      # seperti biasa saat mulai sesi
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/terapkan-fase-1e-3c-2b.sh" # salin, cek hash, cache DYFI ke .cache/dyfi, make check, commit
git push
make felt-radius ARGS="-offline -bmkg-until 2026-11-21"   # dari Garage + cache DYFI; git status harus bersih
make test-integration                                      # hentikan make geo dulu
make geo                                                   # jalan ulang supaya radius baru dipakai
```

Bila `make felt-radius` mengubah file, laporkan `git diff --stat` dan beberapa baris pertama diff. Kalau arsip Garage di WSL memuat payload `gempadirasakan` yang tidak ada di cadangan B2 sebelum 22 Nov, `dirasakan-bmkg.csv` bisa berbeda; itu bukan galat.

### Verifikasi di WSL (1e-3c-2b, 2026-11-22)

- `terapkan-fase-1e-3c-2b.sh`: `make check` dan hook lulus; commit `bd50af8`, `73570f1`, `a6aef0f`, di-push. Cache DYFI diekstrak (2.174 produk, 2.052 `cdi_geo`).
- `make felt-radius ARGS="-offline -bmkg-until 2026-11-21"` dari Garage WSL: 0 request USGS, 28 payload / 67 gempa BMKG, 141 penyebutan cocok, fit a 0,350 b −0,456; berkas di `docs/calibration` identik dengan patch (repo tetap bersih). `fetch-gazetteer-data.sh` mengunduh `wilayah.sql` dan hash-nya cocok.
- `make test-integration` lulus semua (geo-processor dan s3archive ingest); `make geo` jalan dengan radius baru.

### Temuan yang perlu ditindaklanjuti (1e-3c-2b)

- **Siaga gempa jauh lebih luas.** Tabel PRD memberi Siaga untuk lokasi di dalam radius dan M 5,0–5,9; dengan radius terkalibrasi itu sampai ±160 km (M5) dan ±360 km (M6, di luar 100 km Bahaya). Gempa M5 di selatan Sukabumi kini Siaga di sebagian besar Jawa Barat barat. Bila terlalu ramai saat alert-engine (fase 3), opsi: Siaga memakai radius intensitas lebih tinggi (misal MMI ≥ IV). Keputusan produk, belum diubah.
- **Bahan BMKG kecil dan M ≤ 5,4** (65 gempa, 9 di kotak Jawa Barat). Ingest perlu jalan terus untuk menambah arsip `gempadirasakan`; ulangi `make felt-radius` (tanpa `-bmkg-until`) setelah beberapa bulan atau setelah gempa dirasakan M ≥ 6, dan ubah koefisien layanan hanya bila keluar dari selang bootstrap (M5 148–174 km).
- DYFI M ≥ 6: 41–55% sel "tidak dirasakan" ada di dalam R (sedikit dan bias, tetapi satu-satunya ukuran radius kebesaran). Pantau saat ada gempa besar.
- `hazard.impact_region` per gempa jauh lebih banyak (M6 dangkal bisa hampir semua 5.957 desa/kelurahan Jawa Barat); belum diukur dampaknya ke ukuran pesan dan waktu query. `MaxQueryRadiusKm` 1.000 km kini membatasi radius di atas ±M 7,2.
- Nama BMKG baru yang tidak cocok muncul di bagian "Nama yang tidak cocok" laporan; tambahkan ke `docs/calibration/gazetir-alias.csv` dengan alasan.
- `earthquake.usgs.gov`: workspace dan shell desktop app 403; browser bawaan bisa tetapi permintaan paralel dibalas 429, dan unduhan kedua dari tab yang sama butuh klik (izin unduhan otomatis). WSL menjangkau USGS (ingest `usgs-2.5-day`), jadi `make felt-radius` tanpa `-offline` jalan dari WSL (±4.300 request, ±1 jam).

### Fase 1e-3c-2c: ambang deduplikasi lintas sumber dari set berlabel ISC

Keputusan lengkap di ADR 0025. Bahan: `cache-isc.tar` (titipan, sha256 37a8317f…); `dedup-labels -offline` di workspace menghasilkan `dedup-berlabel.csv` identik byte per byte dengan commit `212f156`.

| Bagian      | Isi                                                                                                                                                                                                                                                                                                                                                                                                             | Terverifikasi di workspace asisten                                                                                                                                                                                                |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pemeriksaan | 14 FP ambang lama: semuanya gempa lain (12 gempa kembar yang USGS laporkan dua-duanya, 1 dilokasikan ISC/IDC sendiri, 1 kejadian ISC berisi DJA saja 21,5 dtk lebih awal); 3 gabungan USGS–USGS: gempa kembar 8,5–9,5 dtk lewat ambang revisi; 1.664 origin tanpa magnitudo: 1.663 DJA + 1 NEIC ML 3,9, **tidak ada NEIC M ≥ 4 terbuang**, 30 DJA tanpa magnitudo di kejadian ber-NEIC M ≥ 4 (tidak menjadi FP) | Skrip analisis dari semua origin di cache ISC (di workspace saja); angka pasangan Python sama dengan `calibrate-dedup` (6444/14/69)                                                                                               |
| Ambang      | `quake.DefaultCrossSourceRule` = ≤ 20 dtk (≤ 60 dtk bila salah satu origin M ≥ 6), ≤ 150 km, ≤ 1,3; ambang lama disimpan sebagai `quake.ADR0008CrossSourceRule`; ambang revisi tetap                                                                                                                                                                                                                            | ISC: recall 99,7%, presisi 99,9% (simulasi sama), M ≥ 4,3 99,9%/99,9%, Jawa Barat 99,5%/100%, FP 14 → 7, geser 3,32 → 2,52; katalog Jawa Barat 98,5% → 99,1% dengan gabungan salah sama (0,20/1,71); arsip 10/10                  |
| Domain      | `Rule.LargeMagnitude`, `Rule.LargeTimeDelta`, `Rule.TimeDelta`, `Rule.Window`; skor waktu dibagi jendela yang berlaku; validasi jendela gempa besar                                                                                                                                                                                                                                                             | Coverage quake 98,3%; `TestRuleLargeMagnitudeWindow` (M 7,1 Mindanao 22 dtk); `FuzzRuleMatchSymmetric` kini juga memeriksa jendela gempa besar tidak mempersempit kecocokan                                                       |
| Use case    | `app/quakes` mencari kandidat dengan `Window()`; `app/calibrate` (katalog dan set berlabel) juga                                                                                                                                                                                                                                                                                                                | Coverage quakes 89,8%, calibrate 97,3%                                                                                                                                                                                            |
| Laporan     | `dedup-berlabel.md`: bawaan, ambang lama, PRD, kandidat 1e-3c-2a, tanpa jendela M ≥ 6, satu parameter digeser per baris; tabel contoh memuat semua FP beserta origin USGS milik label pasangannya; `dedup-gempa.md` menambah bawaan baru dan empat pembanding                                                                                                                                                   | Dihasilkan ulang dari cache ISC dan katalog (`fetch-calibration-data.sh` terjangkau dari workspace)                                                                                                                               |
| Konfigurasi | `QUAKE_DEDUP_CROSS_SOURCE` menerima `20s,150,1.3,6,60s` (dua bagian opsional), `.env.example` diperbarui                                                                                                                                                                                                                                                                                                        | `TestConfigDefaultsAndOverrides` (format lima bagian), `TestConfigReportsAllErrors` (empat bentuk rusak)                                                                                                                          |
| Repo        | ADR 0025, catatan di ADR 0008 dan 0024, README                                                                                                                                                                                                                                                                                                                                                                  | golangci-lint 2.15.0 bersih di geo-processor (juga tag integration), semua test geo-processor `-race`; test integrasi belum dijalankan (pasangan `far` di `quakestore_integration_test.go` berjarak 167 km, tetap di luar 150 km) |

PRD di Project diselaraskan 2026-11-22: ambang deduplikasi di Aturan bisnis dan T4 di target kualitas.

### Langkah di WSL (1e-3c-2c)

```bash
make archive-maintain                                                      # seperti biasa saat mulai sesi
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/terapkan-fase-1e-3c-2c.sh" # salin, cek hash, make check, commit
git push
make dedup-labels ARGS=-offline   # dari .cache/isc WSL; git status harus bersih (CSV dan laporan identik)
make calibrate-dedup              # katalog; git status harus bersih
make test-integration             # hentikan make geo dulu
make geo                          # log start: dedup_cross_source={MaxTimeDelta:20s MaxDistanceKm:150 MaxMagnitudeDelta:1.3 LargeMagnitude:6 LargeTimeDelta:1m0s}
```

Bila `make dedup-labels ARGS=-offline` atau `make calibrate-dedup` mengubah file, laporkan `git diff --stat` dan beberapa baris pertama diff.

### Verifikasi di WSL (1e-3c-2c, 2026-11-22)

- `terapkan-fase-1e-3c-2c.sh`: `make check` dan hook lulus; commit `b2b143a`, `4a99e85`, di-push. Percobaan pertama berhenti di cek repo karena working tree sudah berisi patch tanpa commit; `git apply -R --check` memastikan isinya sama persis dengan patch, termasuk `dedup-berlabel.md` dan `dedup-gempa.md` hasil `make dedup-labels ARGS=-offline` dan `make calibrate-dedup` di WSL (laporan WSL identik dengan workspace asisten).
- `make test-integration` lulus semua setelah geo-processor lama (jalan sejak 9 Nov) dihentikan. Percobaan pertama gagal di `TestQuakePipelineInDatabase` (`outbox [hazard.quake.updated]`): relay outbox geo-processor yang masih jalan mengambil pesan `hazard.quake.created` milik test, bukan akibat ambang baru.
- `make geo`: log start `dedup_cross_source={MaxTimeDelta:20s MaxDistanceKm:150 MaxMagnitudeDelta:1.3 LargeMagnitude:6 LargeTimeDelta:1m0s}`; 38 titik debit, 7 sub-DAS, 139 sumber panas tetap diselaraskan tanpa perubahan.

### Temuan yang perlu ditindaklanjuti (1e-3c-2c)

- Jendela 20 dtk diukur dari solusi final (ISC, RepoGempa). Tambah pasangan ke `dedup-arsip.csv` selama ingest jalan (skrip `pasangan-arsip-gempa.py` di titipan); bila ada pasangan M < 6 berselisih > 15 dtk, tinjau ulang (ADR 0025).
- Ambang revisi (10 dtk, 50 km) menggabungkan 3 gempa kembar USGS–USGS di set ISC. Belum diubah karena belum ada data penggantian ID USGS untuk gempa yang sama; tinjau bila arsip memuatnya (opsi: USGS–USGS hanya lewat `AlternateIDs`).
- Tidak ada gempa M ≥ 8 di set; jendela 60 dtk untuk M ≥ 6 adalah perkiraan (±2,7 kali selisih terbesar 22,4 dtk).
- Tipe magnitudo feed BMKG masih belum dipastikan (RepoGempa v2 `mag_type`); MLv paling banyak (5.333 dari 6.513 positif), recall MLv kini 99,6%.

### Verifikasi di WSL (1e-3c-2a, 2026-11-09)

- `make check` dan hook lulus; commit `a6ff775..25151d4`, push lewat `curloptResolve` karena DNS WSL putus. `make dedup-labels` dari WSL menjangkau ISC: 200 minggu, 0 ulang, cache 15 MB; laporan di-commit sebagai `212f156` (`docs(docs): set berlabel T4 dari ISC Bulletin`), CI hijau semua. `kemas-cache-isc.sh` menulis `cache-isc.tar` (berisi `.cache/isc` + `dedup-berlabel.csv/.md`) ke titipan.
- 44.528 kejadian ISC: 8.524 origin USGS M ≥ 4,0 (6.513 berpasangan BMKG), 6.677 BMKG, 429 negatif, 1.664 origin tanpa magnitudo dilewati.
- Ambang lama: semua 98,9%/99,8% (simulasi 99,9%), M ≥ 4,3 99,2%/99,7%, Jawa Barat 99,0%/100%, arsip 10/10. Kandidat terbaik dari sembilan ambang: 30 dtk/120 km/1,3, recall 99,5% (M ≥ 4,3 99,7%), FP tetap 14, geser 3,32 → 3,66. Diputuskan di 1e-3c-2c.

### Fase 1e-3c-2a: set berlabel T4 dari ISC Bulletin dan pengukuran presisi/recall

Keputusan lengkap di ADR 0024. Bahan sebelum kode ditulis: `catatan-1e-3c-2.md` di titipan (arsip gempa real-time dari B2, eksplorasi ISC dan DYFI lewat browser bawaan). Ambang layanan belum diubah; itu 1e-3c-2c setelah laporan dari data ISC asli ada.

| Bagian          | Isi                                                                                                                                                                                                                                                                                                                                                   | Terverifikasi di workspace asisten                                                                                                                                       |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Domain ingest   | `domain/quakelabel`: origin wakil per agensi (prioritas tipe magnitudo DJA Mw > Mwp > MLv > Mjma > mb > mB, NEIC Mww > Mwc > Mwb > Mwr > mb > Ms_20, hanya magnitudo milik agensi itu), `Build` (NEIC M ≥ 4,0, DJA ≤ 300 dtk/300 km dari salah satunya, statistik positif/negatif); `area.Indonesia`                                                  | Coverage 100%; `FuzzBuildOrderIndependent`                                                                                                                               |
| Adapter         | `adapters/quakeml.Parse` (QuakeML 1.2 ISC, agensi dari `agencyID` lalu `author`, kedalaman meter → km, dokumen bukan QuakeML/terpotong ditolak), `quakeml.Empty`; sampel `testdata/isc-sampel.xml` dari jawaban ISC asli 2023 (Halmahera, Sumatra Mww multi-origin, susulan 18 Jan)                                                                   | Coverage 98,6%; `FuzzParse`                                                                                                                                              |
| Use case        | `app/isclabels`: rencana 200 minggu, cache gzip `.cache/isc`, jeda 2 dtk, ulang 429/5xx/jaringan/bukan QuakeML (Retry-After dihormati), 204 = minggu kosong, galat klien berhenti, `-max-requests`, offline; `WriteCSV` dengan komentar sitasi ISC                                                                                                    | Coverage 91,2% dengan ISC tiruan                                                                                                                                         |
| Perintah        | `make dedup-labels` (ingest `cmd/dedup-labels`, lalu `calibrate-dedup -labels`, prettier); `-plan` tanpa request dan tanpa kalibrasi                                                                                                                                                                                                                  | Coverage 87,6%; jalan ulang `-offline` identik byte per byte; URL `-plan` diuji di browser bawaan: 200, minggu pertama 2021 231 kejadian (22 NEIC, 159 DJA, 21 keduanya) |
| Arsip real-time | `docs/calibration/dedup-arsip.csv`: 10 pasangan dari `arsip-gempa.tar` (sha256 a4980c1b…), label manual dengan Wilayah BMKG vs place USGS di kolom catatan                                                                                                                                                                                            | Semua 10 lolos semua ambang, cara pasangan maupun simulasi                                                                                                               |
| geo-processor   | `catalog.ReadLabels`, `ports.LabeledOrigin`, `app/calibrate` (`EvaluateLabels`: cara pasangan `Rule.Match` dan simulasi `quake.Settle` urut kedatangan BMKG +3 mnt, USGS +20 mnt, subset semua/M ≥ 4,3/M ≥ 4,5/Jawa Barat, gabungan salah sumber sama, geser ±2–10 mnt, per tipe magnitudo, contoh FN/FP; `LabelMarkdown`), `calibrate-dedup -labels` | Coverage calibrate 97,1%, catalog 96,3%, cmd 94,0%; 24.487 origin sintetis dianalisis ±3 dtk                                                                             |
| Repo            | ADR 0024 (catatan di ADR 0008), README, Makefile, fuzz baru di Makefile dan CI                                                                                                                                                                                                                                                                        | golangci-lint 2.15.0 bersih di ingest dan geo-processor, semua test kedua modul `-race`                                                                                  |

### Langkah di WSL (1e-3c-2a)

```bash
make archive-maintain                                                      # seperti biasa saat mulai sesi
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/terapkan-fase-1e-3c-2a.sh" # salin, cek hash, make check, commit
git push
make dedup-labels ARGS=-plan     # tanpa request; 200 minggu dan contoh URL
make dedup-labels                # ±200 request ISC, ±1 jam; aman dihentikan (Ctrl+C) dan diulang
git add docs/calibration/dedup-berlabel.csv docs/calibration/dedup-berlabel.md && git commit -m "docs(docs): set berlabel T4 dari ISC Bulletin"
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/kemas-cache-isc.sh"        # cache ISC → titipan untuk 1e-3c-2c
```

Yang dilaporkan: baris ringkasan akhir dua perintah (`… minggu (… dari cache, … diambil, … kosong, … ulang)` dan `… kejadian ISC: … origin USGS …`), pesan ulang bila ada, dan tabel "semua" di `dedup-berlabel.md`. Bila WSL tidak menjangkau `www.isc.ac.uk` (seperti FIRMS lewat IPv4), hentikan dan laporkan; asisten membuat binary Windows seperti `fire-threshold.exe`.

### Temuan yang perlu ditindaklanjuti (1e-3c-2a)

- ~~Ambang 120 km~~: diputuskan di 1e-3c-2c (ADR 0025): 20 dtk/150 km/1,3 dengan jendela 60 dtk untuk M ≥ 6.
- Tipe magnitudo yang dipakai feed BMKG (`Magnitude` tanpa tipe) belum diketahui; tabel per tipe di laporan menunjukkan tipe mana yang paling dekat dengan NEIC. RepoGempa v2 (`mag_type`) bisa dipakai untuk memastikannya.
- Arsip real-time baru 10 pasangan; ingest sudah jalan lagi sejak 9 Nov ±09.20 WIB, jadi `dedup-arsip.csv` ditambah di sesi berikutnya (skrip `pasangan-arsip-gempa.py` di titipan mendaftar kandidat dari folder hasil `kemas-arsip-gempa.sh`; bisa dijadikan alat repo bila perlu).
- Lisensi: ISC meminta sitasi; CSV hanya parameter origin terpilih. Bila ISC berkeberatan, CSV dikeluarkan dari repo (ADR 0024 butir 8).

### Fase 1e-3c-1b: saringan sumber panas tetap, aturan tingkat, dan `hazard.fire.*`

Keputusan lengkap di ADR 0023 bagian "Keputusan 1e-3c-1b". Analisis memakai cache arsip asli (`arsip-firms.tgz`, `-offline`: 3.047 potongan, 81.404 deteksi).

| Bagian        | Isi                                                                                                                                                                                                                                                                                                                     | Terverifikasi di workspace asisten                                                                                                                                      |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Saringan      | `firecluster.DefaultStaticRule`: type 1 tidak dihitung (kebakaran lereng Ciremai/Guntur, bukan kawah), type 3 dihitung, syarat malam 50%, tidak musiman (≤ 80% deteksi Jul–Okt atau ≥ 90% malam), type FIRMS ≥ 3 tahun; `Source.Season`; CSV sumber tetap kini berkomentar periode + jumlah dan kolom `musim_kebakaran` | 197 → **139 sumber**, tersaring 43% → **37,7%**, 0 deteksi kebakaran tercatat tersaring (sebelumnya Ciremai Agu 2019: 112); 70 sumber terbesar dicek OSM + citra (ADR)  |
| Aturan        | `firecluster.SelectedRule` (V4): Waspada keyakinan tinggi atau ≥ 2 lintasan / 24 jam, Siaga ≥ 5 deteksi / 24 jam, tanpa S-NPP (`ExcludedSatellites`); `LevelRule.WaspadaPasses`; laporan kini V1 PRD, V2 PRD tanpa S-NPP, V3 Waspada nominal + 3 lintasan, V4 terpilih, V5 tanpa MODIS, V6 tanpa saringan               | 7 dari 7 kebakaran terdeteksi Siaga di V4 dan V5; 2018–2026: 1.820 Waspada, 375 Siaga                                                                                   |
| Acuan bersama | `firethreshold.ReadStatic`, `TestGoldenForGeoProcessor` (ingest) menulis/memeriksa `services/geo-processor/internal/app/fires/testdata/firms-2023-08.golden.json` dari 2.171 deteksi asli 18 Agu–7 Sep 2023; `make fire-threshold` memperbaruinya (`-update`)                                                           | 711 kejadian (528 Info, 155 Waspada, 28 Siaga), 631 S-NPP dibuang, 310 tersaring                                                                                        |
| Ingest        | `fire.PolledProducts` tanpa S-NPP (konektor `firms-viirs-snpp-nrt` dibuang; parser tetap untuk replay arsip lama)                                                                                                                                                                                                       | 13 job polling; test firms, ingest, replay                                                                                                                              |
| Kontrak       | `siaga.hazard.v1.FireDetail` (oneof `fire` = 23) dan `FireMember`                                                                                                                                                                                                                                                       | buf lint + breaking; generate Go + TS; test TS bolak-balik `hazard.fire`                                                                                                |
| Domain        | `domain/fire` (geo-processor): salinan aturan firecluster (haversine, `Linked`, `Evaluate` jendela (t − 24 jam, t]), `Policy`, saringan `Mask`, `Calibration`, `Assess` (judul, ringkasan, digest)                                                                                                                      | Coverage 99,3%; `FuzzLevelMonotone` (urutan bebas, tingkat tidak turun)                                                                                                 |
| Use case      | `app/fires`: kejadian aktif terdekat (≤ 2 km, ≤ 24 jam), buka/gabung (yang lebih tua bertahan, lainnya `merged`), tingkat tertinggi dari semua anggota, kedaluwarsa 24 jam setelah deteksi terakhir diterima, S-NPP dan sumber tetap dilewati                                                                           | Coverage 92%; `TestMatchesFirecluster` sama persis dengan acuan (7 penggabungan teruji); `FuzzServiceOrderIndependent`                                                  |
| Penyimpanan   | Migrasi 00008 (`ref.fire_static_source`, `hazard.fire`, `hazard.fire_detection`), `FireStore` + `firesql`, saringan disematkan (`calibration.LoadFire`, salinan persis `docs/calibration`, `make calibration-copy`)                                                                                                     | PostgreSQL 16 + PostGIS 3.4 (00001–00003, 00006, 00008; tanpa TimescaleDB): naik-turun-naik, `TestFireStore*`, `TestFireConstraints`, acuan Agustus 2023 lewat SQL sama |
| Consumer      | `geo-processor-hazard-fire` di `raw.fire.firms`, putaran kedaluwarsa tiap menit, `/status` bagian `fire_consumer` dan `fire_calibration`, log start "saringan titik api diselaraskan"; `TestEndToEnd` kini memakai deteksi NOAA-20 dan memeriksa kejadian Waspada                                                       | golangci-lint 2.15.0 bersih (juga tag integration); `TestEndToEnd` belum dijalankan (butuh TimescaleDB)                                                                 |
| Repo          | ADR 0023 (bagian 1e-3c-1b), catatan ADR 0013, `docs/events.md`, README, Makefile (`fire-threshold` menyalin saringan dan memperbarui acuan, fuzz baru), CI fuzz                                                                                                                                                         | prettier, eslint, typecheck, test TS                                                                                                                                    |

### Langkah di WSL (1e-3c-1b)

```bash
make archive-maintain                                                       # seperti biasa saat mulai sesi
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/terapkan-fase-1e-3c-1b.sh"  # hasil kalibrasi lama dipindah, salin, cek hash, make check, commit, push
make up migrate          # migrasi 00008
make test-integration    # termasuk TestFireStore*, TestFireMatchesFireclusterInDatabase, TestEndToEnd (titik api)
make fire-threshold ARGS=-offline   # dari cache WSL; docs/calibration dan berkas acuan seharusnya tidak berubah selain baris "Dibuat"
make geo                 # log start "saringan titik api diselaraskan" (139 sumber tetap)
```

Lalu `make psql`:

```sql
SELECT count(*), min(period_from), max(period_to) FROM ref.fire_static_source;   -- 139
SELECT e.status, e.level, f.detection_count, f.peak_detections, f.products, e.expires_at
  FROM hazard.event e JOIN hazard.fire f ON f.event_id = e.id ORDER BY e.updated_at DESC LIMIT 20;
```

Saat consumer baru pertama kali jalan, stream `RAW` dibaca dari awal (7 hari): deteksi lama membuka kejadian yang langsung berakhir (`created` lalu `expired`), sama seperti banjir.

PRD di Project diselaraskan 2026-11-08: baris titik api di tabel tingkat peringatan (Info setiap kejadian di luar sumber panas tetap, Waspada keyakinan tinggi atau ≥ 2 lintasan, Siaga ≥ 5 deteksi dalam 24 jam), paragraf penjelasan saringan dan S-NPP, kedaluwarsa titik api sejak deteksi terakhir diterima, dan baris kalibrasi titik api di Keputusan lanjutan.

### Verifikasi di WSL (1e-3c-1b, 2026-11-09)

- `make check` dan hook lulus; commit `27eb659`, `e9cf754`, `aa177c9`. Migrasi 00008 naik; `make geo` menyelaraskan 139 sumber tetap dan menjalankan consumer `geo-processor-hazard-fire`. `make fire-threshold ARGS=-offline` dari cache WSL identik (hanya baris "Dibuat"). `make archive-maintain` lulus: 12 bagian baru ke B2 (`siaga-cadangan-ac1236`), 9.824 objek lama dihapus setelah dicadangkan.
- `make test-integration` lulus setelah `9cff71c`: `TestEndToEnd` sebelumnya salah hitung revisi karena dua kejadian gempa nyata di database dev (geo-processor mati sejak ±21 Okt) baru dikedaluwarsakan oleh geo-processor uji; kini hanya `expired` dengan `hazard_id` kejadian uji yang dihitung (gempa dan cuaca), dan `*.expired` jenis lain diterima.
- CI run #31: Trivy menandai **CVE-2026-78661** (`golang.org/x/net/html`, HIGH, diperbaiki v0.62.0) di binary ingest, geo-processor, import-regions → `golang.org/x/net` v0.62.0 (ikut naik: x/crypto v0.58.0, x/sys v0.49.0, x/text v0.43.0). Job PostgreSQL gagal karena `pg_isready` lewat socket Unix lulus saat server sementara initdb masih hidup, lalu `psql` kena "the database system is shutting down"; pemeriksaan kini lewat TCP (`-h 127.0.0.1`), di CI dan healthcheck Compose.
- `git push` dari WSL gagal "Could not resolve host" (DNS putus-nyambung, lihat temuan); berhasil dengan `git -c http.curloptResolve=github.com:443:<IP dari getent> push`.

### Temuan yang perlu ditindaklanjuti (1e-3c-1b)

- **Belum ada area dan wilayah terdampak kejadian titik api**; alert-engine menghitung ≤ 10 km dari daftar deteksi (fase 3). Nama desa/kecamatan untuk judul juga belum ada.
- **MODIS Terra dan Aqua** sudah melewati masa tugasnya. Bila berhenti, hitungan Siaga turun ±20% (V5); tinjau ulang ambang Siaga saat itu.
- Pembakaran tebu dan jerami kini menjadi kejadian Info/Waspada (disengaja). Bila terlalu ramai di dekat lokasi pengguna, saringan per kategori lahan bisa dibahas di fase 3.
- **Jaringan WSL ke FIRMS**: IPv4 WSL ke `198.118.194.34:443` timeout, Windows lewat IPv6. Polling FIRMS di ingest WSL ikut gagal selama itu. Solusi permanen (mode jaringan `mirrored` di `.wslconfig`) bisa mengganggu integrasi Docker Desktop, jadi belum dipakai; dibahas dulu sebelum diubah.
- Ingest dan geo-processor kemungkinan mati sejak ±21 Okt (celah data kedua). Titik api tertutup arsip NRT hanya untuk kalibrasi; `ts.hotspot` tidak diisi ulang.
- **DNS WSL putus-nyambung** (2026-11-09): `resolv.conf` manual (`1.1.1.1`, `8.8.8.8`, `options use-vc`) kadang tidak menjawab sama sekali, padahal `ping 1.1.1.1` lancar; saat dicek ulang, UDP dan TCP sama-sama berhasil. Bila terulang, jalankan `cek-dns.py` di titipan saat gagal untuk membedakan UDP dan TCP sebelum mengubah apa pun.
- Mailpit gagal start di `make up` (`ports are not available … 127.0.0.1:1025 … /forwards/expose returned unexpected status: 500`); cek `netsh interface ipv4 show excludedportrange protocol=tcp` di Windows.
- B2 terbukti aktif (backup 2026-11-09). **Belum dicek** (perlu login): status Grafana Cloud setelah trial habis.
- `modcache-pecahan/` di titipan masih berisi `golang.org/x/net` v0.58.0; workspace asisten memakai clone `golang/{net,crypto,sys,term,text,sync}` dan `go.mod` x/tools lewat `replace` di `go.work` sementara. Jalankan `ekspor-modcache.sh` setelah `go.mod` x/net v0.62.0 ter-commit.

### Fase 1e-3c-1a: arsip FIRMS dan laporan kalibrasi titik api

Keputusan lengkap di ADR 0023. Alat ini mengambil arsip dan menulis bahan keputusan; ambang Waspada/Siaga dan saringan sumber panas tetap dipilih di 1e-3c-1b setelah data asli terlihat. Yang dicek sebelum kode ditulis: keyakinan VIIRS "tinggi" hanya piksel jenuh (aturan Waspada PRD kemungkinan jarang terpenuhi), kolom `type` (vegetasi/gunung api/sumber tetap) hanya ada di arsip SP, dan **pengiriman data S-NPP berhenti 2 Nov 2026**.

| Bagian   | Isi                                                                                                                                                                                                                                                                                                                                                                                         | Terverifikasi di workspace asisten                                                                                                                                                    |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Domain   | `domain/fire`: produk SP, `Satellites` (pasangan SP/NRT per wahana), `SourceType`, `ValidateArchive` (tanpa batas umur); `domain/firecluster`: jarak haversine, sumber panas tetap (`FindStatic`, sel 0,005° + tetangga, syarat persisten/malam/type FIRMS), pengelompokan kejadian berantai 2 km/24 jam (`Cluster`), tingkat per jendela 24 jam (`Evaluate`, satuan deteksi atau lintasan) | Coverage 100% dan 99,6%; `FuzzClusterLinked` (setiap pasangan terhubung satu kejadian, setiap kejadian terhubung), `FuzzEvaluateMonotone` (menambah deteksi tidak menurunkan tingkat) |
| Adapter  | `firms.ParseArchive` (SP dan NRT, kolom `type` opsional, ID ganda dan masa depan ditolak); pembacaan header dipakai bersama `Parse`                                                                                                                                                                                                                                                         | Coverage 97,9%; fixture NRT asli 24 Sep tetap lulus                                                                                                                                   |
| Arsip    | `app/firearchive`: ketersediaan produk, rencana SP lalu NRT per wahana, potongan 5 hari di grid tetap, cache final di `.cache/fire-archive`, status MAP_KEY tiap 20 request (berhenti di 60%), ulang 403/429/5xx dengan jeda bertingkat, 400/401 berhenti                                                                                                                                   | Coverage 97%; FIRMS tiruan (teks batas transaksi, 403, 429, 503, status tidak dikenal, kuota tidak pulih, batal), key tidak muncul di pesan                                           |
| Laporan  | `app/firethreshold`: inventaris per wahana per tahun, sebaran bulanan, sumber tetap, lima varian aturan, 25 kejadian terbesar, uji kebakaran tercatat; CSV + GeoJSON sumber tetap                                                                                                                                                                                                           | Coverage 98,8%; data sintetis (kilang, Ciremai 2019, Papandayan); 300 ribu titik acak dianalisis ±4 dtk                                                                               |
| Perintah | `make fire-threshold` (`-plan`, `-offline`, `-max-requests`, `-from`, `-satellites`); `docs/calibration/kebakaran-tercatat.csv` (9 kebakaran 2019–2024 dari berita)                                                                                                                                                                                                                         | Coverage 86,8%; FIRMS tiruan ujung ke ujung: ±310 request, jalan ulang 0 request dan laporan identik, `-offline` tanpa key                                                            |
| Repo     | ADR 0023 (catatan di ADR 0013), README, Makefile, fuzz baru di Makefile dan CI                                                                                                                                                                                                                                                                                                              | golangci-lint 2.13.2 bersih, semua test ingest `-race`                                                                                                                                |

Terverifikasi 2026-10-20/21 (`9f1aaec`, `b034e0b`, lalu `113225c` untuk Go 1.27.3): arsip diambil dengan `fire-threshold.exe` dari PowerShell karena WSL tidak menjangkau FIRMS lewat IPv4; 3.055 potongan, 82.290 deteksi, 0 ditolak, 45 kali menunggu kuota (pemakaian tertahan ±3.000/5.000). Saat ditulis, alat belum pernah menyentuh FIRMS asli (tidak terjangkau dari workspace, MAP_KEY hanya di `.env`). Bentuk jawaban `mapkey_status` tidak didokumentasikan; bila tidak dikenali, alat tetap jalan tanpa pemeriksaan kuota (hanya mengandalkan galat 403/429).

### Langkah di WSL (1e-3c-1a)

```bash
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/terapkan-fase-1e-3c-1a.sh"   # salin, cek hash, make check, commit
git push
make fire-threshold ARGS=-plan        # satu request; cetak rentang tiap produk dan jumlah request
make fire-threshold                   # ±2.900 request, 1–2 jam; aman dihentikan (Ctrl+C) dan diulang
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/kemas-arsip-firms.sh"       # cache → titipan untuk asisten
```

Yang dilaporkan: keluaran `-plan` (rentang SP/NRT tiap produk), baris ringkasan akhir (potongan, deteksi, baris ditolak, pemakaian MAP_KEY), dan apakah ada pesan menunggu kuota. Hasil `docs/calibration/titik-api.md`, `sumber-panas-tetap-32.csv`, `.geojson` belum di-commit; asisten menyetel aturan dari cache yang dikemas, lalu hasil akhirnya ikut commit 1e-3c-1b.

### Temuan yang perlu ditindaklanjuti (1e-3c-1a)

- **S-NPP berhenti 2 Nov 2026.** Konektor `firms-viirs-snpp-nrt` akan sukses dengan 0 deteksi; dibuang di 1e-3c-1b. Aturan Siaga berbasis jumlah deteksi harus dinilai tanpa S-NPP (varian V2 dan V5 di laporan).
- Titik kebakaran tercatat adalah perkiraan dari nama lokasi (puncak gunung, objek OSM untuk TPA Sarimukti), radius 3–7 km. Bila ingin lebih tepat, cek di peta lalu ubah `kebakaran-tercatat.csv`; jalan ulang `-offline` gratis.
- Syarat sumber tetap (≥ 12 hari, ≥ 3 tahun, ≥ 6 bulan, ≥ 20% malam) belum diuji dengan data asli; risiko terbesar adalah pembakaran jerami yang berulang di dataran rendah utara (Indramayu, Karawang, Subang) ikut tersaring, atau kawah dan industri yang jarang terdeteksi tidak tersaring.

### Fase 1e-2b-3: retensi arsip dan cadangan harian ke Backblaze B2

Keputusan lengkap di ADR 0022. Oracle Object Storage diganti Backblaze B2 karena pendaftaran Oracle gagal terus di verifikasi kartu; tujuan cadangan berupa URL S3 generik, jadi bisa pindah ke Oracle nanti. Ukuran arsip diukur dulu dengan `ukur-arsip.sh` (titipan): 25 Sep–2 Okt 67.860 objek / 95,0 MiB, `bmkg-prakiraan` ±94% objek dan ±72% byte, proyeksi 24 jam ±37 MiB/hari (±13 GiB/tahun) tanpa retensi.

| Bagian   | Isi                                                                                                                                                                                                                                                                                                                                                                                                           | Terverifikasi di workspace asisten                                                                                                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Domain   | `domain/archivebundle` (kunci `<konektor>/<YYYY>/<MM>/<DD>.p<n>.tar.zst` + `.p<n>.n<objek>.idx.json.zst`, indeks dengan SHA-256 payload dan bundel, validasi), `domain/retention` (aturan per konektor dalam hari UTC, minimum 8 hari, konektor tanpa aturan disimpan selamanya; bawaan prakiraan 14, USGS dan Open-Meteo cuaca/udara 30, sungai/hujan 90)                                                    | Coverage 95,6% dan 100%; `FuzzParse` (kunci kanonik), `FuzzExpiredMonotone`                                                                                                                                                         |
| Use case | `app/archivebackup`: `Backup` (hari UTC yang sudah ditutup, tenggang 15 menit; hari yang jumlah objeknya sama dengan nama indeks dilewati tanpa unduhan; objek baru jadi bagian berikutnya; bundel dibaca ulang sebelum indeks ditulis; pecah di 48 MiB), `Verify`, `Restore` (gzip identik byte per byte), `Prune` (hapus hanya kunci yang ada di indeks cadangan hari itu, dry-run bawaan, batas per jalan) | Coverage 90,5%; titik galat di setiap langkah, bundel/indeks diubah atau hilang, bagian terlambat, bundel yatim tidak ditimpa                                                                                                       |
| Adapter  | `ports.ArchiveDeleter` (fsarchive juga menghapus folder tanggal kosong, s3archive `DeleteObject`), subtest Delete di `archivetest` (ikut jalan terhadap Garage asli di job CI `archive`), `s3archive.Check` jatuh ke `ListObjectsV2` bila `HeadBucket` 403 (key B2 terbatas bucket), S3 tiruan `DenyHeadBucket`                                                                                               | Test adapter `-race`                                                                                                                                                                                                                |
| Perintah | `archive backup`, `backup-verify` (bawaan dua hari terakhir, `-all`), `restore` (`-from` wajib, `-into`), `prune` (`-apply`, `-retention`, `-max-delete`); env `ARCHIVE_BACKUP_URL`, `ARCHIVE_BACKUP_S3_*`, `ARCHIVE_RETENTION`; `make archive-backup`, `archive-backup-verify`, `archive-restore`, `archive-prune`, `archive-maintain`, `backup-setup`                                                       | Arsip asli 1 Okt (13.416 objek, 20,0 MiB gzip, 128,4 MiB mentah) → 15 bundel 2,4 MiB dalam ±5 dtk; jalan ulang 0 bagian (±0,1 dtk); verify 13.416 objek utuh; restore ke folder: kunci sama dan 13.416 berkas identik byte per byte |
| B2       | `scripts/b2-setup.sh`: master key lewat prompt terlihat + konfirmasi, sesi CLI `b2` di folder sementara, bucket privat SSE-B2, key hanya bucket itu + awalan `arsip/` dengan `listBuckets,listFiles,readFiles,writeFiles` (tanpa hapus), ditulis ke `.env` tanpa dicetak; panduan `docs/setup/backblaze-b2.md`                                                                                                | Skrip diuji dengan CLI `b2` tiruan (urutan perintah, `.env` mode 600, berhenti bila key sudah terisi); shellcheck bersih. Sintaks CLI dicek di source `Backblaze/B2_Command_Line_Tool`                                              |
| Cluster  | CronJob `archive-maintenance` (01.20 UTC, init container backup → verify → prune, image ingest), NetworkPolicy (Garage 3900 + HTTPS internet), izin masuk Garage, Secret `siaga-arsip-cadangan` dari `make secrets-prod` (awalan `/laptop/` → `/produksi/`)                                                                                                                                                   | kustomize 5.7.1 + kubeconform 0.7.0 strict (lokal 32, prod 28 resource valid); `prod-secrets.sh` diuji dengan sops 3.13.3 + age 1.3.2 (isi terdekripsi benar, jalan kedua tidak berubah)                                            |
| Repo     | ADR 0022 (catatan di ADR 0014 dan 0017), README, `.env.example`, `docs/setup/secrets.md`, fuzz baru di Makefile dan CI, `klauspost/compress` jadi dependensi langsung (versi dan `go.sum` sama)                                                                                                                                                                                                               | golangci-lint 2.13.2 bersih, semua test ingest `-race`, prettier                                                                                                                                                                    |

Zstd dengan jendela 32 MiB dipilih setelah membandingkan: gzip -9 per tar ±9,8 MiB, zstd 2,4 MiB untuk hari yang sama (USGS 3,5 MiB → 32 KiB karena feed 2 harinya berulang). Proyeksi B2 bila 24 jam: ±2 GiB/tahun, jadi tidak ada lifecycle di B2 (ditinjau di 8 GB). Lifecycle Garage v2.3.0 sebenarnya ada (`Expiration` + `Prefix`), tetapi tidak bisa mensyaratkan objek sudah dicadangkan.

### Verifikasi di WSL (1e-2b-3)

Terverifikasi 2026-10-02: commit `2e9822c..16cd8dc` di-push (termasuk dua perbaikan prompt `b2-setup.sh`: `6b3d050` isian key terlihat + galat jelas, `16cd8dc` abaikan baris kosong dan tempelan liar), CI hijau (run #27 untuk `16cd8dc`; run `2e9822c` dan `6b3d050` dibatalkan karena tersusul commit berikutnya).

- `make backup-setup` sukses: bucket `siaga-cadangan-ac1236`, application key `siaga-cadangan-laptop`.
- `make archive-backup` pertama: 105 bagian (hari 24 Sep–1 Okt UTC); jalan ulang 0 bagian baru.
- `make archive-backup-verify ARGS=-all`: 105 bagian, 57.836 objek utuh, 0 rusak.
- `make archive-prune` (dry-run) saat itu 0 kedaluwarsa.

Langkah yang dijalankan (untuk referensi):

```bash
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/terapkan-fase-1e-2b-3.sh"   # salin, cek hash, make check, commit
git push
make test-integration      # TestGarage kini juga menguji Delete ke Garage asli
make k8s-check             # overlay prod kini berisi CronJob archive-maintenance
make backup-setup          # sekali; docs/setup/backblaze-b2.md
make archive-backup && make archive-backup-verify ARGS=-all && make archive-prune
```

Uji pulih (`archive-restore` ke `/tmp/pulih` lalu replay `-strict`) belum dilaporkan; jalankan sebagai uji pulih bulanan pertama (ADR 0022 butir 11).

### Sesi 20 Okt 2026: ingest mati 18 hari, Docker Desktop, prune pertama

- **Celah data**: ingest dan geo-processor mati sejak 2 Okt ±21.20 WIB sampai 20 Okt (±18 hari). Yang bisa diisi ulang: titik api lewat arsip FIRMS (1e-3c, sumber arsip menjangkau jauh ke belakang), gempa lewat katalog USGS/BMKG bila dibutuhkan kalibrasi. Yang hilang permanen: OpenAQ (pengisian ulang maks 7 hari), CAP BMKG, prakiraan BMKG/Open-Meteo vintage 3–19 Okt (prakiraan masa lalu tidak bisa diambil lagi).
- **Docker Desktop v4.96.0**: `make up` gagal karena `docker-credential-desktop.exe` tidak ada di `PATH` WSL. Diperbaiki dengan membuang `credsStore` dari `~/.docker/config.json` (cadangan `config.json.bak`), lalu image `siaga-postgres` dibangun ulang. Volume data utuh. Dicatat di `docs/setup/windows-wsl2.md` bagian 6.
- `make archive-backup`: 16 bagian baru untuk 2 Okt (177,2 MiB mentah → 3,2 MiB). `backup-verify -from 2026-10-02 -to 2026-10-02`: 16 bagian, 18.268 objek utuh, 0 rusak.
- **Prune pertama** (`-apply`): `bmkg-prakiraan` 71.476 objek / 76,6 MiB dihapus (cutoff 6 Okt), 0 belum dicadangkan. Garage kini 4.628 objek / 29,6 MiB.
- Status lain: CI `16cd8dc` hijau (dicek dari halaman Actions publik, 20 Okt). **Belum dicek** (perlu login, asisten tidak masuk ke akun): pemakaian bucket B2 di web B2 (perkiraan dari ukuran bundel ±25 MiB) dan status Grafana Cloud setelah trial habis ±9 Okt (seharusnya turun ke Free; dashboard kosong 3–19 Okt karena ingest mati).

Perbaikan dari temuan sesi ini (patch `fix-arsip`, lihat Berikutnya):

1. `archive backup-verify` tanpa `-from`/`-to`/`-all` kini memeriksa **dua hari terbaru yang ada di cadangan** (`-latest N`, use case `VerifyLatest`), bukan dua hari kalender terakhir. Sebelumnya, setelah ingest mati, `make archive-maintain` memverifikasi 0 bagian tanpa peringatan. Keluaran menyebut rentangnya: `(2 hari terbaru di cadangan: 2026-10-01 s.d. 2026-10-02)`.
2. `archive prune` mencetak kemajuan ke stderr: jumlah objek kedaluwarsa di awal, setiap 5.000 objek, dan setiap konektor-hari selesai (misal `… bmkg-prakiraan 2026-09-24 selesai (1/12 hari): 8120/71476 objek, 8120 dihapus, 0 belum dicadangkan`).
3. Masalah `credsStore` Docker Desktop, DNS WSL, dan "Catastrophic failure" dikumpulkan di `docs/setup/windows-wsl2.md` bagian 6.

### Temuan yang perlu ditindaklanjuti (1e-2b-3)

- **Belum ada metrik cadangan di dashboard.** `archive` mencetak laporan saja; status CronJob di produksi terlihat dari Job yang gagal. Bila perlu, tambah metrik OTel (umur cadangan terakhir per konektor) saat fase 8.
- **Key B2 laptop dipakai juga untuk Secret produksi** sampai bootstrap fase 2; saat itu buat key kedua khusus cluster dengan `KEY_NAME=siaga-cadangan-produksi TARGET=produksi bash scripts/b2-setup.sh` (kosongkan dulu baris `ARCHIVE_BACKUP_*`, atau jalankan di salinan `.env`).
- **Oracle Always Free juga rencana VM produksi fase 2**; kegagalan verifikasi kartu membuat rencana itu berisiko. Perlu dicari alternatif VM gratis sebelum fase 2.
- Batas gratis B2 tidak konsisten antar-dokumen resmi (halaman harga 2026: Class B/C gratis; artikel bantuan 2022: 2.500/hari). Rancangan memakai yang lebih ketat; tinjau pemakaian di web B2 setelah seminggu.
- `backup-verify` tanpa `-connectors` mendaftar seluruh cadangan (±12 ribu kunci/tahun bila 24 jam); masih murah, tetapi bisa dibatasi per hari bila Class C menjadi masalah.

### Fase 1e-3b-2b: kejadian banjir dari debit GloFAS dan indeks hujan sub-DAS

Keputusan lengkap di ADR 0021 (melanjutkan ADR 0020 butir 4, 5, 8, 9). Koreksi bias hanya untuk rasio p98 `seamless_v4`/reanalisis di bawah 0,90 (saat ini hanya Nanjung: Siaga 378,7 → 329,5 m³/s); tiga titik hilir Jatiluhur dibatasi Siaga karena debit model di sana tidak tahu operasi waduk.

| Bagian   | Isi                                                                                                                                                                                                                                                                                                                                                    | Terverifikasi di workspace asisten                                                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Kontrak  | `siaga.raw.v1.CatchmentRainfallForecast` (hujan per jam rata-rata sub-DAS, `cell_count`) di `raw.rain.openmeteo`; `siaga.hazard.v1.FloodDetail` (indikator, ambang, `FloodDay` per hari: debit median/P75/maks, akumulasi 3/6/24 jam, jendela penentu, "kemungkinan")                                                                                  | buf lint + breaking; generate Go + TS; test TS (round trip, JSON `hazard.flood`)                                                                                               |
| Ingest   | `domain/catchment` (CSV sub-DAS, bobot, `Areal` = `threshold.WeightedMean` yang sama dengan `make rain-threshold`); konektor `openmeteo-hujan` (47 sel `ecmwf_ifs`, `cell_selection=nearest`, kemarin..+3 hari, tiap 3 jam, 376 lokasi/hari); `sitelist.ForProvinces` + salinan `catchments_32.csv`                                                    | Coverage 95–100%; rekaman asli 47 sel 2026-10-02 (`testdata/hujan-sub-das-47.json`, jumlah per sel dicocokkan); `TestOpenMeteoQuota` 3.888 lokasi/hari; test drift salinan CSV |
| Domain   | `domain/flood` (geo-processor): ambang (koreksi, batas tingkat), penilaian debit (median, naik maks satu dari P75, maks hanya tampilan, tanpa ensemble pakai `river_discharge`), indeks hujan (puncak harian 3/6/24 jam WIB, maks Siaga, seri → jendela terpanjang), horizon hari ini..+3, kejadian (ID, kedaluwarsa 24 jam, judul, ringkasan, digest) | Coverage 98,9%; fuzz `FuzzDayMaxSumMatchesCalibration` (sama dengan `threshold.DailyMaxSum` ingest), `FuzzLevelMonotone`                                                       |
| Ambang   | `adapters/calibration` (CSV disematkan, salinan persis `docs/calibration` lewat `make calibration-copy`, periode + jumlah + SHA-256), migrasi `00007_flood.sql` (`ref.discharge_threshold` dengan kolom ambang efektif, `ref.rainfall_threshold`, `hazard.flood`, `flood_day`, `flood_site`, titik `catchment` di `ts.site`); sinkronisasi saat start  | Coverage 97,4%; migrasi naik-turun-naik; `TestFloodStoreSyncThresholds` (sisip, ubah, hapus, tanpa perubahan)                                                                  |
| Use case | `app/floods`: satu kejadian aktif per titik, buka saat ≥ Info, perbarui tiap keluaran baru, akhiri 24 jam setelah keluaran terakhir ≥ Info, abaikan keluaran yang tidak lebih baru, putaran kedaluwarsa tiap menit; outbox `hazard.flood.created/updated/expired`                                                                                      | Coverage 95,8%; `TestFloodStoreLifecycle`, `TestFloodRainfallInDatabase`, `TestFloodConstraints` (PostgreSQL asli, titik uji `uji-banjir`, ambang asli dipulihkan)             |
| Consumer | `geo-processor-rain-openmeteo` (simpan ke `ts.weather_forecast`), `geo-processor-hazard-flood-discharge`, `geo-processor-hazard-flood-rain`; titik tanpa ambang → DLQ; `/status` bagian `flood_consumers` dan `flood_calibration`                                                                                                                      | `TestEndToEnd` kini juga hujan 3 × 7 mm → Siaga sub-DAS uji, debit uji → Siaga, 48 baris hujan tersimpan; `TestTraceFromRawToHazard` lulus                                     |
| Repo     | ADR 0021 (catatan di ADR 0020 butir 4), `docs/events.md`, README, Makefile (`calibration-copy`, fuzz baru), CI fuzz, `banjir-tercatat.csv` + banjir Bandung Mei 2021                                                                                                                                                                                   | golangci-lint 2.13.2 bersih di 4 modul, semua test `-race`, prettier, redocly                                                                                                  |

Ambang asli (dari commit `c0f4545`) dinilai terhadap prakiraan `ecmwf_ifs` asli 2026-10-02: Cirasea Waspada 4 Okt (3 jam 11,3 mm), Cihaur Waspada 4–5 Okt (24 jam ±27 mm), Citarik dan Cikapundung Info, tiga sub-DAS lain di bawah Info. Prakiraan debit asli belum dinilai (Open-Meteo hanya terjangkau lewat browser).

### Verifikasi di WSL (1e-3b-2b)

Terverifikasi 2026-10-02: commit `8848fc8..ee75b44` di-push, CI hijau. `make check`, `make up migrate` (00007), `make test-integration` lulus; `make flood-threshold` dari cache 0 panggilan.

- Uji `bandung-2021`: Majalaya, Dayeuhkolot, dan Nanjung semuanya Bahaya pada 2021-05-24.
- Setelah ingest + geo dijalankan ulang 2 Okt 11.47 WIB: Cirasea dan Cihaur Waspada (puncak 4 Okt), Cikapundung dan Citarik Info; belum ada kejadian debit (musim kemarau, tidak ada titik ≥ p80).
- Query verifikasi sesuai: Nanjung koreksi 0,87 (Siaga 329,5 m³/s), hilir Jatiluhur/Karawang/muara `max_level` 3, 21 ambang hujan, 7 sub-DAS `ecmwf_ifs` di `ts.series`, 38 titik sungai dinilai di `hazard.flood_site`.
- ingest dan geo-processor dibiarkan jalan terus di WSL dengan kode terbaru.

Langkah yang dijalankan (untuk referensi):

```bash
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/terapkan-fase-1e-3b-2b.sh"   # salin, cek hash, make check, commit
make up migrate        # migrasi 00007
make test-integration  # termasuk TestFlood* dan TestEndToEnd (banjir)
make flood-threshold   # dari cache, 0 panggilan; ambang-banjir.md kini memuat uji banjir Bandung Mei 2021, CSV tidak berubah
git add docs/calibration && git commit -m "chore(ingest): perbarui laporan ambang banjir dengan banjir Bandung 2021"
git push
make ingest            # terminal 1; /status :8081 berisi openmeteo-hujan
make geo               # terminal 2; log start "ambang banjir diselaraskan" (38 titik debit, 7 sub-DAS)
```

Setelah ±5 menit, `make psql`:

```sql
SELECT site_id, siaga_m3s, correction, max_level FROM ref.discharge_threshold WHERE correction < 1 OR max_level < 4 ORDER BY 1;
-- nanjung 329,5 / 0,87 / 4; hilir-jatiluhur, karawang, muara max_level 3
SELECT count(*) FROM ref.rainfall_threshold;   -- 21
SELECT site_id, model, last_fetched_at FROM ts.series WHERE site_id LIKE 'catchment:%' ORDER BY 1;   -- 7 baris ecmwf_ifs
SELECT e.status, e.level, f.indicator, f.site_id, f.outlook_level, f.peak_date, e.expires_at
  FROM hazard.event e JOIN hazard.flood f ON f.event_id = e.id ORDER BY e.updated_at DESC LIMIT 20;
```

Saat consumer banjir pertama kali jalan, stream `RAW` dibaca dari awal (7 hari): keluaran debit lama yang mencapai Info membuka kejadian yang langsung berakhir (`created` lalu `expired`), jadi wajar ada beberapa kejadian `expired` bertanggal lampau.

### Temuan yang perlu ditindaklanjuti (1e-3b-2b)

- **Banjir bandang hulu kecil** (Garut 2016) tidak tertangkap debit GloFAS. Sub-DAS hulu Cimanuk bisa ditambah ke indeks hujan dengan cara yang sama (±8 lokasi per 3 jam per sub-DAS); belum dikerjakan.
- **Kejadian banjir belum punya area dan wilayah terdampak**; aturan "≤ 2 km dari sungai" dihitung alert-engine (fase 3). Poligon sub-DAS bisa dibangun dari unit HydroBASINS bila frontend butuh.
- Setiap keluaran baru menerbitkan `updated` selama kejadian aktif (waktu terima dan nilai per hari berubah); alert-engine harus mengirim push hanya saat tingkat naik.
- Rasio bias dihitung ulang tiap kalibrasi tahunan; periode tumpang tindih yang makin panjang bisa membuat titik lain ikut dikoreksi tanpa mengubah kode.
- Berita yang dicek untuk hari hujan terbesar: 24 Mei 2021 malam (Pikiran Rakyat: Dayeuhkolot, Baleendah, tol Purbaleunyi) cocok dengan Citarik/Ciwidey/Ciminyak; 9 Feb 2019 malam (kumparan: banjir bandang Pasir Jati, Cilengkrang) cocok dengan Cirasea; 6 Des 2019 sore (Antara: banjir bandang Kertasari) cocok dengan Cikapundung/Cihaur. Dua artikel detik (Majalaya 23 Feb 2018, Baleendah 27 Apr 2017) tidak cocok tanggalnya dengan hari hujan terbesar.

### Fase 1e-3b-2a: ambang banjir persentil dan indeks hujan sub-DAS

Keputusan lengkap di ADR 0020. Temuan dari Open-Meteo asli (dicek lewat browser di laptop, 1 Okt) yang mengubah rencana: reanalisis `consolidated_v4` berisi **1997-01-01 sampai 2025-05-31** (bukan 1984 sampai Juli 2022), ERA5-Land tidak berisi hujan, arsip `ecmwf_ifs` mulai 2017 di sel yang sama dengan prakiraannya, dan `cell_selection` bawaan tidak memilih sel terdekat.

| Bagian         | Isi                                                                                                                                                                                                                                                                                                                                                              | Terverifikasi di workspace asisten                                                                                                                                                            |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Domain         | `domain/threshold`: persentil (metode 7), ambang naik tegas, tingkat 0–4, puncak tahunan, puncak harian akumulasi N jam (`DailyMaxSum`), rata-rata berbobot                                                                                                                                                                                                      | Coverage 100%; `FuzzDailyMaxSum` (dibanding definisi brute force), `FuzzLevel` (tingkat tidak turun saat nilai naik)                                                                          |
| Deret historis | `app/reanalysis`: Source (model, variabel, satuan, harian/per jam, periode), Loader dengan cache per sel, titik uji, batas kuota berbobot, `cell_selection=nearest`, cek satuan/langkah/sel/kelengkapan ≥ 99%; adapter `reanalysiscache` (tulis atomik); `openmeteo.ParseHourly` dan kolom `Unit`                                                                | Coverage 98,8%; sumber tiruan `openmeteotest` (batch, jeda, batas habis lalu lanjut dari cache, tulis ulang cache identik, sel/satuan/langkah salah, data bolong, titik uji kosong 1 request) |
| Ambang debit   | `make flood-threshold` (`cmd/flood-threshold`, `app/floodthreshold`): 38 sel, `consolidated_v4` 1997–2024 → `docs/calibration/ambang-banjir-32.csv` + `ambang-banjir.md`; uji `banjir-tercatat.csv` (Garut 2016 di dalam sampel, Bekasi 2025 di luar sampel, Pamanukan 2026 dengan `seamless_v4`); rasio p98 `seamless_v4`/reanalisis 2022-08..2024-12 per titik | Coverage 96%; biner dijalankan terhadap server Open-Meteo tiruan (Python) dengan 38 titik asli                                                                                                |
| Indeks hujan   | `docs/calibration/sub-das-citarum-hulu.csv` (7 sub-DAS dari HydroBASINS lev12, 47 sel `ecmwf_ifs`, bobot luas); `make rain-threshold` (`cmd/rain-threshold`, `app/rainthreshold`): puncak harian akumulasi 3/6/24 jam 2017–2024 → `ambang-hujan-sub-das.csv` + `.md`                                                                                             | Coverage 96%; biner terhadap server tiruan: 11 request (titik uji + 10 × 5 sel), jalan kedua 0 request dan CSV identik                                                                        |
| river-snap     | `ReanalysisStart` 1997-01-01                                                                                                                                                                                                                                                                                                                                     | Test lama lulus                                                                                                                                                                               |
| Repo           | ADR 0020, README, Makefile                                                                                                                                                                                                                                                                                                                                       | —                                                                                                                                                                                             |

Terverifikasi 2026-10-01: kode `5e54c80`, ADR 0020 + HANDOFF `d75fdf3`, ambang asli `c0f4545` (di-push). `make check` hijau; jalan kedua `flood-threshold`/`rain-threshold` 0 panggilan dari cache.

- **Uji kejadian**: Bekasi 2025 (di luar sampel) Siaga di `bekasi-kota`, `bekasi-p2c`, `cileungsi`, Waspada di `cikeas`; Pamanukan 2026 Siaga; Garut 2016 hanya Waspada (banjir bandang tidak tertangkap debit harian).
- **Rasio p98 seamless/reanalisis**: Nanjung 0,87 (satu-satunya di bawah 0,9), Majalaya 0,92, Dayeuhkolot 0,93, sisanya 0,94–1,06. Keputusan koreksi di ADR 0021.
- Citarum hilir Jatiluhur, Karawang, dan muara diatur waduk; ambangnya kurang bisa dipercaya (dibatasi Siaga di ADR 0021).

### Fase 1e-3b-1: pemilihan sel titik sungai dari reanalisis GloFAS

| Bagian     | Isi                                                                                                                                                                                                                                                                         | Terverifikasi di workspace asisten                                                                                                                                                              |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| river-snap | Debit rata-rata periode acuan reanalisis `consolidated_v4` 2020-07-01..2022-06-30 (730 hari, bobot ±5,2 per lokasi), bukan jendela prakiraan 14 hari; flag `-model`, `-from`, `-to`, `-cache`, `-max-calls` (bawaan 4.500); `make river-snap ARGS=…`                        | Test app 96,4%, domain 98,5%, `-race`; golangci-lint 2.13.2 bersih                                                                                                                              |
| Cache      | `.cache/river-snap/glofas-<model>-<dari>-<sampai>.json` per titik permintaan (sel dijawab, rata-rata 4 desimal, hari berisi), disimpan setelah tiap request; jalan ulang tanpa kuota                                                                                        | Server Flood tiruan dengan 38 titik asli: 816 titik permintaan unik; berhenti di `-max-calls 60` lalu dilanjutkan dari cache; jalan ketiga dari cache tanpa request dan `rivers_32.csv` identik |
| Pengaman   | Titik uji satu lokasi saat cache kosong (`ErrEmptyReanalysis` bila tanpa debit), jumlah hari per lokasi harus sama dengan periode, sel < 90% hari berisi tidak dipakai, maks 200 panggilan per request dan 400 per menit, request terakhir dipotong supaya pas dengan batas | Test unit (model kosong, hari kurang, sel jarang, batas habis di tengah dan tepat di awal, cache periode lain, galat checkpoint)                                                                |
| Repo       | ADR 0019, catatan di ADR 0011 butir 5, README, Makefile                                                                                                                                                                                                                     | —                                                                                                                                                                                               |

Belum pernah menyentuh Open-Meteo asli (tidak terjangkau dari workspace). Nama model `consolidated_v4` dan rumus bobot berasal dari source Open-Meteo (temuan 1e-1); titik uji pertama memastikannya dengan satu panggilan.

### Verifikasi di WSL (1e-3b-1)

Terverifikasi 2026-09-30, commit `5f9d217` di-push:

- `make river-snap` jalan pertama: 816 titik permintaan, 23 request, ±4.255 panggilan Open-Meteo tanpa 429; titik uji lolos, jadi `models=consolidated_v4` dan rumus bobot benar. 10 titik bertanda (laporan 24 Sep: 17).
- Jalan kedua: 816 dari cache, 0 panggilan, `git diff` tidak bertambah. Hasil jalan pertama di-commit sebagai `8955ef2`.

### Penetapan titik sungai (1e-3b-1)

Semua titik bertanda dan titik yang dulu pindah (ADR 0019, Konteks) ditelusuri dari debit sel kandidat di peta pemeriksaan: debit sel hilir kira-kira sama dengan jumlah sel hulunya, jadi arah aliran dan pemisahan sungai bisa dibaca dari angkanya. 14 titik ditetapkan dengan radius 0 di `docs/calibration/titik-sungai-32.csv` (catatan per titik ada di sana):

- **Ciliwung dan Cisadane** berjalan sejajar di barat Bogor: Cisadane di kolom 106.725 (8,0 → 9,7 → 15,4 → 19,4 → barat ke 56–61), Ciliwung di kolom 106.775 (Katulampa 11,3 → 13,6 → 15,7 → … → 27,4 di batas Jakarta). `cisadane-bogor`, `ciliwung-bogor`, dan `ciliwung-depok` dipindah ke kolom masing-masing; sel lama Depok ternyata alur Bekasi.
- **Kali Bekasi**: GloFAS baru menggabungkan alur barat (Cikeas) dan alur timur (Cileungsi) di -6.125, 106.975 (53,9), ±12 km di utara Bekasi kota. `bekasi-kota` dipasang di sel gabungan itu; `bekasi-p2c` di alur barat terdekat ke P2C (-6.325, 106.925), jadi hanya mewakili Cikeas. Ambang P2C perlu dibaca dengan catatan itu.
- `cilamaya-hilir` pindah dari sel Ciasem (107.675) ke sel Cilamaya (-6.225, 107.575); `citanduy-tasikmalaya` pindah dari cabang utara (Cimuntur) ke alur utama Citanduy (-7.325, 108.225).
- `cimanuk-muara` tetap di -6.375, 108.225: sel hilirnya (-6.325) sedikit lebih kecil dan akan bertanda `hilir-lebih-kecil`, hidrografnya sama.
- `citarum-majalaya`, `citarum-nanjung`, `cisanggarung-kuningan`, `cikeas`, `cileungsi`, `katulampa` diterima apa adanya dan dikunci.

Belum dicocokkan secara visual dengan alur OSM di geojson.io; bila kelak dicek dan berbeda, ubah baris CSV-nya lalu `make river-snap` (dari cache, hanya titik baru yang diminta).

### Fase 1e-3a: pengisian ulang OpenAQ, replay dari isi payload, peta titik sungai

| Bagian            | Isi                                                                                                                                                                                                                                                                                    | Terverifikasi di workspace asisten                                                                                                                                                             |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pengisian ulang   | Use case `app/aqbackfill` + perintah `backfill openaq` (`make backfill-openaq FROM= TO= STATIONS=`): daftar lokasi sekali, lalu `/v3/sensors/{id}/measurements` per sensor parameter SIAGA; satu event per nilai (`meta.connector = openaq-jam`), arsip `raw/openaq-jam/`; maks 7 hari | Rekaman asli 26 Sep dibandingkan dengan `ts.aq_observation`: waktu = akhir periode, nilai sama dengan `/measurements` (bukan `/hours`); perintah diuji dengan server OpenAQ tiruan + JetStream |
| Replay            | `app/replay` mendapat `MultiFeed` (beberapa awalan arsip) dan `PartialFeed` (isi terakhir per record lintas payload); feed `bmkg-prakiraan` (kode desa dari `lokasi.adm4`) dan `openaq-stasiun` (daftar + nilai terbaru); `stations.Observe` dipakai polling dan replay                | Isi event replay = isi event polling untuk rekaman asli prakiraan (3 desa) dan OpenAQ; `cmd/replay` memutar 11 payload ke JetStream                                                            |
| Peta titik sungai | `river-snap -geojson` (dipakai `make river-snap`): sel kandidat GloFAS per titik dengan debit relatif, sel terpilih, koordinat perkiraan, gaya simplestyle untuk geojson.io                                                                                                            | Test dengan sumber debit tiruan (kandidat unik, satu sel terpilih per titik)                                                                                                                   |
| Dashboard         | Panel "Target scrape": tanpa data abu-abu, merah hanya bila `up = 0`                                                                                                                                                                                                                   | Prettier; tampilan belum dilihat di Grafana                                                                                                                                                    |
| Image             | Biner `backfill` di image ingest (Makefile, Tiltfile, CI, uji asap)                                                                                                                                                                                                                    | —                                                                                                                                                                                              |
| Repo              | ADR 0018, README, `docs/events.md`, catatan ADR 0014                                                                                                                                                                                                                                   | —                                                                                                                                                                                              |

### Verifikasi di WSL (1e-3a)

Terverifikasi 2026-09-28: commit `9ae83a3..98854e2` di `main`, sudah di-push, CI hijau.

- `make archive-upload`: 0 disalin, 310 sudah ada (arsip lokal fase 1a–1d sudah di Garage).
- `make replay ARGS="-publish=false -strict"`: 37.342 payload dari 13 feed, 0 rusak, 0 gagal parse, 0 ditolak (`bmkg-prakiraan` 35.296 payload, `openaq-stasiun` 123 payload/82 event).
- `make backfill-openaq FROM=2026-09-26T12:00:00Z TO=2026-09-26T16:00:00Z`: 2 stasiun, 10 nilai terbit; `ts.aq_observation` kini berisi jam 14.00 UTC (sensor 17000275 = 51,6; 17620437 = 49,3), baris lain tidak berubah dan tidak ada yang bergeser.
- Dashboard diimpor ulang ke Grafana Cloud.
- FIRMS pulih: 4 produk sukses, 0 gagal sejak ingest start 28 Sep 18.42 WIB.
- `make river-snap` dijalankan ulang 28 Sep 22.16 WIB: 7 titik pindah sel tanpa perubahan file sumber. Hasil tidak di-commit; ditangani 1e-3b-1 (ADR 0019).

### Temuan yang perlu ditindaklanjuti (1e-3a)

- **Batas pengisian ulang 7 hari** mengikuti `series.MaxObservationAge` geo-processor. Celah yang lebih tua butuh batas itu dilonggarkan untuk pesan backfill (misal header khusus), belum dibutuhkan.
- Replay OpenAQ dengan `-from` di tengah hari bisa menolak nilai terbaru pertama (`ErrNoContext`) bila daftar lokasi terakhir diarsipkan sebelum `-from`. Wajar; putar dari awal hari atau sejak ingest start.
- Replay CAP pindah ke 1e-3c (lihat ADR 0018 butir 8).
- Ukuran arsip 28 Sep 20.21 WIB (±3,8 hari): 36.830 objek, 50,9 MiB, 37,0 MiB di antaranya `bmkg-prakiraan` (±34,7 ribu objek). Bahan keputusan retensi 1e-2b-3 (±13 MiB/hari, ±4,8 GiB/tahun tanpa retensi).
- FIRMS sempat timeout terus sejak 26 Sep 19.54 WIB sementara sumber lain jalan. Sudah pulih: `/status` 28 Sep 20.10 WIB menunjukkan keempat produk sukses (4 percobaan, 0 gagal sejak ingest start 18.42 WIB). Pantau panel keterlambatan sumber.

### Fase 1e-2b-2: Garage, OTel Collector, secret SOPS, dan default deny

| Bagian         | Isi                                                                                                                                                                                                                                                                                                              | Terverifikasi di workspace asisten                                                                                                                                                                                                                                                |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Garage         | `deploy/k8s/platform/garage`: StatefulSet satu node (`dxflrs/garage:v2.3.0`, `--single-node --default-bucket`), UID 65532, rootfs read-only, PVC meta 1 Gi + data 10 Gi, probe `/health`; ingest mengarsipkan ke `s3://siaga-arsip/raw?endpoint=http://garage:3900` dengan access key dari Secret `siaga-garage` | Kunci config (`compression_level = "none"`, `block_ram_buffer_max`) dan env `GARAGE_*` dicek di source v2.3.0 (mirror GitHub). **Belum pernah jalan di cluster**: image Garage tidak bisa ditarik di workspace                                                                    |
| OTel Collector | `deploy/k8s/platform/otel-collector`: `otelcol-k8s` 0.161.0, OTLP masuk dari layanan, scrape sidecar exporter NATS (`promExporter` di `nats-values.yaml`), `/metrics` Garage, dan metrik internal; kirim ke Grafana Cloud dengan kredensial dari Secret `siaga-otel-collector`                                   | Binary rilis 0.161.0 dengan config asli: `validate`, lalu end-to-end dengan nats-server 2.15.0 + prometheus-nats-exporter 0.20.2 + Garage tiruan (format `/metrics` dari dokumentasi v2.3.0) → pengganti Grafana Cloud (cek header auth) → Prometheus 3.15 OTLP; 56 seri platform |
| Secret SOPS    | `.sops.yaml` (recipient diisi otomatis, indentasi 2), `deploy/k8s/prod/secrets.enc.yaml` (`SopsSecret`, dibuat `make secrets-prod`), `make secrets-grafana`/`secrets-edit`/`secrets-check`, `scripts/sops-check.sh` di `k8s-check` dan CI; `dev-secrets.sh` membuat Secret dengan nama/key sama untuk k3d        | sops 3.13.3 + age 1.3.2: buat, jalankan ulang (tidak berubah), rotasi Grafana, round-trip dekripsi; `sops-check` menolak file plaintext dan campuran; gitleaks 8.30.1 bersih pada file terenkripsi; `dev-secrets.sh` diuji dengan kubectl tiruan                                  |
| NetworkPolicy  | `deploy/k8s/platform/networkpolicy`: `default-deny` + `allow-dns` untuk semua pod, policy NATS/nats-box dan CloudNativePG; policy Garage, Collector, ingest (diketatkan ke NATS/Garage/Collector/internet), geo-processor (PostgreSQL/NATS/Collector); overlay lokal `otel-collector-lokal`                      | Label pod chart NATS dicek di chart 2.15.0. **Belum pernah diterapkan di k3s**                                                                                                                                                                                                    |
| Integrasi      | Tilt (`dev-secrets`, `garage` port-forward 13900, `otel-collector`), `make otelcol-check`, job CI `manifests` (sops-check, validasi config Collector), baris dashboard "Platform di cluster" (6 panel), `OTLP_BIND` untuk Grafana lokal dari k3d, ADR 0017, panduan secret dan Grafana Cloud                     | kustomize 5.7.1 + kubeconform strict (32 dan 25 resource valid); Trivy 0.74 overlay prod tanpa CRITICAL/HIGH; actionlint bersih; semua query panel baru mengembalikan data di Prometheus uji; Prettier bersih                                                                     |

### Verifikasi di WSL (1e-2b-2)

Terverifikasi 2026-09-26/27: commit `5b4955c..92f294b` di `main` (termasuk perbaikan prompt `make secrets-prod` di `151baff`), CI hijau semua termasuk job Manifest Kubernetes (sops-check, validasi config Collector, kubeconform, Trivy). Secret produksi `deploy/k8s/prod/secrets.enc.yaml` berisi token Grafana Cloud `siaga-produksi` (belum dipakai sampai cluster produksi ada); laptop memakai token `siaga-laptop-2` di `.env`; token lama sudah dicabut. Kunci age pribadi ada di `~/.config/sops/age/keys.txt` dan salinannya di password manager.

Belum pernah dicoba, opsional: profil full `make k3d-up && make tilt`. Yang perlu diperhatikan: `garage` Ready, `otel-collector` Ready dan lognya tanpa galat ekspor, `geo-processor-migrate` selesai (bukti CloudNativePG lolos default deny, bagian paling berisiko), lalu nyalakan `ingest` manual dan pastikan log start `arsip payload aktif`. Setelah ±2 menit panel "Platform di cluster" terisi.

### Temuan yang perlu ditindaklanjuti (1e-2b-2)

- **sops-secrets-operator, kunci age cluster, CloudNativePG, NATS, dan Argo CD di produksi** dipasang saat bootstrap fase 2 (`sops updatekeys` setelah kunci cluster ditambahkan ke `.sops.yaml`).
- Lokal tetap memakai `dev-secrets.sh`, bukan SOPS dengan kunci lokal seperti di dokumen arsitektur (ADR 0017 butir 9).
- Default deny: setiap layanan baru wajib membawa NetworkPolicy dan ditambahkan ke daftar klien NATS/PostgreSQL/Garage. CloudNativePG di balik default deny paling berisiko; bila `siaga-db` tidak Ready setelah Tilt, cek dulu dengan `kubectl -n siaga delete networkpolicy siaga-db default-deny` lalu laporkan.
- Nama metrik counter Garage di Grafana Cloud diasumsikan `api_s3_request_counter_total` dan `block_bytes_written_total` (hasil terjemahan OTLP→Prometheus yang diuji dengan Prometheus 3.15); bila panel Garage kosong padahal target hidup, cek nama di Explore.
- Chart NATS di Tilt belum dipin versinya.

### Fase 1e-2b-1: image, job CI, dan manifest Kubernetes pipa data

| Bagian    | Isi                                                                                                                                                                                                                                                                                       | Terverifikasi di workspace asisten                                                                                                                                                         |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Dashboard | Panel "Keterlambatan sumber" dan "Sumber tepat waktu" mengukur umur data saat metrik dikumpulkan (`timestamp(x) - x`) plus kelebihan bila metrik berhenti datang; variabel tersembunyi `ekspor_metrik` = 60                                                                               | Prometheus 3.14 dengan data sintetis (kumpul tiap 60 dtk): autogempa sehat maks 0,13× (lama 2,1×), usgs gagal tetap naik, ingest mati → panel naik lalu "tepat waktu" 0% (lama kosong)     |
| Image     | `deploy/images/go/Dockerfile` (satu untuk semua layanan Go, `--target ingest`/`geo-processor`), cross-compile amd64/arm64, distroless static nonroot, `main.version` = commit, goose + `/migrations` di image geo-processor; `scripts/image-smoke.sh`, `make images`, `make images-smoke` | hadolint bersih. **Belum pernah di-build**: registry Docker dan daemon Docker tidak ada di workspace; build pertama di WSL (`make images-smoke`) dan CI                                    |
| CI        | Job `images` (matrix: build amd64, uji asap, Trivy CRITICAL/HIGH; di `main`: push multi-arch ke GHCR, SBOM + provenance, cosign keyless) dan `manifests` (kustomize + kubeconform + Trivy misconfig overlay prod)                                                                         | actionlint 1.7.12 bersih; checksum rilis kustomize 5.7.1 dan kubeconform 0.7.0 dicek                                                                                                       |
| Manifest  | `deploy/k8s/apps/ingest`, `apps/geo-processor` (Deployment, Service, NetworkPolicy, Job migrasi `geo-processor-migrate`), overlay `local` (Tilt) dan `prod` (image GHCR); Tilt membangun kedua image; `dev-secrets.sh` membuat Secret `siaga-ingest` dari `.env`                          | kustomize 5.7.1 build kedua overlay; kubeconform strict K8s 1.33 (16 + 9 resource valid); Trivy 0.74 config overlay prod tanpa CRITICAL/HIGH; `dev-secrets.sh` diuji dengan kubectl tiruan |
| Repo      | ADR 0016 (termasuk alasan Kustomize, bukan Helm chart per layanan), README                                                                                                                                                                                                                | —                                                                                                                                                                                          |

### Verifikasi yang perlu dijalankan di WSL (1e-2b-1)

```bash
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/terapkan-fase-1e-2b-1.sh"   # check, images-smoke, k8s-check, commit
git push                   # job CI images + manifests; di main: push image ke GHCR
```

Setelah CI hijau di `main`: buka github.com/ramirezzServer?tab=packages, pastikan `siaga-ingest` dan `siaga-geo-processor` publik (Package settings → Change visibility), lalu cek tanda tangan: `cosign verify ghcr.io/ramirezzserver/siaga-ingest:main --certificate-identity-regexp 'https://github.com/ramirezzServer/siaga/.*' --certificate-oidc-issuer https://token.actions.githubusercontent.com`.

Opsional, profil full (belum pernah dicoba): `make k3d-up && make tilt`; resource `geo-processor-migrate` harus selesai, lalu `geo-processor` Ready (Secret DB dari `dev-secrets.sh`, NATS dari chart). `ingest` dinyalakan manual dari dashboard Tilt; tanpa Garage di cluster ia tidak mengarsipkan payload.

Dashboard: salin ulang `deploy/observability/grafana/dashboards/siaga-pipa-data.json` ke Grafana Cloud (Import → Overwrite). Grafana lokal membacanya otomatis.

### Temuan yang perlu ditindaklanjuti (1e-2b-1)

- **Helm chart per layanan diganti Kustomize** (ADR 0016 butir 6); dokumen arsitektur perlu diselaraskan saat diperbarui.
- NetworkPolicy baru membatasi ingest dan geo-processor; default deny seluruh namespace menunggu policy NATS, Garage, dan Collector (1e-2b-2). Probe kubelet diasumsikan lolos NetworkPolicy k3s (kube-router mengizinkan lalu lintas dari node); pastikan saat profil full dicoba.
- Image dasar belum dipin digest; Renovate akan mengusulkan setelah GitHub App dipasang (utang lama).
- Import wilayah di cluster masih lewat port-forward dari laptop (`regions-import` di Tilt). Untuk produksi perlu Job yang mengunduh data batas wilayah (fase 2).

### Fase 1e-2a: OpenTelemetry dan dashboard pipa data

| Bagian        | Isi                                                                                                                                                                                                                                                                                   | Terverifikasi di workspace asisten                                                                                                                                                                                         |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Platform      | `otelx` (SDK dari env standar OTLP/HTTP, noop tanpa endpoint, resource `siaga/<layanan>`, metrik runtime Go, galat ekspor dibatasi), `natsx` (carrier header, span `send`/`process`, gauge stream dan consumer JetStream), `logx` (`trace_id`/`span_id`, handler OTLP tambahan)       | Exporter terhadap server OTLP tiruan (ketiga sinyal + header auth); `FuzzValidTraceParent` (sama dengan constraint database); trace melintasi NATS dalam proses                                                            |
| ingest        | Adapter `telemetry`: span per polling, per kode sapuan, per request HTTP (URL tersamar), per tulis arsip; histogram `http.client.request.duration`; gauge umur data, kegagalan beruntun, sisa anggaran; header `Siaga-Fetched-At` dan `traceparent` di `raw.*`; `ratelimit.Available` | Coverage adapter 99%; `FuzzAvailable`; `TestPublishPropagatesTrace`                                                                                                                                                        |
| geo-processor | Span consumer lanjut dari header, histogram pemrosesan/antrean/latensi pipa, span dan histogram per query (`pgx.QueryTracer`), `hazard.outbox.traceparent` (migrasi 00006) diteruskan relay, gauge outbox dan metrik dari statistik consumer                                          | `TestTraceFromRawToHazard` (PostgreSQL asli: trace `raw.*` → query → outbox → `hazard.quake.created`), `TestOutboxTraceParentAndBacklog`, migrasi naik-turun-naik                                                          |
| Grafana       | Profil Compose `obs` (`grafana/otel-lgtm:0.34.0`, Grafana di `:3300`, OTLP di `:4318`), `make obs-up`/`obs-down`, dashboard "SIAGA — Pipa data" (31 panel) di-provision, panduan Grafana Cloud                                                                                        | ingest + geo-processor jalan terhadap sumber tiruan, NATS, PostgreSQL, dan Prometheus 3.14 / Tempo 3.0.3 / Loki 3.7.8 (versi di image): semua query dashboard mengembalikan data, trace gempa lengkap 20 span dalam ±90 ms |
| Repo          | ADR 0015, `docs/events.md` (header), `docs/setup/grafana-cloud.md`, README, `.env.example`, target fuzz baru di `make fuzz` dan CI                                                                                                                                                    | —                                                                                                                                                                                                                          |

### Verifikasi yang perlu dijalankan di WSL (1e-2a)

```bash
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/terapkan-fase-1e-2a.sh"   # deps, check, commit
make up migrate        # migrasi 00006
make test-integration  # termasuk TestTraceFromRawToHazard
make obs-up            # unduh image otel-lgtm (±1 GB) lalu jalankan
# isi OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318 di .env, lalu:
make ingest            # terminal 1; log start: "trace":true,"metrics":true,"logs":true
make geo               # terminal 2
```

Buka http://127.0.0.1:3300 (dashboard "SIAGA — Pipa data" jadi halaman utama). Setelah ±5 menit: panel keterlambatan sumber terisi semua konektor, dan tabel "Trace gempa terbaru" berisi trace yang bisa diklik (menu Explore → Tempo juga bisa mencari `{name="poll bmkg-autogempa"}`). Tampilan panel di Grafana 13 belum pernah dilihat asisten (hanya query-nya yang diuji), jadi laporkan panel yang kosong atau berantakan.

### Temuan yang perlu ditindaklanjuti (1e-2a)

- **Keputusan retensi arsip masih menunggu data seminggu** (temuan 1e-1); pindah ke 1e-2b bersama backup ke Oracle Object Storage. Panel "Arsip payload mentah" kini menunjukkan byte per detik yang ditulis.
- Pesan `hazard.*.expired` dari putaran kedaluwarsa tidak punya trace induk (putaran berjalan di luar pemrosesan pesan); span penerbitannya menjadi root sendiri.
- Bridge log (`otel/log`, `otel/sdk/log`, `otlploghttp`, `otelslog`) masih v0.x di OpenTelemetry Go; API-nya bisa berubah saat Renovate menaikkan versi.
- `elapsed` di log polling tercetak dalam nanodetik (JSON bawaan `slog.Duration`), sama dengan utang `/status`; histogram `siaga_ingest_poll_duration_seconds` sudah dalam detik.
- Metrik server NATS dan Garage belum dikumpulkan (butuh collector di cluster, 1e-2b).

### Fase 1e-1: arsip di Garage dan replay dari arsip

| Bagian         | Isi                                                                                                                                                                                                                               | Terverifikasi di workspace asisten                                                                                                                              |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Garage         | Service `garage` v2.3.0 di Compose lite (`--single-node --default-bucket`, `deploy/compose/garage.toml`), bucket `siaga-arsip`, awalan `raw/`; rahasia dan access key di `.env`; `make env` menambah variabel baru ke `.env` lama | `make-env.sh` diuji untuk `.env` baru, `.env` lama, dan `.env` lengkap. Garage asli belum pernah jalan (image Docker tidak terjangkau dari workspace)           |
| Port + adapter | `ports.ArchiveReader`/`ArchiveStore`; `s3archive` (aws-sdk-go-v2, Content-MD5, checksum CRC `WhenRequired`); `fsarchive` bisa `Get`/`List`; `archiveurl` (`INGEST_ARCHIVE_URL` = folder, `file://`, atau `s3://…?endpoint=`)      | Uji kesesuaian bersama `archivetest` untuk folder dan S3 tiruan dalam proses (paginasi, galat 500, retry); uji integrasi Garage ditulis tetapi belum dijalankan |
| Domain         | `domain/archivekey` (bentuk kanonik kunci, batas rentang waktu), `emit.Unarchive` (gzip + SHA-256)                                                                                                                                | `FuzzParse`; coverage 97%                                                                                                                                       |
| Replay         | Use case `app/replay` + perintah `replay` (11 feed satu payload, gabung urut waktu ambil, FetchMeta asli, `-speed`, `-publish=false`, `-strict`, `-json`)                                                                         | Coverage 99%; `FuzzRunOrdered`; `cmd/replay` memutar rekaman asli BMKG/USGS/FIRMS ke JetStream dalam proses, replay kedua 0 pesan baru                          |
| Alat arsip     | Use case `app/archivetool` + perintah `archive` (`ls`, `verify`, `cp`); `make archive-ls`, `archive-verify`, `archive-upload`, `replay`                                                                                           | Salin folder → S3 tiruan → folder, verifikasi objek rusak dan kunci asing                                                                                       |
| Ingest         | Arsip dibuka dan dicek sebelum polling pertama (gagal start bila Garage mati atau kredensial salah); `INGEST_ARCHIVE_DIR` lama tetap diterima                                                                                     | `TestConfigArchive`, `TestOpenArchive`                                                                                                                          |
| Repo           | ADR 0014, README, `docs/events.md`, `.env.example`, job CI `archive` (Garage asli + uji integrasi), dua target fuzz baru                                                                                                          | —                                                                                                                                                               |

### Verifikasi yang perlu dijalankan di WSL (1e-1)

```bash
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/terapkan-fase-1e-1.sh"   # deps, check, commit
make up                # menambah variabel Garage ke .env lalu menjalankan Garage
docker compose -f deploy/compose/compose.lite.yaml --env-file .env exec garage /garage bucket info siaga-arsip
make test-integration  # kini juga TestGarage (uji kesesuaian terhadap Garage asli, >1.000 objek)
make archive-upload    # pindahkan arsip lokal fase 1a–1d ke Garage (aman diulang)
make ingest            # log harus menyebut "arsip payload aktif" lokasi s3://siaga-arsip/raw/
make archive-ls        # setelah beberapa menit: objek bertambah per konektor
make replay ARGS="-publish=false -strict"   # semua payload yang bisa diputar harus terbaca
```

Uji replay ke NATS sungguhan sebaiknya di stack terpisah atau setelah `make reset` (lihat ADR 0014, Konsekuensi).

### Temuan yang perlu ditindaklanjuti (1e-1)

- **Kuota Open-Meteo ternyata dibagi jumlah variabel.** Kode Open-Meteo (`calculateQueryWeight`): bobot per lokasi = max(1, hari/14 × variabel/10). Reanalisis GloFAS 1984–2022 dengan satu variabel (`river_discharge`, `models=consolidated_v4`) hanya ±102 panggilan per titik (±3.900 untuk 38 titik), bukan ±1.000 per titik seperti catatan 1d-1. Backfill cukup beberapa menit (batas 600/menit), bukan berhari-hari.
- **Replay CAP, prakiraan BMKG, dan OpenAQ belum bisa**: konteks request (entri RSS, kode desa di URL, gabungan daftar lokasi + nilai terbaru) tidak ada di kunci arsip. Perlu metadata objek sebelum alert-engine fase 3 (T3 butuh replay CAP).
- **Ukuran arsip belum diukur.** Sapuan prakiraan BMKG kemungkinan penyumbang terbesar; lihat `make archive-ls` setelah seminggu, lalu putuskan retensi di 1e-2.
- Errorlint di workspace asisten dibangun dari mirror GitHub v1.8.0 (v1.9.0 hanya di Codeberg yang diblokir); CI memakai golangci-lint 2.13.2 resmi, jadi temuan errorlint versi baru baru terlihat di CI.

### Fase 1d-2: OpenAQ dan NASA FIRMS

| Bagian   | Isi                                                                                                                                                                                                                                              | Terverifikasi di workspace asisten                                                                                      |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Kontrak  | `siaga.raw.v1.AirQualityObservation` (stasiun + nilai terbaru per sensor), `FireDetection` (+ enum `FireConfidence`); subjek `raw.aq.openaq`, `raw.fire.firms`                                                                                   | buf lint, generate Go + TS, test TS                                                                                     |
| Ingest   | Use case `stations` (daftar lokasi → `/latest` hanya untuk stasiun aktif yang `datetimeLast`-nya berubah), adapter `openaq`, konektor `firms-*` (4 produk NRT, CSV, jendela 2 hari), domain `airquality`, `fire`, `area`; key opsional lewat env | Coverage domain + app 97–100%; `FuzzClean`, `FuzzParseFIRMS`, `FuzzParseOpenAQ`; `TestPlanKeyedSources`                 |
| Rahasia  | `ports.Request.Header` dan `Secrets`; `httpfetch` menyamarkan key di galat `url.Error` dan isi respons; `Request.Redacted()` di pesan galat use case                                                                                             | `TestFetchSecrets`, `TestListFailures`; gitleaks 8.30.1 bersih (key palsu di test sengaja berentropi rendah)            |
| Database | `00005_ts_observation.sql`: `ts.site` jenis `station`, `ts.station`, `ts.series` dataset `aq_observation`, hypertable `aq_observation` dan `hotspot` (ID dicek sama dengan isi), tampilan `aq_observation_current`, `hotspot_recent`             | Naik-turun-naik dengan data; `TestObservationStoreLifecycle`, `TestHotspotStoreLifecycle`, `TestObservationConstraints` |
| Consumer | `geo-processor-aq-openaq`, `geo-processor-fire-firms` → use case `timeseries` (`Observation`, `Hotspot`)                                                                                                                                         | `TestEndToEnd` kini juga menguji keduanya, pesan ulangan, dan DLQ                                                       |
| Repo     | ADR 0013, `docs/events.md`, README, `.env.example`, target fuzz baru di `make fuzz` dan CI                                                                                                                                                       | —                                                                                                                       |

Status: ter-commit di `70b4700`, CI hijau. Replay di workspace asisten dengan rekaman asli: ingest `-once` terhadap server tiruan membaca 31 lokasi OpenAQ dan hanya mengirim 2 request `/latest` (dua stasiun aktif), lalu menerbitkan 2 stasiun dan 162 titik panas (VIIRS SNPP 30, NOAA-20 72, NOAA-21 57, MODIS 3; tanpa penolakan). geo-processor menyimpan semuanya tanpa galat dan DLQ kosong; 147 titik panas jatuh di desa Jawa Barat (terbanyak Kab. Sukabumi, Tasikmalaya, Sumedang), sisanya di Banten/Jawa Tengah/laut. Key tidak ada di arsip maupun log.

Perbaikan kecil di luar 1d-2: `TestEndToEnd` sesekali gagal karena putaran kedaluwarsa gempa 2001 bisa berjalan sebelum laporan USGS diproses (revisi 3, bukan 2); kini revisi yang diharapkan dihitung dari urutan pesan `expired`.

### Verifikasi 1d-2 di WSL

```bash
bash "/mnt/c/KULIAH/PROJECT CODE/siaga-titipan/terapkan-fase-1d-2.sh"   # deps, check, migrasi 00005, test integrasi, commit
# isi OPENAQ_API_KEY dan FIRMS_MAP_KEY di .env, lalu:
make ingest            # terminal 1; cek http://127.0.0.1:8081/status: openaq-stasiun dan firms-*
make geo               # terminal 2; cek http://127.0.0.1:8082/status bagian series_consumers
```

Setelah jalan: `psql` → `SELECT station_name, provider, parameter, unit, value, observed_at FROM ts.aq_observation_current ORDER BY 1;` dan `SELECT product, count(*), max(detected_at) FROM ts.hotspot_recent GROUP BY 1;`.

### Temuan yang perlu ditindaklanjuti (1d-2)

- **OpenAQ nyaris kosong untuk Jawa Barat.** Dari 31 lokasi di kotak, hanya 2 yang melapor dalam 48 jam: AirGradient "Griya Tugu Asri" (Depok, PM2,5) dan "BMKG 1" (Jakarta, di luar Jawa Barat). Tidak ada stasiun aktif di Bandung Raya; 7 lokasi tanpa `datetimeLast`, sisanya mati sejak 2016–2026. Koreksi bias dan interpolasi fase 4 praktis bergantung pada CAMS; sesuai risiko "Sensor OpenAQ di Bandung sedikit" di dokumen arsitektur, dan perlu dipertimbangkan sumber sensor gratis lain sebelum fase 4.
- **Kotak Jawa Barat ikut menutup Jakarta dan sebagian Banten.** Stasiun dan titik panas di luar provinsi tetap disimpan dengan `region_code` NULL. Wajar untuk konteks asap lintas batas; saring dengan `region_code LIKE '32.%'` bila hanya perlu Jawa Barat.
- MODIS kadang mendeteksi di kawasan padat (rekaman: dua dari tiga titik MODIS di Kab. Bandung dan Kab. Sumedang, keyakinan 58–60%); sebagian titik panas VIIRS/MODIS di perkotaan adalah atap panas atau industri, bukan kebakaran. Relevan saat kalibrasi ambang titik api di fase 1e.
- **Ambang tingkat titik api** belum dipakai; `hazard.fire.*` menunggu arsip FIRMS (fase 1e).
- Backfill jam yang terlewat saat ingest mati (`/v3/sensors/{id}/hours`) belum ada; masuk fase 1e.

### Fase 1d-1: Open-Meteo dan deret waktu `ts.*`

| Bagian                | Isi                                                                                                                                                                                                                                                 | Terverifikasi di workspace asisten                                                                                        |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Kontrak               | `siaga.raw.v1.ModelSite`, `GridWeatherForecast`, `AirQualityForecast`, `RiverDischargeForecast`; subjek `raw.forecast.openmeteo`, `raw.aq.openmeteo`, `raw.flood.openmeteo`                                                                         | buf lint, buf breaking terhadap `bfd3099`, generate Go + TS identik dengan CI                                             |
| Ingest                | Konektor `openmeteo-cuaca` (grid 0,25°, per jam), `openmeteo-udara` (CAMS, per jam), `openmeteo-sungai` (GloFAS, 6 jam); satu request untuk semua titik, jendela tanggal UTC tetap; `domain/series` (variabel, satuan, batas); anggaran `openmeteo` | Coverage domain + app 95–100%; `FuzzParse` (openmeteo); payload asli 2026-09-24; `TestOpenMeteoQuota` (3.512 lokasi/hari) |
| Titik pantau          | `make grid-list` (70 simpul dari batas desa, `import-regions -grid-out`), `make river-snap` (sel GloFAS alur utama terdekat, laporan `docs/calibration/titik-sungai.md`), sumber `docs/calibration/titik-sungai-32.csv`                             | `river-snap` dijalankan terhadap rekaman asli sel di sekitar 38 titik                                                     |
| Domain `series` (geo) | Invarian titik, deret, langkah, urutan ensemble dalam presisi `real`                                                                                                                                                                                | Coverage 99%; `FuzzWeatherValidate`                                                                                       |
| Database              | `00004_ts_series.sql`: `ts.site`, `ts.series`, hypertable `weather_forecast`, `aq_forecast`, `river_discharge` (columnstore 7 hari, retensi 1 tahun), tampilan `*_current`                                                                          | Naik-turun-naik; `TestSeriesStoreLifecycle`, `TestSeriesConstraints`                                                      |
| Consumer              | `geo-processor-forecast-bmkg`, `-forecast-openmeteo`, `-aq-openmeteo`, `-flood-openmeteo` → use case `timeseries` → `SeriesStore` (satu transaksi per pesan, `unnest`)                                                                              | `TestEndToEnd` kini juga menguji keempat subjek, pesan ulangan, dan DLQ                                                   |
| Repo                  | ADR 0011–0012, `docs/events.md`, README, `.env.example`, target fuzz baru di `make fuzz` dan CI                                                                                                                                                     | —                                                                                                                         |

Replay di workspace asisten: ingest `-once` terhadap server tiruan (rekaman Open-Meteo 2026-09-24 dan prakiraan BMKG dari 1c) menerbitkan 70 + 70 + 38 titik Open-Meteo dan 3 desa BMKG (2 kode lain 404); geo-processor menyimpan 6.720 baris cuaca grid, 6.720 baris udara, 532 baris debit, 60 baris prakiraan BMKG, DLQ kosong. 48 dari 70 simpul grid dan 36 dari 38 titik sungai berada di dalam desa `ref.region`.

### Verifikasi 1d-1 di WSL

```bash
make deps              # go.sum ingest/geo-processor (patch tidak membawa go.sum)
make check             # lint + test semua modul
make up migrate        # migrasi 00004 (butuh TimescaleDB di image, sudah ada sejak fase 0)
make test-integration  # termasuk TestSeriesStoreLifecycle dan TestEndToEnd (gempa + cuaca + deret waktu)
make fuzz              # opsional, ±12 menit (23 target × 30 detik)
make grid-list         # harus tanpa diff di services/ingest/internal/adapters/sitelist/data/grid025_32.txt
make ingest            # terminal 1
make geo               # terminal 2; cek http://127.0.0.1:8082/status bagian series_consumers
```

Setelah jalan beberapa menit: `psql` → `SELECT dataset, model, count(*), max(last_fetched_at) FROM ts.series GROUP BY 1, 2;` (harus ada `weather/best_match` 70, `air_quality/cams_global` 70, `discharge/glofas_v4` 38, dan `weather/bmkg` bertambah sejalan sapuan prakiraan). Consumer `geo-processor-forecast-bmkg` membaca stream `RAW` dari awal, jadi prakiraan BMKG yang sudah terbit sejak 1c langsung tersimpan.

### Temuan yang perlu ditindaklanjuti (1d-1)

- **17 dari 38 titik sungai perlu diperiksa manual** (tanda di `docs/calibration/titik-sungai.md`). Koordinat awal adalah perkiraan dari nama lokasi, dan debit musim kemarau kecil membuat alur utama sulit dibedakan (misal Cikeas dan Ciliwung di Depok memakai sel yang sama, dan beberapa titik muara jatuh di sel yang debitnya lebih kecil dari titik hulunya). Cara: buka sel di peta OSM, tulis koordinat sel yang benar di `docs/calibration/titik-sungai-32.csv` dengan radius 0 dan catatan asal verifikasinya, lalu `make river-snap`. Titik bertanda belum boleh dipakai untuk ambang banjir.
- **Batas Open-Meteo 600/menit dihitung per lokasi.** Rekaman pertama kena HTTP 429 tanpa `Retry-After`. Polling rutin memakai 178 lokasi sekaligus; `river-snap` membatasi diri 400 lokasi/menit. Jangan menjalankan `river-snap` dua kali bersamaan.
- **Ambang banjir belum ada.** Persentil reanalisis GloFAS 1984–2022 (±102 panggilan per titik, lihat temuan 1e-1); masuk fase 1e-3. `hazard.flood.*` belum diterbitkan.
- **Grid 70 simpul**, bukan ±120 seperti perkiraan dokumen arsitektur: hanya sel yang menyentuh desa Jawa Barat.
- **CAMS global** memberi PM2,5 ±135 µg/m³ di Bandung pada 00 UTC rekaman; wajar sebagai model mentah, bahan koreksi bias fase 4.
- Temuan 1c masih terbuka: rekaman CAP Jawa Barat asli, kalibrasi `WEATHER_MIN_COVERAGE`, cek `not_found` sapuan prakiraan BMKG; dari 1b: rumus radius dirasakan dan recall deduplikasi 98,5%.

### Fase 1c: peringatan dini cuaca (CAP) dan prakiraan adm4

Konektor `bmkg-cap` (RSS → CAP id + en) dan sapuan `bmkg-prakiraan` (5.957 desa, jalur prioritas rendah di anggaran BMKG), kejadian `weather` dari rantai pesan CAP dengan wilayah terdampak dari irisan poligon, `hazard.weather.created|updated|expired` (ADR 0009–0010).

### Fase 1b: geo-processor gempa

Consumer durable + DLQ, deduplikasi BMKG–USGS terkalibrasi (ADR 0007–0008), `hazard.event`/`event_source`/`impact_region`/`outbox`, wilayah terdampak, `hazard.quake.created|updated|expired`, alat kalibrasi (`make calibrate-dedup`).

### Fase 1a: ingest gempa

Kontrak `siaga.raw.v1`, stream `RAW`/`HAZARD`, layanan ingest dengan konektor BMKG `autogempa`, `gempaterkini`, `gempadirasakan` dan USGS `2.5_day`, perekam payload (`make ingest-record`). Detail di ADR 0006 dan `docs/events.md`. Status CI commit `e396d6f` belum dicek asisten (workspace tidak bisa membuka API GitHub).

### Fase 0: fondasi

| Bagian           | Isi                                                                                                | Terverifikasi                                                                                         |
| ---------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Monorepo         | go.work, pnpm + Turborepo, Makefile, lefthook, commitlint, Renovate, editorconfig                  | `make doctor`, `make check`, hook pre-commit dan commit-msg jalan                                     |
| Database         | Image PostgreSQL 17 (PostGIS, TimescaleDB, h3, pgvector, pg_trgm), bootstrap role + schema         | Image di-build di laptop dan CI; Trivy tanpa temuan CRITICAL di paket Debian                          |
| Migrasi          | `services/geo-processor/migrations/00001_ref_region.sql`                                           | Naik-turun-naik lulus di CI                                                                           |
| Importer wilayah | Domain, parser dump SQL, use case, adapter pgx, CLI                                                | Unit test + fuzz (coverage domain + app 92–97%), test integrasi lulus, 6.612 wilayah Jawa Barat masuk |
| Kontrak          | Proto `siaga.common.v1`, `siaga.hazard.v1`; OpenAPI Core API 0.1.0                                 | buf lint, Redocly lint, generate Go + TS; CI memastikan kode hasil generate sesuai kontrak            |
| Paket TS         | `@siaga/contracts`, `@siaga/api-client`                                                            | Lint strict, typecheck, test, build lulus                                                             |
| Dev lokal        | Compose lite, k3d config, Tiltfile, manifest CNPG/Valkey/Mailpit/NATS                              | Compose lite jalan (`make up`); profil full k3d + Tilt belum pernah dijalankan                        |
| CI               | `.github/workflows/ci.yml` (secret scan, Go, TS, kontrak, klien Dart, database, Trivy, commitlint) | Hijau. Job commitlint hanya jalan di pull request, jadi belum pernah teruji                           |

## Lingkungan kerja

- Repo kerja: `~/code/siaga` di WSL2 Ubuntu 24.04. Jangan bekerja di `/mnt/c/...` (lambat, file watcher Tilt tidak jalan).
- GitHub: `github.com/ramirezzServer/siaga` (publik), login lewat `gh`.
- `C:\KULIAH\PROJECT CODE\siaga` adalah clone kedua untuk dibuka dari Windows. Perbarui dengan `git -C "/mnt/c/KULIAH/PROJECT CODE/siaga" pull --ff-only`; jangan diedit bersamaan dengan repo WSL.
- Versi alat: Go 1.27.3 (minimum bahasa 1.26, ADR 0005; `go.work` meminta toolchain ini, jadi Go lama di WSL mengunduhnya otomatis), Node 22, pnpm 10.28.0 lewat corepack, golangci-lint 2.15.0, gitleaks 8.30.1.
- **DNS WSL**: DNS tunneling WSL (resolver `10.255.255.254`) tidak jalan di laptop ini. `/etc/wsl.conf` berisi `[network] generateResolvConf = false`, dan `/etc/resolv.conf` tetap berisi `nameserver 1.1.1.1`, `nameserver 8.8.8.8`, `options use-vc`. Bila `go mod download`, `docker pull`, atau ingest tiba-tiba timeout setelah WSL dijalankan ulang, cek dulu isi `/etc/resolv.conf`.
- **Docker Desktop**: sebelum `wsl --shutdown`, Quit Docker Desktop dulu. Kalau tidak, integrasi WSL Docker gagal dengan "Catastrophic failure" saat WSL hidup lagi.
- Cadangan arsip: akun Backblaze B2 (region US West); bucket dan key dibuat `make backup-setup` (docs/setup/backblaze-b2.md). Master key B2 tidak disimpan di repo atau `.env`.
- Jaringan laptop bisa berpindah (Wi-Fi ke paket data); koneksi WSL bisa putus beberapa jam tanpa galat yang jelas (celah data 26 Sep 20.42–22.55 WIB). Celah OpenAQ ditutup dengan `make backfill-openaq`; sumber lain (prakiraan, Open-Meteo) memperbarui diri di polling berikutnya.

## Utang kecil yang diketahui

- Compose lite memakai `nats:2.11-alpine`, sedangkan test memakai server 2.15 dalam proses. Replay 1c dan 1d-1 sudah dijalankan dengan binary `nats-server` 2.11.9 tanpa masalah; naikkan image saat Renovate aktif.
- `/status` geo-processor menampilkan ambang dengan durasi dalam nanodetik (JSON bawaan `time.Duration`). Kosmetik; rapikan saat dashboard Grafana dibuat.
- Renovate sudah dikonfigurasi (`renovate.json`) tetapi GitHub App Renovate belum dipasang di repo.
- Runner `ubuntu-latest` pindah ke Ubuntu 26 mulai 2026-10-19; run pertama sesudahnya (`b034e0b`, 20 Okt) hijau di semua job kecuali `images`, yang merah karena CVE baru (lihat di bawah), jadi peralihan runner aman.
- **Trivy `images` merah 20 Okt** oleh CVE HIGH baru di Go stdlib 1.27.1 (CVE-2026-78667 net/http Range, CVE-2026-78669 HTTP/2 SETTINGS, CVE-2026-97031 crypto/tls ECH; perbaikan di 1.27.2) dan `golang.org/x/net` v0.58.0 (CVE-2026-78669, perbaikan v0.60.0). Diperbaiki dengan toolchain 1.27.3 (rilis 19 Okt, juga perbaikan crypto/x509) dan `x/net` v0.60.0. golangci-lint 2.13.2 (dibangun dengan go1.27.0) tidak bisa membaca export data go1.27.3 (`export data version 5 is greater than maximum supported version 4`), jadi lokal dan CI naik ke 2.15.0 (0 temuan di 4 modul). Akan berulang setiap ada CVE Go baru selama Renovate belum aktif; pemeriksaan cepatnya: job `images` merah dengan tabel `gobinary`.
- Profil full (`make k3d-up tilt`) belum pernah dicoba. Bila CloudNativePG menolak image, lihat ADR 0002.
- `.trivyignore.yaml` mengecualikan CVE-2025-68121 untuk gosu sampai 2027-03-31; setelah itu CI merah dan harus ditinjau ulang.

## Berikutnya: sisa Fase 1 (pipa data)

Target demo fase 1: dashboard Grafana berisi data live semua sumber.

- [x] **1a** Kontrak `raw.*`, stream `RAW`/`HAZARD`, ingest dengan konektor gempa BMKG + USGS, perekam payload.
- [x] **1b** geo-processor gempa: consumer durable + DLQ, deduplikasi BMKG–USGS terkalibrasi (ADR 0007–0008), `hazard.event`/`event_source`/`impact_region`/`outbox`, wilayah terdampak, `hazard.quake.created|updated|expired`.
- [x] **1c** BMKG CAP nowcast (RSS + dokumen CAP id/en) dan sapuan prakiraan adm4 (5.957 desa, jalur prioritas rendah 50/menit di anggaran BMKG) (ADR 0009). geo-processor: kejadian `weather` dari rantai pesan CAP, wilayah terdampak dari irisan poligon (ADR 0010).
- [x] **1d-1** Open-Meteo (cuaca grid 0,25°, kualitas udara CAMS, debit GloFAS 38 titik) dan schema `ts` (`site`, `series`, hypertable `weather_forecast`, `aq_forecast`, `river_discharge`), consumer `raw.forecast.bmkg` → `ts.weather_forecast` (ADR 0011–0012).
- [x] **1d-2** OpenAQ v3 (stasiun dalam kotak Jawa Barat tiap 15 menit, `X-API-Key`) → `raw.aq.openaq` → `ts.aq_observation`; NASA FIRMS (VIIRS/MODIS NRT, satu kotak tiap 30 menit, MAP_KEY) → `raw.fire.firms` → `ts.hotspot`; key opsional di `.env`, disamarkan di galat dan log (ADR 0013). Menunggu rekaman asli.
- [x] **1e-1** Arsip payload mentah ke Garage (Compose lite, adapter S3, `INGEST_ARCHIVE_URL`), perintah `archive` (ls, verify, cp) dan `replay` dari arsip ke NATS urut waktu ambil (ADR 0014). Garage dan ingest ke Garage terverifikasi; `make archive-upload` dan `make replay ARGS="-publish=false -strict"` masuk verifikasi 1e-3a.
- [x] **1e-2a** OpenTelemetry di ingest dan geo-processor (trace lewat header `traceparent` NATS dan kolom outbox, metrik sumber/kuota/antrean/latensi/query, log OTLP), Grafana lokal `make obs-up` dan dashboard pipa data, panduan Grafana Cloud (ADR 0015). Terverifikasi di WSL; dashboard jalan di Grafana Cloud.
- [x] **1e-2b-1** Image ingest dan geo-processor (satu Dockerfile, amd64 + arm64, distroless nonroot), job CI `images` (uji asap, Trivy, push GHCR + SBOM + cosign di `main`) dan `manifests`, manifest Kustomize ingest + geo-processor + Job migrasi dengan overlay local/prod, panel keterlambatan dashboard tanpa jeda ekspor (ADR 0016). Terverifikasi di WSL; CI hijau dan paket GHCR publik.
- [x] **1e-2b-2** Garage satu node di cluster (ingest mengarsipkan langsung), OTel Collector `otelcol-k8s` (satu-satunya pemegang token Grafana Cloud, scrape metrik NATS dan Garage), secret produksi dalam satu `SopsSecret` terenkripsi age (`make secrets-prod`, sops-secrets-operator di fase 2), NetworkPolicy default deny namespace, baris dashboard platform (ADR 0017). Terverifikasi di WSL; CI hijau.
- [x] **1e-2b-3** Retensi arsip per konektor lewat `archive prune` yang hanya menghapus objek yang sudah dicadangkan, cadangan harian ke Backblaze B2 (bukan Oracle: pendaftaran gagal di verifikasi kartu) sebagai satu `tar.zst` + indeks per konektor per hari, `backup-verify`, `restore`, CronJob `archive-maintenance`, `make backup-setup` (ADR 0022). Terverifikasi di WSL; CI hijau; prune pertama 20 Okt.
- [x] **1e-3a** Pengisian ulang jam OpenAQ (`backfill openaq`, nilai mentah, maks 7 hari), replay prakiraan BMKG dan OpenAQ dengan konteks dari isi payload (`MultiFeed`, `PartialFeed`), peta GeoJSON pemeriksaan titik sungai, panel "Target scrape" abu-abu saat kosong (ADR 0018). Terverifikasi di WSL.
- [x] **1e-3b-1** river-snap memilih sel dari debit rata-rata reanalisis `consolidated_v4` 2020-07..2022-06 dengan cache, titik uji, dan batas kuota berbobot (ADR 0019); 14 titik ditetapkan dari penelusuran debit sel GloFAS. Terverifikasi di WSL.
- [x] **1e-3b-2a** `make flood-threshold` (persentil debit harian reanalisis `consolidated_v4` 1997–2024 per titik, uji kejadian tercatat, rasio bias `seamless_v4`) dan `make rain-threshold` (7 sub-DAS Citarum Hulu dari HydroBASINS, puncak harian akumulasi hujan 3/6/24 jam arsip ECMWF IFS 2017–2024) (ADR 0020). Terverifikasi di WSL; ambang asli di `c0f4545`.
- [x] **1e-3b-2b** Konektor hujan sub-DAS (`ecmwf_ifs`, 47 sel, tiap 3 jam), ambang di geo-processor (skema `ref`, constraint DB), tingkat debit median + p75 (naik paling banyak satu) dan indeks hujan (maks Siaga), `hazard.flood.created|updated|expired` dengan kedaluwarsa 24 jam (ADR 0020 butir 4, 5, 8, 9; ADR 0021). Terverifikasi di WSL; CI hijau.
- [x] **1e-3c-1a** `make fire-threshold`: arsip FIRMS SP lalu NRT per wahana 2012–kemarin dengan cache potongan 5 hari dan pengaman kuota MAP_KEY, sumber panas tetap, varian aturan tingkat, uji 9 kebakaran tercatat (ADR 0023). Terverifikasi di WSL (arsip lewat Windows); CI hijau.
- [x] **1e-3c-1b** Saringan sumber tetap disetel (139 sumber), aturan V4 (Waspada tinggi atau ≥ 2 lintasan, Siaga ≥ 5 deteksi, tanpa S-NPP), `hazard.fire.created|updated|expired` di geo-processor (saringan disematkan, kedaluwarsa 24 jam, acuan bersama dengan firecluster), konektor S-NPP dibuang (ADR 0023). Terverifikasi di WSL; CI hijau (`dad5e27`).
- [x] **1e-3c-2a** `make dedup-labels`: set berlabel T4 dari ISC Bulletin 2021–Okt 2024 (DJA vs NEIC per kejadian ISC) + 10 pasangan arsip real-time, presisi/recall dengan `Rule.Match` dan simulasi `Settle` (ADR 0024). Terverifikasi di WSL; CI hijau (`212f156`).
- [x] **1e-3c-2c** Ambang lintas sumber 20 dtk (60 dtk untuk M ≥ 6), 150 km, 1,3 dari set berlabel ISC: recall 99,7%, presisi 99,9%; laporan dengan semua FP dan pembanding satu parameter (ADR 0025), PRD diselaraskan. Terverifikasi di WSL (`4a99e85`).
- [x] **1e-3c-2b** Radius dirasakan R = 10^(0,35M + 0,46) dari arsip `gempadirasakan` BMKG (gazetir Kemendagri semua tingkat, jarak ke tepi wilayah) dan DYFI USGS sebagai pemeriksa, `make felt-radius` (ADR 0026). Terverifikasi di WSL (`a6aef0f`).
- [x] **1e-3c-3** Replay CAP: RSS, dokumen id, dan terjemahan dipasangkan lagi (`identifier` = `guid`, jendela terjemahan 1 menit) menjadi pesan yang sama dengan polling, diuji bolak-balik dengan Poller asli; `replay -compare` membandingkan ID pesan replay dengan stream RAW (ADR 0027). Terverifikasi di WSL (`5265daf`): arsip penuh 447 payload terbaca, `-compare` 22 Nov cocok 10/10. Dokumen CAP basi (file id belum ditimpa untuk pesan baru) diambil ulang oleh Poller, bukan diterbitkan sebagai pesan lama (ADR 0028, `e904e0f`); dua peringatan 27 Sep/20 Okt hilang sebelum fix.

Catatan tertunda (dari sesi 28 Sep, di luar fase):

- Profil full (`make k3d-up && make tilt`) belum pernah dicoba; CloudNativePG di balik default deny paling berisiko.
- Runner `ubuntu-latest` pindah ke Ubuntu 26 mulai 2026-10-19 (lihat Utang kecil).

Titik pantau sungai (38 titik GloFAS + 7 sub-DAS indeks hujan) dan aturan tingkat peringatan ada di PRD, bagian Sungai yang dipantau dan Aturan bisnis.

## Catatan untuk asisten AI di chat baru

Baca berurutan: `CLAUDE.md`, file ini, lalu dokumen arsitektur dan PRD (tautan di README). Semua keputusan produk sudah disepakati di sana; jangan buka ulang tanpa diminta. Keputusan teknis baru dicatat sebagai ADR di `docs/adr/`.

Workspace cloud asisten tidak bisa menjangkau `proxy.golang.org`, `go.dev`, atau API GitHub, tetapi bisa `git clone` dari GitHub dan `apt`/`npm`/`pip`. Cara kerja yang terbukti di sesi 1b–1c:

- Go 1.27.1 di-build dari tag `go1.27.1` repo `golang/go` (bootstrap Go 1.24 bawaan).
- Modul Go dengan path non-GitHub (`golang.org/x/*`, `google.golang.org/protobuf`) diganti lewat `replace` di file `go.work` sementara di luar repo (`GOWORK=...`), menunjuk clone mirror GitHub-nya; modul yang tidak dikompilasi cukup diberi `go.mod` kosong. `GOPROXY=direct GOSUMDB=off`.
- golangci-lint 2.13.2 di-build dari source dengan cara yang sama (linter `decorder` dibuang karena hostnya GitLab; tidak dipakai config SIAGA).
- `protoc-gen-go` v1.36.10 di-build dari mirror, dipakai lewat template `buf.gen.yaml` sementara; hasil generate identik dengan CI.
- PostgreSQL 16 + PostGIS 3.4 dari apt untuk test integrasi; TimescaleDB 2.30.1 di-build dari tag GitHub (`./bootstrap -DREGRESS_CHECKS=OFF -DTAP_CHECKS=OFF`, lalu `make install`) karena repo packagecloud tidak terjangkau. Tanpa h3/pgvector (belum dipakai migrasi).
- Open-Meteo, OpenAQ, dan FIRMS juga tidak terjangkau dari workspace maupun shell desktop app; rekaman asli diambil pengguna dari WSL dengan skrip titipan (key dihapus dari hasil sebelum dikemas), lalu diputar lewat server tiruan Python.
- gitleaks 8.30.1 diunduh dari rilis GitHub untuk memeriksa patch sebelum dikirim; nilai key palsu di test harus berentropi rendah (misal `KUNCIUJIKUNCIUJI…`) supaya tidak ditandai `generic-api-key`.
- Host BMKG (`www.bmkg.go.id`, `api.bmkg.go.id`) tidak selalu terjangkau dari workspace; replay memakai server tiruan (`BMKG_CAP_BASE_URL`, `BMKG_FORECAST_URL`) dan binary `nats-server` dari rilis GitHub.
- Menjalankan skrip pihak ketiga yang diunduh (misal `extract_tsv.py` repo-gempa) ditolak kebijakan workspace; pakai data yang sudah jadi.

- Sesi 1e-1: membangun Go dari source sempat ditolak pemeriksa keamanan workspace dan baru jalan setelah pengguna mengizinkan eksplisit. golangci-lint butuh mirror GitHub untuk semua dependensi vanity; `codeberg.org` (go-errorlint v1.9.0, garif) diblokir, jadi dipakai mirror GitHub v1.8.0/v0.1.0 dengan nama modul diganti, dan `decorder` (GitLab) dibuang. Registry Docker juga diblokir, jadi Garage asli tidak bisa dijalankan di workspace; uji S3 memakai server tiruan (`s3archive/s3test`).

- Sesi 1e-3a: modul Go tidak lagi dirakit dari mirror. Pengguna menjalankan `ekspor-modcache.sh` di WSL (cache modul SIAGA di folder sementara, dikemas ke titipan), lalu workspace memakai `GOPROXY=file://…` dengan `GOFLAGS=-mod=mod`. Go 1.27.1 dibangun dari tag `go1.27.1` repo `golang/go` (bootstrap Go 1.24 bawaan); golangci-lint 2.13.2 dari rilis GitHub. Endpoint OpenAQ baru direkam dulu lewat skrip titipan (`ambil-sampel-openaq-jam.sh`) sebelum kode ditulis.

- Sesi 1e-3b-1: `modcache-siaga.tgz` (±659 MB) melewati batas 400 MB per file bridge desktop app, jadi tidak bisa dipakai. Paket yang dibutuhkan river-snap hanya perlu `google.golang.org/protobuf` (clone `protocolbuffers/protobuf-go` tag v1.36.12); modul lain di `go.mod` cukup `replace` ke folder berisi `go.mod` kosong di `go.work` sementara (`GOPROXY=off`). Untuk paket yang lebih banyak, pecah titipan cache per modul atau kecilkan dengan `go mod download` hanya untuk paket yang diuji.

- Sesi 1e-2b-2: rilis GitHub yang bisa diunduh dan dipakai menguji: otelcol-k8s (checksum per file `<nama>.sha256`, bukan file checksums gabungan), nats-server, prometheus-nats-exporter (`checksums.txt`, arsip `linux-x86_64`), sops, age, gitleaks. Garage tidak punya binary di GitHub (rilis di `garagehq.deuxfleurs.fr`, tidak terjangkau); source-nya ada di mirror `deuxfleurs-org/garage`. Repo Helm `isindir.github.io` tidak terjangkau, tetapi repo GitHub operator bisa di-clone. Uji Collector memakai `/etc/hosts` untuk nama Service (`garage`, `nats-0.nats-headless`).

- Sesi 1e-2b-1: workspace punya klien Docker tanpa daemon, dan registry Docker/GHCR tetap tidak terjangkau, jadi image tidak bisa di-build di sana. Rilis GitHub bisa diunduh: kustomize, kubeconform, Trivy 0.74 (misconfig memakai check bawaan), actionlint, hadolint, Prometheus 3.14. `get.helm.sh` tidak terjangkau (salah satu alasan Kustomize). Query dashboard diuji dengan `promtool tsdb create-blocks-from openmetrics` lalu query instan pada waktu tertentu.

- Sesi 1e-2a: pemeriksa keamanan workspace kembali menolak `GOSUMDB=off` sampai pengguna mengizinkan. Mirror GitHub tambahan: `open-telemetry/opentelemetry-go` (v1.46.0, semua submodul), `opentelemetry-go-contrib` (tag v1.46.0 untuk `bridges/otelslog` v0.20.1 dan `instrumentation/runtime` v0.71.0), `opentelemetry-proto-go` (`otlp/v1.11.0`), `opentelemetry-go-instrumentation` (`sdk/v1.2.1`), `grpc/grpc-go` v1.83.2, `googleapis/go-genproto` (sparse `googleapis/api` dan `googleapis/rpc`), `uber-go/multierr` v1.11.0 (untuk goose). Modul non-GitHub yang dibawa `go.mod` grpc (cloud.google.com/…, dll.) cukup `go.mod` kosong. goose dibangun dengan tag `no_clickhouse no_libsql no_mssql no_mysql no_sqlite3 no_vertica no_ydb`. Rilis GitHub Prometheus, Tempo, dan Loki bisa diunduh (cek SHA256) untuk menguji query dashboard; image Docker dan Grafana (dl.grafana.com) tidak.

- Sesi 1e-3b-2a: workspace dimulai ulang tanpa Go dan clone; Go 1.27.1 dibangun ulang dari tag (bootstrap Go 1.24.7 bawaan, ±6 menit), protobuf-go v1.36.12 di-clone, modul lain di `go.mod` ingest/platform diganti folder berisi `go.mod` kosong lewat `go.work` sementara (`GOPROXY=off GOSUMDB=off`; jangan pakai `GOFLAGS=-mod=mod`, ditolak di workspace mode). Hanya paket yang tidak butuh NATS/OTel/AWS yang bisa dikompilasi dan di-lint. Open-Meteo, HydroSHEDS, dan Overpass dijangkau lewat browser bawaan desktop app (`javascript_tool`, fetch dari halaman situs yang mengizinkan CORS); hasil besar diolah di browser dan hanya ringkasannya dibawa ke workspace.

- Sesi 1e-3b-2b: modul Go dari `modcache-siaga.tgz` (titipan 28 Sep, 659 MB) dipecah di shell desktop app (`split -b 300M`, folder `modcache-pecahan/`), tiap bagian di-stage ke workspace, disambung, lalu dipakai sebagai `GOPROXY=file://…/cache/download GOSUMDB=off GOTOOLCHAIN=local`; semua modul (pgx, goose, nats, OTel) terkompilasi, jadi seluruh test dan golangci-lint bisa dijalankan. `ekspor-modcache.sh` di titipan kini langsung menulis pecahan ≤ 300 MB plus `SHA256SUMS` ke `modcache-pecahan/` (jalankan ulang hanya bila `go.mod` berubah); `modcache-siaga.tgz` utuh tidak dibutuhkan lagi. PostgreSQL 16 + PostGIS + TimescaleDB di workspace dipakai untuk test integrasi (`TestEndToEnd` dengan nats-server dalam proses). Prakiraan hujan asli 47 sel diambil lewat browser bawaan (`javascript_tool`, fetch dari tab open-meteo.com) dan disimpan sebagai rekaman test.

- Sesi 1e-3c-1b: Go 1.27.3 dibangun dari tag `go1.27.3` (bootstrap Go 1.24.7; pemeriksa keamanan workspace baru mengizinkan setelah pengguna menyetujui). Modul dari `modcache-pecahan/` (x/net v0.58.0) ditambah clone `golang/net` tag v0.60.0 lewat `replace` di `go.work` sementara; `go.work.sum` repo disalin ke samping `go.work` sementara supaya tidak perlu `GOSUMDB=off`. buf dan protoc-gen-es dari `pnpm install`; golangci-lint 2.15.0 dari rilis GitHub (cek checksum). PostgreSQL 16 + PostGIS 3.4 dari apt; build TimescaleDB dari source ditolak pemeriksa keamanan, jadi test integrasi titik api dijalankan di database berisi migrasi 00001–00003, 00006, 00008 saja. Overpass (`overpass-api.de`, `z.overpass-api.de`, mail.ru) menolak 406/429/504; OSM dicek lewat `api.openstreetmap.org/api/0.6/map.json?bbox=` dari browser bawaan (gagal 400 di kotak kota padat), citra lewat Google Maps di browser bawaan. Status CI dibaca lewat `fetch` API GitHub dari tab github.com.

- Sesi 1e-3c-2a: Go 1.27.3 dibangun dari tag (bootstrap Go 1.24.7, setelah pengguna mengizinkan); modul dari `modcache-pecahan/` 9 Nov (x/net v0.62.0 sudah ada) dengan `GOPROXY=file://…` langsung ke folder hasil ekstrak (strukturnya sudah `cache/download`), `GOSUMDB=off GOTOOLCHAIN=local`. golangci-lint 2.15.0 dari rilis GitHub (cek checksum). ISC (`www.isc.ac.uk`) ditolak WebFetch (robots) dan proxy workspace/shell desktop (403), tetapi bisa lewat browser bawaan (`javascript_tool` fetch dari tab isc.ac.uk, CORS sama asal); hasil dipangkas dan diringkas di browser. Fixture QuakeML ditulis tangan dari nilai asli yang dibaca di browser, bukan disalin base64.

- Sesi 1e-3c-2c: Go tidak perlu dibangun dari source: `modcache-pecahan/` 9 Nov memuat `golang.org/toolchain@v0.0.1-go1.27.3.linux-amd64`, jadi `GOPROXY=file://<ekstrak> GOSUMDB=off GOTOOLCHAIN=go1.27.3` mengunduh toolchain dari cache itu (±1 menit), lalu semua modul terkompilasi. golangci-lint 2.15.0 dari rilis GitHub. Katalog `make calibrate-dedup` (kekavigi/repo-gempa, horankev/quake_data) terjangkau lewat `git` dari workspace. Analisis FP dibaca dari semua origin di cache ISC dengan program sementara yang memakai `quakeml.Parse` (tidak di-commit).

- Sesi 1e-3c-2b: Go 1.27.3 dari `modcache-pecahan/` (tiga bagian di-stage dalam dua panggilan karena batas 500 MB per panggilan) dengan `GOPROXY=file://… GOSUMDB=off GOTOOLCHAIN=go1.27.3`; golangci-lint 2.15.0 dari rilis GitHub (cek checksum); `pnpm install` untuk prettier. `golangci-lint fmt` menggantikan gofumpt (tidak ada di modcache). DYFI diambil lewat browser bawaan (`javascript_tool` fetch dari tab earthquake.usgs.gov, berurutan karena 429; tab tersembunyi memperlambat timer, jadi antrean fetch dibuat tanpa `setTimeout`), dikemas sebagai tar berisi berkas cache ter-gzip lalu diunduh ke Downloads (unduhan kedua butuh klik tautan lewat `computer`), lalu di-stage. Nama wilayah dan batas kab/kec seluruh Indonesia dari `git` sparse cahyadsn (jangan `git ls-tree -l` di klon `--filter=blob:none`: memicu unduh semua blob).

- Sesi 1e-2b-3: workspace baru; Go 1.27.1 dibangun dari tag (bootstrap Go 1.24.7, ±6 menit), modul dari `modcache-pecahan/` (tiga bagian di-stage, disambung, `GOPROXY=file://… GOSUMDB=off GOTOOLCHAIN=local`; `GOFLAGS` dikosongkan). Rilis GitHub yang dipakai: golangci-lint 2.13.2, kustomize 5.7.1, kubeconform 0.7.0 (skema dari raw.githubusercontent.com terjangkau), sops 3.13.3, age 1.3.2. Source Garage v2.3.0 dari mirror `deuxfleurs-org/garage` (sparse checkout `src/api`, `src/model`, `doc/book`) untuk memastikan dukungan lifecycle; source CLI `Backblaze/B2_Command_Line_Tool` untuk sintaks `key create`/`bucket create` dan keluaran `account authorize`. Dokumen backblaze.com terjangkau lewat WebFetch. Rasio kompresi diukur dengan sampel satu hari UTC penuh (`ukur-arsip.sh` menulis `sampel-arsip-<tgl>.tar` ke titipan).

- Sesi 1e-3c-3: Go 1.27.3 dari `modcache-pecahan/` (tiga bagian di-stage dalam dua panggilan) dengan `GOPROXY=file://… GOSUMDB=off GOTOOLCHAIN=go1.27.3`; golangci-lint 2.15.0 dari rilis GitHub (cek checksum). Repo di-clone dari GitHub (`main` 7e35256). Sampel arsip CAP dari `sampel-arsip-2026-10-01.tar` di titipan; nats-server dalam proses (`natstest`) untuk `jsread` dan `-compare`.

- Sesi 2a-2: repo di-clone dari GitHub (`main` 0d4d20e). Go 1.27.3 dari `modcache-pecahan/` 9 Nov (tiga bagian, dua panggilan stage) dengan `GOPROXY=file://… GOSUMDB=off GOTOOLCHAIN=go1.27.3`, golangci-lint 2.15.0 dari rilis GitHub (cek checksum), `pnpm install` untuk buf, protoc-gen-es, dan openapi-typescript. PostgreSQL 16 + PostGIS 3.4 + h3 dari apt; migrasi 00001–00009 dijalankan dari salinan sementara tanpa statement Timescale. nats-server 2.11.9 dari rilis GitHub (cek `SHA256SUMS`) untuk uji asap lima proses dengan BMKG tiruan (`python3 -m http.server`).

- Sesi fix dokumen CAP basi: sama dengan 1e-3c-3 (Go 1.27.3 dari `modcache-pecahan/`, golangci-lint 2.15.0 dari rilis GitHub), repo di-clone dari GitHub (`main` 5265daf). Arsip CAP penuh tidak ada di workspace (Garage hanya di WSL), jadi pemeriksaan 27 Sep/20 Okt dititipkan sebagai skrip.

Karena itu `go.sum` dari asisten tidak dipakai: patch tidak menyertakan `go.sum`/`go.work.sum`, dan `make deps` di WSL yang membuatnya.

Asisten bisa menulis ke `C:\KULIAH\PROJECT CODE\` lewat bridge desktop app (bukan ke folder WSL). File dari asisten dititipkan di sana (di luar folder repo), disalin ke `~/code/siaga`, dicek hash-nya, lalu file titipan dihapus. Perintah dijalankan pengguna di WSL, dan commit selalu dibuat dari WSL supaya hook lefthook ikut jalan.
