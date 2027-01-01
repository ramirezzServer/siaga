import { bangunUbin, type HasilUbin } from "./ubin";

/** Pekerja web: mengambil data satu ubin lalu membangun bentuknya di luar utas utama. */
export interface PesanMinta {
  readonly kunci: string;
  readonly x: number;
  readonly y: number;
  readonly vektor: string;
  /** Alamat ubin ketinggian terrarium z12 yang memuat ubin ini. */
  readonly tanah: string;
  readonly lebih: number;
  readonly citra: string | undefined;
}
export type PesanJawab =
  ({ readonly kunci: string } & HasilUbin) | { readonly kunci: string; readonly galat: string };

async function piksel(alamat: string): Promise<ImageData> {
  const r = await fetch(alamat);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const gambar = await createImageBitmap(await r.blob(), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
  const kanvas = new OffscreenCanvas(gambar.width, gambar.height);
  const ctx = kanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("kanvas 2D tidak tersedia");
  ctx.drawImage(gambar, 0, 0);
  return ctx.getImageData(0, 0, gambar.width, gambar.height);
}

async function kerjakan(m: PesanMinta): Promise<HasilUbin> {
  const [vektor, dem, foto] = await Promise.all([
    fetch(m.vektor).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.arrayBuffer();
    }),
    piksel(m.tanah),
    // Tanpa citra rumahnya tetap ada, hanya pohonnya yang tidak.
    m.citra ? piksel(m.citra).catch(() => undefined) : undefined,
  ]);
  const t = (i: number, j: number) => {
    const n = (Math.min(255, Math.max(0, j)) * 256 + Math.min(255, Math.max(0, i))) * 4;
    const d = dem.data;
    return (d[n] ?? 0) * 256 + (d[n + 1] ?? 0) + (d[n + 2] ?? 0) / 256 - 32768;
  };
  const tanah = (u: number, v: number) => {
    const a = (((m.x & 3) + u) / 4) * 256 - 0.5;
    const b = (((m.y & 3) + v) / 4) * 256 - 0.5;
    const [i, j] = [Math.floor(a), Math.floor(b)];
    const [p, q] = [a - i, b - j];
    return (
      ((t(i, j) * (1 - p) + t(i + 1, j) * p) * (1 - q) +
        (t(i, j + 1) * (1 - p) + t(i + 1, j + 1) * p) * q) *
      m.lebih
    );
  };
  const citra =
    foto &&
    ((u: number, v: number) => {
      const n =
        (Math.min(foto.height - 1, Math.floor(v * foto.height)) * foto.width +
          Math.min(foto.width - 1, Math.floor(u * foto.width))) *
        4;
      return [foto.data[n] ?? 0, foto.data[n + 1] ?? 0, foto.data[n + 2] ?? 0] as const;
    });
  return bangunUbin({ x: m.x, y: m.y, vektor, tanah, citra });
}

const diri = self as unknown as {
  onmessage: (e: MessageEvent<PesanMinta>) => void;
  postMessage: (pesan: PesanJawab, pindah?: Transferable[]) => void;
};
diri.onmessage = ({ data: m }) => {
  kerjakan(m)
    .then((h) => {
      diri.postMessage({ kunci: m.kunci, ...h }, [
        h.titik,
        h.indeks.buffer,
        h.pohon.buffer,
        h.petak.buffer,
      ]);
    })
    .catch((e: unknown) => {
      diri.postMessage({ kunci: m.kunci, galat: String(e) });
    });
};
