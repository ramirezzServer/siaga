import type { ReactNode } from "react";

import { en } from "@/bahasa/en";
import { KamusEn } from "@/bahasa/penyedia-en";
import { Akar, metadataDasar, viewportDasar } from "@/halaman/akar";

export const metadata = metadataDasar(en);
export const viewport = viewportDasar;

export default function TataLetak({ children }: { children: ReactNode }) {
  return (
    <Akar b={en} Kamus={KamusEn}>
      {children}
    </Akar>
  );
}
