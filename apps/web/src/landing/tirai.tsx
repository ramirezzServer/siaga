"use client";

import { lapisan } from "@siaga/ui";
import { motion } from "motion/react";

const P = 1000;

/** Tepi kanan bergelombang untuk bidang tegak; busurnya sama dengan tepi awan. */
function tepi(benih: number, lebar: number): string {
  let d = `M-60 -40H${lebar}`;
  let y = -40;
  let i = benih;
  while (y < P + 40) {
    const t = 90 + ((i * 53) % 110);
    const beda = (((i * 37) % 22) - 11) * (i % 2 === 0 ? 1 : -1);
    d += `a${(t / 2) * 0.62} ${t / 2} 0 0 1 ${beda} ${t}`;
    y += t;
    i++;
  }
  return `${d}H-60z`;
}

const l = lapisan.siang.laut;
const susunan = [
  { warna: l[3], lebar: 398, benih: 4, tunda: 0.12 },
  { warna: l[2], lebar: 372, benih: 9, tunda: 0.08 },
  { warna: l[1], lebar: 346, benih: 2, tunda: 0.04 },
  { warna: l[0], lebar: 320, benih: 7, tunda: 0 },
] as const;

/**
 * Alas teks cerita: laut berlapis yang menutup sebagian peta, di kiri pada layar lebar
 * dan di bawah pada layar sempit. Tiap lapis menyusul dengan jeda kecil saat babak
 * berganti, seperti air yang naik ke pantai.
 */
export function Tirai({ maju }: { maju: number }) {
  return (
    <div className="tirai" aria-hidden="true">
      <svg viewBox={`0 0 440 ${P}`} preserveAspectRatio="none">
        {susunan.map((s) => (
          <motion.path
            key={s.benih}
            d={tepi(s.benih, s.lebar)}
            fill={s.warna}
            initial={false}
            animate={{ x: maju, y: (s.benih % 3) * 6 }}
            transition={{ type: "spring", stiffness: 60, damping: 16, delay: s.tunda }}
          />
        ))}
      </svg>
    </div>
  );
}
