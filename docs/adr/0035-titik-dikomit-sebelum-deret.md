# 0035. Titik pantau di-commit sebelum baris deret waktu

Tanggal: 2027-01-01 · Status: diterima · Mengubah batas transaksi di ADR 0012 dan 0013

## Konteks

geo-processor beberapa kali mencatat `deadlock detected` (SQLSTATE 40P01) saat baru dinyalakan: di consumer hujan sub-DAS (23 Nov 2026), di empat consumer sekaligus (16 Des 2026), dan di `raw.aq.openmeteo` (1 Jan 2027). Semuanya pulih lewat percobaan ulang, tanpa pesan di DLQ.

Penyebabnya sekarang terbukti. `SeriesStore` menulis titik (`ts.site`), deret (`ts.series`), dan baris data dalam satu transaksi:

1. Upsert titik mengambil `ROW EXCLUSIVE` di `ts.site` dan memegangnya sampai commit, juga bila tidak ada baris yang berubah.
2. Baris pertama di rentang waktu baru membuat TimescaleDB membuka chunk. Chunk itu mendapat salinan foreign key ke `ts.site`, yang butuh `SHARE ROW EXCLUSIVE` di `ts.site`.
3. Kedua kunci itu saling menolak. Dua transaksi yang sudah melewati langkah 1 dan sama-sama membuka chunk saling menunggu.

Jadi bukan soal urutan baris atau dua consumer menulis baris yang sama. Gejalanya muncul setelah layanan lama mati karena saat itulah banyak chunk dibuka bersamaan.

Direproduksi di PostgreSQL 16 + TimescaleDB 2.29.3: 8 penulis bersamaan × 40 minggu baru menghasilkan 204 kegagalan dari 320 simpan. Log server menunjukkan dua proses sama-sama menunggu `ShareRowExclusiveLock` di `ts.site`.

## Keputusan

Upsert titik berjalan sebagai transaksi sendiri sebelum transaksi deret dan baris data. Transaksi kedua hanya menyentuh `ts.site` lewat pemeriksaan foreign key (`ROW SHARE`), yang tidak bentrok dengan `SHARE ROW EXCLUSIVE`.

Pilihan yang ditolak:

- **Advisory lock untuk semua penulis deret.** Menghilangkan deadlock, tetapi semua consumer jadi bergantian.
- **Membuka chunk lebih awal secara terjadwal.** Menambah pekerjaan latar dan tetap gagal bila data datang di luar rentang yang disiapkan.
- **Membuang foreign key ke `ts.site`.** Melepas invarian yang sengaja dijaga di database.
- **Membiarkan percobaan ulang.** Pesan yang lima kali bernasib buruk masuk DLQ, dan log galat saat start menutupi galat lain.

## Konsekuensi

- Skenario yang sama menjadi 0 kegagalan dari 320, dan selesai dalam 0,7 detik (sebelumnya 16,6 detik dengan `deadlock_timeout` 200 ms).
- Bila proses mati di antara dua transaksi, ada titik tanpa deret. Itu tidak salah: pesannya dikirim ulang dan upsert titik idempoten. Deret dan baris datanya tetap atomik.
- Satu perjalanan bolak-balik ke database lebih banyak per pesan.
- `TestSeriesWriteHoldsNoSiteLock` menahan tulisan data dan memeriksa bahwa penulisnya tidak memegang `ROW EXCLUSIVE` di `ts.site`. Test ini gagal di kode lama dan tidak bergantung pada kebetulan waktu. Kode baru yang menulis `ts.site` bersama hypertable harus mengikuti urutan yang sama.
