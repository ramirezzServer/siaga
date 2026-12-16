# 0031. Kelonggaran terhadap batas laju BMKG

Tanggal: 2026-12-16 · Status: diterima · Mengubah angka di ADR 0009 butir 6 dan 7

## Konteks

Pada 16 Des 2026 ingest dinyalakan lagi setelah tiga minggu mati. Selama sapuan `bmkg-prakiraan` berjalan, BMKG membalas HTTP 429 dengan `Retry-After` 5 menit untuk semua endpoint sekaligus (prakiraan, gempa, RSS CAP). Pola yang tercatat di `/status` dan log:

- Blokir datang setelah 57–100 kode sapuan (15.57, 16.06, 16.20, 16.35 WIB), tidak pernah selama sapuan dijeda. Dari pukul 16.12 sampai 16.19 WIB polling gempa dan CAP berhasil lagi.
- Halaman data BMKG masih menulis batas 60 permintaan per menit per IP. Anggaran ingest 55/menit dengan burst 5, jadi paling banyak 59 dalam 60 detik: kelonggarannya satu request.
- **Jam monotonik proses di WSL2 berjalan ±3–4% lebih cepat daripada jam dinding.** Jeda sapuan 299 detik berakhir ±10 detik terlalu cepat dua kali (BMKG menjawab `Retry-After` 9 dan 10 detik), dan jeda 15 menit berakhir ±30 detik terlalu cepat (diprediksi sebelum diamati). Pembatas laju memakai jam yang sama, jadi 59 per menit menurut proses bisa menjadi ±61 menurut BMKG.
- Jitter ±10% di runner juga memotong jeda `Retry-After`: polling `gempaterkini` mencoba lagi 19 detik sebelum blokir berakhir.
- Jeda sapuan naik menurut jumlah jeda sepanjang sapuan (1, 2, 4, 8, 15 menit), bukan menurut kegagalan beruntun. Beberapa blokir di awal membuat sisa sapuan tidak pernah selesai (355 dari 5.957 kode dalam 40 menit).

Penyebab pastinya di sisi BMKG tidak bisa dilihat. Penjelasan yang paling cocok adalah laju kita menyentuh 60 per menit karena kelonggaran yang terlalu tipis. Kemungkinan lain yang belum disingkirkan: IP dipakai bersama pengguna lain, atau BMKG menghitung lebih ketat daripada yang ditulis.

## Keputusan

1. **Anggaran BMKG 45/menit, sapuan 40/menit.** Burst tetap 5, jadi paling banyak 49 request dalam 60 detik menurut proses, dan 58 bila jam proses 20% lebih cepat (`TestBMKGBudgetMargin`). Lima request per menit tetap tidak pernah dipakai sapuan, untuk gempa dan CAP (±4,5/menit).
2. **`INGEST_BMKG_PER_MINUTE` (10–55, bawaan 45)** mengatur anggaran bersama; anggaran sapuan selalu lima di bawahnya. Bila 429 masih muncul, laju diturunkan lewat `.env` tanpa patch.
3. **`Retry-After` ditambah kelonggaran 10%** (`schedule.RetryDelay`, tetap dibatasi 1 jam) dan jitter tidak boleh memotongnya. Berlaku untuk semua sumber.
4. **Jeda sapuan kembali ke awal setelah ada kode yang berhasil.** Jeda hanya naik eksponensial selama sumber terus gagal.

## Konsekuensi

- Satu sapuan penuh ±2,5 jam (sebelumnya ±2 jam), masih jauh di bawah interval 6 jam. Batas `late` di `/v1/sources` (ADR 0030) tidak berubah.
- Bila BMKG tetap memblokir sesekali, sapuan kehilangan ±5,5 menit per blokir, bukan sampai 15 menit.
- Semua konektor BMKG masih mencoba sekali selama blokir karena jadwalnya terpisah. Itu paling banyak beberapa request per blokir dan tidak terlihat memperpanjangnya.
- Penyimpangan jam hanya diamati di laptop ini (WSL2). Di VM produksi kelonggarannya tetap dipakai sebagai pengaman.
