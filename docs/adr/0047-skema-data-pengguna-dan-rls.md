# 0047. Skema data pengguna: pemilik terpisah dan Row Level Security

Tanggal: 2027-01-02 · Status: diterima · Mengubah ADR 0029 butir 5

## Konteks

Fase 3 menyimpan lokasi rumah orang. Skema `core` dan `alert` yang disiapkan sejak fase 0 dimiliki role layanannya, dan `siaga_core` sekarang dipakai API publik. Pemilik tabel melewati Row Level Security dan bisa mematikannya, jadi satu celah di API publik akan membuka semua lokasi.

## Keputusan

1. **`siaga_owner` memiliki `core`, `alert`, `notify`, `audit`** dan hanya dipakai migrasi. Tidak ada proses yang jalan sehari-hari yang memegang passwordnya.
2. **Role kerja mendapat hak per tabel dan per kolom**: `siaga_akun` (modul akun core-api), `siaga_alert` (alert-engine), `siaga_notify` (notifier). `siaga_core` tidak mendapat apa pun, jadi API publik tidak bisa menjangkau data pengguna.
3. **RLS memakai `siaga.account_id` per transaksi**, diisi dari `sub` token yang sudah diperiksa. Kosong berarti tidak ada baris.
4. **`core.account.id` = `sub` Keycloak.** Nama dan email tidak disalin. Bocornya database ini tidak menjawab lokasi siapa.
5. **Batas 5 lokasi berupa `slot` 1–5 yang unik**, sehingga dua permintaan bersamaan tidak bisa lolos menjadi enam.
6. **alert-engine membaca view `core.alert_target`**, bukan tabelnya, dan bukan salinan. Menghapus akun langsung menghapusnya dari pencocokan.
7. **Semua tabel pengguna ber-FK `ON DELETE CASCADE` ke `core.account`**, termasuk notifikasi di skema `alert`. "Hapus akun menghapus semua baris" dijamin database, bukan daftar di kode. Ini alasan keempat skema memakai satu pemilik dan satu folder migrasi (`infra/db/migrations`).
8. **Nama lokasi menolak karakter kontrol, baris baru, dan pembalik arah tulisan.** Nama itu tampil di layar kunci di sebelah peringatan, dan tanpa batas ini bisa dipakai memalsukan baris pesan.
9. **Audit log hanya bisa ditambah**, juga oleh pemiliknya (trigger). Waktunya diisi database.
10. **`make db-peran` menyamakan role dan pemilik skema** di database yang sudah ada, dan ikut `make up`, `make publik`, serta `make db-pulih`.

Pilihan yang ditolak: `FORCE ROW LEVEL SECURITY` dengan `siaga_core` sebagai pemilik (pemilik tetap bisa mematikannya); satu role dengan filter di kode (satu `WHERE` yang terlupa membuka semuanya); trigger penghitung lokasi (butuh kunci supaya benar saat bersamaan).

## Konsekuensi

- Superuser dan `siaga_owner` tetap melihat semuanya; cadangan dienkripsi karena itu (ADR 0046).
- `infra/db/tests/akun.sql` menguji hak setiap role di CI. Test-nya diperiksa dengan sengaja merusak haknya satu per satu.
- Partisi bulanan audit log dari dokumen arsitektur ditunda: volumenya kecil.
- Secret produksi (SOPS) belum memuat password ketiga role baru; `make secrets-prod` melengkapinya sebelum deploy ke VM.
