import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { buatCss } from "@siaga/ui";
import { describe, expect, it } from "vitest";

import { cianjur, semuaKejadian, terkini } from "@/contoh/skenario";
import { susunBaris } from "@/peta/garis-waktu";
import type { Kabupaten, Kelurahan, Sungai } from "@/relief/data";

import { cariKelurahan } from "./cari";
import { aktifPada, daftarTerdampak, langkah, radiusDirasakanKm } from "./kejadian";
import { lalu } from "./waktu";

const baca = (nama: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../public/relief/${nama}`, import.meta.url), "utf8"));
const sungai = baca("sungai.json") as Sungai;
const kabupaten = baca("kabupaten.json") as Kabupaten[];
const mentah = baca("kelurahan.json") as {
  kecamatan: [string, string][];
  kelurahan: [string, number, number, number, number][];
};
const kelurahan: Kelurahan[] = mentah.kelurahan.map(([nama, i, kel, x, y]) => {
  const [kode, kec] = mentah.kecamatan[i] ?? ["", ""];
  return {
    nama,
    kelurahan: kel === 1,
    kecamatan: kec,
    kodeKecamatan: kode,
    kabupaten: kabupaten.find((k) => k.kode === kode.slice(0, 5))?.nama ?? "",
    x,
    y,
  };
});

describe("aset wilayah", () => {
  it("memuat 27 kab/kota, 627 kecamatan, dan 5.957 kelurahan/desa dengan induk lengkap", () => {
    expect(kabupaten).toHaveLength(27);
    expect(mentah.kecamatan).toHaveLength(627);
    expect(kelurahan).toHaveLength(5957);
    expect(kelurahan.every((k) => k.kabupaten !== "" && k.kecamatan !== "")).toBe(true);
  });

  it("profil Citarum turun terus dari hulu ke muara", () => {
    const m = sungai.profilCitarum.filter((_, i) => i % 2 === 1);
    expect(m[0]).toBeGreaterThan(1400);
    for (let i = 1; i < m.length; i++) expect(m[i]).toBeLessThanOrEqual(m[i - 1] ?? 0);
  });
});

describe("pencarian", () => {
  it("mendahulukan ibu kecamatan, lalu kota", () => {
    expect(cariKelurahan(kelurahan, "lembang")[0]?.kabupaten).toBe("Kabupaten Bandung Barat");
    expect(cariKelurahan(kelurahan, "Dago")[0]?.kabupaten).toBe("Kota Bandung");
  });
  it("urutan kata bebas dan kueri kosong tidak menghasilkan apa-apa", () => {
    expect(cariKelurahan(kelurahan, "cob dago")[0]?.kecamatan).toBe("Coblong");
    expect(cariKelurahan(kelurahan, "  ")).toEqual([]);
    expect(cariKelurahan(kelurahan, "zzz")).toEqual([]);
  });
});

describe("kejadian", () => {
  it("radius dirasakan mengikuti contoh ADR 0026", () => {
    expect(radiusDirasakanKm(3, 0)).toBeCloseTo(32, 0);
    expect(radiusDirasakanKm(5, 10)).toBeGreaterThan(155);
    expect(radiusDirasakanKm(3, 250)).toBe(0);
  });

  it("kunci dan id unik, dan hanya gempa yang bukan contoh", () => {
    expect(new Set(semuaKejadian.map((k) => k.kunci)).size).toBe(semuaKejadian.length);
    expect(new Set(semuaKejadian.map((k) => k.id)).size).toBe(semuaKejadian.length);
    for (const k of semuaKejadian) expect(k.contoh, k.kunci).toBe(k.kind !== "quake");
  });

  it("daftar terdampak urut dari yang terdekat dan tidak keluar dari radius", () => {
    const g = cianjur.kejadian[0];
    if (!g) throw new Error("skenario kosong");
    const d = daftarTerdampak(g, kelurahan, sungai);
    expect(d[0]?.kelurahan.kabupaten).toBe("Kabupaten Cianjur");
    for (let i = 1; i < d.length; i++)
      expect(d[i]?.km ?? 0).toBeGreaterThanOrEqual(d[i - 1]?.km ?? 0);
    expect(d.at(-1)?.km).toBeLessThanOrEqual(g.quake?.felt_radius_km ?? 0);
  });

  it("banjir menjangkau tepi sungai di dekat titik pantau, bukan seluruh alur", () => {
    const b = terkini.kejadian.find((k) => k.kunci === "banjir-dayeuhkolot");
    if (!b) throw new Error("data uji hilang");
    const kecamatan = new Set(
      daftarTerdampak(b, kelurahan, sungai).map((t) => t.kelurahan.kecamatan),
    );
    expect(kecamatan).toContain("Dayeuhkolot");
    expect(kecamatan).not.toContain("Karawang Barat");
  });

  it("kejadian aktif tepat sejak terjadi sampai kedaluwarsa", () => {
    for (const k of semuaKejadian) {
      expect(aktifPada(k, Date.parse(k.occurred_at))).toBe(true);
      expect(aktifPada(k, Date.parse(k.expires_at))).toBe(false);
    }
  });

  it("batang garis waktu yang tumpang tindih tidak berbagi baris", () => {
    const baris = susunBaris(terkini.kejadian);
    const batang = terkini.kejadian.filter((k) => baris.has(k.kunci));
    for (const a of batang)
      for (const b of batang) {
        if (a === b || baris.get(a.kunci) !== baris.get(b.kunci)) continue;
        expect(
          a.expires_at <= b.occurred_at || b.expires_at <= a.occurred_at,
          `${a.kunci} ${b.kunci}`,
        ).toBe(true);
      }
  });

  it("Info tidak menyuruh apa pun dan Siaga selalu punya langkah", () => {
    expect(langkah("fire", 1)).toMatch(/Tidak ada/);
    for (const j of ["quake", "weather", "flood", "fire", "aq"] as const)
      expect(langkah(j, 3)).not.toMatch(/Tidak ada/);
  });
});

describe("waktu", () => {
  it("selisih waktu relatif terhadap waktu peta", () => {
    const kini = Date.parse("2026-12-29T19:00:00Z");
    expect(lalu("2026-12-29T18:59:50Z", kini)).toBe("baru saja");
    expect(lalu("2026-12-29T18:20:00Z", kini)).toBe("40 menit lalu");
    expect(lalu("2026-12-29T16:36:38Z", kini)).toBe("2 jam lalu");
    expect(lalu("2026-12-29T20:00:00Z", kini)).toBe("1 jam lagi");
  });
});

describe("gaya", () => {
  it("setiap variabel CSS yang dipakai memang ada", () => {
    const akar = fileURLToPath(new URL("../../../../", import.meta.url));
    const berkas = globSync(["apps/web/src/**/*.css", "packages/ui/src/*.css"], { cwd: akar });
    expect(berkas.length).toBeGreaterThan(5);
    const isi = berkas.map((b) => readFileSync(akar + b, "utf8")).join("\n") + buatCss();
    const ada = new Set([...isi.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
    const dipakai = [...isi.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((m) => m[1]);
    expect(dipakai.filter((v) => !ada.has(v))).toEqual([]);
  });
});
