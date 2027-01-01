import type { Metadata } from "next";

import { PetaKomando } from "@/peta/peta-komando";

export const metadata: Metadata = { title: "Peta" };

export default function Halaman() {
  return <PetaKomando />;
}
