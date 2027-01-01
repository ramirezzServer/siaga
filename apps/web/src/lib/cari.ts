import type { Kelurahan } from "@/relief/data";

/** Lembang di Kecamatan Lembang lebih mungkin dimaksud daripada Lembang di tempat lain. */
const ibu = (k: Kelurahan) => Number(k.kecamatan === k.nama);
/** Nama yang sama: yang di kota didahulukan karena lebih sering dicari. */
const kota = (k: Kelurahan) => Number(k.kabupaten.startsWith("Kota"));

export const ratakan = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Kelurahan, kecamatan, atau kab/kota yang cocok. Setiap kata kueri harus menjadi awal
 * sebuah kata pada nama lengkapnya, jadi "dago coblong" dan "cob dago" sama-sama ketemu.
 */
export function cariKelurahan(semua: readonly Kelurahan[], kueri: string, maks = 7): Kelurahan[] {
  const kata = ratakan(kueri).split(" ").filter(Boolean);
  if (kata.length === 0) return [];
  const utuh = kata.join(" ");
  const nilai: [number, Kelurahan][] = [];
  for (const k of semua) {
    const nama = ratakan(k.nama);
    const penuh = ` ${nama} ${ratakan(k.kecamatan)} ${ratakan(k.kabupaten)}`;
    if (!kata.every((w) => penuh.includes(` ${w}`))) continue;
    nilai.push([
      nama === utuh ? 0 : nama.startsWith(utuh) ? 1 : nama.includes(kata[0] ?? "") ? 2 : 3,
      k,
    ]);
  }
  nilai.sort(
    (a, b) =>
      a[0] - b[0] ||
      ibu(b[1]) - ibu(a[1]) ||
      kota(b[1]) - kota(a[1]) ||
      a[1].nama.length - b[1].nama.length ||
      a[1].nama.localeCompare(b[1].nama),
  );
  return nilai.slice(0, maks).map(([, k]) => k);
}
