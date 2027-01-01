import { lapisan, tingkat as tokenTingkat, type Tema, type Tingkat } from "@siaga/ui";
import type { FeatureCollection } from "geojson";
import type {
  ExpressionSpecification,
  LayerSpecification,
  RasterDEMSourceSpecification,
  StyleSpecification,
} from "maplibre-gl";

import { keLatLon } from "@/relief/geo";
import { LEBIH_KOTA } from "@/relief/kamera";

/** `satelit`: citra Sentinel-2 di permukaan peta. `lukisan`: kertas berlapis dari desain 2d. */
export type Citra = "satelit" | "lukisan";

export const EOX = "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2023_3857/default/g";
const OSM = "https://tiles.openfreemap.org";
export const ALAMAT_OSM = `${OSM}/planet`;
export const KETINGGIAN = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";

type Koordinat = [number, number][];

export interface KeadaanKota {
  readonly tema: Tema;
  readonly citra: Citra;
  /** Tanpa medan dan bangunan 3D, untuk perangkat lemah. */
  readonly ringan: boolean;
  readonly sungai: Readonly<Partial<Record<string, Tingkat>>>;
  readonly sungaiTampil: boolean;
  readonly area: readonly { garis: readonly number[]; tingkat: Tingkat }[];
  readonly radius: readonly { x: number; y: number; radius: number; tingkat: Tingkat }[];
}

/**
 * Ejaan nama sungai yang dipakai OpenStreetMap di Jawa Barat. Satu sungai bisa berganti
 * ejaan di tengah alurnya: "Ci Manuk" di Garut, "Cimanuk" di Indramayu.
 */
export function ejaanSungai(nama: string): string[] {
  const dasar = nama.replace(/^(Kali|Sungai) /, "");
  const pokok =
    dasar.startsWith("Ci") && dasar.length > 4
      ? [dasar, `Ci ${dasar.charAt(2).toUpperCase()}${dasar.slice(3)}`]
      : [dasar];
  return pokok.flatMap((n) => [n, `Kali ${n}`, `Sungai ${n}`, `Walungan ${n}`]);
}

/** Garis datar [x, y, ...] koordinat relief menjadi [bujur, lintang][]. */
export function keBujurLintang(garis: readonly number[]): Koordinat {
  const hasil: Koordinat = [];
  for (let i = 0; i + 1 < garis.length; i += 2) {
    const { lat, lon } = keLatLon(garis[i] ?? 0, garis[i + 1] ?? 0);
    hasil.push([lon, lat]);
  }
  return hasil;
}

const lingkaran = (x: number, y: number, r: number): number[] =>
  Array.from({ length: 129 }, (_, i) => (i * Math.PI) / 64).flatMap((s) => [
    x + Math.cos(s) * r,
    y + Math.sin(s) * r,
  ]);

const warnaTingkat = (t: Tingkat) => tokenTingkat[t].warna;

/** Warna dari jauh dan dari dekat. Dari dekat jalan jadi aspal supaya tidak menyatu dengan atap. */
type JauhDekat = readonly [string, string];

interface Palet {
  dasar: string;
  hutan: string;
  taman: string;
  air: string;
  jalan: JauhDekat;
  utama: JauhDekat;
  tol: JauhDekat;
  tepiJalan: JauhDekat;
  /** Denah bangunan sebelum bentuk 3D-nya muncul. */
  gedung: string;
  garisJalan: string;
  teks: string;
  halo: string;
  teksAir: string;
  batas: string;
}

function palet(tema: Tema, citra: Citra): Palet {
  const l = lapisan[tema];
  const siang = tema === "siang";
  if (citra === "satelit")
    return {
      dasar: siang ? "#7f8f83" : "#0a1733",
      hutan: siang ? "#3f6b48" : "#12352f",
      taman: siang ? "#6d9a68" : "#1a4a3f",
      air: siang ? "#2c5f86" : "#0f3d74",
      jalan: siang ? ["#ffffff", "#676c76"] : ["#a9bfe8", "#6d8bcb"],
      utama: siang ? ["#ffffff", "#676c76"] : ["#a9bfe8", "#9db6ea"],
      tol: siang ? ["#e6edf8", "#878d99"] : ["#d5e3ff", "#bfd2fa"],
      tepiJalan: siang ? ["#33456b", "#c9cdd3"] : ["#060f24", "#060f24"],
      // Malam: atap abu-abu gelap dan jalan terang, seperti kota berlampu jalan.
      gedung: siang ? "#d3c8bf" : "#525d75",
      garisJalan: siang ? "#eef1f6" : "#e3ecff",
      teks: "#ffffff",
      halo: "#0b1a3a",
      teksAir: "#d9ecff",
      batas: "#ffffff",
    };
  return {
    dasar: siang ? l.darat[1] : l.darat[0],
    hutan: siang ? l.darat[3] : l.darat[2],
    taman: siang ? l.darat[2] : l.darat[1],
    air: siang ? l.laut[4] : l.laut[1],
    jalan: siang ? ["#ffffff", "#ffffff"] : [l.darat[5], l.laut[2]],
    utama: siang ? ["#ffffff", "#ffffff"] : [l.darat[5], l.laut[2]],
    tol: siang ? ["#ffffff", "#ffffff"] : [l.darat[7], l.laut[4]],
    tepiJalan: siang ? [l.darat[5], l.darat[5]] : [l.laut[1], l.darat[5]],
    gedung: l.darat[4],
    garisJalan: siang ? l.darat[5] : l.darat[7],
    teks: siang ? "#0b1a3a" : "#ffffff",
    halo: siang ? "#ffffff" : "#081b45",
    teksAir: siang ? "#17439b" : "#cfe6ff",
    batas: l.batas,
  };
}

const zum = (...titik: (number | ExpressionSpecification)[]): ExpressionSpecification =>
  ["interpolate", ["exponential", 1.5], ["zoom"], ...titik] as ExpressionSpecification;
const lurus = (...titik: (number | string | ExpressionSpecification)[]): ExpressionSpecification =>
  ["interpolate", ["linear"], ["zoom"], ...titik] as ExpressionSpecification;

/** Kelas jalan dari yang terkecil; yang belakangan digambar di atasnya. Lebar px di zoom 10, 14, 18. */
const jalan: readonly {
  id: string;
  kelas: string[];
  min: number;
  lebar: [number, number, number];
}[] = [
  { id: "setapak", kelas: ["path", "track"], min: 15, lebar: [0, 0.6, 4] },
  { id: "gang", kelas: ["minor", "service", "busway"], min: 12.5, lebar: [0.2, 1.6, 17] },
  { id: "lokal", kelas: ["tertiary"], min: 11, lebar: [0.5, 3, 24] },
  { id: "utama", kelas: ["primary", "secondary"], min: 9, lebar: [1, 4.4, 32] },
  { id: "tol", kelas: ["motorway", "trunk"], min: 6, lebar: [1.7, 6, 40] },
];

const dekati = ([jauh, dekat]: JauhDekat) => lurus(13, jauh, 14.8, dekat);

function lapisanJalan(p: Palet, satelit: boolean, siang: boolean): LayerSpecification[] {
  const tata = { "line-cap": "round", "line-join": "round" } as const;
  const dasar = {
    type: "line",
    source: "osm",
    "source-layer": "transportation",
    layout: tata,
  } as const;
  const saring = (kelas: string[]): ExpressionSpecification => [
    "all",
    ["==", ["geometry-type"], "LineString"],
    ["in", ["get", "class"], ["literal", kelas]],
  ];
  const tepi = jalan.slice(1).map(({ id, kelas, min, lebar: [a, b, c] }): LayerSpecification => ({
    ...dasar,
    id: `jalan-tepi-${id}`,
    minzoom: Math.max(min, 11),
    filter: saring(kelas),
    paint: {
      "line-color": dekati(p.tepiJalan),
      "line-width": zum(10, a + 1, 14, b + 1.6, 18, c + 4),
      "line-opacity": satelit ? 0.6 : 0.8,
    },
  }));
  const isi = jalan.map(({ id, kelas, min, lebar: [a, b, c] }): LayerSpecification => ({
    ...dasar,
    id: `jalan-${id}`,
    minzoom: min,
    filter: saring(kelas),
    paint: {
      "line-color": dekati(id === "tol" ? p.tol : id === "utama" ? p.utama : p.jalan),
      "line-width": zum(10, a, 14, b, 18, c),
      // Di atas citra, gang rapat di zoom kecil akan menutupi kotanya.
      "line-opacity": id === "gang" ? lurus(12.5, 0.25, 14.5, 0.9) : id === "setapak" ? 0.6 : 0.94,
      ...(id === "setapak" ? { "line-dasharray": [2, 1.4] } : {}),
    },
  }));
  const rel: LayerSpecification = {
    ...dasar,
    id: "rel",
    minzoom: 11,
    filter: ["in", ["get", "class"], ["literal", ["rail", "transit"]]],
    layout: {},
    paint: {
      "line-color": satelit ? (siang ? "#4c5058" : "#5b6e9c") : p.tepiJalan[0],
      "line-width": zum(11, 0.8, 18, 5),
      "line-dasharray": [0.5, 0.35],
    },
  };
  const tengah: LayerSpecification = {
    ...dasar,
    id: "jalan-garis-tengah",
    minzoom: 15.5,
    filter: ["all", saring(["primary", "secondary", "tertiary"]), ["!=", ["get", "ramp"], 1]],
    layout: {},
    paint: {
      "line-color": p.garisJalan,
      "line-width": zum(15.5, 0.6, 19, 2.6),
      "line-dasharray": [8, 7],
      "line-opacity": lurus(15.5, 0, 16.2, 0.7),
    },
  };
  return [...tepi, rel, ...isi, tengah];
}

const TEGAK = ["Noto Sans Regular"];
const TEBAL = ["Noto Sans Bold"];
const MIRING = ["Noto Sans Italic"];

function lapisanNama(p: Palet): LayerSpecification[] {
  const halo = { "text-color": p.teks, "text-halo-color": p.halo, "text-halo-width": 1.5 } as const;
  const tempat = (
    id: string,
    kelas: string[],
    min: number,
    maks: number,
    ukuran: [number, number],
    huruf: string[],
  ): LayerSpecification => ({
    id: `nama-${id}`,
    type: "symbol",
    source: "osm",
    "source-layer": "place",
    minzoom: min,
    maxzoom: maks,
    filter: ["in", ["get", "class"], ["literal", kelas]],
    layout: {
      "text-field": ["get", "name"],
      "text-font": huruf,
      "text-size": lurus(min, ukuran[0], maks, ukuran[1]),
      "text-max-width": 8,
      "symbol-sort-key": ["coalesce", ["get", "rank"], 99],
    },
    paint: halo,
  });
  return [
    {
      id: "nama-air",
      type: "symbol",
      source: "osm",
      "source-layer": "waterway",
      minzoom: 12,
      filter: ["has", "name"],
      layout: {
        "symbol-placement": "line",
        "symbol-spacing": 420,
        "text-field": ["get", "name"],
        "text-font": MIRING,
        "text-size": lurus(12, 11, 17, 15),
      },
      paint: { ...halo, "text-color": p.teksAir },
    },
    {
      id: "nama-danau",
      type: "symbol",
      source: "osm",
      "source-layer": "water_name",
      minzoom: 10,
      layout: { "text-field": ["get", "name"], "text-font": MIRING, "text-size": 13 },
      paint: { ...halo, "text-color": p.teksAir },
    },
    {
      id: "nama-jalan",
      type: "symbol",
      source: "osm",
      "source-layer": "transportation_name",
      minzoom: 13,
      // Nama yang mengikuti garis dihitung ulang tiap bingkai di CPU; gang menunggu dekat.
      filter: [
        "step",
        ["zoom"],
        ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary", "secondary"]]],
        15,
        ["!", ["in", ["get", "class"], ["literal", ["minor", "service", "path", "track"]]]],
        16.3,
        true,
      ],
      layout: {
        "symbol-placement": "line",
        "symbol-spacing": 360,
        "text-field": ["get", "name"],
        "text-font": TEGAK,
        "text-size": lurus(13, 10.5, 18, 14),
      },
      paint: halo,
    },
    {
      id: "nama-gunung",
      type: "symbol",
      source: "osm",
      "source-layer": "mountain_peak",
      minzoom: 10,
      layout: {
        "text-field": ["concat", "▲ ", ["get", "name"]],
        "text-font": TEGAK,
        "text-size": 12,
      },
      paint: halo,
    },
    {
      // Tempat yang dicari orang saat bencana.
      id: "titik-penting",
      type: "circle",
      source: "osm",
      "source-layer": "poi",
      minzoom: 14,
      filter: ["in", ["get", "class"], ["literal", ["hospital", "police", "fire_station"]]],
      paint: {
        "circle-radius": lurus(14, 3, 17, 6),
        "circle-color": "#17439b",
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 1.5,
      },
    },
    {
      id: "nama-penting",
      type: "symbol",
      source: "osm",
      "source-layer": "poi",
      minzoom: 15,
      filter: [
        "in",
        ["get", "class"],
        ["literal", ["hospital", "police", "fire_station", "school", "college", "town_hall"]],
      ],
      layout: {
        "text-field": ["get", "name"],
        "text-font": TEGAK,
        "text-size": 12,
        "text-max-width": 9,
        "text-anchor": "top",
        "text-offset": [0, 0.7],
        "symbol-sort-key": ["match", ["get", "class"], "hospital", 0, ["school", "college"], 2, 1],
      },
      paint: halo,
    },
    tempat("lingkungan", ["neighbourhood", "quarter", "hamlet"], 14, 18, [11, 14], TEGAK),
    tempat("desa", ["village", "suburb"], 11.5, 17, [11, 16], TEBAL),
    tempat("kota", ["city", "town"], 8, 14.5, [13, 20], TEBAL),
  ];
}

function sumberBahaya(k: KeadaanKota): Record<"area" | "radius", FeatureCollection> {
  const poligon = (
    daftar: { garis: readonly number[]; tingkat: Tingkat }[],
  ): FeatureCollection => ({
    type: "FeatureCollection",
    features: daftar.map(({ garis, tingkat }) => ({
      type: "Feature",
      properties: { warna: warnaTingkat(tingkat) },
      geometry: { type: "Polygon", coordinates: [keBujurLintang(garis)] },
    })),
  });
  return {
    area: poligon(
      k.area.map((a) => ({ ...a, garis: [...a.garis, a.garis[0] ?? 0, a.garis[1] ?? 0] })),
    ),
    radius: poligon(
      k.radius.map((r) => ({ tingkat: r.tingkat, garis: lingkaran(r.x, r.y, r.radius) })),
    ),
  };
}

/** Sungai berstatus naik diwarnai lewat namanya di OpenStreetMap, mengikuti alur aslinya. */
function lapisanSungaiNaik(k: KeadaanKota): LayerSpecification[] {
  const naik = Object.entries(k.sungai).filter(([, t]) => t !== undefined && t > 1);
  if (!k.sungaiTampil || naik.length === 0) return [];
  const nama = naik.flatMap(([n]) => ejaanSungai(n));
  const warna = [
    "match",
    ["get", "name"],
    ...naik.flatMap(([n, t]) => [ejaanSungai(n), warnaTingkat(t ?? 1)]),
    "#ffffff",
  ] as unknown as ExpressionSpecification;
  const dasar = {
    type: "line",
    source: "osm",
    "source-layer": "waterway",
    filter: ["in", ["get", "name"], ["literal", nama]],
    layout: { "line-cap": "round", "line-join": "round" },
  } as const satisfies Partial<LayerSpecification>;
  return [
    {
      ...dasar,
      id: "sungai-naik-tepi",
      paint: { "line-color": "#ffffff", "line-width": zum(9, 5, 14, 11, 18, 40) },
    },
    {
      ...dasar,
      id: "sungai-naik",
      paint: { "line-color": warna, "line-width": zum(9, 3, 14, 7, 18, 32) },
    },
  ];
}

const kunciGambar = (k: KeadaanKota) =>
  JSON.stringify([k.tema, k.citra, k.sungaiTampil && k.sungai, k.area, k.radius]);

/** Gaya MapLibre untuk skala kota. Fungsi murni: perubahan keadaan dipasang lewat selisih gaya. */
export function gayaKota(k: KeadaanKota): StyleSpecification {
  const p = palet(k.tema, k.citra);
  const satelit = k.citra === "satelit";
  const siang = k.tema === "siang";
  const bahaya = sumberBahaya(k);
  const ketinggian: RasterDEMSourceSpecification = {
    type: "raster-dem",
    tiles: [KETINGGIAN],
    encoding: "terrarium",
    tileSize: 256,
    // Data aslinya ±30 m per piksel, setara zoom 12; di atas itu hanya unduhan tambahan.
    maxzoom: 12,
  };
  const isi = (id: string, layer: string, filter: ExpressionSpecification, warna: string) =>
    ({
      id,
      type: "fill",
      source: "osm",
      "source-layer": layer,
      filter,
      paint: {
        "fill-color": warna,
        // Citra 10 m per piksel mulai kabur di zoom 14; isian vektor mengambil alih perlahan.
        "fill-opacity": satelit ? lurus(13, 0, 15.5, 0.3) : 0.9,
      },
    }) satisfies LayerSpecification;

  const layers: LayerSpecification[] = [
    // Di atas medan, MapLibre menyimpan gambar lapisan per ubin dan hanya memperbaruinya bila
    // data atau daftar id lapisan berubah. Warna saja tidak cukup, jadi keadaan ikut di id ini.
    { id: `dasar ${kunciGambar(k)}`, type: "background", paint: { "background-color": p.dasar } },
    ...(satelit
      ? [
          {
            id: "citra",
            type: "raster",
            source: "citra",
            paint: {
              // Malam: citra tembus ke dasar biru tua supaya tanahnya tidak cokelat keruh.
              "raster-opacity": siang ? lurus(13.5, 1, 16.5, 0.45) : lurus(11, 0.8, 16.5, 0.35),
              "raster-saturation": siang ? 0.06 : -0.55,
              "raster-brightness-max": siang ? 0.92 : 0.5,
              "raster-fade-duration": 0,
            },
          } satisfies LayerSpecification,
        ]
      : []),
    isi("hutan", "landcover", ["==", ["get", "class"], "wood"], p.hutan),
    isi(
      "taman",
      "landcover",
      ["in", ["get", "class"], ["literal", ["grass", "farmland"]]],
      p.taman,
    ),
    {
      id: "bayang-medan",
      type: "hillshade",
      source: "ketinggian-bayang",
      maxzoom: 13.5,
      paint: {
        "hillshade-exaggeration": lurus(10, satelit ? 0.3 : 0.42, 13.5, 0),
        "hillshade-shadow-color": siang ? "#17305f" : "#030a1c",
        "hillshade-highlight-color": siang ? "#ffffff" : "#5b7cc0",
        "hillshade-accent-color": siang ? "#3c5c9e" : "#081b45",
        "hillshade-illumination-direction": 315,
      },
    },
    {
      id: "air",
      type: "fill",
      source: "osm",
      "source-layer": "water",
      paint: { "fill-color": p.air, "fill-opacity": satelit ? lurus(10, 0.35, 14, 0.85) : 1 },
    },
    {
      id: "alur-air",
      type: "line",
      source: "osm",
      "source-layer": "waterway",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": satelit ? (siang ? "#7fb2e8" : "#3f82d6") : lapisan[k.tema].sungai,
        "line-width": [
          "interpolate",
          ["exponential", 1.5],
          ["zoom"],
          9,
          ["match", ["get", "class"], "river", 0.9, 0.1],
          14,
          ["match", ["get", "class"], "river", 3, "canal", 2, 0.9],
          18,
          ["match", ["get", "class"], "river", 18, "canal", 10, 4],
        ],
      },
    },
    {
      id: "area-cuaca",
      type: "fill",
      source: "area",
      paint: { "fill-color": ["get", "warna"], "fill-opacity": 0.1 },
    },
    {
      id: "area-cuaca-tepi",
      type: "line",
      source: "area",
      paint: { "line-color": ["get", "warna"], "line-width": 3 },
    },
    ...lapisanJalan(p, satelit, siang),
    ...lapisanSungaiNaik(k),
    {
      id: "batas-wilayah",
      type: "line",
      source: "osm",
      "source-layer": "boundary",
      filter: ["all", ["<=", ["get", "admin_level"], 6], ["!=", ["get", "maritime"], 1]],
      paint: {
        "line-color": p.batas,
        "line-width": lurus(9, 1, 15, 2.2),
        "line-dasharray": [3, 2],
        "line-opacity": 0.75,
      },
    },
    {
      id: "radius-gempa",
      type: "line",
      source: "radius",
      paint: { "line-color": ["get", "warna"], "line-width": 3, "line-dasharray": [2, 1.5] },
    },
    {
      id: "bangunan-datar",
      type: "fill",
      source: "osm",
      "source-layer": "building",
      minzoom: 13,
      ...(k.ringan ? {} : { maxzoom: 15.2 }),
      paint: {
        "fill-color": p.gedung,
        "fill-opacity": k.ringan ? lurus(13, 0.3, 14, 0.85) : lurus(13, 0.3, 14, 0.85, 15.2, 0),
      },
    },
    ...(k.ringan
      ? []
      : [
          {
            // Bayangan rumah satu-dua lantai dari matahari barat laut, searah bayangan medan.
            id: "bangunan-bayang",
            type: "fill",
            source: "osm",
            "source-layer": "building",
            minzoom: 14.4,
            filter: ["!=", ["get", "hide_3d"], true],
            paint: {
              "fill-color": siang ? "#1b2436" : "#02060f",
              "fill-opacity": lurus(14.4, 0, 15.2, siang ? 0.42 : 0.55),
              "fill-translate": [
                "interpolate",
                ["exponential", 2],
                ["zoom"],
                15,
                ["literal", [1.1, 0.9]],
                19,
                ["literal", [17, 14]],
              ],
              "fill-translate-anchor": "map",
            },
          } satisfies LayerSpecification,
        ]),
    ...lapisanNama(p),
  ];

  // Sumber kosong tetap dihitung MapLibre tiap bingkai, jadi dipasang hanya bila ada isinya.
  const ada = (l: LayerSpecification) =>
    !("source" in l) ||
    (l.source === "area" ? k.area.length > 0 : l.source !== "radius" || k.radius.length > 0);

  return {
    version: 8,
    // Gambar lapisan di atas medan disimpan per ubin; warna yang masih bertransisi akan
    // tersimpan setengah jalan (jalan tetap berwarna malam setelah pindah ke siang).
    transition: { duration: 0, delay: 0 },
    glyphs: `${OSM}/fonts/{fontstack}/{range}.pbf`,
    light: { anchor: "map", position: [1.3, 315, 38], intensity: siang ? 0.38 : 0.4 },
    sky: {
      "sky-color": siang ? "#76a5ec" : "#081b45",
      "horizon-color": siang ? "#dde8fb" : "#14377a",
      "fog-color": siang ? "#c5d7f6" : "#0b2354",
      "fog-ground-blend": 0.75,
      "horizon-fog-blend": 0.6,
      "sky-horizon-blend": 0.7,
      "atmosphere-blend": 0,
    },
    ...(k.ringan ? {} : { terrain: { source: "ketinggian", exaggeration: LEBIH_KOTA } }),
    sources: {
      osm: { type: "vector", url: ALAMAT_OSM },
      ketinggian,
      // MapLibre meminta sumber terpisah untuk medan dan bayangan supaya mutunya tidak turun.
      "ketinggian-bayang": ketinggian,
      ...(satelit
        ? {
            citra: {
              type: "raster" as const,
              tiles: [`${EOX}/{z}/{y}/{x}.jpg`],
              tileSize: 256,
              maxzoom: 14,
            },
          }
        : {}),
      ...(k.area.length > 0 ? { area: { type: "geojson" as const, data: bahaya.area } } : {}),
      ...(k.radius.length > 0 ? { radius: { type: "geojson" as const, data: bahaya.radius } } : {}),
    },
    layers: layers.filter(ada),
  };
}
