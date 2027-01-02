# 0050. Replay peringatan gempa dan temuan frekuensi Siaga

Tanggal: 2027-01-02 · Status: diterima

## Konteks

PRD T3 meminta 0 peringatan Siaga/Bahaya yang salah sasaran di set replay. Aturannya harus diuji terhadap sesuatu yang bukan aturan itu sendiri; menghitung ulang rumus yang sama hanya membuktikan kodenya konsisten.

## Keputusan

1. **Pembandingnya laporan warga DYFI USGS 2000–2026** per sel 10 km di Jawa Barat. Salah sasaran berarti bertingkat Siaga ke atas di sel yang dilaporkan tidak dirasakan (CDI < 2).
2. **Minimal 3 laporan per sel** untuk dinilai. Sel dengan satu laporan tetap ditampilkan terpisah.
3. **Frekuensi dihitung dari katalog BMKG 2008–2023**, diputar lewat `plan.Select` dan `plan.Decide` yang sebenarnya, di satu titik wakil per kabupaten/kota.

## Hasil (`docs/calibration/replay-peringatan.md`)

- **T3 terpenuhi untuk gempa**: dari 230 sel Siaga/Bahaya dengan minimal 3 laporan, 0 dilaporkan tidak dirasakan.
- Dengan minimal 1 laporan, 37 dari 824 sel Siaga/Bahaya dilaporkan tidak dirasakan.
- **Siaga terlalu sering untuk getaran lemah.** Satu lokasi mendapat 2,4 sampai 7,7 Siaga per tahun, dan 114 dari 217 sel Siaga (53%) melaporkan getaran lemah (CDI di bawah 3,5). Penyebabnya aturan PRD "M 5,0 ke atas di dalam radius dirasakan": radius M6 mencapai ±360 km, dan di tepinya getaran nyaris tidak terasa.
- Di Sukabumi, Cianjur, dan Garut jumlah push gempa mencapai 22 sampai 24 per tahun.

Aturannya **belum diubah**, karena tabel tingkat itu keputusan PRD. Pilihan untuk ditinjau sebelum 3e menyalakan push: Siaga untuk M 5 ke atas dibatasi jaraknya (misalnya setengah radius dirasakan), dan sisanya menjadi Waspada.

## Batas

- DYFI diisi orang yang merasakan gempa. Orang yang tidak merasakan apa-apa jarang melapor, jadi angka "tidak dirasakan" pasti terlalu rendah.
- Koordinat kabupaten memakai satu titik; lokasi lain di kabupaten yang sama bisa berbeda.
- Hanya gempa. Cuaca memakai poligon BMKG apa adanya. Titik api dan banjir punya laporan kalibrasi sendiri (ADR 0020, 0023), tetapi belum diputar per lokasi.
- Tsunami tidak ada di katalog, jadi aturannya hanya diuji unit test.
