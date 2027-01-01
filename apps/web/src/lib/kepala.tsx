"use client";

import { motion } from "motion/react";

import { Tautan, useJalur } from "./tautan";

/** Lambang: tiga lapis kontur yang juga terbaca sebagai gelombang. */
export function Lambang({ ukuran = 30 }: { ukuran?: number }) {
  return (
    <svg className="lambang" viewBox="0 0 32 32" width={ukuran} height={ukuran} aria-hidden="true">
      <path d="M2 27C2 15 7 4 16 4s14 11 14 23z" fill="currentColor" opacity=".35" />
      <path d="M7 27c0-8 3-16 9-16s9 8 9 16z" fill="currentColor" opacity=".55" />
      <path d="M12 27c0-4.5 1.3-9 4-9s4 4.5 4 9z" fill="currentColor" />
    </svg>
  );
}

const menu = [
  ["/", "Beranda"],
  ["/peta", "Peta"],
] as const;

export function Kepala({ nada }: { nada: "laut" | "kertas" }) {
  const jalur = useJalur();
  return (
    <header className="kepala" data-nada={nada}>
      <Tautan href="/" className="kepala-nama" aria-label="SIAGA Jawa Barat, beranda">
        <Lambang />
        <span>SIAGA</span>
      </Tautan>
      <nav aria-label="Utama">
        {menu.map(([ke, nama]) => {
          const di = jalur === ke;
          return (
            <Tautan key={ke} href={ke} aria-current={di ? "page" : undefined}>
              {nama}
              {di && <motion.span layoutId="menu-garis" className="kepala-garis" />}
            </Tautan>
          );
        })}
      </nav>
    </header>
  );
}
