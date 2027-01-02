/**
 * Pintu publik backend SIAGA (ADR 0044). Berjalan di Cloudflare Workers dengan alamat tetap
 * `siaga-api.<akun>.workers.dev`, lalu meneruskan permintaan lewat Cloudflare Tunnel ke
 * core-api dan realtime-gateway. Hanya alamat baca yang dikenal yang diteruskan: selebihnya
 * (health, status, metrik) dijawab 404 di sini dan tidak pernah sampai ke laptop atau VM.
 */
export interface Env {
  readonly BACKEND: { fetch: (permintaan: Request) => Promise<Response> };
  readonly CORE_ASAL: string;
  readonly SIARAN_ASAL: string;
}

/** Backend yang tidak menjawab selama ini dianggap mati; web lalu memakai data contoh. */
const TUNGGU = 10_000;

const SIARAN = new Set(["/v1/ws", "/v1/events"]);
const CORE = /^\/v1\/(?:hazards|regions|sources)(?:\/|$)/;

export function tujuan(pathname: string, env: Env): string | undefined {
  if (SIARAN.has(pathname)) return env.SIARAN_ASAL;
  return CORE.test(pathname) ? env.CORE_ASAL : undefined;
}

/** Bentuk galat sama dengan core-api (RFC 9457), jadi klien tidak perlu cabang khusus. */
function galat(status: number, title: string, detail: string, tambahan?: HeadersInit): Response {
  const headers = new Headers(tambahan);
  headers.set("content-type", "application/problem+json; charset=utf-8");
  headers.set("cache-control", "no-store");
  return new Response(JSON.stringify({ type: "about:blank", title, status, detail }), {
    status,
    headers,
  });
}

/** Header yang diteruskan; cookie dan header otorisasi pengunjung tidak ikut. */
const DITERUSKAN = [
  "accept",
  "accept-language",
  "access-control-request-headers",
  "access-control-request-method",
  "if-none-match",
  "last-event-id",
  "origin",
  "upgrade",
  "user-agent",
];

export async function layani(permintaan: Request, env: Env, tunggu = TUNGGU): Promise<Response> {
  const url = new URL(permintaan.url);
  const asal = tujuan(url.pathname, env);
  if (!asal) return galat(404, "Tidak ditemukan", "Alamat ini tidak ada di API publik SIAGA.");
  if (!["GET", "HEAD", "OPTIONS"].includes(permintaan.method)) {
    return galat(405, "Metode tidak didukung", "API publik SIAGA hanya bisa dibaca.", {
      allow: "GET, HEAD, OPTIONS",
    });
  }

  const headers = new Headers();
  for (const nama of DITERUSKAN) {
    const isi = permintaan.headers.get(nama);
    if (isi !== null) headers.set(nama, isi);
  }

  // Batasnya hanya sampai header jawaban: siaran SSE setelah itu boleh terbuka berjam-jam.
  const batal = new AbortController();
  const jam = setTimeout(() => {
    batal.abort();
  }, tunggu);
  try {
    const jawaban = await env.BACKEND.fetch(
      new Request(asal + url.pathname + url.search, {
        method: permintaan.method,
        headers,
        redirect: "manual",
        signal: batal.signal,
      }),
    );
    // Layanan SIAGA selalu menjawab galat dengan JSON; 5xx lain berasal dari tunnel.
    const jenis = jawaban.headers.get("content-type") ?? "";
    if (jawaban.status >= 500 && !jenis.includes("json")) return mati();
    return jawaban;
  } catch {
    return mati();
  } finally {
    clearTimeout(jam);
  }
}

const mati = () =>
  galat(503, "Backend sedang mati", "Server data SIAGA tidak terjangkau. Coba lagi nanti.", {
    "retry-after": "60",
  });
