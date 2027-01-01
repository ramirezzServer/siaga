# 0040. Peta nyata: citra satelit di relief, MapLibre untuk skala kota

Tanggal: 2027-01-02 · Status: diterima

## Konteks

Peta relief 2d (ADR 0039) enak dilihat dari skala provinsi, tetapi berhenti di ketinggian sekitar 70 satuan peta (±13 m per piksel) tanpa jalan maupun bangunan. Pemilik proyek meminta peta yang lebih nyata: jalan dan bangunan terlihat jelas, begitu juga alamnya. Batas biaya tetap Rp0 dan tanpa kunci API.

## Keputusan

1. **Dua mesin, satu kamera.** Skala provinsi tetap three.js, skala kota MapLibre GL 6. MapLibre tidak punya kendali sendiri: `Adegan` mengirim pose yang sama ke keduanya. Sudut pandang (30 derajat) dan jarak kamera dibuat sama, jadi gambarnya berimpit (`keKameraKota`). Di antara jarak 250 dan 160 keduanya bertukar dengan memudar.
2. **Relief merata selagi didekati.** Ketinggian dilebih-lebihkan 5,5 kali dari jauh dan turun ke 1,5 kali, nilai yang sama dengan medan MapLibre, sebelum pertukaran dimulai.
3. **Peta kota tidak ditampilkan sebelum jalannya lengkap.** Ia dimuat saat kamera mendekati jarak 420; selagi terbang, yang dimuat adalah tempat tujuannya. Bila OpenFreeMap tidak bisa dihubungi, kamera kembali ke batas relief dan pengguna diberi tahu.
4. **Citra: Sentinel-2 cloudless 2023 (EOX)**, langsung dari ubin publiknya. Di relief: lembar zoom 9, lalu ubin zoom 10 (Standar) atau 11 (Ultra) hanya untuk daratan Jawa Barat. Bila sumbernya mati, peta tetap lukisan.
5. **Jalan, bangunan, air, dan nama dari OpenFreeMap** (ADR 0033) dengan gaya sendiri (`src/kota/gaya.ts`), medan dari Terrain Tiles. Bangunan 3D tumbuh di zoom 14 sampai 15. Dari dekat jalan berwarna aspal supaya tidak menyatu dengan atap.
6. **Warna hangat tetap hanya untuk bahaya.** Atap dan jalan abu-abu kebiruan, citra di daratan luar Jawa Barat diredupkan.
7. **Sungai berstatus naik diwarnai lewat namanya di OpenStreetMap**, mengikuti alur aslinya. Ejaannya beragam ("Ci Tarum", "Citarum", "Walungan Cimanuk"), jadi dicocokkan dengan daftar ejaan.
8. **Satelit atau Lukisan** dipilih di Tampilan; bawaan Satelit di `/peta` dan `/kejadian`. Beranda selalu lukisan karena teksnya dirancang di atas warna itu.
9. **Mutu Ringan** memakai peta kota datar tanpa medan dan bangunan 3D.

Pilihan lain yang ditolak: Google Photorealistic 3D Tiles dan Mapbox (butuh kartu dan kunci), Esri World Imagery (syarat pemakaian tanpa akun tidak jelas), citra di-commit ke repo (lisensi CC BY-NC-SA menular ke berkasnya).

## Konsekuensi

- Citra 2023 berlisensi CC BY-NC-SA 4.0: hanya untuk pemakaian nonkomersial, dan atribusinya selalu terlihat di peta. Untuk pemakaian komersial, ganti ke edisi 2016 (CC BY 4.0).
- Resolusi citra 10 m: kota, sawah, dan hutan jelas, rumah satuan tidak. Di atas zoom 14 bentuk rumah datang dari OpenStreetMap, bukan foto.
- OpenMapTiles mengisi tinggi 5 m untuk bangunan tanpa data tinggi dan tidak menandainya, jadi yang perkiraan tidak bisa dibedakan satu per satu. Keterangannya ditulis di panel.
- Peta bergantung pada tiga layanan gratis tanpa SLA (EOX, OpenFreeMap, AWS Open Data). Semuanya punya jalur cadangan di atas; ditinjau lagi sebelum 2h.
- MapLibre menyimpan gambar lapisan di atas medan dan tidak memperbaruinya saat hanya warnanya berubah (6.23.1). Karena itu keadaan peta ikut ditulis di id lapisan dasar; lihat `kunciGambar`.
- MapLibre (±270 KB terkompresi, ditambah pekerjanya) hanya diunduh saat pengguna mendekat, jadi JS awal tidak bertambah.
- Nama kelurahan di bawah kursor masih dari titik tengah terdekat. Di skala kota selisihnya lebih terlihat; 2e-2 memakai batas wilayah dari Martin atau core-api.
