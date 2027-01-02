# Deploy web

Web bisa tayang lebih dulu dari backend: selama core-api tidak terjangkau, halaman menampilkan data contoh yang ditandai, dan beralih sendiri begitu backend hidup. Panduan ini **belum pernah dijalankan di Vercel**; yang sudah diuji hanya perintah build-nya.

## Variabel

Backend tayang lewat satu alamat, `PINTU_URL` di `.env` (`docs/deploy-backend.md`).

| Variabel                   | Isi                                                  | Dipakai untuk                                        |
| -------------------------- | ---------------------------------------------------- | ---------------------------------------------------- |
| `CORE_API_URL`             | `PINTU_URL`, misal `https://siaga-api.x.workers.dev` | Tujuan terusan `/api/siaga/*` dan render `/kejadian` |
| `NEXT_PUBLIC_REALTIME_URL` | sama dengan di atas                                  | WebSocket dan SSE, langsung dari peramban            |
| `NEXT_PUBLIC_SITE_URL`     | alamat web, misal `https://siaga-jabar.vercel.app`   | Tautan kanonis, sitemap, pratinjau saat dibagikan    |

Ketiganya **dibaca saat build**. Mengubahnya butuh build ulang, bukan hanya restart.

## Langkah di Vercel

1. Masuk ke vercel.com dengan GitHub, import repo `siaga`, **Root Directory** `apps/web`. Perintah install dan build sudah ada di `apps/web/vercel.json`.
2. Isi ketiga variabel untuk lingkungan Production, lalu Deploy. Nama proyek menentukan alamatnya; bila alamat akhirnya berbeda dari `NEXT_PUBLIC_SITE_URL`, perbaiki lalu Redeploy.
3. Di laptop, isi `WEB_ORIGIN` di `.env` dengan alamat web tanpa garis miring di akhir, lalu `make publik`. core-api tidak butuh CORS karena permintaannya diteruskan Next.js.
4. `make publik-check`. Lalu periksa: beranda menulis "Data langsung", tidak ada "Siaran langsung terputus" di panel peta, dan `/sitemap.xml` memakai alamat yang benar.

Pratinjau pull request (alamat acak) ditolak siaran langsung; datanya tetap diperbarui tiap menit.

## Catatan

- Lisensi citra Sentinel-2 cloudless 2023 adalah CC BY-NC-SA 4.0: hanya untuk pemakaian nonkomersial. Paket Hobby Vercel juga hanya untuk nonkomersial.
