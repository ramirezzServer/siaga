# 0044. Tayang dari laptop tanpa domain: Worker pintu di depan Cloudflare Tunnel

Tanggal: 2027-01-02 · Status: diterima

## Konteks

Pemilik memilih laptop + Cloudflare Tunnel sebagai backend 2h: pendaftaran Oracle gagal di verifikasi kartu, dan anggarannya Rp0. Domain belum ada. Cloudflare Tunnel bernama membutuhkan domain sendiri untuk alamat publik, sedangkan quick tunnel (`trycloudflare.com`) alamatnya berganti setiap dinyalakan dan tidak mendukung SSE. Alamat backend dibaca web saat build (ADR 0042), jadi alamat yang berganti berarti build ulang setiap kali. Persetujuan subdomain eu.org bisa memakan waktu berbulan-bulan.

## Keputusan

1. **Worker pintu (`apps/pintu`) menjadi alamat publik backend**, di `siaga-api.<akun>.workers.dev`. Alamat itu gratis dan tetap. Worker meneruskan permintaan ke tunnel lewat binding Workers VPC (`vpc_networks`), jadi tunnel sendiri tidak punya alamat publik. Web di `*.vercel.app`.
2. **Hanya alamat baca yang dikenal yang diteruskan**: `/v1/hazards`, `/v1/regions`, `/v1/sources`, `/v1/events`, `/v1/ws`, dengan GET, HEAD, dan OPTIONS. Cookie dan header otorisasi tidak diteruskan. Selebihnya 404 di tepi Cloudflare.
3. **Backend mati dijawab 503 dalam paling lama 10 detik**, sehingga web pindah ke data contoh yang ditandai. Batas itu hanya sampai header jawaban; siaran SSE setelahnya boleh terbuka lama.
4. **Layanan berjalan sebagai container di Compose lite, profil `publik`**, dari image GHCR yang sudah diuji dan dipindai CI. Databasenya sama dengan yang dipakai sehari-hari, jadi data sejak September ikut tayang. Cluster k3d ditolak untuk peran ini: databasenya terpisah dan kosong, dan RAM-nya ±2 GiB lebih besar.
5. **cloudflared hanya berada di jaringan `tepi`** bersama core-api dan realtime-gateway. PostgreSQL, NATS, dan Garage tidak terjangkau darinya lewat jaringan Compose.
6. **`make publik` menolak jalan bila `make ingest` dan kawan-kawan masih hidup.** Dua ingest di satu IP menghabiskan kuota BMKG (HTTP 429, temuan 1f-2).
7. **Siaran mengingat jalur yang berhasil.** Dukungan WebSocket lewat Workers VPC tidak didokumentasikan. Sebelumnya, web yang hanya bisa memakai SSE akan mencoba WebSocket terus setelah sambungan pertamanya putus. Kini jalur yang terakhir berhasil didahulukan, dan sambungan yang tidak `ready` dalam 15 detik dianggap gagal.
8. **Trace core-api direkam 10%** di profil publik (janji ADR 0032).

Pilihan yang ditolak:

- **Tailscale Funnel.** Alamatnya juga tetap dan gratis, tetapi menyimpang dari topologi produksi (Cloudflare di tepi) dan tidak memberi tempat untuk menyaring alamat.
- **Membuka tunnel langsung dengan domain.** Tetap bisa ditambahkan nanti tanpa mengubah layanan; lihat `docs/deploy-backend.md`.

## Konsekuensi

- Workers VPC masih beta dan gratis selama beta. Bila berubah, jalan keluarnya domain sendiri dengan tunnel yang sama.
- Workers VPC mewajibkan QUIC: UDP 7844 keluar harus terbuka. Jaringan kampus bisa memblokirnya.
- Paket gratis Workers dibatasi 100.000 permintaan per hari. Di atas itu Cloudflare menolak, bukan menagih.
- Backend hanya hidup selama laptop menyala dan tidak tidur.
- Batas permintaan per IP belum ada: permintaan halaman datang dari alamat Vercel, jadi batas per IP akan mengenai semua pengunjung sekaligus.
- Diuji di runtime Workers (workerd) dengan backend tiruan: penerusan, SSE lebih dari 10 detik, WebSocket, backend mati. Setelah itu dijalankan sungguhan (2 Jan 2027, `make publik-check` lulus semua): tunnel dibuat otomatis, SSE dan **WebSocket tembus lewat Workers VPC**, container profil `publik` jalan, dan web tayang di https://siaga-jabar.vercel.app.
