import type { ReactNode } from "react";

import { tingkat as tokenTingkat, type Tingkat } from "./token.js";

export type JenisBahaya = "quake" | "weather" | "flood" | "fire" | "aq";

export const namaBahaya: Record<JenisBahaya, string> = {
  quake: "Gempa",
  weather: "Cuaca ekstrem",
  flood: "Potensi banjir",
  fire: "Titik api",
  aq: "Kualitas udara",
};

/** Bentuk per tingkat di kotak 32×32: lingkaran, segitiga, belah ketupat, segi delapan. */
const bentuk: Record<Tingkat, string> = {
  1: "M16 3a13 13 0 1 0 0 26a13 13 0 0 0 0-26z",
  2: "M14.1 3.6a2.2 2.2 0 0 1 3.8 0l12.2 21.6a2.2 2.2 0 0 1-1.9 3.3H3.8a2.2 2.2 0 0 1-1.9-3.3z",
  3: "M14.4 1.9a2.3 2.3 0 0 1 3.2 0l12.5 12.5a2.3 2.3 0 0 1 0 3.2L17.6 30.1a2.3 2.3 0 0 1-3.2 0L1.9 17.6a2.3 2.3 0 0 1 0-3.2z",
  4: "M10.9 2h10.2a2 2 0 0 1 1.4.6l6.9 6.9a2 2 0 0 1 .6 1.4v10.2a2 2 0 0 1-.6 1.4l-6.9 6.9a2 2 0 0 1-1.4.6H10.9a2 2 0 0 1-1.4-.6l-6.9-6.9a2 2 0 0 1-.6-1.4V10.9a2 2 0 0 1 .6-1.4l6.9-6.9a2 2 0 0 1 1.4-.6z",
};

/** Ikon garis 24×24 per jenis bahaya. */
const ikon: Record<JenisBahaya, ReactNode> = {
  quake: <path d="M2 12h4l2-5 3 12 3.2-15 2.6 11 1.4-3H22" />,
  weather: (
    <path d="M6.5 15a3.7 3.7 0 0 1-.4-7.4A5.2 5.2 0 0 1 16 6.6a4.2 4.2 0 0 1 1.7 8.2M9 14l-1.6 3M13.6 14l-3.1 6M17.3 17.5 16 20" />
  ),
  flood: (
    <path d="M2 9c1.7 0 1.7-1.6 3.4-1.6S7 9 8.7 9s1.6-1.6 3.3-1.600S13.7 9 15.3 9 17 7.4 18.6 7.4 20.3 9 22 9M2 14c1.7 0 1.7-1.6 3.4-1.600S7 14 8.7 14s1.6-1.6 3.3-1.6 1.7 1.6 3.3 1.6 1.7-1.6 3.3-1.6 1.7 1.6 3.4 1.600M2 19c1.7 0 1.7-1.6 3.4-1.600S7 19 8.7 19s1.6-1.6 3.3-1.6 1.7 1.6 3.3 1.6 1.7-1.6 3.3-1.6 1.7 1.6 3.4 1.6" />
  ),
  fire: (
    <path d="M12 2.500c.700 3.6 5.8 5.6 5.8 11.200A5.8 5.8 0 0 1 12 21.500a5.8 5.8 0 0 1-5.8-5.800c0-2.5 1.3-4 2.5-5.2.200 1.6.900 2.5 1.8 2.800C10.3 9.5 10.4 5.7 12 2.500z" />
  ),
  aq: (
    <path d="M2 8h11.500a2.7 2.7 0 1 0-2.7-2.700M2 12h16.800a2.7 2.7 0 1 1-2.7 2.700M2 16h8.500a2.7 2.7 0 1 1-2.7 2.7" />
  ),
};

export function IkonBahaya({ jenis, ukuran = 20 }: { jenis: JenisBahaya; ukuran?: number }) {
  return (
    <svg
      className="ikon"
      width={ukuran}
      height={ukuran}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ikon[jenis]}
    </svg>
  );
}

/**
 * Tanda tingkat bahaya; dengan `jenis`, ikon bahaya digambar di dalamnya. Hiasan bagi
 * pembaca layar: nama tingkat selalu ditulis sebagai teks di dekatnya.
 */
export function TandaTingkat({
  tingkat,
  jenis,
  ukuran = 28,
}: {
  tingkat: Tingkat;
  jenis?: JenisBahaya;
  ukuran?: number;
}) {
  const t = tokenTingkat[tingkat];
  // Titik berat segitiga lebih rendah daripada pusat kotaknya.
  const geser = tingkat === 2 ? 3 : 0;
  const skala = tingkat === 2 ? 0.6 : tingkat === 3 ? 0.66 : 0.72;
  return (
    <svg className="tanda" width={ukuran} height={ukuran} viewBox="0 0 32 32" aria-hidden="true">
      <path d={bentuk[tingkat]} fill={t.warna} className="tanda-bentuk" />
      {jenis && (
        <g
          transform={`translate(${String(16 - 12 * skala)} ${String(16 + geser - 12 * skala)}) scale(${String(skala)})`}
          fill="none"
          stroke={t.tinta}
          strokeWidth={2.3}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {ikon[jenis]}
        </g>
      )}
    </svg>
  );
}
