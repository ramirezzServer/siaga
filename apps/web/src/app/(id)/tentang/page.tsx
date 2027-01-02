import { id } from "@/bahasa/id";
import { alamat } from "@/halaman/akar";
import { Tentang } from "@/halaman/tentang";

export const metadata = { title: id.meta.tentang, alternates: alamat(id, "/tentang") };

export default function Halaman() {
  return <Tentang b={id} />;
}
