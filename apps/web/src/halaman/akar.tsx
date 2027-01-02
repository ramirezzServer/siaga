import "@fontsource-variable/archivo/standard.css";
import "@fontsource-variable/archivo/wght-italic.css";
import "@siaga/ui/token.css";
import "@siaga/ui/komponen.css";
import "./dasar.css";
import "../panggung/panggung.css";
import "../landing/landing.css";
import "../peta/peta.css";
import "../kejadian/kejadian.css";
import "./halaman.css";

import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import type { Kamus } from "@/bahasa/id";
import { PenyediaData } from "@/data/penyedia";
import { PenyediaLokasi } from "@/lib/lokasi";
import { Panggung } from "@/panggung/panggung";

import { SITUS } from "./situs";

/** Alamat halaman yang sama dalam kedua bahasa, untuk mesin pencari. */
export const alamat = (b: Kamus, jalur: string): Metadata["alternates"] => {
  const di = (awalan: string) => `${awalan}${jalur === "/" && awalan ? "" : jalur}`;
  return {
    canonical: di(b.awalan),
    languages: { id: di(""), en: di("/en"), "x-default": di("") },
  };
};

export const metadataDasar = (b: Kamus): Metadata => ({
  metadataBase: new URL(SITUS),
  title: { default: b.meta.judul, template: `%s | ${b.meta.judul}` },
  description: b.meta.uraian,
  openGraph: {
    siteName: "SIAGA",
    type: "website",
    locale: b.kode === "id" ? "id_ID" : "en_GB",
    title: b.meta.judul,
    description: b.meta.uraian,
    images: [{ url: "/pratinjau.png", width: 1200, height: 630, alt: b.meta.judul }],
  },
  twitter: { card: "summary_large_image" },
});

export const viewportDasar: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#17439b",
};

/** Kerangka dokumen kedua bahasa; `Kamus` memasang teksnya dari sisi klien. */
export function Akar({
  b,
  Kamus: PasangKamus,
  children,
}: {
  b: Kamus;
  Kamus: (p: { children: ReactNode }) => ReactNode;
  children: ReactNode;
}) {
  return (
    <html lang={b.kode}>
      <body>
        <noscript>
          <p className="tanpa-js">{b.menu.tanpaJs}</p>
        </noscript>
        <PasangKamus>
          <Panggung>
            <PenyediaData>
              <PenyediaLokasi>{children}</PenyediaLokasi>
            </PenyediaData>
          </Panggung>
        </PasangKamus>
      </body>
    </html>
  );
}
