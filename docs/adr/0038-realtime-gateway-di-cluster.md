# 0038. realtime-gateway di cluster: kapasitas, jalan masuk, dan uji 5.000 koneksi

Tanggal: 2027-01-01 · Status: diterima

## Konteks

Irisan 2c-1 (ADR 0037) membuat layanannya. Irisan 2c-2 membawanya ke cluster dengan aturan yang sama dengan core-api dan Martin (ADR 0032, 0034), dan mengukur NFR PRD "5.000 koneksi WebSocket serentak tanpa error" dengan k6.

## Keputusan

1. **Satu replika, RollingUpdate, tanpa sticky session.** Pod baru baru menerima klien setelah riwayat 72 jam termuat; sesudah itu pod lama menutup koneksinya (1001) dan klien menyambung ke pod baru dengan `lastEventId`.
2. **Paling banyak 6.000 koneksi per pod, batas memori 512 MiB.** Terukur ±62 KiB per koneksi. Koneksi berikutnya ditolak dengan 503 daripada pod dihentikan kernel dan semua klien putus. Kapasitas ditambah lewat replika.
3. **Asal halaman wajib diisi overlay.** Nilai di base sengaja `https://belum-diisi.invalid`, karena nilai bawaan kode (`http://localhost:3000`) hanya cocok untuk pengembangan. Domain produksi diisi di 2h.
4. **Jalan masuk hanya `/v1/ws` dan `/v1/events`** (Ingress lokal `rt.siaga.localhost`, `Exact`). `/status`, `/healthz`, dan `/readyz` tidak keluar.
5. **NetworkPolicy:** masuk 8085 dari Traefik dan pod di namespace `siaga`, keluar hanya NATS dan OTel Collector. Gateway tidak punya akses database maupun internet, dan tidak memegang Secret.
6. **Metrik lewat OTLP** seperti layanan Go lain, jadi Collector tidak men-scrape apa pun. Dashboard mendapat baris "Siaran realtime".
7. **Uji beban menerbitkan kejadian sungguhan.** Membuka koneksi saja tidak membuktikan siaran jalan. `make realtime-load` menunggu 5.000 klien tersambung, lalu menerbitkan 30 pesan `hazard.quake.expired` untuk ID yang tidak pernah ada. Gateway mengirimnya ke semua klien (ADR 0037 butir 6), sedangkan peta dan database tidak berubah. Setiap klien harus menerima ke-30 kejadian, termasuk seperlima klien yang memutus dan menyambung lagi di tengah jalan. Skrip menolak konteks kubectl selain `k3d-siaga`.
8. **k6 masuk langsung ke Traefik di node**, tidak lewat load balancer k3d. Load balancer itu nginx dengan 1.024 koneksi per worker dan tidak ada di produksi.

## Konsekuensi

- Terukur di workspace asisten (2 inti; k6, Traefik 3.6.7, gateway, dan NATS 2.12.3 di mesin yang sama): 5.000 koneksi, 0 galat, 0 reset; siap p95 420 ms; 30 kejadian sampai ke semua klien (150.000 pesan), p95 229 ms dari terbit sampai diterima; 1.000 klien menyambung ulang tanpa kehilangan. Memori gateway 327 MiB, **Traefik 705 MiB**. Di cluster k3d (WSL, `1d78e9a`): 5.000 koneksi, 0 galat, siaran p95 208 ms, gateway 336 MiB, Traefik 836 MiB.
- Traefik memakai lebih banyak memori daripada gateway (±140 KiB per koneksi). Pada 5.000 koneksi node Fase 2 naik dari ±2,5 GiB menjadi ±3,5 GiB, jadi VM 4 GB tipis untuk beban puncak. Diperhitungkan saat memilih VM di 2h.
- SSE lewat Traefik bertahan melewati `readTimeout` bawaan 60 detik (diuji 100 detik, heartbeat tiap 25 detik sampai tepat waktu).
- Kejadian uji tinggal di stream `HAZARD` cluster lokal sampai 30 hari dan ikut terkirim ulang dalam 72 jam; klien mengabaikannya karena ID-nya tidak dikenal.
- Latensi siaran di dashboard berhenti saat pesan masuk antrean klien. Waktu sampai ke klien hanya diukur k6.
