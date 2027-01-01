# 0041. Bangunan dan pohon digambar sendiri di atas MapLibre

Tanggal: 2027-01-02 · Status: diterima

## Konteks

Di ADR 0040 bangunan digambar `fill-extrusion` MapLibre: balok polos sewarna. Pemilik proyek meminta peta yang jauh lebih nyata dan lebih mulus. Di laptopnya (Radeon 780M, 2560 piksel) peta kota berjalan ±30 bingkai per detik, dengan macet 1–1,4 detik saat pertama muncul. Pengukuran menunjukkan bebannya di GPU dan di CPU MapLibre, bukan di kode halaman. OpenMapTiles juga menggabungkan ribuan bangunan menjadi satu fitur per tinggi, jadi warnanya tidak bisa dibedakan per bangunan lewat gaya.

## Keputusan

1. **Lapisan khusus `LapisanBangunan`** (WebGL2, tanpa pustaka tambahan) menggantikan `fill-extrusion`. Pekerja web membaca ubin z14 yang sama, memecahnya per bangunan, lalu membuat dinding berjendela, atap limasan atau pelana untuk rumah, dan dak untuk gedung. ±10.000 bangunan selesai dalam ±0,3 detik di luar utas utama.
2. **Pohon ditanam dari warna citra Sentinel-2**: hanya di piksel hijau gelap yang bukan bangunan, jalan, sawah, atau air. Letaknya perkiraan, tetapi kawasan hijaunya nyata.
3. **Yang terlihat saja yang digambar.** Ubin dibagi 6 x 6 petak dengan kotak pembatas; pohon menipis di kejauhan.
4. **Atap memakai warna genteng yang diredam.** Ini melonggarkan ADR 0039 (warna hangat hanya untuk bahaya) khusus untuk permukaan satelit. Test menjaga kejenuhannya di bawah 40% warna tingkat bahaya paling pudar.
5. **Lebih hemat di tempat yang tidak terlihat:** ketinggian berhenti di zoom 12 (data aslinya 30 m), jaring medan 40 x 40, bayangan medan dan nama gang hanya di zoom yang membutuhkannya, sumber kosong tidak dipasang, dan arus sungai 30 kali per detik saat peta diam (dulu mengikuti layar 165 Hz).
6. **Peta kota disiapkan 2,6 detik setelah peta terbuka**, dengan pandangan awal Bandung, supaya shader sudah jadi saat pengguna mendekat. Tidak dilakukan di mutu Ringan.
7. **Warna berganti tanpa transisi.** Gambar lapisan di atas medan disimpan per ubin, jadi warna yang masih bertransisi tersimpan setengah jalan: jalan tetap berwarna malam setelah pindah ke siang.

## Konsekuensi

- Terukur di laptop pemilik, peta penuh layar: menggeser dari 34 menjadi 24 md per bingkai, memperkecil dari 34 menjadi 26 md, dengan detail jauh lebih banyak. 60 bingkai per detik belum tercapai; MapLibre dengan medan saja, tanpa lapisan apa pun, sudah memakan ±13 md.
- Tinggi bangunan tanpa data (bawaan OpenMapTiles 5 m), bentuk atap, warna, jendela, dan letak pohon adalah perkiraan. Denah, letak, dan tinggi yang tercatat berasal dari OpenStreetMap.
- Bangunan bertingkat rumit (`render_min_height`) digambar sebagai balok terpisah.
