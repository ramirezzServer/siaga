// Uji beban core-api (k6): NFR PRD "endpoint baca p95 < 200 ms".
//
//   make core-load                  lewat Traefik di cluster k3d
//   make core-load TARGET=lokal     ke `make core` di laptop
//
// Campuran meniru peta publik: feed paling sering, lalu status sumber, detail,
// kelurahan terdampak, dan pencarian wilayah. Laju tetap (open model), jadi
// server yang melambat tidak ikut memperlambat datangnya permintaan.
import { check, fail } from "k6";
import http from "k6/http";

const BASE = (__ENV.BASE_URL || "http://127.0.0.1:8083").replace(/\/$/, "");
const params = (endpoint) => ({
  headers: __ENV.HOST_HEADER ? { Host: __ENV.HOST_HEADER } : {},
  tags: { name: endpoint, endpoint },
});

const ENDPOINTS = ["feed", "feed_semua", "detail", "terdampak", "cari_wilayah", "sumber"];

export const options = {
  scenarios: {
    peta: {
      executor: "constant-arrival-rate",
      rate: Number(__ENV.RATE || 50),
      timeUnit: "1s",
      duration: __ENV.DURATION || "60s",
      preAllocatedVUs: 20,
      maxVUs: 100,
    },
  },
  summaryTrendStats: ["avg", "med", "p(95)", "p(99)", "max"],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    checks: ["rate>0.99"],
    dropped_iterations: ["count<10"],
    // Setiap endpoint harus lulus sendiri, bukan hanya rata-rata campurannya.
    ...Object.fromEntries(
      ENDPOINTS.map((e) => [`http_req_duration{endpoint:${e}}`, ["p(95)<200"]]),
    ),
  },
};

/** Mengambil contoh kejadian nyata supaya detail dan terdampak tidak 404. */
export function setup() {
  const ids = [];
  const affected = [];
  let cursor = "";
  for (let page = 0; page < 5; page++) {
    const res = http.get(`${BASE}/v1/hazards?status=all&limit=100${cursor}`, params("persiapan"));
    if (res.status !== 200) fail(`feed tidak bisa dibaca: HTTP ${res.status} ${res.body}`);
    const body = res.json();
    for (const h of body.items) {
      ids.push(h.id);
      if (h.impacted_region_count > 0) affected.push(h.id);
    }
    if (!body.next_cursor) break;
    cursor = `&cursor=${encodeURIComponent(body.next_cursor)}`;
  }
  if (ids.length === 0) fail("tidak ada kejadian di database; jalankan pipa data dulu");
  console.log(`${ids.length} kejadian contoh, ${affected.length} dengan kelurahan terdampak`);
  return { ids, affected: affected.length > 0 ? affected : ids };
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const WORDS = ["coblong", "lembang", "garut", "cimahi", "sukabumi", "dago", "bogor", "ciwidey"];

export default function (data) {
  const r = Math.random();
  let res;
  if (r < 0.35) {
    res = http.get(`${BASE}/v1/hazards?limit=50`, params("feed"));
  } else if (r < 0.45) {
    res = http.get(`${BASE}/v1/hazards?status=all&limit=100`, params("feed_semua"));
  } else if (r < 0.65) {
    res = http.get(`${BASE}/v1/hazards/${pick(data.ids)}`, params("detail"));
  } else if (r < 0.75) {
    res = http.get(
      `${BASE}/v1/hazards/${pick(data.affected)}/regions?limit=50`,
      params("terdampak"),
    );
  } else if (r < 0.85) {
    res = http.get(`${BASE}/v1/regions?q=${pick(WORDS)}&limit=20`, params("cari_wilayah"));
  } else {
    res = http.get(`${BASE}/v1/sources`, params("sumber"));
  }
  check(res, { "status 200": (x) => x.status === 200 });
}
