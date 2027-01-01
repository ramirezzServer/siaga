"use client";

import { lapisan } from "@siaga/ui";
import { useScroll, useTransform } from "motion/react";
import * as m from "motion/react-m";
import { useRef } from "react";

const L = 1600;

/** Tepi bergelombang dari busur-busur, seperti pinggiran awan megamendung. */
function tepi(benih: number, naik: number): string {
  let d = `M-40 260V${naik}`;
  let x = -40;
  let i = benih;
  while (x < L + 40) {
    const w = 70 + ((i * 67) % 90);
    const r = w / 2;
    const beda = ((i * 41) % 26) - 13;
    d += `a${r} ${r * 0.72} 0 0 1 ${w} ${i % 2 === 0 ? beda : -beda}`;
    x += w;
    i++;
  }
  return `${d}V260z`;
}

const susunan = [
  { warna: lapisan.siang.laut[2], naik: 70, geser: 130, benih: 3 },
  { warna: lapisan.siang.laut[3], naik: 96, geser: 92, benih: 8 },
  { warna: lapisan.siang.laut[4], naik: 124, geser: 58, benih: 5 },
  { warna: lapisan.siang.darat[3], naik: 152, geser: 28, benih: 11 },
] as const;

/** Peralihan dari peta ke lembar kertas; tiap lapis bergerak dengan laju berbeda. */
export function TepiAwan() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  return (
    <div className="tepi-awan" ref={ref} aria-hidden="true">
      {susunan.map((s) => (
        <Lapis key={s.benih} {...s} maju={scrollYProgress} />
      ))}
      <svg viewBox={`0 0 ${L} 260`} preserveAspectRatio="none">
        <path d={tepi(7, 184)} className="tepi-kertas" />
      </svg>
    </div>
  );
}

function Lapis({
  warna,
  naik,
  geser,
  benih,
  maju,
}: (typeof susunan)[number] & { maju: ReturnType<typeof useScroll>["scrollYProgress"] }) {
  const y = useTransform(maju, [0, 1], [geser, -geser * 0.5]);
  const x = useTransform(maju, [0, 1], [benih % 2 === 0 ? 24 : -24, 0]);
  return (
    <m.svg viewBox={`0 0 ${L} 260`} preserveAspectRatio="none" style={{ x, y }}>
      <path d={`${tepi(benih, naik)}M-40 250h${L + 80}v300h-${L + 80}z`} fill={warna} />
    </m.svg>
  );
}
