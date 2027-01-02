import { id } from "@/bahasa/id";
import { alamat } from "@/halaman/akar";
import { Landing } from "@/landing/landing";

export const metadata = { alternates: alamat(id, "/") };

export default function Halaman() {
  return <Landing />;
}
