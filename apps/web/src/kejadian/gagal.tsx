"use client";

import { useKamus } from "@/bahasa/konteks";
import { Kepala } from "@/lib/kepala";
import { Tautan } from "@/lib/tautan";

/** core-api tidak terjangkau: kejadiannya mungkin ada, jadi bukan halaman 404. */
export function KejadianGagal() {
  const b = useKamus();
  return (
    <div className="detail">
      <main className="detail-lembar">
        <Kepala nada="kertas" />
        <h1>{b.gagal.judul}</h1>
        <p>
          {b.gagal.isi[0]}
          <a href="https://www.bmkg.go.id">BMKG</a>
          {b.gagal.isi[1]}
          <a href="tel:112">112</a>.
        </p>
        <p className="ringkas-tombol">
          <button
            type="button"
            className="tombol"
            onClick={() => {
              window.location.reload();
            }}
          >
            {b.gagal.ulang}
          </button>
          <Tautan href="/peta" className="tombol tombol-garis">
            {b.gagal.buka}
          </Tautan>
        </p>
      </main>
    </div>
  );
}
