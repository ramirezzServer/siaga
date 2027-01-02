import { describe, expect, it } from "vitest";

import { layani, tujuan, type Env } from "./pintu.js";

function lingkungan(jawab: (p: Request) => Response | Promise<Response>) {
  const diterima: Request[] = [];
  const env: Env = {
    CORE_ASAL: "http://core-api:8083",
    SIARAN_ASAL: "http://realtime-gateway:8085",
    BACKEND: {
      fetch: async (p) => {
        diterima.push(p);
        return jawab(p);
      },
    },
  };
  return { env, diterima };
}
const minta = (jalur: string, isi?: RequestInit) => new Request(`https://pintu.test${jalur}`, isi);

describe("pintu", () => {
  it("meneruskan hanya alamat publik ke layanan yang benar", () => {
    const { env } = lingkungan(() => new Response());
    expect(tujuan("/v1/hazards", env)).toBe(env.CORE_ASAL);
    expect(tujuan("/v1/hazards/0192/regions", env)).toBe(env.CORE_ASAL);
    expect(tujuan("/v1/sources", env)).toBe(env.CORE_ASAL);
    expect(tujuan("/v1/regions", env)).toBe(env.CORE_ASAL);
    expect(tujuan("/v1/ws", env)).toBe(env.SIARAN_ASAL);
    expect(tujuan("/v1/events", env)).toBe(env.SIARAN_ASAL);
    for (const tertutup of ["/", "/healthz", "/readyz", "/status", "/metrics", "/v1/hazardsx"]) {
      expect(tujuan(tertutup, env), tertutup).toBeUndefined();
    }
  });

  it("alamat asing dan penulisan tidak pernah sampai ke backend", async () => {
    const { env, diterima } = lingkungan(() => new Response());
    expect((await layani(minta("/status"), env)).status).toBe(404);
    // URL menormalkan "..", jadi jalur ini dinilai sebagai /status.
    expect((await layani(minta("/v1/hazards/../../status"), env)).status).toBe(404);
    const tulis = await layani(minta("/v1/hazards", { method: "POST", body: "x" }), env);
    expect(tulis.status).toBe(405);
    expect(tulis.headers.get("allow")).toContain("GET");
    expect(diterima).toHaveLength(0);
  });

  it("membawa query dan asal halaman, tetapi bukan cookie", async () => {
    const { env, diterima } = lingkungan(() => new Response("{}"));
    await layani(
      minta("/v1/hazards?limit=5&status=all", {
        headers: { origin: "https://web.test", cookie: "a=1", authorization: "Bearer x" },
      }),
      env,
    );
    const p = diterima[0];
    expect(p?.url).toBe("http://core-api:8083/v1/hazards?limit=5&status=all");
    expect(p?.headers.get("origin")).toBe("https://web.test");
    expect(p?.headers.get("cookie")).toBeNull();
    expect(p?.headers.get("authorization")).toBeNull();
  });

  it("galat layanan diteruskan apa adanya, tunnel yang mati menjadi 503", async () => {
    const json = { "content-type": "application/problem+json" };
    const tidakAda = lingkungan(() => new Response("{}", { status: 404, headers: json }));
    expect((await layani(minta("/v1/hazards/x"), tidakAda.env)).status).toBe(404);
    const putus = lingkungan(() => Promise.reject(new Error("tunnel")));
    const jawab = await layani(minta("/v1/hazards"), putus.env);
    expect(jawab.status).toBe(503);
    expect(jawab.headers.get("retry-after")).toBe("60");
    const html = lingkungan(() => new Response("<html>", { status: 502 }));
    expect((await layani(minta("/v1/hazards"), html.env)).status).toBe(503);
    const galatCore = lingkungan(() => new Response("{}", { status: 500, headers: json }));
    expect((await layani(minta("/v1/hazards"), galatCore.env)).status).toBe(500);
  });

  it("backend yang menggantung dilepas setelah batas tunggu", async () => {
    const { env } = lingkungan(
      (p) =>
        new Promise((_, tolak) => {
          p.signal.addEventListener("abort", () => {
            tolak(new Error("batal"));
          });
        }),
    );
    expect((await layani(minta("/v1/hazards"), env, 20)).status).toBe(503);
  });
});
