# Replay peringatan gempa

Dibuat `make alert-replay` (ADR 0050). Jangan diedit manual.

Aturan diputar dengan kode alert-engine yang sebenarnya, termasuk penggabungan gempa dalam 10 menit. Ambang pribadi: bawaan (Waspada ke atas).

## Seberapa sering satu lokasi diperingatkan

Katalog BMKG 2008-11-01 sampai 2023-01-26 (14.2 tahun, 92887 gempa, 0 tidak valid). Satu titik wakil per kabupaten/kota. Angka adalah push per tahun.

| Kode  | Kabupaten/kota          | Waspada | Siaga | Bahaya | Semua | Susulan digabung |
| ----- | ----------------------- | ------: | ----: | -----: | ----: | ---------------: |
| 32.01 | Kabupaten Bogor         |     6.5 |  6.18 |   0.00 |  12.7 |              5.7 |
| 32.02 | Kabupaten Sukabumi      |    16.2 |  7.73 |   0.14 |  24.0 |              6.5 |
| 32.03 | Kabupaten Cianjur       |    14.9 |  6.88 |   0.07 |  21.8 |              6.7 |
| 32.04 | Kabupaten Bandung       |    14.8 |  5.62 |   0.14 |  20.6 |              5.5 |
| 32.05 | Kabupaten Garut         |    16.6 |  5.48 |   0.21 |  22.3 |              5.5 |
| 32.06 | Kabupaten Tasikmalaya   |    10.7 |  5.55 |   0.14 |  16.4 |              4.8 |
| 32.07 | Kabupaten Ciamis        |     5.0 |  4.85 |   0.14 |  10.0 |              3.4 |
| 32.08 | Kabupaten Kuningan      |     2.0 |  3.44 |   0.07 |   5.5 |              2.0 |
| 32.09 | Kabupaten Cirebon       |     1.4 |  2.67 |   0.00 |   4.1 |              1.5 |
| 32.10 | Kabupaten Majalengka    |     1.5 |  3.65 |   0.07 |   5.3 |              2.2 |
| 32.11 | Kabupaten Sumedang      |     2.7 |  4.35 |   0.07 |   7.2 |              2.8 |
| 32.12 | Kabupaten Indramayu     |     0.7 |  2.39 |   0.00 |   3.1 |              1.2 |
| 32.13 | Kabupaten Subang        |     1.1 |  2.95 |   0.07 |   4.1 |              1.8 |
| 32.14 | Kabupaten Purwakarta    |     3.0 |  4.57 |   0.07 |   7.7 |              3.4 |
| 32.15 | Kabupaten Karawang      |     1.1 |  3.23 |   0.00 |   4.4 |              2.0 |
| 32.16 | Kabupaten Bekasi        |     0.8 |  3.93 |   0.00 |   4.7 |              2.7 |
| 32.17 | Kabupaten Bandung Barat |     7.0 |  6.18 |   0.07 |  13.2 |              5.2 |
| 32.18 | Kabupaten Pangandaran   |     8.5 |  5.27 |   0.07 |  13.8 |              4.3 |
| 32.71 | Kota Bogor              |     7.0 |  6.32 |   0.00 |  13.3 |              5.9 |
| 32.72 | Kota Sukabumi           |    15.3 |  7.09 |   0.14 |  22.5 |              7.2 |
| 32.73 | Kota Bandung            |     6.6 |  4.99 |   0.07 |  11.7 |              4.0 |
| 32.74 | Kota Cirebon            |     1.4 |  2.60 |   0.00 |   4.0 |              1.5 |
| 32.75 | Kota Bekasi             |     1.1 |  4.64 |   0.00 |   5.8 |              3.5 |
| 32.76 | Kota Depok              |     2.3 |  5.69 |   0.00 |   8.0 |              4.6 |
| 32.77 | Kota Cimahi             |     6.2 |  5.34 |   0.07 |  11.6 |              4.1 |
| 32.78 | Kota Tasikmalaya        |     7.3 |  5.27 |   0.14 |  12.7 |              4.1 |
| 32.79 | Kota Banjar             |     5.0 |  4.78 |   0.07 |   9.8 |              3.4 |

## Apakah Siaga dan Bahaya salah sasaran (T3)

Dibandingkan dengan laporan warga DYFI USGS 2000–2026 di Jawa Barat, per sel 10 km. Salah sasaran: bertingkat Siaga ke atas, tetapi intensitasnya dilaporkan di bawah 2 (tidak dirasakan). Lemah: 2 sampai 3,5.

### Sel dengan minimal 1 laporan

| Tingkat | Sel | Tidak dirasakan | Lemah |
| ------- | --: | --------------: | ----: |
| Info    | 326 |              84 |   211 |
| Waspada |  75 |               9 |    50 |
| Siaga   | 796 |              37 |   490 |
| Bahaya  |  28 |               0 |     6 |

### Sel dengan minimal 3 laporan

| Tingkat | Sel | Tidak dirasakan | Lemah |
| ------- | --: | --------------: | ----: |
| Info    |  15 |               0 |    14 |
| Waspada |   6 |               0 |     6 |
| Siaga   | 217 |               0 |   114 |
| Bahaya  |  13 |               0 |     1 |

Siaga/Bahaya yang dilaporkan tidak dirasakan: 0 sel.
