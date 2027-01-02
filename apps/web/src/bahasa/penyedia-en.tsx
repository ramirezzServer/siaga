"use client";

import type { ReactNode } from "react";

import { en } from "./en";
import { PenyediaKamus } from "./konteks";

/** Kamus dipasang dari sisi klien supaya tiap bahasa hanya mengunduh teksnya sendiri. */
export function KamusEn({ children }: { children: ReactNode }) {
  return <PenyediaKamus value={en}>{children}</PenyediaKamus>;
}
