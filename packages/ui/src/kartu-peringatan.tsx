import type { ReactNode } from "react";

import { namaBahaya, TandaTingkat, type JenisBahaya } from "./tanda.js";
import { tingkat as tokenTingkat, type Tingkat } from "./token.js";

export interface TeksResmi {
  readonly sumber: string;
  readonly isi: string;
  /** Diisi bila teksnya bukan kutipan asli, mis. pada data contoh. */
  readonly catatan?: string;
  /** Label lipatan; diisi bila teksnya panjang. Isinya tetap ada di HTML. */
  readonly lipat?: string;
}

/** Kata yang ditulis kartu sendiri; bawaannya bahasa Indonesia. */
export interface KataKartu {
  readonly tingkat: string;
  readonly jenis: string;
  readonly sumber: string;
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
  kata,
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
  kata?: KataKartu;
  tindakan?: ReactNode;
}) {
  return (
    <article className="peringatan" data-tingkat={tingkat}>
      <header className="peringatan-kepala">
        <TandaTingkat tingkat={tingkat} jenis={jenis} ukuran={44} />
        <p>
          <strong>{kata?.tingkat ?? tokenTingkat[tingkat].nama}</strong>
          <span>{kata?.jenis ?? namaBahaya[jenis]}</span>
        </p>
        {latihan && <p className="peringatan-latihan">LATIHAN</p>}
      </header>
      <div className="peringatan-isi">
        <h3>{judul}</h3>
        <p>{tempat}</p>
        {waktu && <p className="peringatan-waktu">{waktu}</p>}
        <p className="peringatan-langkah">{langkah}</p>
        {tindakan}
      </div>
      {resmi && (
        <blockquote className="peringatan-resmi">
          {resmi.lipat ? (
            <details>
              <summary>{resmi.lipat}</summary>
              <TeksBaris isi={resmi.isi} />
            </details>
          ) : (
            <TeksBaris isi={resmi.isi} />
          )}
          <footer>
            {kata?.sumber ?? "Sumber: "}
            {resmi.sumber}
            {resmi.catatan && <span> ({resmi.catatan})</span>}
          </footer>
        </blockquote>
      )}
    </article>
  );
}

/** Teks resmi memakai baris baru sebagai pemisah paragraf. */
function TeksBaris({ isi }: { isi: string }) {
  return (
    <>
      {isi
        .split("\n")
        .filter((p) => p.trim() !== "")
        .map((p) => (
          <p key={p}>{p}</p>
        ))}
    </>
  );
}
