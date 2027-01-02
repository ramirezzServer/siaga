import { en } from "@/bahasa/en";
import { alamat } from "@/halaman/akar";
import { Tentang } from "@/halaman/tentang";

export const metadata = { title: en.meta.tentang, alternates: alamat(en, "/tentang") };

export default function Halaman() {
  return <Tentang b={en} />;
}
