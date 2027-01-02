/** Waktu dan angka per bahasa. Jam selalu WIB, apa pun zona waktu perangkatnya. */
export type Waktu = string | number;

interface KataLalu {
  readonly baruSaja: string;
  menit: (n: number) => string;
  jam: (n: number) => string;
  hari: (n: number) => string;
  lalu: (s: string) => string;
  lagi: (s: string) => string;
  readonly hariIni: string;
  readonly besok: string;
  readonly kemarin: string;
}

const WIB = { timeZone: "Asia/Jakarta" } as const;
/** Hari ke berapa menurut WIB, supaya "besok" tidak bergantung zona waktu perangkat. */
const nomorHari = (w: Waktu) => Math.floor((new Date(w).getTime() + 7 * 3_600_000) / 86_400_000);

export function buatFormat(lokal: "id-ID" | "en-GB", kata: KataLalu) {
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(lokal, { ...WIB, ...o });
  const jamMenit = f({ hour: "2-digit", minute: "2-digit" });
  const detik = f({ timeStyle: "medium" });
  const hariTanggal = f({ weekday: "short", day: "numeric", month: "short" });
  const lengkap = f({ day: "numeric", month: "long", year: "numeric" });
  const bulat = new Intl.NumberFormat(lokal, { maximumFractionDigits: 1 });
  const satu = new Intl.NumberFormat(lokal, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const jam = (w: Waktu) => `${jamMenit.format(new Date(w))} WIB`;
  const hari = (w: Waktu) => hariTanggal.format(new Date(w));
  const angka = (n: number) => bulat.format(n);
  const desimal = (n: number) => satu.format(n);
  return {
    jam,
    hari,
    angka,
    desimal,
    jamDetik: (w: Waktu) => detik.format(new Date(w)),
    /** ["Sab", "2 Jan"] untuk sumbu grafik. */
    hariPisah(w: Waktu): [string, string] {
      const b = hariTanggal.formatToParts(new Date(w));
      const ambil = (t: string) => b.find((x) => x.type === t)?.value ?? "";
      return [ambil("weekday"), `${ambil("day")} ${ambil("month")}`];
    },
    tanggal: (w: Waktu) => lengkap.format(new Date(w)),
    km: (n: number) => `${n < 10 ? desimal(n) : angka(Math.round(n))}\u00a0km`,
    /** "hari ini", "besok", atau tanggalnya. */
    hariDekat(w: Waktu, acuan: number): string {
      const beda = nomorHari(w) - nomorHari(acuan);
      return beda === 0
        ? kata.hariIni
        : beda === 1
          ? kata.besok
          : beda === -1
            ? kata.kemarin
            : hari(w);
    },
    /** Selisih waktu sehari-hari, relatif terhadap `acuan` (bukan jam perangkat). */
    lalu: (w: Waktu, acuan: number): string => {
      const menit = Math.round((acuan - new Date(w).getTime()) / 60_000);
      const n = Math.abs(menit);
      if (n < 1) return kata.baruSaja;
      const sebut =
        n < 60
          ? kata.menit(n)
          : n < 36 * 60
            ? kata.jam(Math.round(n / 60))
            : kata.hari(Math.round(n / 1440));
      return menit > 0 ? kata.lalu(sebut) : kata.lagi(sebut);
    },
  };
}

export type Format = ReturnType<typeof buatFormat>;
