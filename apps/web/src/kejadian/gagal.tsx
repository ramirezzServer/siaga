"use client";

import { Kepala } from "@/lib/kepala";
import { Tautan } from "@/lib/tautan";

/** core-api tidak terjangkau: kejadiannya mungkin ada, jadi bukan halaman 404. */
export function KejadianGagal() {
  return (
    <div className="detail">
      <main className="detail-lembar">
        <Kepala nada="kertas" />
        <h1>Rinciannya belum bisa dimuat</h1>
        <p>
          Server SIAGA sedang tidak terjangkau. Untuk informasi resmi, buka{" "}
          <a href="https://www.bmkg.go.id">BMKG</a>. Darurat: <a href="tel:112">112</a>.
        </p>
        <p className="ringkas-tombol">
          <button
            type="button"
            className="tombol"
            onClick={() => {
              window.location.reload();
            }}
          >
            Coba lagi
          </button>
          <Tautan href="/peta" className="tombol tombol-garis">
            Buka peta
          </Tautan>
        </p>
      </main>
    </div>
  );
}
