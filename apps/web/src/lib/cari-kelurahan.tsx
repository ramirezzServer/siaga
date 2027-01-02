"use client";

import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { useKamus } from "@/bahasa/konteks";
import { usePanggung } from "@/panggung/panggung";
import type { Kelurahan } from "@/relief/data";

import { cariKelurahan } from "./cari";

/** Kotak pencarian kelurahan (pola combobox ARIA). */
export function CariKelurahan({
  onPilih,
  contoh,
}: {
  onPilih: (k: Kelurahan) => void;
  contoh?: string;
}) {
  const { wilayah } = usePanggung();
  const id = useId();
  const { cari: t, kode } = useKamus();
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
        aria-label={t.label}
        aria-expanded={tampil}
        aria-controls={`${id}-daftar`}
        aria-autocomplete="list"
        aria-activedescendant={tampil && hasil.length > 0 ? `${id}-${tunjuk}` : undefined}
        placeholder={contoh ?? t.contoh}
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
      {kueri !== "" && (
        <button
          type="button"
          className="cari-hapus"
          aria-label={t.hapus}
          onPointerDown={(e) => {
            e.preventDefault();
          }}
          onClick={() => {
            setKueri("");
            masukan.current?.focus();
          }}
        >
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
            <path
              d="M5 5l10 10M15 5L5 15"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </button>
      )}
      <AnimatePresence>
        {tampil && (
          <m.ul
            id={`${id}-daftar`}
            role="listbox"
            aria-label={t.hasil}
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
                  // Kotaknya tidak boleh kehilangan fokus, supaya daftar belum tertutup.
                  e.preventDefault();
                }}
                // Bukan saat jari menyentuh: menggulir daftar di HP ikut terhitung memilih.
                onClick={() => {
                  pilih(k);
                }}
              >
                <strong>{k.nama}</strong>
                <span>
                  {kode === "id" && "Kec. "}
                  {k.kecamatan}, {k.kabupaten}
                </span>
              </li>
            ))}
            {hasil.length === 0 && <li className="cari-kosong">{wilayah ? t.kosong : t.memuat}</li>}
          </m.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
