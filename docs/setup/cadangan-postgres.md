# Cadangan PostgreSQL

Database dicadangkan ke bucket B2 yang sama dengan arsip, di `arsip/laptop/postgres` (ADR 0045), terenkripsi dengan kunci yang hanya dipegang pemilik (ADR 0046). Setelah `make backup-setup` sekali (`docs/setup/backblaze-b2.md`), semuanya berjalan sendiri selama `make up` atau `make publik` menyala.

| Perintah                | Guna                                                                 |
| ----------------------- | -------------------------------------------------------------------- |
| `make db-cadangan-info` | Keadaan dan daftar cadangan; ringkasannya juga di `publik-check`     |
| `make db-cadangan`      | Cadangkan sekarang (`JENIS=penuh` untuk cadangan penuh)              |
| `make db-pulih-uji`     | Uji pulih ke database sementara; yang berjalan tidak tersentuh       |
| `make db-pulih`         | Ganti database dengan isi cadangan; yang lama disalin ke volume lain |
| `make db-cadangan-baru` | Setelah `make reset`: jadikan database sekarang isi cadangan         |
| `make db-kunci`         | Buat, isi, atau cocokkan kunci enkripsi cadangan                     |

Uji pulih sebulan sekali, dan setelah image PostgreSQL berubah.

## Sekali: kunci enkripsi

Dilakukan sebelum akun pengguna dibuka. Cadangan yang sudah ada tidak disentuh sampai yang baru terbukti bisa dipulihkan.

1. `make db-kunci`, lalu Enter untuk membuat kunci baru. Simpan di pengelola password, salin dari sana, dan tempel kembali. Kunci baru ditulis ke `.env` setelah tempelannya sama.
2. `make publik` (atau `make up`). Database berhenti sebentar, lalu cadangan penuh terenkripsi dibuat sendiri di `arsip/laptop/postgres/aes`. Pantau: `docker logs -f siaga-cadangan-1`.
3. `make db-pulih-uji` harus lulus, dan `make publik-check` menampilkan **cadangan terenkripsi** dengan sidik kuncinya.
4. `make db-cadangan-buang-lama` membuang cadangan lama yang tidak terenkripsi.
5. Ubah lifecycle B2 menjadi 14 hari (bagian berikutnya).

**Kunci yang hilang tidak bisa dibuat ulang**, dan cadangannya tidak bisa dibuka oleh siapa pun. Sesekali cocokkan dengan `make db-kunci`.

Bila kunci hilang dari `.env` setelah enkripsi dipakai, pencadangan berhenti dan `make publik-check` gagal. Data tidak pernah kembali dikirim sebagai teks terang.

## Sekali: buang yang kedaluwarsa

Key cadangan hanya bisa menyembunyikan berkas. Supaya ruangnya kembali, atur di web B2: **Buckets** → bucket cadangan → **Lifecycle Settings** → aturan khusus:

- awalan berkas: `arsip/laptop/postgres/`
- hari sampai disembunyikan: kosong
- hari sampai dihapus setelah tersembunyi: `14`

Jangan pakai awalan `arsip/` saja, dan jangan isi "hari sampai disembunyikan": itu akan menghapus cadangan yang masih dipakai. Aturan ini juga mencakup `postgres/aes`. Cadangan pertama baru kedaluwarsa sekitar dua minggu setelah mulai.

Dengan 14 hari, data yang dihapus pengguna hilang dari cadangan paling lama ±28 hari kemudian (14 hari sampai kedaluwarsa, 14 hari tersembunyi). Hitungannya berjalan hanya selama container `cadangan` menyala: laptop yang mati lama menunda pembersihannya.

## Laptop hilang atau rusak

Di komputer baru:

1. Pasang Docker, clone repo, `make env`.
2. Isi `ARCHIVE_BACKUP_URL` dan `ARCHIVE_BACKUP_S3_*` di `.env`. URL: `s3://<bucket>/arsip/laptop/raw?endpoint=https://s3.<region>.backblazeb2.com&region=<region>`. Key baru dibuat di web B2.
3. `make db-kunci`, tempel kunci dari pengelola password.
4. `make db-pulih`, lalu `make up`. Password layanan mengikuti `.env` yang baru.
5. Arsip mentah: `make archive-restore` (`docs/setup/backblaze-b2.md`).

Yang harus tersimpan di luar laptop: login B2 dan kunci cadangan.

## Titik waktu tertentu

```bash
make db-pulih WAKTU="2027-01-02 10:00:00+07"
```

Sertakan `+07`. Waktunya harus sebelum perubahan terakhir yang sempat terkirim; bila tidak, PostgreSQL berhenti dengan `recovery ended before configured recovery target was reached`. Ulangi dengan waktu lebih awal, atau tanpa `WAKTU`.

## Key B2

Hapus menurut nama cukup dengan `writeFiles`. Bila log menyebut **key cadangan tidak boleh menghapus**, B2 menolaknya. Buat key kedua dengan `deleteFiles` (login dulu dengan master key):

```bash
b2 account authorize
b2 key create --bucket <bucket> --name-prefix arsip/ siaga-cadangan-laptop-2 listBuckets,listFiles,readFiles,writeFiles,deleteFiles
b2 account clear
```

Isi `ARCHIVE_BACKUP_S3_*` di `.env`, lalu `make up`.

## Bila bermasalah

| Gejala                                       | Penyebab                                                                                             |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `tujuan cadangan database tidak terjangkau`  | Internet, atau cap harian B2 tercapai (Caps & Alerts). Dicoba lagi tiap 15 menit                     |
| `bukan kunci cadangan ini`                   | `DB_BACKUP_CIPHER_PASS` berbeda dari yang dipakai saat mencadangkan; cocokkan dengan `make db-kunci` |
| `DB_BACKUP_CIPHER_PASS hilang`               | Kunci tidak ada di `.env`: `make db-kunci`, tempel dari pengelola password, lalu `make publik`       |
| `cadangan milik database lain`               | Database dibuat ulang. Pilih `make db-pulih` atau `make db-cadangan-baru`                            |
| `WAL gagal dikirim`                          | `docker logs siaga-postgres-1`. Lewat 2 GiB antreannya dibuang; cadangan berikutnya menutup celahnya |
| `image ini tidak membawanya` saat memulihkan | Versi TimescaleDB berbeda: isi `TIMESCALEDB_VERSION` seperti yang disebut, lalu ulangi               |
