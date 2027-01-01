import "@fontsource-variable/archivo/standard.css";
import "@fontsource-variable/archivo/wght-italic.css";
import "@siaga/ui/token.css";
import "@siaga/ui/komponen.css";
import "./dasar.css";
import "../panggung/panggung.css";
import "../landing/landing.css";
import "../peta/peta.css";
import "../kejadian/kejadian.css";
import "./kit/kit.css";

import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { PenyediaData } from "@/data/penyedia";
import { PenyediaLokasi } from "@/lib/lokasi";
import { Panggung } from "@/panggung/panggung";

export const metadata: Metadata = {
  title: { default: "SIAGA Jawa Barat", template: "%s | SIAGA Jawa Barat" },
  description:
    "Gempa, cuaca ekstrem, potensi banjir, dan titik api di Jawa Barat dalam satu peta, sampai tingkat kelurahan.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#17439b",
};

export default function TataLetak({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body>
        <Panggung>
          <PenyediaData>
            <PenyediaLokasi>{children}</PenyediaLokasi>
          </PenyediaData>
        </Panggung>
      </body>
    </html>
  );
}
