# 0039. Desain UI: peta relief berlapis, token, dan batas three.js

Tanggal: 2027-01-02 · Status: diterima

## Konteks

Irisan 2d menetapkan bahasa visual sebelum web disambungkan ke data live (2e). Rencana visual 3D (22 November 2026) menaruh MapLibre + deck.gl di peta utama dan three.js hanya di landing. Pemilik proyek meminta peta interaktif yang detail dan beranimasi dengan three.js dan Framer Motion, serta tampilan yang tidak generik.

Referensi yang dilihat: hasil pencarian "3D terrain map" di Dribbble, yang hampir semuanya dasbor hitam dengan pin merah menyala dan gauge, dan situs San Rita (Codrops, Maret 2026) yang memasang satu kanvas three.js di luar router Next.js.

## Keputusan

1. **Relief sebagai lembar kertas berlapis.** Daratan diwarnai per lapis ketinggian, laut per jarak dari pantai, dengan gradasi bertingkat batik megamendung Cirebon. Semuanya biru dan putih. Kuning, jingga, dan merah hanya dipakai untuk tingkat bahaya; test di `packages/ui` menjaga aturan ini.
2. **Tingkat dibedakan bentuk, nama, dan warna:** lingkaran, segitiga, belah ketupat, segi delapan.
3. **Mockup ditulis sebagai aplikasi Next.js** (`apps/web`), bukan gambar. Halaman 2e memakai komponen yang sama dan tinggal mengganti `src/contoh` dengan core-api dan realtime-gateway. Data contoh memakai tipe `HazardDetail` dari `@siaga/api-client`.
4. **Peta skala provinsi digambar three.js sendiri** (`src/relief`), dengan kamera, gelombang gempa, hujan, dan arus sungai. Kelas `Adegan` tidak bergantung pada React. **MapLibre tetap dipakai di 2e** untuk skala jalan dan kelurahan, dengan tile dari Martin dan basemap OpenFreeMap (ADR 0033): ketinggian 300 m per piksel tidak cukup untuk zoom itu. Ini menggantikan terrain MapLibre di rencana tier Ultra.
5. **Satu kanvas untuk semua halaman,** dipasang di layout. Berpindah halaman menggerakkan kamera, tidak memuat ulang peta.
6. **Informasi tidak bergantung pada peta.** Daftar kejadian, kartu peringatan, dan rincian adalah HTML yang sudah ada di hasil render server. three.js diunduh sesudahnya. Tanpa WebGL2, batas wilayah dan sungai digambar sebagai SVG dan semua kejadian tetap bisa dibuka dari daftar.
7. **Tiga tingkat mutu** (Ringan, Standar, Ultra): kerapatan jaring, kerapatan piksel, dan partikel. Tebakan awal dari sinyal peramban; mutu turun sendiri bila 2 detik di bawah 30 bingkai per detik, kecuali pengguna memilih sendiri. Gerak dimatikan bila `prefers-reduced-motion`.
8. **Gempa menyalakan kelurahan.** Gelombang merambat sampai radius dirasakan (ADR 0026) dan titik kelurahan yang dilewati menyala. Kecepatannya untuk dilihat mata, bukan kecepatan seismik.
9. **Aset peta dihasilkan `scripts/bangun-relief.py`** dan di-commit (±530 KB). Batas kab/kota disusun dari poligon kelurahan, karena poligon kab/kota di sumber terlalu kasar dan bercelah di pertemuan tiga wilayah. Alur sungai ditelusuri dari akumulasi aliran relief, dan dari garis batas untuk sungai yang menjadi batas wilayah.

## Konsekuensi

- JavaScript awal beranda 205 KB terkompresi, sedikit di atas target 200 KB; three.js (285 KB) menyusul setelah halaman tampil. Dipangkas di 2g, calon pertama `LazyMotion`.
- Alur sungai hanya cocok untuk skala provinsi. Di dataran utara, tempat relief hampir rata, alurnya bisa meleset beberapa ratus meter.
- Cuaca, banjir, dan titik api di `src/contoh` dibuat-buat dan selalu bertanda "contoh". Gempa memakai parameter BMKG dan USGS.
- Kelurahan terdampak dihitung di peramban dari titik tengah wilayah. Angkanya bisa berbeda dari core-api, yang memakai tepi wilayah; 2e memakai core-api.
- Lapisan ISPU dan hitungan shelter di PRD belum ada tempatnya di desain ini karena datanya baru ada di fase 4 dan 5.
- Terjemahan Inggris (F30) dikerjakan di 2e bersama next-intl.
