import { tingkat } from "@siaga/ui";
import { PbfWriter } from "pbf";
import { describe, expect, it } from "vitest";

import {
  arsir,
  bangunUbin,
  genteng,
  LANGKAH,
  lebarUbin,
  peluangPohon,
  PETAK,
  rapikan,
  susutkan,
  tinggiPerkiraan,
} from "./ubin";

type Cincin = [number, number][];
const zig = (n: number) => (n << 1) ^ (n >> 31);

/** Ubin vektor berisi poligon bangunan, cukup untuk menguji pembangun bentuk. */
function ubin(bangunan: { cincin: Cincin; tinggi: number }[]): ArrayBuffer {
  const tulis = new PbfWriter();
  tulis.writeMessage(
    3,
    (_, layer) => {
      layer.writeVarintField(15, 2);
      layer.writeStringField(1, "building");
      bangunan.forEach((b, i) => {
        layer.writeMessage(
          2,
          (__, f) => {
            f.writePackedVarint(2, [0, i]);
            f.writeVarintField(3, 3);
            const g: number[] = [];
            let [x, y] = [0, 0];
            b.cincin.forEach(([a, c], k) => {
              if (k === 0) g.push((1 << 3) | 1);
              if (k === 1) g.push(((b.cincin.length - 1) << 3) | 2);
              g.push(zig(a - x), zig(c - y));
              [x, y] = [a, c];
            });
            g.push(15);
            f.writePackedVarint(4, g);
          },
          undefined,
        );
      });
      layer.writeStringField(3, "render_height");
      for (const b of bangunan)
        layer.writeMessage(
          4,
          (__, v) => {
            v.writeDoubleField(3, b.tinggi);
          },
          undefined,
        );
      layer.writeVarintField(5, 4096);
    },
    undefined,
  );
  return tulis.finish().slice().buffer;
}
const kotak = (x: number, y: number, s: number): Cincin => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
];
const bangun = (b: { cincin: Cincin; tinggi: number }[]) =>
  bangunUbin({ x: 13089, y: 8507, vektor: ubin(b), tanah: () => 700 });

describe("bangunan dari ubin", () => {
  it("rumah beratap miring, gedung beratap datar, keduanya berdiri di tanah", () => {
    const rumah = new Float32Array(bangun([{ cincin: kotak(1000, 1000, 20), tinggi: 4 }]).titik);
    const gedung = new Float32Array(bangun([{ cincin: kotak(1000, 1000, 60), tinggi: 40 }]).titik);
    const puncak = (f: Float32Array) => {
      let t = -Infinity;
      for (let i = 3; i < f.length; i += LANGKAH / 4) t = Math.max(t, f[i] ?? 0);
      return t;
    };
    expect(puncak(rumah)).toBeGreaterThan(5);
    expect(puncak(gedung)).toBe(40);
    expect(rumah[2]).toBe(700);
  });

  it("bangunan di tepi digambar satu kali, oleh ubin yang memuat titik tengahnya", () => {
    expect(bangun([{ cincin: kotak(-30, 500, 40), tinggi: 5 }]).jumlahBangunan).toBe(0);
    expect(bangun([{ cincin: kotak(-10, 500, 40), tinggi: 5 }]).jumlahBangunan).toBe(1);
  });

  it("petak menaungi semua indeks tepat satu kali", () => {
    const h = bangun(
      Array.from({ length: 40 }, (_, i) => ({
        cincin: kotak((i * 977) % 4000, (i * 613) % 4000, 25),
        tinggi: 5 + i,
      })),
    );
    let jumlah = 0;
    for (let n = 0; n < PETAK * PETAK; n++) jumlah += h.petak[n * 6 + 1] ?? 0;
    expect(h.jumlahBangunan).toBe(40);
    expect(jumlah).toBe(h.indeks.length);
  });

  it("ubin z14 di Bandung selebar 2,43 km", () => {
    expect(lebarUbin(8507)).toBeCloseTo(2428, -1);
  });
});

describe("alat bentuk", () => {
  const persegi: Cincin = kotak(0, 0, 10);
  it("menyusutkan dan melebarkan cincin di kedua arah putaran", () => {
    for (const c of [persegi, [...persegi].reverse()]) {
      const xs = susutkan(c, 2)?.map((p) => p[0]) ?? [];
      expect(Math.min(...xs)).toBeCloseTo(2);
      expect(Math.max(...xs)).toBeCloseTo(8);
    }
    expect(susutkan(persegi, 5.5)).toBeUndefined();
  });

  it("membuang titik di tengah sisi lurus", () => {
    expect(rapikan([[0, 0], [5, 0], [10, 0], [10, 10], [0, 10]])).toHaveLength(4); // prettier-ignore
  });

  it("mengarsir poligon berlubang", () => {
    const isi = new Uint8Array(100);
    const c = (r: Cincin) => r.map(([x, y]) => ({ x, y }));
    arsir(isi, 10, [c(persegi), c(kotak(4, 4, 2))], 1);
    expect(isi.reduce((a, b) => a + b, 0)).toBe(96);
  });
});

describe("perkiraan yang jujur", () => {
  it("hanya tinggi bawaan 5 m yang diganti", () => {
    expect(tinggiPerkiraan(12, 100, 0.9)).toBe(12);
    for (const r of [0, 0.5, 0.99]) {
      expect(tinggiPerkiraan(5, 80, r)).toBeGreaterThan(2.5);
      expect(tinggiPerkiraan(5, 80, r)).toBeLessThan(7);
    }
  });

  it("pohon hanya di warna hijau gelap, bukan di atap atau sawah terang", () => {
    expect(peluangPohon([40, 62, 35])).toBeGreaterThan(0.5);
    expect(peluangPohon([150, 110, 95])).toBe(0);
    expect(peluangPohon([130, 165, 100])).toBe(0);
  });

  it("warna genteng jauh lebih pudar dari warna bahaya", () => {
    const jenuh = ([r, g, b]: readonly [number, number, number]) =>
      (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(r, g, b);
    const rgb = (h: string) =>
      [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
    const bahaya = Math.min(...([2, 3, 4] as const).map((t) => jenuh(rgb(tingkat[t].warna))));
    for (const w of genteng) expect(jenuh(w)).toBeLessThan(bahaya * 0.4);
  });
});
