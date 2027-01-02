# Cadangan PostgreSQL

Database dicadangkan ke bucket B2 yang sama dengan arsip, di `arsip/laptop/postgres` (ADR 0045). Setelah `make backup-setup` sekali (`docs/setup/backblaze-b2.md`), semuanya berjalan sendiri selama `make up` atau `make publik` menyala.

| Perintah                | Guna                                                                 |
| ----------------------- | -------------------------------------------------------------------- |
| `make db-cadangan-info` | Keadaan dan daftar cadangan; ringkasannya juga di `publik-check`     |
| `make db-cadangan`      | Cadangkan sekarang (`JENIS=penuh` untuk cadangan penuh)              |
| `make db-pulih-uji`     | Uji pulih ke database sementara; yang berjalan tidak tersentuh       |
| `make db-pulih`         | Ganti database dengan isi cadangan; yang lama disalin ke volume lain |
| `make db-cadangan-baru` | Setelah `make reset`: jadikan database sekarang isi cadangan         |

Uji pulih sebulan sekali, dan setelah image PostgreSQL berubah.

## Sekali: buang yang kedaluwarsa

Key cadangan hanya bisa menyembunyikan berkas. Supaya ruangnya kembali, atur di web B2: **Buckets** → bucket cadangan → **Lifecycle Settings** → aturan khusus:

- awalan berkas: `arsip/laptop/postgres/`
- hari sampai disembunyikan: kosong
- hari sampai dihapus setelah tersembunyi: `30`

Jangan pakai awalan `arsip/` saja, dan jangan isi "hari sampai disembunyikan": itu akan menghapus cadangan yang masih dipakai. Cadangan pertama baru kedaluwarsa sekitar dua minggu setelah mulai.

## Laptop hilang atau rusak

Di komputer baru:

1. Pasang Docker, clone repo, `make env`.
2. Isi `ARCHIVE_BACKUP_URL` dan `ARCHIVE_BACKUP_S3_*` di `.env`. URL: `s3://<bucket>/arsip/laptop/raw?endpoint=https://s3.<region>.backblazeb2.com&region=<region>`. Key baru dibuat di web B2.
3. `make db-pulih`, lalu `make up`. Password layanan mengikuti `.env` yang baru.
4. Arsip mentah: `make archive-restore` (`docs/setup/backblaze-b2.md`).

Yang harus tersimpan di luar laptop hanya login B2.

## Titik waktu tertentu

```bash
make db-pulih WAKTU="2027-01-02 10:00:00+07"
```

Sertakan `+07`. Waktunya harus sebelum perubahan terakhir yang sempat terkirim; bila tidak, PostgreSQL berhenti dengan `recovery ended before configured recovery target was reached`. Ulangi dengan waktu lebih awal, atau tanpa `WAKTU`.

## Key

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
| `cadangan milik database lain`               | Database dibuat ulang. Pilih `make db-pulih` atau `make db-cadangan-baru`                            |
| `WAL gagal dikirim`                          | `docker logs siaga-postgres-1`. Lewat 2 GiB antreannya dibuang; cadangan berikutnya menutup celahnya |
| `image ini tidak membawanya` saat memulihkan | Versi TimescaleDB berbeda: isi `TIMESCALEDB_VERSION` seperti yang disebut, lalu ulangi               |
