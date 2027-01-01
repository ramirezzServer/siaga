/** Gerak gelombang gempa, dipakai bersama oleh peta dan angka penghitung di halaman. */
export const lamaGuncang = (radiusPx: number) => 1.6 + radiusPx / 190;
/** Bagian radius yang sudah dilewati muka gelombang pada waktu t (0..1). */
export const majuGelombang = (t: number) => 1 - (1 - t) ** 1.7;
