# 0046. Cadangan PostgreSQL dienkripsi sebelum dikirim

Tanggal: 2027-01-02 · Status: diterima · Mengganti ADR 0045 butir 9

## Konteks

Mulai fase 3 database menyimpan lokasi rumah orang. Cadangannya ada di Backblaze B2 dengan SSE-B2, yang kuncinya dipegang Backblaze: siapa pun yang memegang key aplikasi atau login B2 bisa membaca isinya.

## Keputusan

1. **Enkripsi sisi klien bawaan pgBackRest** (`repo-cipher-type=aes-256-cbc`), mencakup data, WAL, dan manifest. Kuncinya 32 byte acak di `.env` (`DB_BACKUP_CIPHER_PASS`).
2. **Jalur baru `postgres/aes`.** pgBackRest tidak bisa mengenkripsi repo yang sudah ada. Letaknya di bawah awalan lama supaya satu aturan lifecycle mencakup keduanya. Cadangan lama dibiarkan sampai yang baru lulus uji pulih, lalu dibuang dengan `make db-cadangan-buang-lama`.
3. **Kunci baru dipakai hanya setelah ditempel balik dari pengelola password.** Kunci yang hanya ada di laptop hilang bersama laptopnya, dan kegagalan itu baru ketahuan saat cadangan dibutuhkan.
4. **Tidak pernah kembali ke teks terang.** Begitu cadangan terenkripsi ada, pencadangan tanpa kunci berhenti dan `publik-check` gagal. WAL saat itu dibuang, bukan ditahan, karena antrean yang menumpuk akan memenuhi disk. Pemulihan tanpa kunci juga ditolak supaya cadangan lama yang basi tidak terambil diam-diam.
5. **Kunci salah dibedakan dari internet mati**, sebab keduanya membuat pgBackRest gagal membaca.
6. **Lifecycle bucket 14 hari** (dari 30), sehingga data yang dihapus hilang dari cadangan dalam ±28 hari, di dalam janji 30 hari di PRD, selama pencadangan berjalan rutin.
7. **Container PostgreSQL tidak lagi menerima seluruh `.env`.** Sebelumnya proses database ikut memegang token tunnel dan key sumber data.

Pilihan yang ditolak: kunci asimetris (age) di depan pgBackRest, karena menghilangkan cadangan selisih dan pemulihan titik waktu; enkripsi kolom lokasi saja, karena pencocokan jarak membutuhkan geometri yang bisa diindeks.

## Konsekuensi

- Kunci hilang berarti cadangan tidak terbuka. `publik-check` menampilkan sidik kunci (8 karakter SHA-256), bukan kuncinya.
- Mengganti kunci berarti jalur dan rantai cadangan baru; belum ada perintahnya.
- Arsip payload mentah (`raw`) tetap tanpa enkripsi klien: isinya data publik.
- Terverifikasi di workspace dengan PostgreSQL 16 dan pgBackRest 2.50: pindah dari teks terang, kunci salah, kunci hilang, pulih, dan buang yang lama. CI memeriksa bahwa tidak ada berkas cadangan yang terang. Berkas `.pgbi` (tabel di atas 2 MiB) terenkripsi tanpa penanda `Salted__`, jadi dikenali lewat tidak adanya penanda zstd.
- **Terverifikasi di laptop dengan B2 sungguhan (2 Jan 2027).** Cadangan penuh terenkripsi 42 MiB untuk database 261 MB. `make db-pulih-uji` mencocokkan 26 tabel (2.559.652 baris prakiraan cuaca), unduh 89 detik, siap dipakai dalam 107 detik. Lifecycle bucket sudah 14 hari.
