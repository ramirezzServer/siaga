"use client";

import { TandaTingkat, tingkat as tokenTingkat, type Tingkat } from "@siaga/ui";
import { motion } from "motion/react";
import { useState } from "react";

const contoh: Record<Tingkat, readonly string[]> = {
  1: ["Gempa M3 atau lebih yang tidak terasa di tempatmu", "Satu titik api terdeteksi satelit"],
  2: [
    "Kamu berada di dalam radius dirasakan gempa di bawah M5",
    "Debit sungai melewati persentil 90",
  ],
  3: ["Gempa M5,0 sampai 5,9 terasa di tempatmu", "Peringatan cuaca BMKG berkategori parah"],
  4: [
    "Gempa M6 atau lebih dalam jarak 100 km",
    "Debit sungai setinggi yang terjadi sekali dalam 200 hari",
  ],
};

const urutan: Tingkat[] = [1, 2, 3, 4];

/** Empat bidang warna; yang ditunjuk melebar dan menunjukkan contohnya. */
export function PitaTingkat() {
  const [pilih, setPilih] = useState<Tingkat>(3);
  return (
    <div className="pita" role="group" aria-label="Tingkat bahaya">
      {urutan.map((n) => {
        const t = tokenTingkat[n];
        const buka = n === pilih;
        return (
          <motion.button
            key={n}
            type="button"
            layout
            className="pita-bidang"
            aria-expanded={buka}
            style={{ background: t.warna, color: t.tinta, flexGrow: buka ? 3.2 : 1 }}
            transition={{ type: "spring", stiffness: 260, damping: 32 }}
            onClick={() => {
              setPilih(n);
            }}
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") setPilih(n);
            }}
          >
            <motion.span layout="position" className="pita-tanda">
              <TandaTingkat tingkat={n} ukuran={64} />
            </motion.span>
            <motion.span layout="position" className="pita-teks">
              <strong>{t.nama}</strong>
              <span>{t.arti}</span>
              {buka && (
                <motion.span
                  className="pita-contoh"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.12, duration: 0.25 }}
                >
                  {contoh[n].map((c) => (
                    <span key={c}>{c}</span>
                  ))}
                </motion.span>
              )}
            </motion.span>
          </motion.button>
        );
      })}
    </div>
  );
}
