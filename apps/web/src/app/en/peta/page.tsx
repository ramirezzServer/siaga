import { en } from "@/bahasa/en";
import { alamat } from "@/halaman/akar";
import { PetaKomando } from "@/peta/peta-komando";

export const metadata = { title: en.meta.peta, alternates: alamat(en, "/peta") };

export default function Halaman() {
  return <PetaKomando />;
}
