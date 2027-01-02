import { notFound } from "next/navigation";

/** Dua tata letak akar tidak punya 404 bersama, jadi alamat asing ditangkap di sini. */
export default function Halaman() {
  notFound();
}
