import type { HazardDetail } from "@siaga/api-client";
import type { Tingkat } from "@siaga/ui";

import type { Kelurahan, Sungai } from "@/relief/data";
import { diDalam, jarakKeGarisKm, jarakKm, kePeta, KM_PER_PX, type Titik } from "@/relief/geo";

/** Kejadian sesuai kontrak core-api, ditambah posisi di peta relief. */
export interface Kejadian extends HazardDetail, Titik {
  /** Kunci pendek untuk alamat halaman. */
  readonly kunci: string;
  /** Benar bila isinya dibuat untuk desain, bukan data dari sumber. */
  readonly contoh: boolean;
  /** Area kejadian dalam koordinat peta [x, y, ...]. */
  readonly garis?: readonly number[];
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

export function aktifPada(k: Kejadian, waktu: number): boolean {
  return Date.parse(k.occurred_at) <= waktu && waktu < Date.parse(k.expires_at);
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
      return k.garis && diDalam(t, k.garis) ? km : undefined;
    case "fire":
      return km <= 10 ? km : undefined;
    case "flood": {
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
  const alur = k.flood?.river ? sungai.alur[k.flood.river] : undefined;
  if (!alur) return undefined;
  const hasil: number[] = [];
  for (let i = 0; i + 1 < alur.length; i += 2) {
    const [x, y] = [alur[i] ?? 0, alur[i + 1] ?? 0];
    if (Math.hypot(x - k.x, y - k.y) * KM_PER_PX <= 12.5) hasil.push(x, y);
  }
  return hasil;
}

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

/** Satu langkah yang bisa dilakukan sekarang; kalimat pertama yang dibaca setelah judul. */
export function langkah(jenis: HazardDetail["kind"], tingkat: Tingkat): string {
  if (tingkat === 1) return "Tidak ada yang perlu kamu lakukan sekarang.";
  switch (jenis) {
    case "quake":
      return tingkat >= 3
        ? "Keluar dari bangunan yang retak dan jauhi lereng. Gempa susulan bisa terjadi."
        : "Periksa rumahmu dari retakan. Siapkan jalur keluar.";
    case "weather":
      return tingkat >= 3
        ? "Tunda perjalanan. Jauhi pohon besar, papan reklame, dan tepi sungai."
        : "Bawa jas hujan dan hindari berteduh di bawah pohon.";
    case "flood":
      return tingkat >= 3
        ? "Pindahkan barang dan kendaraan ke tempat tinggi. Siapkan tas darurat."
        : "Pantau ketinggian air di dekat rumahmu dan amankan dokumen.";
    case "fire":
      return "Jangan dekati lokasi. Laporkan ke 113 bila api mendekati permukiman.";
    case "aq":
      return "Kurangi kegiatan berat di luar ruangan.";
  }
}

export const panduan: Record<HazardDetail["kind"], readonly string[]> = {
  quake: [
    "Di dalam ruangan: merunduk, lindungi kepala, dan bertahan di bawah meja sampai guncangan berhenti.",
    "Setelah berhenti, keluar lewat tangga, bukan lift. Matikan kompor dan listrik bila sempat.",
    "Di luar: jauhi bangunan, tiang listrik, dan lereng.",
    "Di pantai: bila guncangan kuat atau lama, segera ke tempat tinggi tanpa menunggu peringatan.",
  ],
  weather: [
    "Masuk ke bangunan permanen. Mobil tertutup lebih aman daripada gubuk atau pohon.",
    "Cabut peralatan listrik dan jauhi jendela saat petir.",
    "Jangan menerobos genangan; arus setinggi lutut bisa menjatuhkan orang dewasa.",
  ],
  flood: [
    "Matikan listrik dari meteran sebelum air masuk.",
    "Bawa dokumen, obat rutin, air minum, dan pengisi daya.",
    "Pindah sebelum jalan terputus, terutama bila ada anak kecil, lansia, atau orang sakit.",
  ],
  fire: [
    "Tutup jendela bila ada asap dan pakai masker.",
    "Siapkan jalur keluar yang berlawanan dengan arah angin.",
  ],
  aq: ["Pakai masker yang rapat dan tutup jendela."],
};

export { kePeta };
