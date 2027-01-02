"use client";

import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef, useState } from "react";

import { useKamus } from "@/bahasa/konteks";
import { usePanggung, type PilihanMutu } from "@/panggung/panggung";

const mutu: PilihanMutu[] = ["otomatis", "ringan", "standar", "ultra"];

/** Tema, permukaan, dan tingkat detail. Pilihan pengguna selalu menang atas deteksi otomatis. */
export function MenuTampilan() {
  const { tema, setTema, citra, setCitra, mutu: kini, mutuNyata, setMutu } = usePanggung();
  const { tampilan: t0 } = useKamus();
  const [buka, setBuka] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!buka) return;
    const luar = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setBuka(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setBuka(false);
    };
    document.addEventListener("pointerdown", luar);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", luar);
      document.removeEventListener("keydown", esc);
    };
  }, [buka]);
  return (
    <div className="tampilan" ref={ref}>
      <button
        type="button"
        className="tampilan-tombol"
        aria-label={t0.tombol}
        aria-expanded={buka}
        onClick={() => {
          setBuka((b) => !b);
        }}
      >
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
          <path
            d="M3 6h8M15 6h2M3 14h2M9 14h8M13 3.500v5M7 11.500v5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
        <span>{t0.tombol}</span>
      </button>
      <AnimatePresence>
        {buka && (
          <m.div
            className="tampilan-isi"
            initial={{ opacity: 0, scale: 0.96, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.16 }}
          >
            <fieldset>
              <legend>{t0.warna}</legend>
              <div className="pilihan-dua">
                {(["siang", "malam"] as const).map((t) => (
                  <label key={t}>
                    <input
                      type="radio"
                      name="tema"
                      checked={tema === t}
                      onChange={() => {
                        setTema(t);
                      }}
                    />
                    <span>{t0[t]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend>{t0.permukaan}</legend>
              <div className="pilihan-dua">
                {(["satelit", "lukisan"] as const).map((c) => (
                  <label key={c}>
                    <input
                      type="radio"
                      name="citra"
                      checked={citra === c}
                      onChange={() => {
                        setCitra(c);
                      }}
                    />
                    <span>{t0[c]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend>{t0.detail}</legend>
              {mutu.map((id) => (
                <label key={id} className="pilihan-baris">
                  <input
                    type="radio"
                    name="mutu"
                    checked={kini === id}
                    onChange={() => {
                      setMutu(id);
                    }}
                  />
                  <span>
                    <strong>{t0.mutu[id][0]}</strong>
                    <span>
                      {id === "otomatis" && kini === "otomatis"
                        ? t0.sekarang(t0.mutu[id][1], t0.mutu[mutuNyata][0].toLowerCase())
                        : t0.mutu[id][1]}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
