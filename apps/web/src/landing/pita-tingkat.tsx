"use client";

import { TandaTingkat, tingkat as tokenTingkat, type Tingkat } from "@siaga/ui";
import * as m from "motion/react-m";
import { useState } from "react";

import { useKamus } from "@/bahasa/konteks";

const urutan: Tingkat[] = [1, 2, 3, 4];

/** Empat bidang warna; yang ditunjuk melebar dan menunjukkan contohnya. */
export function PitaTingkat() {
  const b = useKamus();
  const [pilih, setPilih] = useState<Tingkat>(3);
  return (
    <div className="pita" role="group" aria-label={b.landing.tingkatLabel}>
      {urutan.map((n) => {
        const t = tokenTingkat[n];
        const buka = n === pilih;
        return (
          <m.button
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
            <m.span layout="position" className="pita-tanda">
              <TandaTingkat tingkat={n} ukuran={64} />
            </m.span>
            <m.span layout="position" className="pita-teks">
              <strong>{b.tingkat[n]}</strong>
              <span>{b.arti[n]}</span>
              {buka && (
                <m.span
                  className="pita-contoh"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.12, duration: 0.25 }}
                >
                  {b.contohTingkat[n].map((c) => (
                    <span key={c}>{c}</span>
                  ))}
                </m.span>
              )}
            </m.span>
          </m.button>
        );
      })}
    </div>
  );
}
