"use client";

import { createContext, useContext } from "react";

import type { Kamus } from "./id";

const Konteks = createContext<Kamus | undefined>(undefined);

export const PenyediaKamus = Konteks.Provider;

/** Teks antarmuka dalam bahasa halaman ini. */
export function useKamus(): Kamus {
  const k = useContext(Konteks);
  if (!k) throw new Error("useKamus dipakai di luar PenyediaKamus");
  return k;
}
