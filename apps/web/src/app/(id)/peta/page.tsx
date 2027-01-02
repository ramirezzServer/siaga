import { id } from "@/bahasa/id";
import { alamat } from "@/halaman/akar";
import { PetaKomando } from "@/peta/peta-komando";

export const metadata = { title: id.meta.peta, alternates: alamat(id, "/peta") };

export default function Halaman() {
  return <PetaKomando />;
}
