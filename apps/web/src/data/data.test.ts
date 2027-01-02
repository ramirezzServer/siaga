import type { HazardDetail, HazardSummary, SourceStatus } from "@siaga/api-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { aktifPada, kmTerdampak } from "@/lib/kejadian";
import { kePeta } from "@/relief/geo";

import { jedaUlang, Siaran, type KeadaanSiaran } from "./siaran";
import { cincinPeta, dariRincian, dariRingkasan, gabung, ringkasSumber } from "./ubah";

const ringkasan = (isi: Partial<HazardSummary> = {}): HazardSummary => ({
  id: "0192f0c0-0000-7000-8000-000000000001",
  kind: "weather",
  level: 3,
  status: "active",
  primary_source: "bmkg",
  source_event_id: "cap-1",
  title: "Hujan lebat",
  summary: "Kabupaten Bandung",
  occurred_at: "2027-01-02T01:00:00Z",
  detected_at: "2027-01-02T01:01:00Z",
  expires_at: "2027-01-02T04:00:00Z",
  ended_at: null,
  updated_at: "2027-01-02T01:01:00Z",
  revision: 1,
  drill: false,
  location: { latitude: -7, longitude: 107.6 },
  bbox: null,
  magnitude: null,
  impacted_region_count: 3,
  ...isi,
});
const kotak = (lon: number, lat: number): [number, number][][] => [
  [
    [lon, lat],
    [lon + 0.1, lat],
    [lon + 0.1, lat + 0.1],
    [lon, lat + 0.1],
    [lon, lat],
  ],
];
const rincian = (isi: Partial<HazardDetail> = {}): HazardDetail => ({
  ...ringkasan(),
  merged_into: null,
  area: {
    type: "MultiPolygon",
    coordinates: [kotak(107.5, -7.1), kotak(108.2, -6.9)],
  },
  quake: null,
  weather: null,
  flood: null,
  fire: null,
  ...isi,
});

describe("mengubah jawaban core-api", () => {
  it("semua poligon cuaca dipakai, bukan hanya yang pertama", () => {
    const k = dariRincian(rincian());
    expect(k.cincin).toHaveLength(2);
    const sungai = { alur: {}, profilCitarum: [], titik: [] };
    expect(kmTerdampak(k, kePeta(-7.05, 107.55), sungai)).toBeDefined();
    expect(kmTerdampak(k, kePeta(-6.85, 108.25), sungai)).toBeDefined();
    expect(kmTerdampak(k, kePeta(-6.5, 107.0), sungai)).toBeUndefined();
  });

  it("titik poligon yang berhimpit dibuang", () => {
    const rapat = Array.from({ length: 2000 }, (_, i): [number, number] => [
      107 + Math.cos(i / 318.3) * 0.1,
      -7 + Math.sin(i / 318.3) * 0.1,
    ]);
    const [c] = cincinPeta({
      type: "MultiPolygon",
      coordinates: [[rapat]],
    });
    expect((c?.length ?? 0) / 2).toBeLessThan(800);
    expect(cincinPeta(null)).toEqual([]);
  });

  it("feed baru memakai rincian lama hanya bila revisinya sama", () => {
    const punya = [dariRincian(rincian())];
    expect(gabung(punya, [ringkasan()])[0]?.lengkap).toBe(true);
    expect(gabung(punya, [ringkasan({ revision: 2 })])[0]?.lengkap).toBe(false);
    expect(gabung(punya, [])).toEqual([]);
  });

  it("kejadian yang ditarik sumber berakhir saat ditarik", () => {
    const k = dariRingkasan(ringkasan({ status: "retracted", ended_at: "2027-01-02T02:00:00Z" }));
    expect(aktifPada(k, Date.parse("2027-01-02T01:30:00Z"))).toBe(true);
    expect(aktifPada(k, Date.parse("2027-01-02T02:30:00Z"))).toBe(false);
  });
});

describe("status sumber", () => {
  const s = (isi: Partial<SourceStatus>): SourceStatus => ({
    id: "bmkg-autogempa",
    provider: "bmkg",
    dataset: "quake",
    hazard_kinds: ["quake"],
    state: "ok",
    interval_seconds: 30,
    last_attempt_at: "2027-01-02T02:00:00Z",
    last_success_at: "2027-01-02T01:59:00Z",
    last_change_at: null,
    late_after: null,
    consecutive_failures: 0,
    failing_since: null,
    ...isi,
  });
  const kini = Date.parse("2027-01-02T02:00:00Z");

  it("satu konektor telat menandai penyedianya, dengan umur konektor itu", () => {
    const [b] = ringkasSumber(
      [s({}), s({ id: "bmkg-cap", state: "late", last_success_at: "2027-01-01T22:00:00Z" })],
      kini,
    );
    expect(b).toMatchObject({ nama: "BMKG", keadaan: "terlambat", menit: 240 });
  });

  it("yang belum pernah berhasil tidak diberi umur palsu", () => {
    expect(ringkasSumber([s({ state: "late", last_success_at: null })], kini)[0]?.menit).toBe(
      undefined,
    );
  });
});

describe("siaran", () => {
  class WsPalsu {
    static semua: WsPalsu[] = [];
    onopen?: () => void;
    onmessage?: (e: { data: string }) => void;
    onclose?: () => void;
    kirim: string[] = [];
    constructor(readonly url: string) {
      WsPalsu.semua.push(this);
    }
    send(t: string) {
      this.kirim.push(t);
    }
    close() {
      this.onclose?.();
    }
  }
  beforeEach(() => {
    vi.useFakeTimers();
    WsPalsu.semua = [];
    vi.stubGlobal("WebSocket", WsPalsu);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("menyambung ulang dari event terakhir, dan memuat ulang hanya saat diminta", () => {
    const keadaan: KeadaanSiaran[] = [];
    const ulang: boolean[] = [];
    const s = new Siaran("http://rt.test", {
      keadaan: (k) => keadaan.push(k),
      siap: (u) => ulang.push(u),
      kejadian: () => undefined,
    });
    const satu = WsPalsu.semua[0];
    expect(satu?.url).toBe("ws://rt.test/v1/ws");
    satu?.onopen?.();
    expect(satu?.kirim[0]).toBe('{"subscribe":{}}');
    satu?.onmessage?.({ data: '{"eventId":"a-7","ready":{}}' });
    satu?.close();
    vi.advanceTimersByTime(1100);
    const dua = WsPalsu.semua[1];
    dua?.onopen?.();
    expect(dua?.kirim[0]).toBe('{"subscribe":{"lastEventId":"a-7"}}');
    dua?.onmessage?.({ data: '{"eventId":"a-9","ready":{"replayed":2}}' });
    dua?.onmessage?.({ data: '{"reset":{"reason":"RESET_REASON_TOO_OLD"}}' });
    dua?.onmessage?.({ data: '{"eventId":"b-1","ready":{}}' });
    expect(ulang).toEqual([true, false, true]);
    expect(keadaan).toContain("terputus");
    s.hancur();
    vi.advanceTimersByTime(120_000);
    expect(WsPalsu.semua).toHaveLength(2);
  });

  it("sambungan yang diam dianggap putus, pesan rusak diabaikan", () => {
    const s = new Siaran("http://rt.test", {
      keadaan: () => undefined,
      siap: () => undefined,
      kejadian: () => undefined,
    });
    WsPalsu.semua[0]?.onmessage?.({ data: '{"eventId":"a-1","ready":{}}' });
    WsPalsu.semua[0]?.onmessage?.({ data: "bukan json" });
    vi.advanceTimersByTime(60_000);
    expect(WsPalsu.semua).toHaveLength(1);
    vi.advanceTimersByTime(12_000);
    expect(WsPalsu.semua.length).toBeGreaterThan(1);
    s.hancur();
  });

  it("bila hanya SSE yang tembus, SSE dipakai lagi saat menyambung ulang", () => {
    class EsPalsu {
      static semua: EsPalsu[] = [];
      onmessage?: (e: { data: string }) => void;
      onerror?: () => void;
      constructor(readonly url: string) {
        EsPalsu.semua.push(this);
      }
      close() {
        return undefined;
      }
    }
    vi.stubGlobal("EventSource", EsPalsu);
    const keadaan: KeadaanSiaran[] = [];
    const s = new Siaran("http://rt.test", {
      keadaan: (k) => keadaan.push(k),
      siap: () => undefined,
      kejadian: () => undefined,
    });
    // Yang pertama ditolak, yang kedua diterima proxy tetapi tidak pernah `ready`.
    WsPalsu.semua[0]?.onclose?.();
    vi.advanceTimersByTime(1100);
    expect(WsPalsu.semua).toHaveLength(2);
    vi.advanceTimersByTime(15_000 + 2_100);
    expect(EsPalsu.semua).toHaveLength(1);
    EsPalsu.semua[0]?.onmessage?.({ data: '{"eventId":"a-7","ready":{}}' });
    expect(keadaan.at(-1)).toBe("tersambung");

    EsPalsu.semua[0]?.onerror?.();
    vi.advanceTimersByTime(1100);
    expect(EsPalsu.semua[1]?.url).toBe("http://rt.test/v1/events?last_event_id=a-7");
    expect(WsPalsu.semua).toHaveLength(2);
    s.hancur();
  });

  it("jeda naik dua kali lipat dan berhenti di semenit", () => {
    expect(jedaUlang(0, 1)).toBe(1000);
    expect(jedaUlang(3, 1)).toBe(8000);
    expect(jedaUlang(20, 1)).toBe(60_000);
  });
});
