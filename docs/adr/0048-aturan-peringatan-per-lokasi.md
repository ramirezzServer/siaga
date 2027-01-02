# 0048. Aturan peringatan per lokasi tersimpan

Tanggal: 2027-01-02 · Status: diterima

## Konteks

geo-processor memberi satu tingkat per kejadian. Yang dibutuhkan pengguna adalah tingkat di lokasinya. PRD memberi aturan jangkauan, tetapi tiga di antaranya butuh data yang belum ada: alur sungai, batas sub-DAS, dan desa pesisir.

## Keputusan

1. **Fungsi Go murni** di `services/alert-engine/internal/domain/rule`, bukan CEL.
2. **Gempa dihitung ulang per lokasi** dari jarak ke episenter. Ambangnya sama dengan geo-processor, dan kesamaannya dijaga satu tabel (`contracts/testdata/tingkat-gempa.csv`, 720 baris) yang diuji kedua layanan. Mengubah salah satunya saja menggagalkan CI.
3. **Cuaca**: lokasi di dalam poligon CAP, tingkatnya tingkat kejadian. **Titik api**: ≤ 10 km dari deteksi terdekat, bukan dari titik tengah kejadian.
4. **Banjir debit**: ≤ 2 km dari ruas sungai bernama sama yang berjarak paling jauh 7,5 km dari titik pantau. Ruasnya dari OpenStreetMap (`make ruas-sungai`). Selama ruas satu titik belum tersedia, jangkauannya 2 km dari titik itu sendiri. Titik itu pusat sel GloFAS dan bisa beberapa km dari sungainya, jadi cadangan ini bisa salah sasaran; begitu ruasnya diisi, CI mewajibkan semua titik punya ruas. Empat titik yang selnya lebih dari 5 km dari tempat yang diwakilinya (Cileungsi, pertemuan Cileungsi-Cikeas, Kota Bekasi, muara Cimanuk) memakai letak asli di `letak-sungai-32.csv`.
5. **Indeks hujan**: lokasi di sel hujan 9 km yang paling banyak diisi sub-DAS itu. Batas ini sekasar model hujannya; poligon HydroBASINS akan memberi kesan teliti yang tidak dimiliki datanya. Tidak pernah Bahaya.
6. **Tsunami**: Bahaya bila BMKG menyatakan potensi, desanya pesisir, dan lokasinya di dalam radius dirasakan. Pesisir = desa yang berjarak ≤ 2 km dari laut (295 desa di 11 kabupaten/kota), dihitung dari batas wilayah. Pantai utara dan selatan tidak dibedakan; keliru memperingatkan lebih baik daripada keliru diam.
7. **Kejadian berisi NaN, tak hingga, atau tanpa area ditolak** sebelum dinilai. Semua perbandingan dengan NaN bernilai salah, jadi gempa besar yang rusak datanya akan diam-diam dianggap tidak menjangkau siapa pun.

## Konsekuensi

- Kotak pencarian lokasi di database diuji dengan fuzzing: tidak ada lokasi bertingkat Waspada ke atas yang berada di luarnya.
- Data geografi dibangun `scripts/bangun-geodata-peringatan.py` dan diperiksa saat layanan menyala; data rusak menghentikan start.
- Angka 2 km untuk pesisir dan 7,5 km untuk ruas sungai adalah pilihan awal, bukan batas resmi.
- Laporan replay T3 ada di ADR 0050. **Belum ada**: isi `ruas-sungai-32.csv`.
