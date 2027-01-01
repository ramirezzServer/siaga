/**
 * Koordinat peta relief: piksel Web Mercator zoom 9 terhadap ubin (407, 264), dengan
 * baris awal dipotong 32 piksel. Satu piksel ±303 m, jadi jarak di peta bisa dihitung
 * langsung (distorsi Mercator di lintang 6–8 derajat di bawah 1%).
 */
export const LEBAR = 1024;
export const TINGGI = 912;
export const KM_PER_PX = 0.3034;

export const UBIN_X = 407;
export const UBIN_Y = 264;
/** Baris piksel ubin yang dibuang dari atas lembar. */
export const POTONG = 32;
const SKALA = 2 ** 9;

export interface Titik {
  readonly x: number;
  readonly y: number;
}

export function kePeta(lat: number, lon: number): Titik {
  const merc = Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI;
  return {
    x: (((lon + 180) / 360) * SKALA - UBIN_X) * 256,
    y: (((1 - merc) / 2) * SKALA - UBIN_Y) * 256 - POTONG,
  };
}

export function keLatLon(x: number, y: number): { lat: number; lon: number } {
  const lon = ((x / 256 + UBIN_X) / SKALA) * 360 - 180;
  const n = Math.PI * (1 - (2 * ((y + POTONG) / 256 + UBIN_Y)) / SKALA);
  return { lat: (Math.atan(Math.sinh(n)) * 180) / Math.PI, lon };
}

export function jarakKm(a: Titik, b: Titik): number {
  return Math.hypot(a.x - b.x, a.y - b.y) * KM_PER_PX;
}

/** Jarak titik ke ruas garis berkoordinat datar [x0, y0, x1, y1, ...], dalam km. */
export function jarakKeGarisKm(t: Titik, garis: readonly number[]): number {
  let min = Infinity;
  for (let i = 0; i + 3 < garis.length; i += 2) {
    const ax = garis[i] ?? 0;
    const ay = garis[i + 1] ?? 0;
    const dx = (garis[i + 2] ?? 0) - ax;
    const dy = (garis[i + 3] ?? 0) - ay;
    const p = dx * dx + dy * dy;
    const s = p === 0 ? 0 : Math.min(1, Math.max(0, ((t.x - ax) * dx + (t.y - ay) * dy) / p));
    min = Math.min(min, Math.hypot(t.x - ax - s * dx, t.y - ay - s * dy));
  }
  return min * KM_PER_PX;
}

export function diDalam(t: Titik, poligon: readonly number[]): boolean {
  let dalam = false;
  for (let i = 0, j = poligon.length - 2; i < poligon.length; j = i, i += 2) {
    const xi = poligon[i] ?? 0;
    const yi = poligon[i + 1] ?? 0;
    const xj = poligon[j] ?? 0;
    const yj = poligon[j + 1] ?? 0;
    if (yi > t.y !== yj > t.y && t.x < ((xj - xi) * (t.y - yi)) / (yj - yi) + xi) dalam = !dalam;
  }
  return dalam;
}
