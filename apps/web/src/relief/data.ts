import { aset } from "@/lib/aset";

import { LEBAR, TINGGI } from "./geo";

export interface Kabupaten {
  readonly kode: string;
  readonly nama: string;
  readonly x: number;
  readonly y: number;
  readonly garis: readonly (readonly number[])[];
}

export interface Kelurahan {
  readonly nama: string;
  readonly kelurahan: boolean;
  readonly kecamatan: string;
  readonly kodeKecamatan: string;
  readonly kabupaten: string;
  readonly x: number;
  readonly y: number;
}

export interface TitikPantau {
  readonly id: string;
  readonly sungai: string;
  readonly nama: string;
  readonly x: number;
  readonly y: number;
  readonly i: number;
}

export interface Sungai {
  readonly alur: Readonly<Record<string, readonly number[]>>;
  /** Penampang memanjang Citarum: [km dari hulu, meter, ...]. */
  readonly profilCitarum: readonly number[];
  readonly titik: readonly TitikPantau[];
}

export interface Wilayah {
  readonly kabupaten: readonly Kabupaten[];
  readonly kelurahan: readonly Kelurahan[];
  readonly sungai: Sungai;
}

async function json<T>(nama: string): Promise<T> {
  const r = await fetch(aset(`relief/${nama}`));
  if (!r.ok) throw new Error(`gagal memuat ${nama}: HTTP ${r.status}`);
  return (await r.json()) as T;
}

interface KelurahanMentah {
  kecamatan: [string, string][];
  kelurahan: [string, number, 0 | 1, number, number][];
}

let wilayah: Promise<Wilayah> | undefined;

/** Batas kab/kota, kelurahan, dan sungai; dimuat sekali untuk semua halaman. */
export function muatWilayah(): Promise<Wilayah> {
  wilayah ??= (async () => {
    const [kabupaten, kel, sungai] = await Promise.all([
      json<Kabupaten[]>("kabupaten.json"),
      json<KelurahanMentah>("kelurahan.json"),
      json<Sungai>("sungai.json"),
    ]);
    const namaKab = new Map(kabupaten.map((k) => [k.kode, k.nama]));
    return {
      kabupaten,
      sungai,
      kelurahan: kel.kelurahan.map(([nama, iKec, kelurahan, x, y]) => {
        const [kodeKecamatan, kecamatan] = kel.kecamatan[iKec] ?? ["", ""];
        return {
          nama,
          kelurahan: kelurahan === 1,
          kecamatan,
          kodeKecamatan,
          kabupaten: namaKab.get(kodeKecamatan.slice(0, 5)) ?? "",
          x,
          y,
        };
      }),
    };
  })();
  wilayah.catch(() => {
    // Permintaan berikutnya mencoba lagi, bukan menerima galat yang sama.
    wilayah = undefined;
  });
  return wilayah;
}

export interface Relief {
  /** Ketinggian daratan dalam meter; 0 di laut. */
  readonly tinggi: Float32Array;
  /** Jarak ke garis pantai dalam piksel; negatif di daratan, dipotong di -8 dan 55. */
  readonly pantai: Float32Array;
  /** Indeks kab/kota + 1 per setengah piksel; 0 di luar Jawa Barat. */
  readonly kab: Uint8Array;
}

async function piksel(nama: string, lebar: number, tinggi: number): Promise<Uint8ClampedArray> {
  const r = await fetch(aset(`relief/${nama}`));
  if (!r.ok) throw new Error(`gagal memuat ${nama}: HTTP ${r.status}`);
  const gambar = await createImageBitmap(await r.blob(), { colorSpaceConversion: "none" });
  const kanvas = document.createElement("canvas");
  kanvas.width = lebar;
  kanvas.height = tinggi;
  const ctx = kanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("kanvas 2D tidak tersedia");
  ctx.drawImage(gambar, 0, 0);
  gambar.close();
  return ctx.getImageData(0, 0, lebar, tinggi).data;
}

export async function muatRelief(): Promise<Relief> {
  const [a, b] = await Promise.all([
    piksel("relief.webp", LEBAR, TINGGI),
    piksel("wilayah.png", LEBAR * 2, TINGGI * 2),
  ]);
  const n = LEBAR * TINGGI;
  const tinggi = new Float32Array(n);
  const pantai = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    tinggi[i] = (a[i * 4]! * 256 + a[i * 4 + 1]!) * 3;
    pantai[i] = a[i * 4 + 2]! / 4 - 8;
  }
  const kab = new Uint8Array(n * 4);
  for (let i = 0; i < kab.length; i++) kab[i] = b[i * 4]!;
  return { tinggi, pantai, kab };
}

let indeks: Promise<Uint16Array> | undefined;

/**
 * Nomor kelurahan + 1 per setengah piksel, dari batas wilayah aslinya. Titik tengah terdekat
 * menyebut kelurahan yang salah di 29% luas provinsi, jadi tidak cukup untuk menjawab
 * "saya di kelurahan mana".
 */
export function muatIndeksKelurahan(): Promise<Uint16Array> {
  indeks ??= (async () => {
    const d = await piksel("kelurahan.webp", LEBAR * 2, TINGGI * 2);
    const hasil = new Uint16Array(d.length / 4);
    for (let i = 0; i < hasil.length; i++) hasil[i] = (d[i * 4]! << 8) | d[i * 4 + 1]!;
    return hasil;
  })();
  indeks.catch(() => {
    indeks = undefined;
  });
  return indeks;
}

/** Kelurahan di titik peta; undefined di laut dan di luar Jawa Barat. */
export function kelurahanDi(
  indeks: Uint16Array,
  semua: readonly Kelurahan[],
  t: { readonly x: number; readonly y: number },
): Kelurahan | undefined {
  const [x, y] = [Math.floor(t.x * 2), Math.floor(t.y * 2)];
  if (x < 0 || y < 0 || x >= LEBAR * 2 || y >= TINGGI * 2) return undefined;
  const n = indeks[y * LEBAR * 2 + x] ?? 0;
  return n === 0 ? undefined : semua[n - 1];
}
