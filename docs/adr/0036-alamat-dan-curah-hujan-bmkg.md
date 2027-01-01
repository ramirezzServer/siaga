# 0036. Alamat baru prakiraan BMKG, tanpa curah hujan

Tanggal: 2027-01-01 · Status: diterima · Mengubah ADR 0009 (alamat dan nilai wajib prakiraan)

## Konteks

Sejak paling lambat 20 Des 2026 ingest menolak prakiraan BMKG dengan `struktur payload BMKG berubah: langkah … tanpa nilai tp`. Pada 1 Jan 2027 semua kode yang dicoba ditolak.

Lima kode adm4 diperiksa langsung (empat di Jawa Barat, satu di Jakarta): kunci `tp` tidak ada di semua langkah, termasuk langkah berkode cuaca 61 (hujan ringan) dan 95 (hujan petir). Nilai lain masih lengkap.

Ini perubahan resmi, bukan gangguan: [halaman data BMKG](https://www.bmkg.go.id/data/prakiraan-cuaca) kini menulis alamat `https://www.bmkg.go.id/publik/cuaca/<kode adm4>`, dan curah hujan tidak ada di daftar nilainya. Alamat lama `api.bmkg.go.id/publik/prakiraan-cuaca?adm4=` mengalihkan (HTTP 302) ke alamat baru, jadi satu kode memakai dua request. Batasnya tetap 60 request per menit per IP.

Menolak seluruh prakiraan karena satu nilai hilang membuang suhu, angin, kelembapan, dan kode cuaca yang masih benar.

## Keputusan

1. Alamat bawaan diganti ke yang baru. `BMKG_FORECAST_URL` (server tiruan) kini juga berbentuk `<alamat>/<kode>`.
2. `tp` opsional. Bila hilang atau `null`, `precipitation_mm` kosong di event dan `NULL` di `ts.weather_forecast` (kolomnya memang boleh `NULL`). Bila ada, batas 0–500 mm tetap berlaku.
3. `raw.v1.ForecastStep.precipitation_mm` menjadi `optional` di kontrak, dengan nomor dan tipe yang sama.
4. **Curah hujan tidak ditebak** dari kode cuaca. "Hujan ringan" adalah rentang, bukan angka, dan angka karangan akan terlihat seperti data BMKG.
5. Nilai lain tetap wajib. Perubahan struktur berikutnya tetap harus terlihat sebagai galat.

## Konsekuensi

- Sapuan kembali satu request per kode. Apakah BMKG menghitung pengalihan ke anggaran IP tidak diketahui; anggaran di ADR 0031 tidak diubah.
- Penilaian banjir tidak terpengaruh: indeks hujan sub-DAS memakai Open-Meteo, bukan BMKG.
- UI harus membedakan "tidak ada data" dari "0 mm", dan menampilkan hujan BMKG dari kode cuacanya.
- Di pesan lama, 0 mm tidak ikut dikirim (perilaku proto3 tanpa `optional`), sehingga pembaca baru melihatnya sebagai kosong. Ini hanya kena pesan yang diproses ulang dari stream `RAW` (retensi 7 hari); baris yang sudah tersimpan tidak berubah. `replay` dari arsip membaca payload aslinya, jadi 0 tetap 0, tetapi ID pesannya berbeda dari yang terbit sebelum perubahan ini.
- Bila BMKG mengirim `tp` lagi, nilainya langsung terpakai tanpa perubahan kode.
