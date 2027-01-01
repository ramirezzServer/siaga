# 0037. realtime-gateway: siaran menurut sel H3 dengan kirim ulang dari memori

Tanggal: 2027-01-01 · Status: diterima

## Konteks

Peta publik harus berubah sendiri saat ada kejadian baru (PRD F01). Dokumen arsitektur menetapkan layanan Go dengan WebSocket, cadangan SSE, langganan per sel H3 resolusi 6, dan kirim ulang lewat `lastEventId`. Yang belum diputuskan: cara mencocokkan kejadian dengan sel, dari mana event terlewat diambil, dan bentuk pesannya.

## Keputusan

1. **Layanan `services/realtime-gateway`, tanpa database.** Sumbernya hanya stream `HAZARD`. Keadaan hanya di memori, jadi instance bisa ditambah tanpa koordinasi dan tanpa sticky session.
2. **Setiap instance membaca stream dengan ordered consumer sementara** dan memuat 72 jam terakhir saat start (paling banyak 5.000 event; rentang yang sama dengan time slider). `/readyz` baru 200 setelah riwayat selesai dimuat.
3. **Kirim ulang diambil dari riwayat di memori**, bukan dari JetStream per klien. Setelah gateway dimulai ulang, ribuan klien menyambung bersamaan; satu consumer NATS per klien akan memindahkan lonjakan itu ke NATS. Paling banyak 500 event per kirim ulang, setelah area disaring. Bila tidak bisa dipenuhi, klien menerima `reset` dan memuat ulang lewat REST.
4. **`event_id` = `<waktu pembuatan stream>-<nomor urut>`.** Nomor urut saja tidak cukup: bila stream dibuat ulang, nomornya mulai dari 1 dan klien lama dianggap sudah mutakhir. Waktu pembuatan stream juga diperiksa tiap 30 detik, karena ordered consumer tidak memberi tahu saat stream diganti.
5. **Pencocokan: lingkaran pembungkus sel terhadap jejak kejadian.** Jejak gempa adalah radius dirasakan, cuaca poligon CAP, titik api semua deteksinya, banjir titik pantaunya. Hasilnya bisa sedikit berlebih di tepi sel, tetapi tidak pernah melewatkan kejadian di dalam sel. Sel resolusi 2–6 diterima supaya klien bisa memadatkan daftar (`compactCells`), paling banyak 512. Tanpa sel berarti semua kejadian.
6. **Kejadian yang berpindah atau berakhir dikirim juga ke tempat lamanya.** Pesan `expired` tidak membawa lokasi, jadi gateway mengingat semua jejak kejadian selama ada di riwayat. Kejadian yang tidak dikenal dikirim ke semua klien.
7. **Pusat sel H3 dihitung di Go murni** (`internal/domain/h3cell`, mengikuti `cellToLatLng` uber/h3, tabelnya Apache-2.0). `uber/h3-go` memakai cgo, sedang image layanan Go dibangun tanpa cgo untuk amd64 dan arm64 (ADR 0016). Turunan sel pentagon ditolak; yang terdekat ±1.950 km dari Bandung.
8. **Pesan didefinisikan di Protobuf** (`siaga.realtime.v1`) dan dikirim sebagai JSON Protobuf, jadi tipe TypeScript dan Dart dihasilkan dari kontrak yang sama. Isinya ringkasan; detail diambil lewat core-api.
9. **Klien lambat diputus**, tidak ditunggu: antreannya 64 kiriman, lalu koneksi ditutup (1013) dan klien menyambung ulang dengan `event_id` terakhirnya.
10. **Kejadian latihan tidak disiarkan**, sama dengan lapisan peta (ADR 0033).

Batas lain: 10.000 koneksi per instance, langganan pertama paling lambat 10 detik, 10 pesan klien lalu 1 per detik, pesan klien paling besar 16 KiB, asal halaman harus terdaftar di `REALTIME_ORIGINS` (permintaan tanpa `Origin` diterima: datanya publik dan tanpa cookie). Batas per IP menjadi tugas Traefik dan Cloudflare saat deploy (2h).

Pilihan yang ditolak:

- **Sel H3 dihitung geo-processor dan dikirim di event.** Gempa besar mencakup ribuan sel, event lama tidak memilikinya, dan kontrak hazard ikut bergantung pada resolusi peta.
- **SSE saja.** Lebih sederhana, tetapi menggeser peta berarti membuka koneksi baru setiap kali.
- **Event lengkap di pesan.** Poligon CAP bisa ribuan titik; dikalikan jumlah klien, sebagian besar tidak dibuka.

## Konsekuensi

- Event yang lebih tua dari 72 jam tidak bisa dikirim ulang; klien memuat ulang lewat REST.
- Klien harus menyambung dulu, menunggu `ready`, baru mengambil keadaan awal lewat REST. Urutan sebaliknya menyisakan celah.
- Terukur di workspace asisten (2 inti, klien di mesin yang sama): 5.000 koneksi WebSocket siap dalam 0,9 detik; 10 kejadian ke semua klien (50.000 pesan) tanpa kehilangan, p95 69 ms dari terbit di NATS sampai diterima klien, memori gateway ±250 MiB. Angka resminya dari uji k6 di cluster (2c-2).
- Presence dan kanal pribadi `user:<id>` menyusul bersama akun (fase 3).
