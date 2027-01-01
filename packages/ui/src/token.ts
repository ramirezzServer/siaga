/**
 * Token desain SIAGA. Satu-satunya tempat nilai warna, ukuran huruf, dan gerak ditulis;
 * `token.css` dihasilkan dari berkas ini saat build.
 *
 * Gagasannya: peta relief yang disusun seperti potongan kertas berlapis, dengan gradasi
 * bertingkat batik megamendung Cirebon. Laut biru biron, daratan rendah putih, makin
 * tinggi makin biru. Kuning, jingga, dan merah tidak dipakai untuk apa pun selain
 * tingkat bahaya, jadi warna hangat di layar selalu berarti ada kejadian.
 */

export type Tema = "siang" | "malam";

export const warna = {
  siang: {
    /** Laut dalam; bidang warna utama. */
    biron: "#17439b",
    /** Permukaan panel. */
    kertas: "#ffffff",
    /** Permukaan kedua: baris terpilih, kolom isian. */
    kertas2: "#e9effa",
    tinta: "#0b1a3a",
    /** Teks pendukung di atas kertas. */
    tinta2: "#475677",
    garis: "#c9d4ea",
    /** Tautan dan tombol utama. */
    aksi: "#17439b",
    diAtasAksi: "#ffffff",
    /** Teks di atas laut. */
    diAtasBiron: "#ffffff",
    diAtasBiron2: "#d3e0fa",
  },
  malam: {
    biron: "#081b45",
    kertas: "#0e2350",
    kertas2: "#18326a",
    tinta: "#f1f5ff",
    tinta2: "#b3c3e6",
    garis: "#2c4784",
    aksi: "#a9c5ff",
    diAtasAksi: "#081b45",
    diAtasBiron: "#ffffff",
    diAtasBiron2: "#b9cbf2",
  },
} as const satisfies Record<Tema, Record<string, string>>;

/** Lapisan kertas peta, dari bawah ke atas. Dibaca shader relief dan legenda. */
export const lapisan = {
  siang: {
    laut: ["#17439b", "#2053b4", "#2f68cb", "#4c84de", "#76a5ec"],
    darat: ["#ffffff", "#f0f5fe", "#dde8fb", "#c5d7f6", "#a8c2ef", "#87a8e4", "#6489d3", "#456bbb"],
    luar: "#9dbbef",
    sungai: "#1f56c4",
    batas: "#3c5c9e",
  },
  malam: {
    laut: ["#081b45", "#0b2354", "#0f2c66", "#14377a", "#1a428d"],
    darat: ["#274c93", "#2f58a5", "#3a66b8", "#4674c6", "#5b89d8", "#749fe6", "#92b7f1", "#b6d1fa"],
    luar: "#1d4590",
    sungai: "#9fd0ff",
    batas: "#9db9ee",
  },
} as const satisfies Record<Tema, unknown>;

/** Batas bawah tiap lapisan daratan, meter di atas permukaan laut. */
export const ketinggian = [0, 60, 200, 450, 750, 1100, 1600, 2200] as const;

export type Tingkat = 1 | 2 | 3 | 4;

export interface TokenTingkat {
  readonly nama: string;
  readonly warna: string;
  /** Teks dan ikon di atas `warna`. */
  readonly tinta: string;
  readonly arti: string;
}

/**
 * Tingkat dibedakan oleh bentuk, nama, dan warna sekaligus (WCAG 1.4.1). Info sengaja
 * tidak berwarna hangat: cukup tampil di peta, tidak meminta tindakan.
 */
export const tingkat = {
  1: { nama: "Info", warna: "#0b1a3a", tinta: "#ffffff", arti: "Tercatat, belum perlu tindakan." },
  2: { nama: "Waspada", warna: "#ffc61a", tinta: "#0b1a3a", arti: "Perhatikan perkembangannya." },
  3: { nama: "Siaga", warna: "#ff7f11", tinta: "#0b1a3a", arti: "Bersiap untuk bertindak." },
  4: { nama: "Bahaya", warna: "#c8102e", tinta: "#ffffff", arti: "Bertindak sekarang." },
} as const satisfies Record<Tingkat, TokenTingkat>;

/**
 * Satu keluarga huruf, Archivo variabel, dengan lebar sebagai pembeda peran seperti di
 * peta cetak: melebar untuk judul, menyempit untuk label, miring untuk nama perairan.
 */
export const huruf = {
  keluarga: '"Archivo Variable", "Archivo", "Helvetica Neue", Arial, sans-serif',
  lebar: { judul: 118, isi: 100, label: 82 },
  /** rem; rasio 1,25 untuk isi, lalu melompat untuk judul halaman. */
  ukuran: {
    kecil: "0.8125rem",
    isi: "1rem",
    besar: "1.25rem",
    judul3: "1.5625rem",
    judul2: "clamp(1.9rem, 1.3rem + 2.2vw, 3.05rem)",
    judul1: "clamp(2.35rem, 1.35rem + 4vw, 4.75rem)",
  },
} as const;

/** Durasi dalam detik. Kurva `lapis` melambat panjang, seperti kertas yang mendarat. */
export const gerak = {
  cepat: 0.16,
  sedang: 0.32,
  lambat: 0.7,
  terbang: 1.9,
  lapis: [0.22, 1, 0.36, 1],
  pegas: { type: "spring", stiffness: 420, damping: 38, mass: 0.9 },
} as const;

export const sudut = { kecil: "4px", panel: "10px" } as const;

/** Rasio kontras WCAG 2.2 antara dua warna heksadesimal. */
export function kontras(a: string, b: string): number {
  const [x, y] = [luminans(a), luminans(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function luminans(heks: string): number {
  const n = Number.parseInt(heks.slice(1), 16);
  const kanal = (geser: number) => {
    const c = ((n >> geser) & 255) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * kanal(16) + 0.7152 * kanal(8) + 0.0722 * kanal(0);
}
