# 0049. alert-engine: siapa diberi tahu, sekali saja

Tanggal: 2027-01-02 · Status: diterima

## Konteks

Peringatan yang tidak sampai berbahaya, dan peringatan ganda atau basi membuat orang mematikan notifikasi. Backend juga sering mati bersama laptopnya lalu mengejar pesan lama.

## Keputusan

1. **Satu transaksi per kejadian**: baca lokasi, baca riwayat, tulis `alert.notification` dan `alert.outbox`. Unik per akun, kejadian, dan tingkat, jadi pesan ulang dan restart tidak menggandakan apa pun. Kunci advisory menyerialkan antarinstance.
2. **Database lebih berwenang daripada pesan.** Kejadian yang sudah ditarik, digabung, atau punya revisi lebih baru dilewati. Tanpa ini, mengejar antrean setelah laptop mati akan mengirim "M6,8" yang sudah dikoreksi BMKG menjadi M5,2.
3. **Satu notifikasi per akun**: lokasi bertingkat tertinggi, lalu terdekat.
4. **Naik tingkat mengirim lagi, turun tingkat tidak.**
5. **Gempa lain dalam 10 menit** hanya masuk kotak masuk, kecuali tingkatnya lebih tinggi. Ini juga menangani laporan BMKG dan USGS yang baru digabung setelah push pertama terkirim.
6. **Gempa lebih tua dari 30 menit** hanya masuk kotak masuk. Setiap notifikasi membawa `deliver_until`, yang juga wajib dipatuhi notifier.
7. **Latihan dan kejadian nyata dihitung terpisah.** Gempa sungguhan saat latihan tetap dikirim, walaupun tingkatnya sama dengan latihannya.
8. **Galat sementara diulang tanpa batas jumlah**, berhenti saat kejadiannya berakhir. Lima percobaan seperti geo-processor habis dalam semenit, lebih singkat dari restart database. Hanya pesan rusak dan pelanggaran batasan yang masuk DLQ.
9. **Outbox hanya berisi ID.** Isi pesan dibaca notifier saat mengirim, jadi akun yang dihapus membatalkan kiriman yang masih mengantre.
10. **Log tidak memuat ID akun, nama lokasi, atau koordinat**, karena dikirim ke Grafana Cloud.
11. **Latihan dibuat `latihan` milik geo-processor** (`make latihan`), satu-satunya pemilik skema `hazard`. Judul, ringkasan, sumber, dan bendera `drill` semuanya menandai latihan.

## Konsekuensi

- Hak database-nya hanya view `core.alert_target` dan skema `alert`; lokasi tidak bisa diubah dari sini.
- Diuji ujung ke ujung dengan JetStream tertanam dan role database sebenarnya: gempa baru, pesan ganda, restart, naik dan turun tingkat, susulan, latihan, revisi lama, kejadian ditarik, gempa basi, pesan rusak, dan hapus akun.
- Belum ada yang menerbitkan `alert.outbox`; itu bagian notifier (3e). alert-engine belum masuk `make publik` karena belum ada akun.
- Gempa yang ditarik setelah push terkirim tidak mengirim ralat. Kotak masuk perlu menampilkan status kejadiannya (3e).
