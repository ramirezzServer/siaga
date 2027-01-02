"use client";

/**
 * Satu-satunya tempat yang menyentuh router Next.js. Alamat ditulis tanpa awalan bahasa;
 * awalannya ditambahkan dan dibuang di sini.
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ComponentProps } from "react";

import { useKamus } from "@/bahasa/konteks";

const berawalan = (awalan: string, jalur: string) =>
  awalan && jalur === "/" ? awalan : `${awalan}${jalur}`;

export function Tautan({
  href,
  ...sisa
}: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  const { awalan } = useKamus();
  return <Link href={berawalan(awalan, href)} {...sisa} />;
}

/** Jalur halaman tanpa awalan bahasa. */
export function useJalur(): string {
  const { awalan } = useKamus();
  const jalur = usePathname();
  return awalan && (jalur === awalan || jalur.startsWith(`${awalan}/`))
    ? jalur.slice(awalan.length) || "/"
    : jalur;
}

export function usePergi(): (jalur: string) => void {
  const router = useRouter();
  const { awalan } = useKamus();
  return (jalur) => {
    router.push(berawalan(awalan, jalur));
  };
}

/** Halaman yang sama dalam bahasa lain. Pilihannya diingat supaya tidak dialihkan lagi. */
export function TautanBahasa({ className }: { className?: string }) {
  const b = useKamus();
  const jalur = useJalur();
  const lain = b.kode === "id" ? "en" : "id";
  return (
    <a
      href={berawalan(lain === "en" ? "/en" : "", jalur)}
      hrefLang={lain}
      lang={lain}
      className={className}
      aria-label={`${b.menu.bahasa}, ${b.menu.bahasaLabel}`}
      onClick={() => {
        document.cookie = `siaga.bahasa=${lain}; path=/; max-age=31536000; samesite=lax`;
      }}
    >
      {b.menu.bahasa}
    </a>
  );
}
