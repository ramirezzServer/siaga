const WIB = { timeZone: "Asia/Jakarta" } as const;

const jamMenit = new Intl.DateTimeFormat("id-ID", { ...WIB, hour: "2-digit", minute: "2-digit" });
const hariTanggal = new Intl.DateTimeFormat("id-ID", {
  ...WIB,
  weekday: "short",
  day: "numeric",
  month: "short",
});
const lengkap = new Intl.DateTimeFormat("id-ID", {
  ...WIB,
  day: "numeric",
  month: "long",
  year: "numeric",
});

type Waktu = string | number;

export const jam = (w: Waktu) => `${jamMenit.format(new Date(w))} WIB`;
export const hari = (w: Waktu) => hariTanggal.format(new Date(w));
export const tanggal = (w: Waktu) => lengkap.format(new Date(w));

/** Selisih waktu dalam bahasa sehari-hari, relatif terhadap `acuan` (bukan jam perangkat). */
export function lalu(w: Waktu, acuan: number): string {
  const menit = Math.round((acuan - new Date(w).getTime()) / 60_000);
  const sebut = (n: number) =>
    n < 1
      ? "baru saja"
      : n < 60
        ? `${n} menit`
        : n < 36 * 60
          ? `${Math.round(n / 60)} jam`
          : `${Math.round(n / 1440)} hari`;
  if (Math.abs(menit) < 1) return "baru saja";
  return menit > 0 ? `${sebut(menit)} lalu` : `${sebut(-menit)} lagi`;
}

const angkaId = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
export const angka = (n: number) => angkaId.format(n);
export const desimal = (n: number) => n.toFixed(1).replace(".", ",");
