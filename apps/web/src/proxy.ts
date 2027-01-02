import { NextResponse, type NextRequest } from "next/server";

/** Bahasa pertama yang dikenali di Accept-Language; Indonesia bila tidak ada. */
export function bahasaPeramban(terima: string | null): "id" | "en" {
  const urut = (terima ?? "")
    .split(",")
    .map((s) => {
      const [kode = "", q] = s.trim().split(";q=");
      return { kode: kode.slice(0, 2).toLowerCase(), q: q === undefined ? 1 : Number(q) };
    })
    .sort((a, b) => b.q - a.q);
  return urut.find((x) => x.kode === "en" || x.kode === "id")?.kode === "en" ? "en" : "id";
}

/**
 * Pengunjung berbahasa Inggris diantar ke /en (US-32). Pilihan di menu disimpan di cookie
 * dan selalu menang. Alamat /en tidak pernah dialihkan balik.
 */
export function proxy(r: NextRequest): NextResponse {
  const pilihan = r.cookies.get("siaga.bahasa")?.value;
  const bahasa =
    pilihan === "id" || pilihan === "en"
      ? pilihan
      : bahasaPeramban(r.headers.get("accept-language"));
  if (bahasa === "id") return NextResponse.next();
  const tuju = r.nextUrl.clone();
  tuju.pathname = tuju.pathname === "/" ? "/en" : `/en${tuju.pathname}`;
  const jawab = NextResponse.redirect(tuju, 307);
  jawab.headers.set("Vary", "Accept-Language, Cookie");
  return jawab;
}

export const config = { matcher: ["/", "/peta", "/tentang", "/kejadian/:kunci*"] };
