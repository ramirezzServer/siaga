import type { Tingkat } from "@siaga/ui";

import type { Kamus } from "@/bahasa/id";
import type { Kelurahan } from "@/relief/data";
import { jarakKm } from "@/relief/geo";

import { ambangBanjir, aktifPada, akhirKejadian, nilaiBanjir, type Kejadian } from "./kejadian";

/**
 * Menyebut kejadian dengan kalimat sehari-hari, disusun dari data terstruktur. Judul dari
 * backend hanya cadangan: formatnya mengikuti sumber ("178 km Tenggara TRENGGALEK-JATIM")
 * dan hanya berbahasa Indonesia.
 */

const arah: readonly (readonly [RegExp, keyof Kamus["arah"]])[] = [
  [/^(?:timur\s*laut|ne|northeast|nne|ene)$/i, "ne"],
  [/^(?:barat\s*laut|nw|northwest|nnw|wnw)$/i, "nw"],
  [/^(?:barat\s*daya|sw|southwest|ssw|wsw)$/i, "sw"],
  [/^(?:tenggara|se|southeast|sse|ese)$/i, "se"],
  [/^(?:utara|n|north)$/i, "n"],
  [/^(?:selatan|s|south)$/i, "s"],
  [/^(?:timur|e|east)$/i, "e"],
  [/^(?:barat|w|west)$/i, "w"],
];

const POLA_ID =
  /^(?:(laut|darat),?\s+)?(\d+)\s*km\s+(?:arah\s+)?(timur\s*laut|barat\s*laut|barat\s*daya|tenggara|utara|selatan|timur|barat)\s+(.+)$/i;
const POLA_EN = /^(\d+)\s*km\s+([NSEW]{1,3})\s+of\s+(.+)$/;

/** "TRENGGALEK-JATIM" menjadi "Trenggalek"; "KEP.SANGIHE" dan singkatan NTT dibiarkan terbaca. */
export function rapikanTempat(nama: string): string {
  const bersih = nama
    .replace(/,?\s*Indonesia$/i, "")
    .replace(/\bKAB(?:UPATEN)?[-. ]+/i, "Kabupaten ")
    .replace(/\bKOTA[- ]+/i, "Kota ")
    .trim();
  if (/[a-z]{3}/.test(bersih.replace(/^(?:Kabupaten|Kota) /, ""))) return bersih;
  const [awalan, inti] = /^(Kabupaten |Kota )?(.*)$/.exec(bersih)?.slice(1) ?? ["", bersih];
  // Bagian terakhir setelah tanda hubung adalah singkatan provinsi.
  const bagian = (inti ?? "").split("-");
  const pakai = bagian.length > 1 ? bagian.slice(0, -1).join("-") : (inti ?? "");
  return `${awalan ?? ""}${pakai.toLowerCase().replace(/(^|[\s.-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase())}`;
}

export function tempatGempa(mentah: string, b: Kamus): string {
  const s = mentah.trim();
  const id = POLA_ID.exec(s);
  const en = id ? null : POLA_EN.exec(s);
  if (!id && !en) return s.charAt(0).toLowerCase() + s.slice(1);
  const [km, mata, dari] = id ? [id[2], id[3], id[4]] : [en?.[1], en?.[2], en?.[3]];
  const kunci = arah.find(([pola]) => pola.test(mata ?? ""))?.[1];
  const nama = rapikanTempat(dari ?? "");
  const sebut = b.sebut.jarakArah(km ?? "", kunci ? b.arah[kunci] : (mata ?? ""), nama);
  return id?.[1]?.toLowerCase() === "laut" ? b.sebut.diLaut(sebut) : sebut;
}

/** Nama titik sering mengulang nama sungainya ("Cikeas" di Cikeas, "Citarum Dayeuhkolot"). */
function titikSungai(sungai: string, titik: string): string {
  const sisa = titik.toLowerCase().startsWith(sungai.toLowerCase())
    ? titik.slice(sungai.length).trim()
    : titik;
  return sisa;
}

const umum = new Set(["muara", "hilir", "hulu", "tengah"]);

/** Nama titik pantau di dalam kalimat: "muara" adalah kata biasa, "Katulampa" nama tempat. */
export function namaTitik(k: Kejadian, b: Kamus): string {
  const f = k.flood;
  if (!f) return "";
  const t = titikSungai(f.river ?? "", f.site_name);
  if (!umum.has(t.toLowerCase())) return t;
  return b.kode === "id"
    ? t.toLowerCase()
    : ({ muara: "river mouth", hilir: "downstream", hulu: "upstream", tengah: "midstream" }[
        t.toLowerCase()
      ] ?? t);
}

export interface Tempat {
  readonly kelurahan: readonly Kelurahan[];
}

function tempatApi(k: Kejadian, b: Kamus, w: Tempat | undefined): string {
  let dekat: Kelurahan | undefined;
  let min = Infinity;
  for (const x of w?.kelurahan ?? []) {
    const d = (x.x - k.x) ** 2 + (x.y - k.y) ** 2;
    if (d < min) [min, dekat] = [d, x];
  }
  if (!dekat) return b.sebut.api;
  const km = jarakKm(k, dekat);
  const nama = `${dekat.nama}, ${dekat.kecamatan}`;
  return km <= 3 ? b.sebut.apiDi(nama) : b.sebut.apiDekat(b.f.km(km), nama);
}

/** Judul satu baris: apa dan di mana. */
export function judul(k: Kejadian, b: Kamus, w?: Tempat): string {
  switch (k.kind) {
    case "quake": {
      const m = k.quake?.magnitude ?? k.magnitude;
      const tempat = k.quake?.place ?? k.title.split(" — ")[1] ?? "";
      return m === null ? k.title : b.sebut.gempa(b.f.desimal(m), tempatGempa(tempat, b));
    }
    case "flood": {
      const f = k.flood;
      if (!f) return judulBanjirMentah(k.title, b);
      if (f.indicator === "rainfall") return b.sebut.subDas(f.site_name.replace(/^sub-DAS /i, ""));
      const titik = namaTitik(k, b);
      const sungai = f.river ?? f.site_name;
      return titik && titik !== sungai
        ? b.sebut.titikPantau(sungai, titik)
        : b.sebut.banjir(sungai);
    }
    case "fire":
      return tempatApi(k, b, w);
    case "weather": {
      const w0 = k.weather;
      const wilayah = w0?.area_desc;
      if (b.kode === "en")
        return w0?.text_en?.headline ?? `${b.sebut.hujan}${wilayah ? `, ${wilayah}` : ""}`;
      return k.title;
    }
    case "aq":
      return k.title;
  }
}

/** Sebelum rinciannya tiba, judul banjir hanya ada sebagai teks dari feed. */
function judulBanjirMentah(t: string, b: Kamus): string {
  const das = /sub-DAS (.+)$/i.exec(t);
  if (das?.[1]) return b.sebut.subDas(das[1]);
  const [, sungai, titik] = /banjir (.+?) di (.+)$/i.exec(t) ?? [];
  if (!sungai || !titik) return b.kode === "id" ? t : b.bahaya.flood;
  const sisa = titikSungai(sungai, titik);
  return sisa ? b.sebut.titikPantau(sungai, sisa) : b.sebut.banjir(sungai);
}

/** Tingkatnya baru tercapai bila debit menyentuh batas atas prakiraan, bukan nilai tengahnya. */
export const hanyaMungkin = (k: Kejadian): boolean =>
  k.level > 1 && (k.flood ? k.flood.possible : k.summary.includes("jadi kemungkinan"));

/** Sebelum rinciannya tiba, nama sungai dibaca dari judul feed. */
const namaSungai = (k: Kejadian): string | undefined =>
  k.kind === "flood"
    ? (k.flood?.river ?? /^Potensi banjir (.+?) di /.exec(k.title)?.[1])
    : undefined;

export const sebutTingkat = (k: Kejadian, b: Kamus): string =>
  hanyaMungkin(k) ? b.sebut.kemungkinan(b.tingkat[k.level]) : b.tingkat[k.level];

/** Hari puncak prakiraan; hujan sub-DAS bisa tidak punya puncak. */
export function puncakBanjir(k: Kejadian): string | undefined {
  const f = k.flood;
  if (!f) return undefined;
  if (f.peak_date) return f.peak_date;
  const besar = [...f.days].sort((a, c) => nilaiBanjir(f, c) - nilaiBanjir(f, a))[0];
  return besar?.date;
}

/** Kapan kejadian ini penting bagi pembaca, relatif terhadap waktu yang sedang dilihat. */
export function kapan(k: Kejadian, waktu: number, b: Kamus): string {
  if (!aktifPada(k, waktu)) return b.sebut.berakhir(b.f.lalu(akhirKejadian(k), waktu));
  switch (k.kind) {
    case "weather":
      return b.sebut.sampai(b.f.jam(k.expires_at));
    case "flood": {
      const p = puncakBanjir(k);
      return p ? b.sebut.puncak(b.f.hariDekat(p, waktu)) : "";
    }
    case "fire":
      return b.sebut.terlihat(b.f.lalu(k.fire?.last_detected_at ?? k.occurred_at, waktu));
    case "quake":
    case "aq":
      return b.f.lalu(k.occurred_at, waktu);
  }
}

/** Urutan daftar: tingkat, lalu yang sudah pasti sebelum yang masih mungkin, lalu terbaru. */
export const genting = (a: Kejadian, b: Kejadian): number =>
  b.level - a.level ||
  Number(hanyaMungkin(a)) - Number(hanyaMungkin(b)) ||
  b.occurred_at.localeCompare(a.occurred_at);

/** Baris kedua di daftar: seberapa genting dan kapan. */
export const keterangan = (k: Kejadian, waktu: number, b: Kamus): string =>
  [sebutTingkat(k, b), kapan(k, waktu, b)].filter(Boolean).join(", ");

/** Angka yang menjelaskan tingkat banjir: nilai tengah, batas atas, dan ambang tingkatnya. */
export function angkaBanjir(k: Kejadian): {
  tengah: number | undefined;
  atas: number | undefined;
  ambang: number | undefined;
  tingkat: Tingkat;
} {
  const f = k.flood;
  const a = f && ambangBanjir(f);
  const p = puncakBanjir(k);
  const hari = f?.days.find((d) => d.date === p);
  const nama = { 1: "info", 2: "waspada", 3: "siaga", 4: "bahaya" } as const;
  return {
    tengah: f && hari ? nilaiBanjir(f, hari) : undefined,
    atas: hanyaMungkin(k) ? (hari?.discharge_p75_m3s ?? undefined) : undefined,
    ambang: a?.[nama[k.level]],
    tingkat: k.level,
  };
}

export function langkah(k: Pick<Kejadian, "kind" | "level">, b: Kamus): string {
  return k.level === 1 ? b.langkah.info : b.langkah[k.kind][k.level >= 3 ? 1 : 0];
}

export interface Kelompok {
  readonly utama: Kejadian;
  /** Titik pantau lain di sungai yang sama, tingkat tertinggi lebih dulu. */
  readonly lain: readonly Kejadian[];
}

/** Satu baris per sungai: tiga titik Cisanggarung adalah satu masalah, bukan tiga. */
export function kelompokkan(isi: readonly Kejadian[]): Kelompok[] {
  const hasil: { utama: Kejadian; lain: Kejadian[] }[] = [];
  const sungai = new Map<string, { utama: Kejadian; lain: Kejadian[] }>();
  for (const k of isi) {
    const nama = k.level > 1 ? namaSungai(k) : undefined;
    const ada = nama ? sungai.get(nama) : undefined;
    if (ada) ada.lain.push(k);
    else {
      const baru = { utama: k, lain: [] };
      hasil.push(baru);
      if (nama) sungai.set(nama, baru);
    }
  }
  return hasil;
}

export function judulKelompok({ utama, lain }: Kelompok, b: Kamus, w?: Tempat): string {
  const sungai = lain.length > 0 ? namaSungai(utama) : undefined;
  return sungai ? b.sebut.banjir(sungai) : judul(utama, b, w);
}
