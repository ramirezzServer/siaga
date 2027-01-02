"use client";

import type { ReactNode } from "react";

import { id } from "./id";
import { PenyediaKamus } from "./konteks";

/** Kamus dipasang dari sisi klien supaya tiap bahasa hanya mengunduh teksnya sendiri. */
export function KamusId({ children }: { children: ReactNode }) {
  return <PenyediaKamus value={id}>{children}</PenyediaKamus>;
}
