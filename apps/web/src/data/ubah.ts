import type { HazardDetail, HazardSummary, SourceStatus } from "@siaga/api-client";

import type { Kejadian } from "@/lib/kejadian";
import { kePeta } from "@/relief/geo";

/** Jarak titik poligon terkecil yang masih terlihat di peta, px (±90 m). */
const RAPAT = 0.3;

/** Cincin luar GeoJSON [bujur, lintang][] menjadi [x, y, ...] peta, tanpa titik yang berhimpit. */
export function cincinPeta(area: HazardDetail["area"]): number[][] {
  if (!area) return [];
  return area.coordinates.flatMap((poligon) => {
    const hasil: number[] = [];
    for (const titik of poligon[0] ?? []) {
      const { x, y } = kePeta(titik[1] ?? 0, titik[0] ?? 0);
      const n = hasil.length;
      if (n >= 2 && Math.hypot(x - (hasil[n - 2] ?? 0), y - (hasil[n - 1] ?? 0)) < RAPAT) continue;
      hasil.push(x, y);
    }
    return hasil.length >= 6 ? [hasil] : [];
  });
}

export function dariRincian(d: HazardDetail): Kejadian {
  const cincin = cincinPeta(d.area);
  return {
    ...d,
    ...kePeta(d.location.latitude, d.location.longitude),
    kunci: d.id,
    contoh: false,
    lengkap: true,
    ...(cincin.length > 0 ? { cincin } : {}),
  };
}

/** Kejadian dari feed: tanpa rincian per jenis sampai dibutuhkan. */
export function dariRingkasan(s: HazardSummary): Kejadian {
  return {
    ...s,
    ...kePeta(s.location.latitude, s.location.longitude),
    kunci: s.id,
    contoh: false,
    lengkap: false,
    merged_into: null,
    area: null,
    quake: null,
    weather: null,
    flood: null,
    fire: null,
  };
}

/** Menggabungkan feed baru; rincian yang sudah diambil dipakai lagi selama revisinya sama. */
export function gabung(lama: readonly Kejadian[], baru: readonly HazardSummary[]): Kejadian[] {
  const punya = new Map(lama.map((k) => [k.id, k]));
  return baru.map((s) => {
    const k = punya.get(s.id);
    return k?.lengkap && k.revision === s.revision ? { ...k, ...s } : dariRingkasan(s);
  });
}

/** Lembar peta beserta laut di sekelilingnya; gempa jauh di luar ini tidak relevan bagi Jawa Barat. */
export const diLembar = (k: { x: number; y: number }): boolean =>
  k.x > -360 && k.x < 1384 && k.y > -300 && k.y < 1360;

export interface Sumber {
  readonly nama: string;
  readonly isi: string;
  readonly tautan: string;
  /** Umur pengambilan berhasil terakhir; undefined bila belum pernah berhasil. */
  readonly menit: number | undefined;
  readonly keadaan: "tepat" | "terlambat";
}

const penyedia: Record<SourceStatus["provider"], { nama: string; isi: string; tautan: string }> = {
  bmkg: {
    nama: "BMKG",
    isi: "Gempa, peringatan dini dan prakiraan cuaca",
    tautan: "https://www.bmkg.go.id",
  },
  usgs: { nama: "USGS", isi: "Gempa pembanding", tautan: "https://earthquake.usgs.gov" },
  openmeteo: {
    nama: "Open-Meteo",
    isi: "Debit sungai GloFAS, hujan sub-DAS, kualitas udara",
    tautan: "https://open-meteo.com",
  },
  firms: {
    nama: "NASA FIRMS",
    isi: "Titik panas satelit",
    tautan: "https://firms.modaps.eosdis.nasa.gov",
  },
  openaq: { nama: "OpenAQ", isi: "Sensor kualitas udara", tautan: "https://openaq.org" },
};

/**
 * Satu baris per penyedia. Satu konektor bermasalah menandai penyedianya terlambat, dan umur
 * yang ditulis adalah milik konektor itu: lebih baik terlalu hati-hati daripada menutupi.
 */
export function ringkasSumber(daftar: readonly SourceStatus[], kini: number): Sumber[] {
  return (Object.keys(penyedia) as SourceStatus["provider"][]).flatMap((p) => {
    const milik = daftar.filter((s) => s.provider === p);
    if (milik.length === 0) return [];
    const telat = milik.filter((s) => s.state === "late");
    const umur = (telat.length > 0 ? telat : milik).map((s) =>
      s.last_success_at ? Math.max(0, (kini - Date.parse(s.last_success_at)) / 60_000) : Infinity,
    );
    const menit = telat.length > 0 ? Math.max(...umur) : Math.min(...umur);
    return [
      {
        ...penyedia[p],
        menit: Number.isFinite(menit) ? menit : undefined,
        keadaan: telat.length > 0 ? ("terlambat" as const) : ("tepat" as const),
      },
    ];
  });
}
