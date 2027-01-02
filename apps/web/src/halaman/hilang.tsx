"use client";

import { useKamus } from "@/bahasa/konteks";
import { Kepala } from "@/lib/kepala";
import { Tautan } from "@/lib/tautan";

export function Hilang() {
  const b = useKamus();
  return (
    <div className="halaman">
      <Kepala nada="laut" />
      <main id="isi" className="halaman-isi">
        <h1>{b.gagal.hilang}</h1>
        <p className="pengantar">{b.gagal.hilangIsi}</p>
        <p>
          <Tautan href="/peta" className="tombol">
            {b.gagal.buka}
          </Tautan>
        </p>
      </main>
    </div>
  );
}
