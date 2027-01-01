import { describe, expect, it } from "vitest";

import { diDalam, jarakKeGarisKm, jarakKm, keLatLon, kePeta } from "./geo";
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
