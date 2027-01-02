import { en } from "@/bahasa/en";
import { alamat } from "@/halaman/akar";
import { Landing } from "@/landing/landing";

export const metadata = { alternates: alamat(en, "/") };

export default function Halaman() {
  return <Landing />;
}
