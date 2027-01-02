"use client";

import { memo } from "react";

import { useKamus } from "@/bahasa/konteks";
import { kePeta } from "@/relief/geo";

import { useJangkar, usePanggung } from "./panggung";

type JenisLabel = "laut" | "gunung" | "kota" | "kabupaten" | "sungai";

interface Label {
  jenis: JenisLabel;
  nama: string;
  ket?: string;
  x: number;
  y: number;
  urutan: number;
  sampai?: number;
  angkat?: number;
}

const gunung: [string, number, number, number][] = [
  ["Ciremai", 3078, -6.892, 108.4],
  ["Pangrango", 3019, -6.77, 106.963],
  ["Cikuray", 2821, -7.322, 107.86],
  ["Papandayan", 2665, -7.32, 107.73],
  ["Patuha", 2434, -7.16, 107.4],
  ["Malabar", 2343, -7.13, 107.65],
  ["Guntur", 2249, -7.143, 107.84],
  ["Salak", 2211, -6.72, 106.73],
  ["Galunggung", 2168, -7.25, 108.058],
  ["Burangrang", 2050, -6.78, 107.56],
  ["Tangkuban Parahu", 2084, -6.77, 107.6],
  ["Tampomas", 1684, -6.77, 107.95],
];

const laut: [number, number][] = [
  [-5.93, 107.95],
  [-7.83, 107.2],
];

const Tulisan = memo(function Tulisan({ l }: { l: Label }) {
  const pasang = useJangkar(l);
  return (
    <div ref={pasang} className="jangkar label" data-jenis={l.jenis} data-tampil="tidak">
      <span>
        {l.nama}
        {l.ket && <small>{l.ket}</small>}
      </span>
    </div>
  );
});

/** Nama tempat di peta. Hiasan bagi pembaca layar: isinya ada di pencarian dan daftar. */
export const LabelPeta = memo(function LabelPeta({ ringkas = false }: { ringkas?: boolean }) {
  const { adegan, wilayah } = usePanggung();
  const b = useKamus();
  if (!adegan || !wilayah) return null;
  const kota = new Set(wilayah.kabupaten.map((k) => k.nama).filter((n) => n.startsWith("Kota ")));
  const adaKota = (nama: string) => kota.has(nama.replace("Kabupaten", "Kota"));
  const daftar: Label[] = [
    ...laut.map(([lat, lon], i) => ({
      jenis: "laut" as const,
      nama: b.panggung.laut[i] ?? "",
      ...kePeta(lat, lon),
      urutan: 10 + i * 40,
    })),
    ...wilayah.kabupaten.map((k) => {
      const iniKota = k.nama.startsWith("Kota ");
      const utama = /Bandung$|Bogor$|Cirebon$|Sukabumi$|Tasikmalaya$/.test(k.nama);
      return {
        jenis: iniKota ? ("kota" as const) : ("kabupaten" as const),
        nama: iniKota
          ? k.nama.slice(5)
          : k.nama.replace("Kabupaten ", adaKota(k.nama) ? "Kab. " : ""),
        x: k.x,
        y: k.y,
        urutan: iniKota ? (utama ? 1 : 30) : 50,
        sampai: iniKota ? (utama ? 2000 : 900) : 1250,
      };
    }),
    ...(ringkas
      ? []
      : gunung.map(([nama, t, lat, lon], i) => ({
          jenis: "gunung" as const,
          nama,
          ket: `${b.f.angka(t)} m`,
          ...kePeta(lat, lon),
          urutan: 20 + i * 4,
          sampai: i < 3 ? 1400 : 820,
          angkat: 4,
        }))),
    ...(ringkas
      ? []
      : Object.entries(wilayah.sungai.alur).map(([nama, g]) => {
          const i = Math.floor(g.length / 4) * 2;
          return {
            jenis: "sungai" as const,
            nama,
            x: g[i] ?? 0,
            y: g[i + 1] ?? 0,
            urutan: 60,
            sampai: 760,
          };
        })),
  ];
  return (
    <div className="lapisan-label" aria-hidden="true">
      {daftar.map((l) => (
        <Tulisan key={`${l.jenis}-${l.nama}`} l={l} />
      ))}
    </div>
  );
});
