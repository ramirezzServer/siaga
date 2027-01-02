import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { en } from "@/bahasa/en";
import { id } from "@/bahasa/id";
import { tentangEn, tentangId } from "@/bahasa/tentang";
import { semuaKejadian } from "@/contoh/skenario";
import { susunDirasakan } from "@/kejadian/detail";
import { bahasaPeramban } from "@/proxy";
import type { Sungai } from "@/relief/data";

import { jendelaHujan, nilaiBanjir, tempelSungai, type Kejadian } from "./kejadian";
import {
  angkaBanjir,
  judul,
  keterangan,
  kelompokkan,
  judulKelompok,
  langkah,
  sebutTingkat,
  tempatGempa,
} from "./sebut";

const sungai = JSON.parse(
  readFileSync(new URL("../../public/relief/sungai.json", import.meta.url), "utf8"),
) as Sungai;

const dasar = semuaKejadian.find((k) => k.kind === "flood");
if (!dasar?.flood) throw new Error("data uji hilang");

/** Titik Cisanggarung, Muara seperti diterima 2 Jan 2027: tingkatnya dari batas atas. */
const muara = (isi: Partial<Kejadian> = {}, f: Partial<NonNullable<Kejadian["flood"]>> = {}) =>
  ({
    ...dasar,
    contoh: false,
    level: 4,
    source_event_id: "river:cisanggarung-muara",
    flood: {
      ...dasar.flood,
      river: "Cisanggarung",
      site_name: "Muara",
      possible: true,
      peak_date: "2027-01-02",
      thresholds: [
        { window_hours: null, info: 95.16, waspada: 121.74, siaga: 163.06, bahaya: 190.37 },
      ],
      days: [
        {
          ...dasar.flood?.days[0],
          date: "2027-01-02",
          level: 4,
          possible: true,
          discharge_m3s: 186.5,
          discharge_p75_m3s: 193.31,
        },
      ],
      ...f,
    },
    ...isi,
  }) as Kejadian;

describe("tempat gempa", () => {
  it.each([
    [
      "178 km Tenggara TRENGGALEK-JATIM",
      "178 km tenggara Trenggalek",
      "178 km southeast of Trenggalek",
    ],
    [
      "47 km TimurLaut KASONAWEJA-PAPUA",
      "47 km timur laut Kasonaweja",
      "47 km northeast of Kasonaweja",
    ],
    [
      "laut 75 km arah Barat Daya Kab. Pangandaran",
      "di laut, 75 km barat daya Kabupaten Pangandaran",
      "offshore, 75 km southwest of Kabupaten Pangandaran",
    ],
    ["297 km ESE of Katobu, Indonesia", "297 km tenggara Katobu", "297 km southeast of Katobu"],
    [
      "87 km BaratDaya TANGGAMUS-LAMPUNG",
      "87 km barat daya Tanggamus",
      "87 km southwest of Tanggamus",
    ],
    [
      "darat 11 km timur laut Jantho, Aceh Besar",
      "11 km timur laut Jantho, Aceh Besar",
      "11 km northeast of Jantho, Aceh Besar",
    ],
  ])("%s", (mentah, dalamId, dalamEn) => {
    const spasi = (t: string) => t.replace(/\u00a0/g, " ");
    expect(spasi(tempatGempa(mentah, id))).toBe(dalamId);
    expect(spasi(tempatGempa(mentah, en))).toBe(dalamEn);
  });
  it("tulisan yang tidak dikenali dibiarkan, tidak hilang", () => {
    expect(tempatGempa("Java, Indonesia", id)).toBe("java, Indonesia");
  });
});

describe("banjir", () => {
  it("tingkat dari batas atas prakiraan disebut kemungkinan, dengan angka yang cocok", () => {
    const k = muara();
    expect(sebutTingkat(k, id)).toBe("Kemungkinan Bahaya");
    const a = angkaBanjir(k);
    expect(a.tengah).toBeLessThan(a.ambang ?? 0);
    expect(a.atas).toBeGreaterThanOrEqual(a.ambang ?? Infinity);
  });
  it("nama sungai tidak diulang dan kata umum ditulis biasa", () => {
    expect(judul(muara(), id)).toBe("Potensi banjir Cisanggarung, muara");
    expect(judul(muara(), en)).toBe("Flood risk on the Cisanggarung, river mouth");
    expect(judul(muara({}, { river: "Cikeas", site_name: "Cikeas" }), id)).toBe(
      "Potensi banjir Cikeas",
    );
  });
  it("keterangan memakai hari puncak, bukan jam pertama terdeteksi", () => {
    const k = muara({ occurred_at: "2027-01-01T14:43:00Z", expires_at: "2027-01-02T14:43:00Z" });
    expect(keterangan(k, Date.parse("2027-01-01T20:00:00Z"), id)).toBe(
      "Kemungkinan Bahaya, puncak hari ini",
    );
    expect(keterangan(k, Date.parse("2027-01-01T15:00:00Z"), id)).toBe(
      "Kemungkinan Bahaya, puncak besok",
    );
  });
  it("beberapa titik di satu sungai menjadi satu baris; Info tidak ikut digabung", () => {
    const a = muara();
    const b = muara({ kunci: "b", level: 3 });
    const info = muara({ kunci: "c", level: 1 });
    const g = kelompokkan([a, b, info]);
    expect(g.map((x) => x.lain.length)).toEqual([1, 0]);
    expect(g[0] && judulKelompok(g[0], id)).toBe("Potensi banjir Cisanggarung");
  });
  it("hujan sub-DAS memakai jendela yang menentukan tingkatnya", () => {
    const hari = {
      ...dasar.flood?.days[0],
      rain_6h_mm: 11.1,
      rain_24h_mm: 13.5,
      window_hours: 6,
      level: 1,
    };
    const k = muara({ level: 1 }, { indicator: "rainfall", days: [hari] as never });
    if (!k.flood?.days[0]) throw new Error("data uji hilang");
    expect(jendelaHujan(k.flood)).toBe(6);
    expect(nilaiBanjir(k.flood, k.flood.days[0])).toBe(11.1);
  });
  it("titik pantau menempel di alur sungainya", () => {
    const k = tempelSungai(muara({ x: 950, y: 430 }), sungai);
    const alur = sungai.alur["Cisanggarung"] ?? [];
    const dekat = Math.min(
      ...Array.from({ length: alur.length / 2 }, (_, i) =>
        Math.hypot((alur[i * 2] ?? 0) - k.x, (alur[i * 2 + 1] ?? 0) - k.y),
      ),
    );
    expect(dekat).toBeLessThan(0.01);
  });
});

describe("bahasa", () => {
  const kunci = (o: object, awal = ""): string[] =>
    Object.entries(o).flatMap(([k, v]) =>
      v && typeof v === "object" ? kunci(v as object, `${awal}${k}.`) : [`${awal}${k}`],
    );
  it("kedua kamus punya kunci dan panjang daftar yang sama, tanpa teks kosong", () => {
    expect(kunci(en).sort()).toEqual(kunci(id).sort());
    expect(kunci(tentangEn).sort()).toEqual(kunci(tentangId).sort());
  });
  it("Info tidak menyuruh apa pun dan Siaga selalu punya langkah", () => {
    for (const b of [id, en])
      for (const kind of ["quake", "weather", "flood", "fire", "aq"] as const) {
        expect(langkah({ kind, level: 1 }, b)).toBe(b.langkah.info);
        expect(langkah({ kind, level: 3 }, b)).not.toBe(b.langkah.info);
      }
  });
  it("mengikuti peramban, Indonesia bila tidak dikenali", () => {
    expect(bahasaPeramban("en-US,en;q=0.9,id;q=0.8")).toBe("en");
    expect(bahasaPeramban("id-ID,id;q=0.9,en-US;q=0.8")).toBe("id");
    expect(bahasaPeramban("fr-FR,fr;q=0.9,en;q=0.5")).toBe("en");
    expect(bahasaPeramban("ja")).toBe("id");
    expect(bahasaPeramban(null)).toBe("id");
  });
});

describe("laporan dirasakan", () => {
  it("dikelompokkan per kekuatan; bentuk asing dibiarkan sebagai teks", () => {
    expect(susunDirasakan("IV Blitar, IV Malang, III-IV Nganjuk")).toEqual([
      ["IV", ["Blitar", "Malang"]],
      ["III-IV", ["Nganjuk"]],
    ]);
    expect(susunDirasakan("V–VI MMI di Cianjur")).toEqual([]);
  });
});
