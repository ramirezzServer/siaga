// Uji beban Martin (k6): vector tile peta publik, NFR "endpoint baca p95 < 200 ms"
// diterapkan per sumber tile (ADR 0034).
//
//   make tiles-load                  lewat Traefik di cluster k3d (tiles.siaga.localhost)
//   make tiles-load TARGET=lokal     ke `make tiles` di laptop (port 8084)
//
// Pola meniru pengguna peta: kebanyakan melihat Bandung Raya pada zoom 9–13,
// sisanya Jawa Barat; wilayah paling sering diminta (lapisan dasar), lalu
// kejadian, sungai, terdampak, dan titik api. Sebagian permintaan lapisan
// dinamis membawa `?at=` (time slider, dibulatkan ke menit seperti klien).
// Tile dipilih acak: pada zoom rendah tile yang sama sering terulang sehingga
// cache Martin (30 detik) ikut terpakai, pada zoom 12–14 sebagian besar
// meleset dan query sampai ke PostgreSQL. Laju tetap (open model).
import { check, fail } from "k6";
import http from "k6/http";

const BASE = (__ENV.BASE_URL || "http://127.0.0.1:8084").replace(/\/$/, "");
const SOURCES = ["wilayah", "kejadian", "terdampak", "sungai", "titik_api"];

const params = (source) => ({
  headers: __ENV.HOST_HEADER ? { Host: __ENV.HOST_HEADER } : {},
  tags: { name: source, source },
});

export const options = {
  scenarios: {
    peta: {
      executor: "constant-arrival-rate",
      rate: Number(__ENV.RATE || 100),
      timeUnit: "1s",
      duration: __ENV.DURATION || "60s",
      preAllocatedVUs: 30,
      maxVUs: 150,
    },
  },
  summaryTrendStats: ["avg", "med", "p(95)", "p(99)", "max"],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    checks: ["rate>0.99"],
    dropped_iterations: ["count<10"],
    // Setiap sumber harus lulus sendiri; terdampak paling berat (ADR 0033).
    ...Object.fromEntries(SOURCES.map((s) => [`http_req_duration{source:${s}}`, ["p(95)<200"]])),
  },
};

/** Memastikan katalog berisi kelima sumber sebelum beban dimulai. */
export function setup() {
  const res = http.get(`${BASE}/catalog`, params("persiapan"));
  if (res.status !== 200) fail(`katalog tidak bisa dibaca: HTTP ${res.status} ${res.body}`);
  const got = Object.keys(res.json().tiles || {}).sort();
  if (got.join(",") !== [...SOURCES].sort().join(","))
    fail(`sumber katalog ${got}, ingin ${SOURCES}`);
}

// Bobot sumber dan zoom minimumnya (martin.yaml).
const MIX = [
  { source: "wilayah", weight: 0.4, minzoom: 0 },
  { source: "kejadian", weight: 0.2, minzoom: 0 },
  { source: "sungai", weight: 0.15, minzoom: 6 },
  { source: "terdampak", weight: 0.15, minzoom: 9 },
  { source: "titik_api", weight: 0.1, minzoom: 5 },
];
const ZOOMS = [8, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12, 12, 13, 13, 14];
const BANDUNG_RAYA = [107.3, -7.2, 107.9, -6.7];
const JAWA_BARAT = [106.3, -7.8, 108.8, -5.9];

const between = (a, b) => a + Math.random() * (b - a);

function pickSource() {
  let r = Math.random();
  for (const m of MIX) {
    r -= m.weight;
    if (r < 0) return m;
  }
  return MIX[0];
}

/** Tile Web Mercator yang memuat (lon, lat) pada zoom z. */
function tileOf(lon, lat, z) {
  const n = 2 ** z;
  const rad = (lat * Math.PI) / 180;
  const x = Math.floor(((lon + 180) / 360) * n);
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
  return `${z}/${x}/${y}`;
}

/** Waktu acak dalam 72 jam terakhir, dibulatkan ke menit (RFC 3339 UTC). */
function sliderTime() {
  const ms = Date.now() - Math.random() * 72 * 3600 * 1000;
  return new Date(Math.floor(ms / 60000) * 60000).toISOString().replace(".000Z", "Z");
}

export default function () {
  const m = pickSource();
  const z = Math.max(m.minzoom, ZOOMS[Math.floor(Math.random() * ZOOMS.length)]);
  const box = Math.random() < 0.7 ? BANDUNG_RAYA : JAWA_BARAT;
  const xyz = tileOf(between(box[0], box[2]), between(box[1], box[3]), z);
  const at = m.source !== "wilayah" && Math.random() < 0.15 ? `?at=${sliderTime()}` : "";
  const res = http.get(`${BASE}/${m.source}/${xyz}${at}`, params(m.source));
  // 204 = tile kosong (tidak ada fitur di tile itu), wajar untuk lapisan jarang.
  check(res, { "status 200/204": (x) => x.status === 200 || x.status === 204 });
}
