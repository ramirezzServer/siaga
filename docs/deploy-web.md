# Deploy web

Web bisa tayang lebih dulu dari backend: selama core-api tidak terjangkau, halaman menampilkan data contoh yang ditandai, dan beralih sendiri begitu backend hidup. Panduan ini **belum pernah dijalankan di Vercel**; yang sudah diuji hanya perintah build-nya.

## Variabel

| Variabel                   | Contoh                     | Dipakai untuk                                        |
| -------------------------- | -------------------------- | ---------------------------------------------------- |
| `CORE_API_URL`             | `https://api.contoh.id`    | Tujuan terusan `/api/siaga/*` dan render `/kejadian` |
| `NEXT_PUBLIC_REALTIME_URL` | `https://siaran.contoh.id` | WebSocket dan SSE, langsung dari peramban            |
| `NEXT_PUBLIC_SITE_URL`     | `https://siaga.contoh.id`  | Tautan kanonis, sitemap, pratinjau saat dibagikan    |

Ketiganya **dibaca saat build**. Mengubahnya butuh build ulang, bukan hanya restart.

## Langkah di Vercel

1. Import repo, **Root Directory** `apps/web`. Perintah install dan build sudah ada di `apps/web/vercel.json`.
2. Isi ketiga variabel untuk lingkungan Production.
3. Di backend, izinkan asal web: `REALTIME_ORIGINS=https://siaga.contoh.id`. core-api tidak butuh CORS karena permintaannya diteruskan Next.js.
4. Setelah tayang, periksa: beranda menulis "Data langsung", tidak ada "Siaran langsung terputus" di panel peta, dan `/sitemap.xml` memakai domain yang benar.

## Yang menunggu keputusan pemilik

- VM produksi dan domain (Rencana Fase 2, bagian 5).
- Lisensi citra Sentinel-2 cloudless 2023 adalah CC BY-NC-SA 4.0: hanya untuk pemakaian nonkomersial.
- Cadangan PostgreSQL ke B2 dan uji restore, dikerjakan setelah VM ada.
