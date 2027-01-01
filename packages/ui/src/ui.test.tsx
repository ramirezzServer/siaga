import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  buatCss,
  KartuPeringatan,
  ketinggian,
  kontras,
  lapisan,
  TandaTingkat,
  tingkat,
  warna,
  type Tema,
  type Tingkat,
} from "./index.js";

const tema: Tema[] = ["siang", "malam"];
const semuaTingkat: Tingkat[] = [1, 2, 3, 4];

describe("token", () => {
  it.each(tema)("teks tema %s memenuhi kontras WCAG AA (4,5:1)", (t) => {
    const w = warna[t];
    const pasangan = [
      [w.tinta, w.kertas],
      [w.tinta, w.kertas2],
      [w.tinta2, w.kertas],
      [w.tinta2, w.kertas2],
      [w.aksi, w.kertas],
      [w.diAtasAksi, w.aksi],
      [w.diAtasBiron, w.biron],
      [w.diAtasBiron2, w.biron],
    ] as const;
    for (const [depan, latar] of pasangan) {
      expect(kontras(depan, latar), `${depan} di atas ${latar}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("teks di atas warna tingkat memenuhi kontras AA", () => {
    for (const n of semuaTingkat) {
      expect(kontras(tingkat[n].tinta, tingkat[n].warna)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("warna tingkat Waspada ke atas menonjol dari semua lapisan daratan dan laut dalam", () => {
    // Penanda selalu bergaris tepi kertas; yang dijaga di sini adalah hue hangat
    // hanya dimiliki tingkat bahaya.
    const hangat = (heks: string) => {
      const n = Number.parseInt(heks.slice(1), 16);
      return ((n >> 16) & 255) > (n & 255);
    };
    for (const t of tema) {
      const l = lapisan[t];
      for (const w of [...l.laut, ...l.darat, l.luar, l.sungai, l.batas]) {
        expect(hangat(w), w).toBe(false);
      }
    }
    for (const n of [2, 3, 4] as const) expect(hangat(tingkat[n].warna)).toBe(true);
  });

  it("jumlah lapisan daratan sama dengan jumlah batas ketinggian", () => {
    for (const t of tema) expect(lapisan[t].darat).toHaveLength(ketinggian.length);
  });

  it("CSS memuat kedua tema", () => {
    const css = buatCss();
    expect(css).toContain("--di-atas-biron: #ffffff;");
    expect(css).toContain('[data-tema="malam"]');
    expect(css).toContain("--tingkat-4: #c8102e;");
  });
});

describe("komponen", () => {
  it("bentuk tanda berbeda di tiap tingkat", () => {
    const html = semuaTingkat.map((n) => renderToStaticMarkup(<TandaTingkat tingkat={n} />));
    const bentuk = html.map((h) => / d="([^"]+)"/.exec(h)?.[1]);
    expect(new Set(bentuk).size).toBe(4);
  });

  it("kartu menulis tingkat sebagai teks, memisahkan teks resmi, dan menandai latihan", () => {
    const html = renderToStaticMarkup(
      <KartuPeringatan
        tingkat={3}
        jenis="flood"
        judul="Citarum naik"
        tempat="Dayeuhkolot"
        waktu="Sampai besok"
        langkah="Pindahkan barang ke tempat tinggi."
        resmi={{ sumber: "BMKG", isi: "Teks asli" }}
        latihan
      />,
    );
    expect(html).toContain("<strong>Siaga</strong>");
    expect(html).toContain("LATIHAN");
    expect(html).toMatch(/<blockquote[^>]*><p>Teks asli<\/p><footer>Sumber: BMKG/);
  });
});
