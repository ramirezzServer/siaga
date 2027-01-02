// core-api dan realtime-gateway tiruan untuk test ujung ke ujung. Bentuk jawabannya mengikuti
// contracts/openapi/core-api.yaml; isinya meniru keadaan nyata 2 Januari 2027.
import http from "node:http";
import { URL } from "node:url";

import { WebSocketServer } from "ws";

const JAM = 3_600_000;
const kini = Date.now();
const iso = (t) => new Date(t).toISOString();
/** Tanggal WIB, `i` hari dari sekarang. */
const tanggal = (i) => iso(kini + 7 * JAM + i * 24 * JAM).slice(0, 10);
const id = (n) => `0192f0c0-0000-7000-8000-${String(n).padStart(12, "0")}`;

const semua = new Map();
const dampak = new Map();
const klien = new Set();
let mati = false;

/** `lalu` dan `lama` dalam jam: kapan terjadi dan berapa lama berlaku. */
function tambah({ n, lalu, lama, lat, lon, wilayah = 0, ...isi }, rincian = {}) {
  const habis = kini + (lama - lalu) * JAM;
  const h = {
    id: id(n),
    status: habis > Date.now() ? "active" : "expired",
    source_event_id: `uji-${n}`,
    summary: "",
    occurred_at: iso(kini - lalu * JAM),
    detected_at: iso(kini - lalu * JAM),
    updated_at: iso(kini - lalu * JAM),
    expires_at: iso(habis),
    ended_at: null,
    revision: 1,
    drill: false,
    location: { latitude: lat, longitude: lon },
    bbox: null,
    magnitude: null,
    impacted_region_count: wilayah,
    merged_into: null,
    area: null,
    quake: null,
    weather: null,
    flood: null,
    fire: null,
    ...isi,
    ...rincian,
  };
  semua.set(h.id, h);
}

function gempa({ m, kedalaman = 10, tempat, laporan = [], dirasakan = "", ...isi }) {
  const r = 10 ** (0.35 * m + 0.46);
  tambah(
    {
      kind: "quake",
      primary_source: "bmkg",
      lama: 6,
      title: `Gempa M${m.toFixed(1).replace(".", ",")} — ${tempat}`,
      magnitude: m,
      ...isi,
    },
    {
      quake: {
        magnitude: m,
        magnitude_type: "",
        depth_km: kedalaman,
        felt_radius_km: r > kedalaman ? Math.sqrt(r * r - kedalaman * kedalaman) : 0,
        place: tempat,
        felt_description: dirasakan,
        tsunami: "none",
        shakemap_url: null,
        source_url: null,
        reports: laporan,
      },
    },
  );
}

const laporan = (sumber, utama, m) => ({
  source: sumber,
  feed: sumber === "bmkg" ? "bmkg-recent" : "usgs-summary",
  source_event_id: `${sumber}-1`,
  primary: utama,
  occurred_at: iso(kini - 2 * JAM),
  fetched_at: iso(kini - 2 * JAM),
  location: { latitude: -6.72, longitude: 107.37 },
  magnitude: m,
  magnitude_type: "",
  depth_km: 10,
  place: "",
  tsunami: "none",
  url: null,
});

// US-05: satu gempa, dua lembaga.
gempa({
  n: 1,
  m: 4.8,
  lalu: 2,
  level: 2,
  lat: -6.72,
  lon: 107.37,
  wilayah: 3,
  tempat: "darat 20 km barat daya Kab. Purwakarta",
  dirasakan: "III Purwakarta, II Subang, II Karawang",
  laporan: [laporan("usgs", false, 4.9), laporan("bmkg", true, 4.8), laporan("bmkg", true, 4.8)],
});
dampak.set(
  id(1),
  ["Sukatani", "Plered", "Darangdan"].map((nama, i) => ({
    code: `32.14.0${i + 1}.2001`,
    name: nama,
    kind: "desa",
    district: { code: `32.14.0${i + 1}`, name: nama },
    city: { code: "32.14", name: "Kabupaten Purwakarta" },
    distance_km: 4 + i * 6,
    level: 2,
    within_felt: true,
    coverage: null,
  })),
);
// Di luar lembar peta tetapi terasa di seluruh provinsi.
gempa({
  n: 2,
  m: 6.8,
  lalu: 46,
  level: 3,
  lat: -9.69,
  lon: 111.77,
  wilayah: 5955,
  tempat: "178 km Tenggara TRENGGALEK-JATIM",
});
// Jauh dan tidak terasa: tidak boleh tampil.
gempa({
  n: 3,
  m: 5.4,
  lalu: 1,
  level: 1,
  lat: -1.9,
  lon: 138.18,
  tempat: "47 km TimurLaut KASONAWEJA-PAPUA",
});

const kotak = [
  [107.4, -7.15],
  [107.9, -7.15],
  [107.95, -6.9],
  [107.6, -6.75],
  [107.4, -6.8],
  [107.4, -7.15],
];
for (const [n, lalu] of [
  [4, 1],
  [5, 30],
])
  tambah(
    {
      n,
      kind: "weather",
      primary_source: "bmkg",
      level: 2,
      lalu,
      lama: 3,
      lat: -6.95,
      lon: 107.65,
      wilayah: 1,
      title: n === 4 ? "Hujan Lebat disertai Petir di Jawa Barat" : "Peringatan yang sudah lewat",
    },
    {
      area: { type: "MultiPolygon", coordinates: [[kotak]] },
      weather: {
        cap_identifier: `uji.${n}`,
        msg_type: "alert",
        severity: "moderate",
        urgency: "Immediate",
        certainty: "Observed",
        event_code: "OET-194",
        sent_at: iso(kini - lalu * JAM),
        effective_at: iso(kini - lalu * JAM),
        onset_at: null,
        area_desc: "Jawa Barat",
        area_km2: 2210.4,
        message_count: 1,
        web_url: null,
        source_url: null,
        text_id: {
          event: "Hujan Lebat dan Petir",
          headline: "Hujan Lebat disertai Petir di Jawa Barat",
          description: "Hujan lebat disertai petir akan terjadi di ANDIR, ANTAPANI, dan COBLONG.",
          instruction: "",
        },
        text_en: null,
      },
    },
  );

/** Debit: [nilai tengah, batas atas] tiap hari mulai hari ini. */
function banjir({ n, titik, sungai, nama, level, mungkin, ambang, hari, lat, lon }) {
  tambah(
    {
      n,
      kind: "flood",
      primary_source: "openmeteo",
      source_event_id: `river:${titik}`,
      title: `Potensi banjir ${sungai} di ${nama}`,
      summary: mungkin ? "Debit model naik, jadi kemungkinan lebih tinggi." : "",
      level,
      lalu: 6,
      lama: 30,
      lat,
      lon,
    },
    {
      flood: {
        indicator: "discharge",
        unit: "m3/s",
        site_id: `river:${titik}`,
        site_name: nama,
        river: sungai,
        model: "glofas_v4",
        issued_at: iso(kini),
        outlook_level: level,
        possible: mungkin,
        peak_date: tanggal(1),
        max_level: level,
        opened_at: iso(kini),
        last_exceeded_at: iso(kini),
        thresholds: [
          {
            window_hours: null,
            info: ambang[0],
            waspada: ambang[1],
            siaga: ambang[2],
            bahaya: ambang[3],
          },
        ],
        days: hari.map(([tengah, atas], i) => ({
          date: tanggal(i),
          level,
          possible: mungkin,
          discharge_m3s: tengah,
          discharge_p75_m3s: atas,
          discharge_max_m3s: atas * 1.3,
          from_ensemble: true,
          rain_3h_mm: null,
          rain_6h_mm: null,
          rain_24h_mm: null,
          window_hours: null,
        })),
      },
    },
  );
}
const cisanggarung = [95.16, 121.74, 163.06, 190.37];
banjir({
  n: 6,
  titik: "cisanggarung-muara",
  sungai: "Cisanggarung",
  nama: "Muara",
  level: 4,
  mungkin: true,
  ambang: cisanggarung,
  hari: [
    [144.9, 182],
    [186.5, 193.3],
    [145.9, 155.9],
  ],
  lat: -6.82,
  lon: 108.78,
});
banjir({
  n: 7,
  titik: "cisanggarung-kuningan",
  sungai: "Cisanggarung",
  nama: "Kuningan",
  level: 3,
  mungkin: false,
  ambang: [65.4, 84.1, 113.6, 132],
  hari: [
    [97.4, 110],
    [120, 128],
    [84, 92],
  ],
  lat: -6.97,
  lon: 108.63,
});
for (let n = 0; n < 12; n++)
  banjir({
    n: 20 + n,
    titik: "ciliwung-depok",
    sungai: "Ciliwung",
    nama: `Titik ${n + 1}`,
    level: 1,
    mungkin: false,
    ambang: [10, 50, 70, 90],
    hari: [
      [12, 14],
      [15, 17],
    ],
    lat: -6.37,
    lon: 106.82,
  });

const RINCIAN = ["merged_into", "area", "quake", "weather", "flood", "fire"];
const ringkas = (h) => Object.fromEntries(Object.entries(h).filter(([k]) => !RINCIAN.includes(k)));

http
  .createServer((r, w) => {
    const u = new URL(r.url ?? "/", "http://uji");
    const jawab = (isi, kode = 200) => {
      w.writeHead(kode, { "content-type": "application/json" });
      w.end(JSON.stringify(isi));
    };
    if (u.pathname === "/uji/mati") {
      mati = u.searchParams.get("ya") === "1";
      return jawab({ mati });
    }
    if (u.pathname === "/uji/gempa-baru") {
      gempa({
        n: 90,
        m: 5.1,
        lalu: 0,
        level: 3,
        lat: -6.95,
        lon: 107,
        wilayah: 1400,
        tempat: "darat 9 km timur Kab. Sukabumi",
      });
      for (const c of klien)
        c.send(
          JSON.stringify({
            eventId: "uji-2",
            hazard: { change: "CHANGE_CREATED", hazardId: id(90), revision: 1 },
          }),
        );
      return jawab({ id: id(90) });
    }
    if (u.pathname === "/uji/ulang") {
      semua.delete(id(90));
      return jawab({});
    }
    if (mati) return jawab({ title: "mati", status: 503 }, 503);
    if (u.pathname === "/v1/hazards") {
      const aktif = u.searchParams.get("status") === "active";
      const items = [...semua.values()]
        .filter((h) => !aktif || h.status === "active")
        .map(ringkas)
        .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
      return jawab({ items, next_cursor: null, generated_at: iso(Date.now()) });
    }
    if (u.pathname === "/v1/sources")
      return jawab({
        generated_at: iso(Date.now()),
        items: [
          ["bmkg-autogempa", "bmkg", "ok", 1],
          ["openmeteo-banjir", "openmeteo", "late", 400],
        ].map(([kunci, provider, state, menit]) => ({
          id: kunci,
          provider,
          dataset: "quake",
          hazard_kinds: [],
          state,
          interval_seconds: 60,
          last_attempt_at: iso(kini),
          last_success_at: iso(Date.now() - menit * 60_000),
          last_change_at: null,
          late_after: null,
          consecutive_failures: 0,
          failing_since: null,
        })),
      });
    const m = /^\/v1\/hazards\/([^/]+)(\/regions)?$/.exec(u.pathname);
    const h = m && semua.get(m[1]);
    if (!h) return jawab({ title: "tidak ada", status: 404 }, 404);
    if (!m[2]) return jawab(h);
    const items = dampak.get(h.id) ?? [];
    return jawab({
      basis: "felt_radius",
      total: h.impacted_region_count,
      next_cursor: null,
      items,
    });
  })
  .listen(8083, "127.0.0.1");

const siaran = http.createServer((_, w) => w.end("ok")).listen(8085, "127.0.0.1");
new WebSocketServer({ server: siaran, path: "/v1/ws" }).on("connection", (c) => {
  klien.add(c);
  c.on("message", () => c.send(JSON.stringify({ eventId: "uji-1", ready: {} })));
  c.on("close", () => klien.delete(c));
});
