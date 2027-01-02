import { describe, expect, it } from "vitest";

import { kelurahanDi } from "./data";
import { diDalam, jarakKeGarisKm, jarakKm, keLatLon, kePeta, LEBAR, TINGGI } from "./geo";
import { luncuran } from "./kendali";
import { antara, jarakUntuk, jepitPose, poseAwal, susul, type Pose } from "./kamera";

describe("geo", () => {
  it("bolak-balik lintang bujur tepat sampai 1e-9 derajat", () => {
    for (const [lat, lon] of [
      [-6.92, 107.61],
      [-7.79, 108.5],
      [-5.93, 106.4],
    ] as const) {
      const p = kePeta(lat, lon);
      const b = keLatLon(p.x, p.y);
      expect(b.lat).toBeCloseTo(lat, 9);
      expect(b.lon).toBeCloseTo(lon, 9);
    }
  });

  it("jarak Bandung-Bogor cocok dengan jarak lingkaran besar dalam 1%", () => {
    // Haversine (-6,9175, 107,6191) ke (-6,5971, 106,8060): 96,6 km.
    const km = jarakKm(kePeta(-6.9175, 107.6191), kePeta(-6.5971, 106.806));
    expect(Math.abs(km / 96.6 - 1)).toBeLessThan(0.01);
  });

  it("titik di dalam poligon dan jarak ke garis", () => {
    const kotak = [0, 0, 10, 0, 10, 10, 0, 10];
    expect(diDalam({ x: 5, y: 5 }, kotak)).toBe(true);
    expect(diDalam({ x: 11, y: 5 }, kotak)).toBe(false);
    expect(jarakKeGarisKm({ x: 5, y: 10 }, [0, 0, 10, 0])).toBeCloseTo(3.034);
  });
});

describe("kamera", () => {
  const jauh: Pose = { x: 900, y: 700, jarak: 200, azimut: 1, miring: 0.9 };

  it("perpindahan berawal dan berakhir tepat, dan mundur di tengah bila jauh", () => {
    const dekat: Pose = { ...poseAwal, x: 100, y: 100, jarak: 200 };
    expect(antara(dekat, jauh, 0).jarak).toBeCloseTo(200);
    expect(antara(dekat, jauh, 1)).toMatchObject({ x: 900, y: 700 });
    expect(antara(dekat, jauh, 0.5).jarak).toBeGreaterThan(400);
  });

  it("hasil menyusul tidak bergantung pada laju bingkai", () => {
    const jalan = (fps: number) => {
      let p = poseAwal;
      for (let i = 0; i < fps; i++) p = susul(p, jauh, 1 / fps, 3);
      return p;
    };
    expect(jalan(30).x).toBeCloseTo(jalan(144).x, 6);
    expect(jalan(30).jarak).toBeCloseTo(jalan(144).jarak, 6);
  });

  it("pose dijepit ke wilayah data, jarak cukup untuk memuat radius", () => {
    expect(jepitPose({ ...jauh, x: -500, miring: 3 })).toMatchObject({ x: 20 });
    expect(jarakUntuk(200, 0.5)).toBeGreaterThan(jarakUntuk(200, 1.6));
  });
});

describe("indeks kelurahan", () => {
  it("menerjemahkan titik peta ke kelurahan, dan kosong di luar peta", () => {
    const semua = [{ nama: "A" }, { nama: "B" }] as never;
    const indeks = new Uint16Array(LEBAR * 2 * TINGGI * 2);
    indeks[LEBAR * 2 * 3 + 5] = 2;
    expect(kelurahanDi(indeks, semua, { x: 2.6, y: 1.7 })).toEqual({ nama: "B" });
    expect(kelurahanDi(indeks, semua, { x: 2, y: 1.7 })).toBeUndefined();
    expect(kelurahanDi(indeks, semua, { x: -1, y: 0 })).toBeUndefined();
  });
});

describe("luncuran seret", () => {
  const jejak = (kecepatan: number) =>
    Array.from({ length: 6 }, (_, i) => ({ saat: i * 16, x: (kecepatan * i * 16) / 1000, y: 0 }));
  it("meneruskan lemparan searah dan membatasinya", () => {
    const l = luncuran(jejak(800), 80, 1000);
    expect(l?.x).toBeGreaterThan(100);
    expect(l?.y).toBe(0);
    expect(luncuran(jejak(50_000), 80, 1000)?.x).toBeCloseTo(550);
  });
  it("berhenti di tempat bila jari sudah diam atau geraknya pelan", () => {
    expect(luncuran(jejak(800), 400, 1000)).toBeUndefined();
    expect(luncuran(jejak(50), 80, 1000)).toBeUndefined();
    expect(luncuran([], 0, 1000)).toBeUndefined();
  });
});
