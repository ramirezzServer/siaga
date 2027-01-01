"use client";

/**
 * Satu-satunya tempat yang menyentuh router Next.js, supaya halaman yang sama bisa
 * dirakit menjadi pratinjau statis satu berkas.
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ComponentProps } from "react";

export function Tautan(props: ComponentProps<typeof Link>) {
  return <Link {...props} />;
}

export function useJalur(): string {
  return usePathname();
}

export function usePergi(): (jalur: string) => void {
  const router = useRouter();
  return (jalur) => {
    router.push(jalur);
  };
}
