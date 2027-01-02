# Deploy backend

Backend tayang dari laptop lewat Cloudflare Tunnel (ADR 0044). Tidak perlu domain, VM, atau kartu.

```text
peramban ─ siaga-xxx.vercel.app (web) ─┐
peramban ─ siaran langsung ────────────┴─ siaga-api.<akun>.workers.dev ─ tunnel ─ laptop
```

## Sekali

1. Buat akun gratis di [dash.cloudflare.com](https://dash.cloudflare.com/sign-up) dan verifikasi email.
2. `make publik-setup`. Browser terbuka untuk login; setelah itu skrip membuat tunnel `siaga-laptop`, memasang Worker, dan mengisi `TUNNEL_TOKEN` serta `PINTU_URL` di `.env`. Akun baru diminta memilih nama subdomain `workers.dev`; nama itu tampil di alamat publik.
3. Web: ikuti `docs/deploy-web.md`, lalu isi `WEB_ORIGIN` di `.env`.

## Setiap kali

| Perintah            | Guna                                                                            |
| ------------------- | ------------------------------------------------------------------------------- |
| `make publik`       | Nyalakan. Hentikan dulu `make ingest`, `make geo`, `make core`, `make realtime` |
| `make publik-check` | Periksa dari luar: tunnel, API, siaran, alamat tertutup, web                    |
| `make publik-down`  | Turunkan dari internet, data store tetap jalan                                  |
| `make down`         | Matikan semuanya                                                                |

Selama belum `make down`, container menyala lagi sendiri saat Docker Desktop dibuka. Memperbarui ke commit terbaru: tunggu CI hijau, lalu `make publik`. Mengunci versi: `SIAGA_TAG=sha-<commit penuh>` di `.env`.

Supaya laptop tidak tidur saat ditutup atau ditinggal, atur di Windows: Settings > System > Power.

## Bila bermasalah

| Gejala                                | Penyebab yang mungkin                                                                                    |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `tunnel belum tersambung`             | UDP 7844 diblokir jaringan; coba paket data. Workers VPC tidak bisa memakai HTTP/2                       |
| API 503 padahal tunnel sehat          | `docker logs siaga-core-api-1`; atau tunnel di `.env` bukan yang dipasang di Worker: `make publik-setup` |
| Siaran menolak web                    | `WEB_ORIGIN` salah atau kosong; ubah lalu `make publik`                                                  |
| `error getting credentials` saat pull | `credsStore` di `~/.docker/config.json` (lihat `docs/setup/windows-wsl2.md`)                             |

## Domain sendiri (opsional)

Tidak mengubah layanan maupun kode:

- **GitHub Student Developer Pack** (verifikasi dengan email kampus): domain gratis satu tahun, misal `.me` atau `.tech`. Perpanjangan tahun kedua berbayar; matikan perpanjangan otomatis bila tidak diinginkan.
- **eu.org**: gratis seterusnya, tetapi persetujuannya manual dan bisa berbulan-bulan.

Setelah punya: tambahkan domain ke Cloudflare, ganti nameserver di registrar, lalu Workers > siaga-api > Domains > tambah `api.<domain>`. Web: Vercel > Domains. Terakhir ubah `CORE_API_URL`, `NEXT_PUBLIC_REALTIME_URL`, `NEXT_PUBLIC_SITE_URL` di Vercel (Redeploy) dan `WEB_ORIGIN`, `PINTU_URL` di `.env`.

## Pindah ke VM

Jalur sementara di VM Linux mana pun (x86 atau ARM, 4 GB RAM): pasang Docker, clone repo, salin `.env`, `make db-pulih` (`docs/setup/cadangan-postgres.md`), lalu `make publik` di sana dan `make publik-down` di laptop. Tunnel dan alamatnya ikut pindah. Jalankan di satu tempat saja: dua cloudflared dengan token yang sama membagi pengunjung ke dua database.

Untuk mahasiswa, pilihan tanpa kartu adalah Azure for Students (kredit USD 100 untuk 12 bulan, verifikasi email kampus). Kreditnya hanya cukup beberapa bulan untuk VM 4 GB, jadi cocok untuk masa showcase. Jalur k3s (manifest `deploy/k8s/prod`) menyusul bila VM tetap sudah ada.
