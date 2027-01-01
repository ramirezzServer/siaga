import { createClient, type HazardSummary } from "@siaga/api-client";

/** Diteruskan Next.js ke core-api (lihat next.config.ts), jadi peramban tidak butuh CORS. */
export const klien = () => createClient({ baseUrl: `${window.location.origin}/api/siaga` });

const HALAMAN = 100;
const MAKS = 400;

/** Semua kejadian sejak `dari`, termasuk yang sudah berakhir, terbaru lebih dulu. */
export async function ambilFeed(dari: number, signal: AbortSignal): Promise<HazardSummary[]> {
  const api = klien();
  const ambil = async (query: { status: "all" | "active"; since?: string }) => {
    const hasil: HazardSummary[] = [];
    let cursor: string | undefined;
    do {
      const { data } = await api.GET("/v1/hazards", {
        params: { query: { ...query, limit: HALAMAN, ...(cursor ? { cursor } : {}) } },
        signal,
      });
      if (!data) throw new Error("core-api tidak menjawab dengan feed");
      hasil.push(...data.items);
      cursor = data.next_cursor ?? undefined;
    } while (cursor && hasil.length < MAKS);
    return hasil;
  };
  // Banjir bisa berlangsung lebih lama dari 72 jam, jadi yang aktif diambil tanpa batas waktu.
  const [lalu, aktif] = await Promise.all([
    ambil({ status: "all", since: new Date(dari).toISOString() }),
    ambil({ status: "active" }),
  ]);
  const semua = new Map([...aktif, ...lalu].map((h) => [h.id, h]));
  return [...semua.values()].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
}

export async function ambilRincian(id: string, signal?: AbortSignal) {
  const { data, response } = await klien().GET("/v1/hazards/{id}", {
    params: { path: { id }, query: { include: "area" } },
    ...(signal ? { signal } : {}),
  });
  if (response.status === 404) return undefined;
  if (!data) throw new Error(`rincian ${id}: HTTP ${response.status}`);
  return data;
}

export async function ambilSumber(signal: AbortSignal) {
  const { data } = await klien().GET("/v1/sources", { signal });
  if (!data) throw new Error("core-api tidak menjawab dengan status sumber");
  return data;
}
