# 0045. Cadangan PostgreSQL ke Backblaze B2 dengan pgBackRest

Tanggal: 2027-01-02 · Status: diterima; butir 9 diganti ADR 0046

## Konteks

Sejak 2h-1 database di laptop melayani publik, tetapi yang dicadangkan baru arsip payload mentah (ADR 0022). Arsip itu bisa diputar ulang, tetapi tidak memulihkan segalanya: riwayat revisi kejadian, waktu kejadian tercatat, dan data dari arsip yang sudah dipangkas. Dokumen arsitektur menjanjikan base backup + WAL dan uji pulih berkala.

Batasannya: laptop tidak menyala 24 jam, disknya hampir penuh, B2 gratis 10 GB dengan cap $0, dan key cadangan sengaja tidak punya `deleteFiles` (ADR 0022).

## Keputusan

1. **pgBackRest di image PostgreSQL yang sama**, dibungkus satu skrip (`siaga-pgbackrest`). Cadangan selisih, kompresi zstd, pemeriksaan checksum, dan pemulihan ke titik waktu sudah tersedia dan teruji.
2. **Bucket dan key yang sudah ada dipakai lagi**, di awalan `arsip/laptop/postgres` di samping `raw`. Tidak ada variabel baru di `.env`.
3. **Penuh tiap 7 hari, selisih tiap 24 jam, WAL terus-menerus** (paling lama 5 menit sekali). Dua cadangan penuh disimpan, jadi titik waktu 7–14 hari ke belakang bisa dipulihkan.
4. **Container `cadangan` memeriksa umur cadangan tiap 15 menit**, bukan jam tetap, sehingga yang terlewat selama laptop mati langsung dikejar. Ia ikut `make up`, hanya membaca volume data, dan berhubungan dengan PostgreSQL lewat socket Unix.
5. **Hapus berarti sembunyikan.** Menurut dokumentasi B2, hapus menurut nama cukup dengan `writeFiles` dan hanya menyembunyikan berkas; menghapus versi butuh `deleteFiles`. Jadi pgBackRest bisa membuang yang kedaluwarsa, sedangkan key yang bocor tidak bisa memusnahkan cadangan. Aturan lifecycle bucket menghapus yang tersembunyi setelah 30 hari. Hak ini diperiksa saat container menyala.
6. **WAL dibuang bila antreannya melewati 2 GiB** karena B2 tidak terjangkau. Disk penuh akan mematikan database yang sedang melayani publik; celah WAL hanya mengurangi pilihan titik waktu sampai cadangan berikutnya.
7. **Database lain tidak pernah menggantikan cadangan secara otomatis.** Setelah `make reset`, pencadangan berhenti dengan pesan, sampai pemilik memilih `make db-pulih` atau `make db-cadangan-baru`. Kalau tidak, database kosong akan mendorong keluar cadangan yang berisi.
8. **Uji pulih adalah satu perintah** (`make db-pulih-uji`): pulihkan ke volume sementara tanpa menyentuh yang berjalan, bandingkan jumlah baris setiap tabel, lalu `pg_amcheck`. CI menjalankannya di setiap push dengan image asli dan data Jawa Barat; laptop sebulan sekali terhadap B2.
9. **Tanpa enkripsi sisi klien.** Isinya data bahaya publik, dan kunci yang hanya ada di `.env` akan hilang bersama laptopnya. Bucket tetap privat dengan SSE-B2. **Ditinjau ulang sebelum fase 3**, saat data pengguna mulai disimpan.

Pilihan yang ditolak:

- **`pg_dump` harian.** Sederhana, tetapi kehilangan sampai 24 jam, membaca ulang seluruh hypertable setiap kali, dan pemulihan TimescaleDB-nya butuh langkah khusus.
- **WAL-G.** Setara, tetapi tidak ada di repo PGDG, jadi binary-nya harus diurus sendiri.
- **barman-cloud** (bawaan ekosistem CNPG). Cocok untuk cluster, bukan untuk Compose. Cadangan CNPG diputuskan di 2h-3; pindahnya lewat `make db-pulih` di VM atau impor CNPG.

## Konsekuensi

- Kehilangan data paling lama ±5 menit selama internet hidup.
- Versi TimescaleDB harus persis sama saat memulihkan. Versinya dicatat di setiap cadangan; bila image membawa versi lain, pemulihan berhenti dan menyebut nilai `TIMESCALEDB_VERSION` yang perlu diisi.
- Lapisan pgBackRest diletakkan di akhir Dockerfile supaya lapisan ekstensi tetap dari cache dan versi TimescaleDB tidak ikut naik.
- Transaksi terukur dengan S3 tiruan: ±300 tulis dan ±1.400 baca/daftar per hari bila laptop menyala 24 jam.
- Ukuran WAL di B2 belum diketahui; diperiksa setelah seminggu di halaman bucket B2.
- Diuji di workspace dengan PostgreSQL 16, pgBackRest 2.50, dan S3 tiruan berversi yang menolak hapus versi: cadangan terjadwal, pemulihan terbaru dan titik waktu, B2 mati lalu hidup, hapus ditolak, cadangan dirusak, `make reset`, dan password baru. PostgreSQL 17 dengan TimescaleDB dijalankan CI dan laptop.
- **Terverifikasi di laptop dengan B2 sungguhan (2 Jan 2027).** Cadangan penuh pertama 62 detik, 40 MiB untuk database 243 MB. `make db-pulih-uji`: 25 tabel cocok (2.480.435 baris prakiraan cuaca), `pg_amcheck` bersih, unduh 77 detik, siap dipakai dalam 100 detik. Key tanpa `deleteFiles` diterima B2.
