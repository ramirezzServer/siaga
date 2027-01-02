# 0042. Web tersambung ke core-api dan realtime-gateway

Tanggal: 2027-01-02 · Status: diterima

## Keputusan

1. **Satu penyedia data di peramban** (`apps/web/src/data`) untuk beranda dan peta. Keadaannya `memuat`, `live`, atau `contoh`.
2. **Data contoh dan data live tidak pernah dicampur.** Contoh hanya tampil bila core-api belum pernah terjangkau, disertai keterangan di beranda dan panel. Setelah live, gangguan sesaat membiarkan data terakhir tetap tampil.
3. **REST lewat asal yang sama.** Next.js meneruskan `/api/siaga/*` ke `CORE_API_URL` (bawaan `http://127.0.0.1:8083`), jadi CORS tidak dibutuhkan.
4. **Siaran langsung ke gateway** di `NEXT_PUBLIC_REALTIME_URL` (bawaan `http://localhost:8085`): WebSocket, lalu SSE bila WebSocket tidak pernah berhasil. Urutannya mengikuti ADR 0037: tunggu `ready`, baru ambil ulang lewat REST; `reset` juga memuat ulang. Sambungan yang diam 70 detik dianggap putus. Pengambilan berkala tiap 5 menit saat tersambung, tiap menit saat tidak.
5. **Langganan tanpa sel H3** karena peta memuat seluruh provinsi.
6. **Rincian diambil bertahap** (empat sekaligus) untuk kejadian aktif dan gempa Waspada ke atas; yang lain saat dipilih. Revisi lama tidak menimpa yang baru.
7. **Halaman `/kejadian/{id}` dirender server**, jadi teks peringatan ada di HTML pertama. core-api mati menampilkan halaman "belum bisa dimuat", bukan 404.
8. **Kelurahan terdampak gempa dan cuaca dari core-api.** Banjir dan titik api tetap perkiraan di peramban; indeks hujan sub-DAS tidak diberi jangkauan karena tidak mewakili satu titik.

## Konsekuensi

- Gempa jauh di luar lembar peta (±100 km dari tepinya) tidak ditampilkan. Diubah ADR 0043: yang terasa di Jawa Barat tetap tampil.
- Kejadian baru dari siaran merambat di peta tanpa memindahkan kamera pengguna.
- Lubang di dalam poligon peringatan cuaca diabaikan saat digambar.
- Nama kelurahan di bawah kursor dan terjemahan Inggris (F30): lihat ADR 0043.
