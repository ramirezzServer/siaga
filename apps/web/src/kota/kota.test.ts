import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";

import { daftarUbin } from "@/relief/citra";
import { keLatLon, kePeta } from "@/relief/geo";
import { bobotKota, keKameraKota, LEBIH, LEBIH_KOTA, lebihUntuk } from "@/relief/kamera";

import { ejaanSungai, gayaKota, type KeadaanKota } from "./gaya";

const keadaan: KeadaanKota = {
  tema: "siang",
  citra: "satelit",
  ringan: false,
  sungai: { Citarum: 3, Cimanuk: 1 },
  sungaiTampil: true,
  area: [{ garis: [500, 400, 560, 400, 560, 460], tingkat: 3 }],
  radius: [{ x: 500, y: 500, radius: 60, tingkat: 2 }],
};
const adaLapisan = (k: KeadaanKota, id: string) => gayaKota(k).layers.some((l) => l.id === id);

describe("gaya peta kota", () => {
  it("lolos validasi spesifikasi MapLibre di semua tema, permukaan, dan mutu", () => {
    for (const tema of ["siang", "malam"] as const)
      for (const citra of ["satelit", "lukisan"] as const)
        for (const ringan of [true, false])
          expect(validateStyleMin(gayaKota({ ...keadaan, tema, citra, ringan }))).toEqual([]);
  });

  it("hanya meminta citra di permukaan satelit, dan medan di luar mutu ringan", () => {
    expect(gayaKota(keadaan).sources).toHaveProperty("citra");
    expect(gayaKota({ ...keadaan, citra: "lukisan" }).sources).not.toHaveProperty("citra");
    expect(gayaKota({ ...keadaan, ringan: true }).terrain).toBeUndefined();
    expect(adaLapisan({ ...keadaan, ringan: true }, "bangunan")).toBe(false);
  });

  it("mewarnai sungai hanya bila statusnya naik dan lapisannya menyala", () => {
    expect(adaLapisan(keadaan, "sungai-naik")).toBe(true);
    expect(adaLapisan({ ...keadaan, sungai: { Citarum: 1 } }, "sungai-naik")).toBe(false);
    expect(adaLapisan({ ...keadaan, sungaiTampil: false }, "sungai-naik")).toBe(false);
  });

  it("mengenali ejaan sungai di OpenStreetMap", () => {
    expect(ejaanSungai("Citarum")).toEqual(expect.arrayContaining(["Citarum", "Ci Tarum"]));
    expect(ejaanSungai("Cimanuk")).toContain("Walungan Cimanuk");
    expect(ejaanSungai("Kali Bekasi")).toEqual(
      expect.arrayContaining(["Kali Bekasi", "Sungai Bekasi"]),
    );
  });
});

describe("gambar ubin yang disimpan MapLibre", () => {
  it("daftar id lapisan berubah tiap warna atau status berubah", () => {
    const id = (k: KeadaanKota) =>
      gayaKota(k)
        .layers.map((l) => l.id)
        .join();
    for (const beda of [
      { tema: "malam" },
      { sungai: { Citarum: 4 } },
      { area: [] },
      { radius: [] },
    ] as const satisfies Partial<KeadaanKota>[])
      expect(id({ ...keadaan, ...beda })).not.toBe(id(keadaan));
    expect(id({ ...keadaan })).toBe(id(keadaan));
  });
});

describe("pertukaran relief dan peta kota", () => {
  it("relief sudah serata medan kota sebelum peta kota terlihat", () => {
    expect(lebihUntuk(1200)).toBe(LEBIH);
    for (let jarak = 3; jarak < 1000; jarak *= 1.05)
      if (bobotKota(jarak) > 0) expect(lebihUntuk(jarak)).toBeCloseTo(LEBIH_KOTA, 6);
    expect(bobotKota(100)).toBe(1);
    expect(bobotKota(400)).toBe(0);
  });

  it("satu piksel layar sama lebarnya di kedua peta", () => {
    const pose = { ...kePeta(-6.9175, 107.6098), jarak: 200, azimut: 0.4, miring: 0.5 };
    const k = keKameraKota(pose, 900);
    // Dunia MapLibre selebar 512 * 2^zoom px; geser 10 px ke timur.
    const bujur = k.center[0] + (10 / (512 * 2 ** k.zoom)) * 360;
    const geser = kePeta(k.center[1], bujur).x - pose.x;
    expect(geser).toBeCloseTo((10 * 2 * Math.tan(Math.PI / 12) * 200) / 900, 6);
    expect(k.bearing).toBeCloseTo((-0.4 * 180) / Math.PI);
  });
});

describe("ubin citra", () => {
  it("menutupi lembar relief tanpa baris di luarnya", () => {
    expect(daftarUbin(9, () => true)).toHaveLength(16);
    const ubin = daftarUbin(11, () => true);
    expect(new Set(ubin.map((u) => `${u.kolom}/${u.baris}`)).size).toBe(ubin.length);
    expect(Math.min(...ubin.map((u) => u.y))).toBe(0);
  });

  it("nomor ubin cocok dengan letaknya di peta", () => {
    const u = daftarUbin(11, () => true)[0];
    if (!u) throw new Error("daftar kosong");
    const { lon } = keLatLon(u.x / 4, 0);
    expect(Math.floor(((lon + 180) / 360) * 2 ** 11 + 1e-6)).toBe(u.kolom);
  });
});
