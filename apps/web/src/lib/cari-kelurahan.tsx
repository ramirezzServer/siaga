"use client";

import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { usePanggung } from "@/panggung/panggung";
import type { Kelurahan } from "@/relief/data";

import { cariKelurahan } from "./cari";

/** Kotak pencarian kelurahan (pola combobox ARIA). */
export function CariKelurahan({
  onPilih,
  contoh = "Cari kelurahan atau desa",
}: {
  onPilih: (k: Kelurahan) => void;
  contoh?: string;
}) {
  const { wilayah } = usePanggung();
  const id = useId();
  const [kueri, setKueri] = useState("");
  const [buka, setBuka] = useState(false);
  const [tunjuk, setTunjuk] = useState(0);
  const masukan = useRef<HTMLInputElement>(null);
  const hasil = useMemo(
    () => (wilayah ? cariKelurahan(wilayah.kelurahan, kueri) : []),
    [wilayah, kueri],
  );
  const tampil = buka && kueri.trim() !== "";

  const pilih = (k: Kelurahan) => {
    setKueri("");
    setBuka(false);
    masukan.current?.blur();
    onPilih(k);
  };
  const tombol = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      setBuka(false);
      return;
    }
    if (hasil.length === 0) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setTunjuk((t) => (t + (e.key === "ArrowDown" ? 1 : hasil.length - 1)) % hasil.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const k = hasil[tunjuk];
      if (k) pilih(k);
    }
  };

  return (
    <div className="cari">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path
          d="M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13zM15.3 15.3L20.5 20.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
      <input
        ref={masukan}
        type="text"
        role="combobox"
        aria-label="Cari kelurahan, desa, atau kecamatan"
        aria-expanded={tampil}
        aria-controls={`${id}-daftar`}
        aria-autocomplete="list"
        aria-activedescendant={tampil && hasil.length > 0 ? `${id}-${tunjuk}` : undefined}
        placeholder={contoh}
        value={kueri}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => {
          setKueri(e.target.value);
          setTunjuk(0);
          setBuka(true);
        }}
        onFocus={() => {
          setBuka(true);
        }}
        onBlur={() => {
          setBuka(false);
        }}
        onKeyDown={tombol}
      />
      <AnimatePresence>
        {tampil && (
          <m.ul
            id={`${id}-daftar`}
            role="listbox"
            aria-label="Hasil pencarian"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
          >
            {hasil.map((k, i) => (
              <li
                key={`${k.kodeKecamatan}-${k.nama}-${k.x}`}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === tunjuk}
                onPointerEnter={() => {
                  setTunjuk(i);
                }}
                onPointerDown={(e) => {
                  // Sebelum blur, supaya daftar belum tertutup.
                  e.preventDefault();
                  pilih(k);
                }}
              >
                <strong>{k.nama}</strong>
                <span>
                  Kec. {k.kecamatan}, {k.kabupaten}
                </span>
              </li>
            ))}
            {hasil.length === 0 && (
              <li className="cari-kosong">
                {wilayah
                  ? "Tidak ada di Jawa Barat. Coba nama kecamatannya."
                  : "Daftar kelurahan sedang dimuat."}
              </li>
            )}
          </m.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
