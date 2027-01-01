import type { ReactNode } from "react";

import { namaBahaya, TandaTingkat, type JenisBahaya } from "./tanda.js";
import { tingkat as tokenTingkat, type Tingkat } from "./token.js";

export interface TeksResmi {
  readonly sumber: string;
  readonly isi: string;
  /** Diisi bila teksnya bukan kutipan asli, mis. pada data contoh. */
  readonly catatan?: string;
}

/**
 * Kartu peringatan: apa yang terjadi, di mana, sampai kapan, dan satu langkah yang bisa
 * dilakukan sekarang. HTML biasa tanpa animasi dan tanpa JavaScript, supaya terbaca
 * sebelum apa pun selain HTML dan CSS dimuat. Kata-kata SIAGA dan teks resmi dipisah.
 */
export function KartuPeringatan({
  tingkat,
  jenis,
  judul,
  tempat,
  waktu,
  langkah,
  resmi,
  latihan = false,
  tindakan,
}: {
  tingkat: Tingkat;
  jenis: JenisBahaya;
  judul: string;
  tempat: string;
  waktu: string;
  langkah: string;
  resmi?: TeksResmi;
  latihan?: boolean;
  tindakan?: ReactNode;
}) {
  return (
    <article className="peringatan" data-tingkat={tingkat}>
      <header className="peringatan-kepala">
        <TandaTingkat tingkat={tingkat} jenis={jenis} ukuran={44} />
        <p>
          <strong>{tokenTingkat[tingkat].nama}</strong>
          <span>{namaBahaya[jenis]}</span>
        </p>
        {latihan && <p className="peringatan-latihan">LATIHAN</p>}
      </header>
      <div className="peringatan-isi">
        <h3>{judul}</h3>
        <p>{tempat}</p>
        <p className="peringatan-waktu">{waktu}</p>
        <p className="peringatan-langkah">{langkah}</p>
        {tindakan}
      </div>
      {resmi && (
        <blockquote className="peringatan-resmi">
          <p>{resmi.isi}</p>
          <footer>
            Sumber: {resmi.sumber}
            {resmi.catatan && <span> ({resmi.catatan})</span>}
          </footer>
        </blockquote>
      )}
    </article>
  );
}
