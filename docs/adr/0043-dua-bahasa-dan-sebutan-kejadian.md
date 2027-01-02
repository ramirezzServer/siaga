# 0043. Dua bahasa tanpa next-intl, dan kejadian disebut dari data terstruktur

Tanggal: 2027-01-02 · Status: diterima

## Konteks

Arsitektur awal menyebut next-intl. Saat web dipakai dengan data asli (2 Januari 2027: 24 titik banjir, 2 titik api, gempa M6,8 jauh), masalah yang lebih besar muncul: judul dan ringkasan dari backend mengikuti format sumbernya ("178 km Tenggara TRENGGALEK-JATIM"), hanya berbahasa Indonesia, dan menulis "Bahaya" untuk debit yang perkiraan tengahnya masih di bawah ambang Bahaya.

## Keputusan

1. **Kamus bertipe, bukan next-intl.** `bahasa/id.ts` adalah objek biasa; tipenya menjadi `Kamus`, jadi kunci yang belum diterjemahkan di `en.ts` menggagalkan `tsc` (syarat US-32). Kalimat berparameter adalah fungsi. Tiap bahasa hanya mengunduh kamusnya sendiri, karena JS awal beranda tinggal beberapa KB dari anggaran 200 KB.
2. **Indonesia di akar, Inggris di `/en`**, masing-masing dengan tata letak akar sendiri. `proxy.ts` mengantar pengunjung baru menurut Accept-Language; pilihan di menu disimpan di cookie `siaga.bahasa` dan selalu menang. Alamat `/en` tidak dialihkan balik.
3. **Kejadian disebut dari data terstruktur** (`lib/sebut.ts`), dalam kedua bahasa. Judul backend hanya cadangan. Teks resmi BMKG tetap apa adanya.
4. **Tingkat dari batas atas prakiraan ditulis "Kemungkinan Bahaya"**, dengan tiga angka: perkiraan tengah, kemungkinan atas, dan ambangnya.
5. **Titik pantau di satu sungai menjadi satu baris**, dan tingkat Info dilipat. Di garis waktu, tiap jenis bahaya mendapat satu jalur berisi tingkat tertinggi.
6. **Gempa jauh yang terasa di Jawa Barat ikut tampil** (`impacted_region_count > 0`) tanpa penanda palsu di tepi peta. Ini mengganti aturan "±100 km dari tepi lembar" di ADR 0042.
7. **Nama kelurahan dari raster batas asli** (`kelurahan.webp`, ±152 m per piksel, 137 KB, dimuat hanya di `/peta`). Titik tengah terdekat menyebut kelurahan yang salah di 28,9% luas provinsi.
8. **Titik pantau ditempelkan ke alur sungainya** di peta, karena pusat sel GloFAS bisa meleset beberapa kilometer.
9. **User story R1 diuji di Chrome** (`apps/web/e2e`) melawan server tiruan, di CI.

## Konsekuensi

- Menambah bahasa ketiga berarti satu berkas kamus dan satu folder rute.
- Kalimat baru dari backend tidak otomatis tampil; strukturnya yang dipakai.
- Nama tempat tetap berbahasa Indonesia di versi Inggris ("Kabupaten Purwakarta").
- Garis waktu belum bisa membedakan "tidak ada kejadian" dari "sistem sedang mati"; butuh riwayat status sumber di core-api.
