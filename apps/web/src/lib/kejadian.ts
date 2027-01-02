import type { HazardDetail } from "@siaga/api-client";

import type { Kelurahan, Sungai } from "@/relief/data";
import { diDalam, jarakKeGarisKm, jarakKm, KM_PER_PX, type Titik } from "@/relief/geo";

/** Kejadian sesuai kontrak core-api, ditambah posisi di peta relief. */
export interface Kejadian extends HazardDetail, Titik {
  /** Kunci pendek untuk alamat halaman. */
  readonly kunci: string;
  /** Benar bila isinya dibuat untuk desain, bukan data dari sumber. */
  readonly contoh: boolean;
  /** Rincian per jenis sudah diambil; feed hanya membawa ringkasannya. */
  readonly lengkap: boolean;
  /** Cincin luar area kejadian dalam koordinat peta [x, y, ...]; satu per poligon. */
  readonly cincin?: readonly (readonly number[])[];
}

export interface Terdampak {
  readonly kelurahan: Kelurahan;
  readonly km: number;
}

/** Radius dirasakan di permukaan, ADR 0026. 0 bila gempa terlalu dalam untuk dirasakan. */
export function radiusDirasakanKm(magnitudo: number, kedalamanKm: number): number {
  const r = 10 ** (0.35 * magnitudo + 0.46);
  return r > kedalamanKm ? Math.sqrt(r * r - kedalamanKm * kedalamanKm) : 0;
}

/** Akhir kejadian: masa berlakunya habis, atau ditarik sumber lebih dulu. */
export function akhirKejadian(k: Kejadian): number {
  const habis = Date.parse(k.expires_at);
  return k.ended_at ? Math.min(habis, Date.parse(k.ended_at)) : habis;
}

export function aktifPada(k: Kejadian, waktu: number): boolean {
  return Date.parse(k.occurred_at) <= waktu && waktu < akhirKejadian(k);
}

export function sudahTerjadi(k: Kejadian, waktu: number): boolean {
  return Date.parse(k.occurred_at) <= waktu;
}

/** Jarak tempat ke kejadian, atau undefined bila tempat itu di luar jangkauannya (PRD, Aturan bisnis). */
export function kmTerdampak(k: Kejadian, t: Titik, sungai: Sungai): number | undefined {
  const km = jarakKm(k, t);
  switch (k.kind) {
    case "quake":
      return k.quake && km <= k.quake.felt_radius_km ? km : undefined;
    case "weather":
      return k.cincin?.some((c) => diDalam(t, c)) ? km : undefined;
    case "fire":
      return km <= 10 ? km : undefined;
    case "flood": {
      // Indeks hujan mewakili satu sub-DAS, bukan satu titik; jangkauannya tidak ditebak.
      if (k.flood?.indicator === "rainfall") return undefined;
      const garis = ruasDekat(k, sungai);
      const keSungai = garis ? jarakKeGarisKm(t, garis) : km;
      return keSungai <= 2 ? keSungai : undefined;
    }
    case "aq":
      return undefined;
  }
}

/** Ruas sungai 25 km di sekitar titik pantau: bagian yang diwakili satu titik. */
export function ruasDekat(k: Kejadian, sungai: Sungai): readonly number[] | undefined {
  const nama = alurBanjir(k, sungai);
  const alur = nama ? sungai.alur[nama] : undefined;
  if (!alur) return undefined;
  const hasil: number[] = [];
  for (let i = 0; i + 1 < alur.length; i += 2) {
    const [x, y] = [alur[i] ?? 0, alur[i + 1] ?? 0];
    if (Math.hypot(x - k.x, y - k.y) * KM_PER_PX <= 12.5) hasil.push(x, y);
  }
  return hasil;
}

/** Area cuaca untuk digambar peta; satu kejadian bisa punya beberapa poligon. */
export const areaCuaca = (k: Kejadian) =>
  (k.cincin ?? []).map((garis, i) => ({ id: `${k.kunci}-${i}`, garis, tingkat: k.level }));

type Banjir = NonNullable<HazardDetail["flood"]>;

/**
 * Lama hujan yang menentukan tingkat sub-DAS: hujan 6 jam bisa melewati ambangnya padahal
 * hujan 24 jam tidak, jadi angka dan ambang yang ditampilkan harus dari jendela yang sama.
 */
export function jendelaHujan(f: Banjir): number {
  const puncak = [...f.days].sort((a, b) => b.level - a.level)[0];
  return puncak?.window_hours ?? 24;
}

/** Nilai penentu banjir hari itu: debit, atau hujan dalam jendela penentunya. */
export function nilaiBanjir(f: Banjir, d: Banjir["days"][number]): number {
  if (f.indicator === "discharge") return d.discharge_m3s ?? 0;
  const jam = jendelaHujan(f);
  return (jam === 3 ? d.rain_3h_mm : jam === 6 ? d.rain_6h_mm : d.rain_24h_mm) ?? 0;
}

export const ambangBanjir = (f: Banjir) =>
  f.thresholds.find(
    (t) => t.window_hours === (f.indicator === "discharge" ? null : jendelaHujan(f)),
  ) ?? f.thresholds[0];

export function daftarTerdampak(
  k: Kejadian,
  kelurahan: readonly Kelurahan[],
  sungai: Sungai,
): Terdampak[] {
  const hasil: Terdampak[] = [];
  for (const kel of kelurahan) {
    const km = kmTerdampak(k, kel, sungai);
    if (km !== undefined) hasil.push({ kelurahan: kel, km });
  }
  return hasil.sort((a, b) => a.km - b.km);
}

/**
 * Sel model GloFAS berukuran ±5 km, jadi titiknya bisa jatuh jauh dari sungainya. Di peta,
 * titik pantau ditempelkan ke alur sungai yang dipantaunya.
 */
export function tempelSungai<K extends Kejadian>(k: K, sungai: Sungai): K {
  if (k.kind !== "flood" || k.contoh) return k;
  const t = sungai.titik.find((x) => `river:${x.id}` === k.source_event_id);
  const alur = t && sungai.alur[t.sungai];
  if (!t || !alur) return k;
  const [x, y] = [alur[t.i * 2], alur[t.i * 2 + 1]];
  return x === undefined || y === undefined ? k : { ...k, x, y };
}

/** Nama alur di peta untuk satu titik pantau; Cileungsi digambar sebagai hulu Kali Bekasi. */
export const alurBanjir = (k: Kejadian, sungai: Sungai | undefined): string | undefined =>
  sungai?.titik.find((x) => `river:${x.id}` === k.source_event_id)?.sungai ??
  k.flood?.river ??
  undefined;
