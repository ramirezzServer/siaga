import type { FloodDetail, HazardDetail } from "@siaga/api-client";
import type { Tingkat } from "@siaga/ui";

import { radiusDirasakanKm, type Kejadian } from "@/lib/kejadian";
import { kePeta, KM_PER_PX } from "@/relief/geo";

/**
 * Data untuk tahap desain (irisan 2d), bentuknya sama dengan jawaban core-api.
 *
 * Gempa memakai parameter asli: dua gempa dirasakan Desember 2026 dari BMKG dan gempa
 * Cianjur 2022 dari BMKG dan USGS. Cuaca, banjir, dan titik api dibuat-buat
 * (`contoh: true`) dan selalu ditandai di antarmuka. Dipakai hanya bila core-api tidak terjangkau,
 * dan untuk cerita di beranda.
 */
export interface Skenario {
  readonly id: "live" | "terkini" | "cianjur-2022";
  readonly nama: string;
  readonly mulai: number;
  readonly selesai: number;
  readonly kejadian: readonly Kejadian[];
}

const JAM = 3_600_000;
const iso = (w: number) => new Date(w).toISOString();

interface Dasar {
  kunci: string;
  kind: HazardDetail["kind"];
  level: Tingkat;
  sumber: HazardDetail["primary_source"];
  judul: string;
  ringkas: string;
  pada: string;
  jamAktif: number;
  lat: number;
  lon: number;
  contoh: boolean;
}

function kejadian(
  d: Dasar,
  rincian: Partial<Pick<HazardDetail, "quake" | "weather" | "flood" | "fire" | "magnitude">>,
  garis?: readonly number[],
): Kejadian {
  const mulai = Date.parse(d.pada);
  return {
    id: `00000000-0000-4000-8000-${d.kunci.length.toString().padStart(4, "0")}${mulai.toString(16).slice(-8).padStart(8, "0")}`,
    kunci: d.kunci,
    contoh: d.contoh,
    kind: d.kind,
    level: d.level,
    status: "active",
    primary_source: d.sumber,
    source_event_id: d.kunci,
    title: d.judul,
    summary: d.ringkas,
    occurred_at: iso(mulai),
    detected_at: iso(mulai + 150_000),
    expires_at: iso(mulai + d.jamAktif * JAM),
    ended_at: null,
    updated_at: iso(mulai + 150_000),
    revision: 1,
    drill: false,
    location: { latitude: d.lat, longitude: d.lon },
    bbox: null,
    magnitude: rincian.magnitude ?? null,
    impacted_region_count: 0,
    merged_into: null,
    area: null,
    quake: rincian.quake ?? null,
    weather: rincian.weather ?? null,
    flood: rincian.flood ?? null,
    fire: rincian.fire ?? null,
    ...kePeta(d.lat, d.lon),
    lengkap: true,
    ...(garis ? { cincin: [garis] } : {}),
  };
}

interface Gempa {
  kunci: string;
  pada: string;
  lat: number;
  lon: number;
  m: number;
  h: number;
  level: Tingkat;
  judul: string;
  tempat: string;
  dirasakan: string;
  usgs?: {
    pada: string;
    lat: number;
    lon: number;
    m: number;
    jenis: string;
    h: number;
    id: string;
    tempat: string;
  };
}

function gempa(g: Gempa): Kejadian {
  const url = "https://www.bmkg.go.id/gempabumi/gempabumi-dirasakan";
  const bersama = { tsunami: "none", fetched_at: iso(Date.parse(g.pada) + 150_000) } as const;
  return kejadian(
    {
      kunci: g.kunci,
      kind: "quake",
      level: g.level,
      sumber: "bmkg",
      judul: g.judul,
      ringkas: g.tempat,
      pada: g.pada,
      jamAktif: 6,
      lat: g.lat,
      lon: g.lon,
      contoh: false,
    },
    {
      magnitude: g.m,
      quake: {
        magnitude: g.m,
        magnitude_type: "M",
        depth_km: g.h,
        felt_radius_km: radiusDirasakanKm(g.m, g.h),
        place: g.tempat,
        felt_description: g.dirasakan,
        tsunami: "none",
        shakemap_url: null,
        source_url: url,
        reports: [
          {
            ...bersama,
            source: "bmkg",
            feed: "bmkg-felt",
            source_event_id: g.kunci,
            primary: true,
            occurred_at: g.pada,
            location: { latitude: g.lat, longitude: g.lon },
            magnitude: g.m,
            magnitude_type: "M",
            depth_km: g.h,
            place: g.tempat,
            url,
          },
          ...(g.usgs
            ? [
                {
                  ...bersama,
                  source: "usgs",
                  feed: "usgs-summary",
                  source_event_id: g.usgs.id,
                  primary: false,
                  occurred_at: g.usgs.pada,
                  location: { latitude: g.usgs.lat, longitude: g.usgs.lon },
                  magnitude: g.usgs.m,
                  magnitude_type: g.usgs.jenis,
                  depth_km: g.usgs.h,
                  place: g.usgs.tempat,
                  tsunami: "unknown",
                  url: `https://earthquake.usgs.gov/earthquakes/eventpage/${g.usgs.id}`,
                } as const,
              ]
            : []),
        ],
      },
    },
  );
}

const garisDari = (titik: readonly (readonly [number, number])[]) =>
  titik.flatMap(([lat, lon]) => {
    const { x, y } = kePeta(lat, lon);
    return [x, y];
  });

function luasKm2(garis: readonly number[]): number {
  let s = 0;
  for (let i = 0, j = garis.length - 2; i < garis.length; j = i, i += 2) {
    s += (garis[j] ?? 0) * (garis[i + 1] ?? 0) - (garis[i] ?? 0) * (garis[j + 1] ?? 0);
  }
  return (Math.abs(s) / 2) * KM_PER_PX * KM_PER_PX;
}

interface Cuaca {
  kunci: string;
  pada: string;
  jamAktif: number;
  level: Tingkat;
  wilayah: string;
  area: readonly (readonly [number, number])[];
}

function cuaca(c: Cuaca): Kejadian {
  const garis = garisDari(c.area);
  const lat = c.area.reduce((s, [a]) => s + a, 0) / c.area.length;
  const lon = c.area.reduce((s, [, b]) => s + b, 0) / c.area.length;
  return kejadian(
    {
      kunci: c.kunci,
      kind: "weather",
      level: c.level,
      sumber: "bmkg",
      judul: `Hujan ${c.level >= 3 ? "sangat lebat" : "lebat"} dan petir di ${c.wilayah}`,
      ringkas: c.wilayah,
      pada: c.pada,
      jamAktif: c.jamAktif,
      lat,
      lon,
      contoh: true,
    },
    {
      weather: {
        cap_identifier: `contoh.${c.kunci}`,
        msg_type: "alert",
        severity: c.level >= 3 ? "severe" : "moderate",
        urgency: "Immediate",
        certainty: "Observed",
        event_code: "TSR",
        sent_at: c.pada,
        effective_at: c.pada,
        onset_at: c.pada,
        area_desc: c.wilayah,
        area_km2: Math.round(luasKm2(garis)),
        message_count: 1,
        web_url: null,
        source_url: null,
        text_id: {
          event: "Hujan Lebat dan Petir",
          headline: `Hujan lebat disertai petir di ${c.wilayah}`,
          description: `Berpotensi terjadi hujan sedang hingga lebat yang dapat disertai kilat/petir dan angin kencang di wilayah ${c.wilayah}.`,
          instruction: "",
        },
        text_en: null,
      },
    },
    garis,
  );
}

interface Banjir {
  kunci: string;
  titik: string;
  sungai: string;
  nama: string;
  pada: string;
  jamAktif: number;
  level: Tingkat;
  lat: number;
  lon: number;
  /** p80, p90, p98, p99,5 dari docs/calibration/ambang-banjir-32.csv. */
  ambang: readonly [number, number, number, number];
  debit: readonly number[];
}

function banjir(b: Banjir): Kejadian {
  const [info, waspada, siaga, bahaya] = b.ambang;
  const tingkatHari = (q: number) => b.ambang.filter((a) => q >= a).length;
  const mulai = Date.parse(b.pada) - 2 * 24 * JAM;
  const days: FloodDetail["days"] = b.debit.map((q, i) => ({
    date: iso(mulai + i * 24 * JAM).slice(0, 10),
    level: tingkatHari(q),
    possible: false,
    discharge_m3s: q,
    discharge_p75_m3s: Math.round(q * 1.12),
    discharge_max_m3s: Math.round(q * 1.38),
    from_ensemble: i > 2,
    rain_3h_mm: null,
    rain_6h_mm: null,
    rain_24h_mm: null,
    window_hours: null,
  }));
  const puncak = days.reduce((a, d) => ((d.discharge_m3s ?? 0) > (a.discharge_m3s ?? 0) ? d : a));
  return kejadian(
    {
      kunci: b.kunci,
      kind: "flood",
      level: b.level,
      sumber: "openmeteo",
      judul: `Debit ${b.sungai} di ${b.nama} di atas ambang ${b.level >= 3 ? "Siaga" : "Waspada"}`,
      ringkas: `${b.sungai}, ${b.nama}`,
      pada: b.pada,
      jamAktif: b.jamAktif,
      lat: b.lat,
      lon: b.lon,
      contoh: true,
    },
    {
      flood: {
        indicator: "discharge",
        unit: "m3/s",
        site_id: b.titik,
        site_name: b.nama,
        river: b.sungai,
        model: "glofas-v4",
        issued_at: b.pada,
        outlook_level: b.level,
        possible: false,
        peak_date: puncak.date,
        max_level: b.level,
        opened_at: b.pada,
        last_exceeded_at: b.pada,
        thresholds: [{ window_hours: null, info, waspada, siaga, bahaya }],
        days,
      },
    },
  );
}

function api(
  kunci: string,
  pada: string,
  level: Tingkat,
  lat: number,
  lon: number,
  tempat: string,
): Kejadian {
  return kejadian(
    {
      kunci,
      kind: "fire",
      level,
      sumber: "firms",
      judul: `Titik api di ${tempat}`,
      ringkas: tempat,
      pada,
      jamAktif: 24,
      lat,
      lon,
      contoh: true,
    },
    {
      fire: {
        detection_count: 2,
        overpass_count: 1,
        high_confidence_count: 0,
        first_detected_at: pada,
        last_detected_at: pada,
        products: ["VIIRS_NOAA20_NRT"],
        max_frp_mw: 6.4,
      },
    },
  );
}

const purwakarta = gempa({
  kunci: "gempa-purwakarta",
  pada: "2026-12-27T20:48:32Z",
  lat: -6.72,
  lon: 107.37,
  m: 3.2,
  h: 5,
  level: 2,
  judul: "Gempa M3,2 di barat daya Purwakarta",
  tempat: "Darat, 20 km barat daya Kabupaten Purwakarta",
  dirasakan: "II–III MMI di Plered, Darangdan, Cipeundeuy, dan Tegalwaru",
});

const pangandaran = gempa({
  kunci: "gempa-pangandaran",
  pada: "2026-12-29T16:36:38Z",
  lat: -8.04,
  lon: 107.85,
  m: 4.5,
  h: 22,
  level: 2,
  judul: "Gempa M4,5 di laut selatan Pangandaran",
  tempat: "Laut, 80 km barat daya Kabupaten Pangandaran",
  dirasakan: "III MMI di Pangandaran",
});

const SEKARANG = Date.parse("2026-12-29T19:00:00Z");

export const terkini: Skenario = {
  id: "terkini",
  nama: "Contoh, 72 jam",
  mulai: SEKARANG - 72 * JAM,
  selesai: SEKARANG,
  kejadian: [
    banjir({
      kunci: "banjir-dayeuhkolot",
      titik: "citarum-dayeuhkolot",
      sungai: "Citarum",
      nama: "Dayeuhkolot",
      pada: "2026-12-28T00:30:00Z",
      jamAktif: 72,
      level: 3,
      lat: -6.987,
      lon: 107.625,
      ambang: [106.65, 136.72, 190.2, 241.1],
      debit: [88, 124, 171, 214, 196, 149, 118],
    }),
    cuaca({
      kunci: "hujan-bandung-selatan",
      pada: "2026-12-29T17:20:00Z",
      jamAktif: 3,
      level: 3,
      wilayah: "Kabupaten Bandung dan Garut bagian utara",
      area: [
        [-6.95, 107.5],
        [-6.9, 107.66],
        [-6.93, 107.84],
        [-7.03, 107.99],
        [-7.18, 108.02],
        [-7.31, 107.9],
        [-7.3, 107.72],
        [-7.24, 107.55],
        [-7.1, 107.42],
        [-7.0, 107.42],
      ],
    }),
    pangandaran,
    banjir({
      kunci: "banjir-pamanukan",
      titik: "cipunagara-pamanukan",
      sungai: "Cipunagara",
      nama: "Pamanukan",
      pada: "2026-12-29T00:30:00Z",
      jamAktif: 48,
      level: 2,
      lat: -6.28,
      lon: 107.82,
      ambang: [103.47, 136.72, 197.83, 246.59],
      debit: [61, 97, 142, 158, 131, 92, 70],
    }),
    api("api-jatibarang", "2026-12-28T18:40:00Z", 1, -6.5, 108.36, "Kertasemaya, Indramayu"),
    cuaca({
      kunci: "hujan-bogor",
      pada: "2026-12-28T08:10:00Z",
      jamAktif: 3,
      level: 2,
      wilayah: "Kabupaten Bogor dan Cianjur bagian utara",
      area: [
        [-6.5, 106.62],
        [-6.46, 106.83],
        [-6.52, 107.02],
        [-6.66, 107.16],
        [-6.8, 107.13],
        [-6.83, 106.95],
        [-6.76, 106.74],
        [-6.66, 106.6],
      ],
    }),
    purwakarta,
    cuaca({
      kunci: "hujan-kuningan",
      pada: "2026-12-27T09:30:00Z",
      jamAktif: 3,
      level: 2,
      wilayah: "Majalengka dan Kuningan",
      area: [
        [-6.72, 108.2],
        [-6.72, 108.4],
        [-6.84, 108.58],
        [-7.0, 108.64],
        [-7.1, 108.5],
        [-7.03, 108.3],
        [-6.9, 108.17],
      ],
    }),
  ],
};

const MULAI_CIANJUR = Date.parse("2022-11-20T06:00:00Z");

export const cianjur: Skenario = {
  id: "cianjur-2022",
  nama: "Gempa Cianjur 2022",
  mulai: MULAI_CIANJUR,
  selesai: MULAI_CIANJUR + 72 * JAM,
  kejadian: [
    gempa({
      kunci: "gempa-cianjur-2022",
      pada: "2022-11-21T06:21:10Z",
      lat: -6.84,
      lon: 107.05,
      m: 5.6,
      h: 11,
      level: 3,
      judul: "Gempa M5,6 di barat daya Cianjur",
      tempat: "Darat, 10 km barat daya Kabupaten Cianjur",
      dirasakan: "V–VI MMI di Cianjur",
      usgs: {
        pada: "2022-11-21T06:21:07Z",
        lat: -6.836,
        lon: 106.9968,
        m: 5.6,
        jenis: "mww",
        h: 10,
        id: "us7000ir9t",
        tempat: "11 km NE of Sukabumi, Indonesia",
      },
    }),
  ],
};

export const skenario: readonly Skenario[] = [terkini, cianjur];
export const semuaKejadian: readonly Kejadian[] = skenario.flatMap((s) => s.kejadian);

/** Keadaan sumber pada waktu contoh; dua sumber dibuat tidak normal untuk menguji tampilannya. */
export const sumber: readonly {
  nama: string;
  isi: string;
  tautan: string;
  menit: number;
  keadaan: "tepat" | "terlambat";
}[] = [
  {
    nama: "BMKG",
    isi: "Gempa, peringatan dini, prakiraan",
    tautan: "https://www.bmkg.go.id",
    menit: 1,
    keadaan: "tepat",
  },
  {
    nama: "USGS",
    isi: "Gempa sebagai pembanding",
    tautan: "https://earthquake.usgs.gov",
    menit: 2,
    keadaan: "tepat",
  },
  {
    nama: "Open-Meteo",
    isi: "Debit sungai GloFAS, hujan",
    tautan: "https://open-meteo.com",
    menit: 24,
    keadaan: "tepat",
  },
  {
    nama: "NASA FIRMS",
    isi: "Titik api dari satelit",
    tautan: "https://firms.modaps.eosdis.nasa.gov",
    menit: 312,
    keadaan: "terlambat",
  },
  {
    nama: "OpenAQ",
    isi: "Sensor kualitas udara",
    tautan: "https://openaq.org",
    menit: 38,
    keadaan: "tepat",
  },
];
