import type { ReactNode } from "react";

import { id } from "@/bahasa/id";
import { KamusId } from "@/bahasa/penyedia-id";
import { Akar, metadataDasar, viewportDasar } from "@/halaman/akar";

export const metadata = metadataDasar(id);
export const viewport = viewportDasar;

export default function TataLetak({ children }: { children: ReactNode }) {
  return (
    <Akar b={id} Kamus={KamusId}>
      {children}
    </Akar>
  );
}
