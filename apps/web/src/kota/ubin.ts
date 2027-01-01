import { classifyRings, VectorTile } from "@mapbox/vector-tile";
import earcut from "earcut";
import { PbfReader } from "pbf";

/**
 * Membangun rumah, gedung, dan pohon satu ubin z14 dari data peta. Fungsi murni tanpa DOM:
 * dijalankan pekerja (`pekerja.ts`) supaya peta tidak tersendat.
 *
 * Koordinat hasil dalam meter dari sudut barat laut ubin: x ke timur, y ke selatan.
 */
export const ZOOM_UBIN = 14;
const KELILING = 40_075_016.686;
/** Byte per titik sudut: x, y, dasar, tinggi (f32), u, v (i16, dm), normal + jenis (i8), warna (u8). */
export const LANGKAH = 28;

export interface MasukanUbin {
  readonly x: number;
  readonly y: number;
  readonly vektor: ArrayBuffer;
  /** Ketinggian tanah dalam meter di titik ubin (0..1, 0..1), sudah dikali kelebihan medan. */
  readonly tanah: (u: number, v: number) => number;
  /** Warna citra satelit di titik ubin; tanpa citra tidak ada pohon. */
  readonly citra?: ((u: number, v: number) => readonly [number, number, number]) | undefined;
}

export interface HasilUbin {
  readonly titik: ArrayBuffer;
  readonly indeks: Uint32Array;
  /** x, y, dasar, tinggi, lebar, rona per pohon. */
  readonly pohon: Float32Array;
  readonly jumlahBangunan: number;
  /**
   * Enam angka per petak (baris demi baris, PETAK x PETAK): awal dan jumlah indeks, awal dan
   * jumlah pohon, tanah terendah, puncak tertinggi. Petak di luar layar tidak digambar.
   */
  readonly petak: Float64Array;
}

/** Ubin dibagi 6 x 6 petak, masing-masing ±400 m. */
export const PETAK = 6;

/** Satu ubin selebar ini di lapangan, meter. */
export function lebarUbin(y: number): number {
  const n = Math.PI * (1 - (2 * (y + 0.5)) / 2 ** ZOOM_UBIN);
  return (KELILING * Math.cos(Math.atan(Math.sinh(n)))) / 2 ** ZOOM_UBIN;
}

/** Acak yang tetap untuk tempat yang sama, supaya rumah tidak berganti rupa saat dimuat ulang. */
const acak = (a: number, b: number): number => {
  const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

type Rona = readonly [number, number, number];
/**
 * Genteng, seng, dan beton yang diredam. Jenuhnya jauh di bawah kuning-jingga-merah tingkat
 * bahaya, jadi atap tidak terbaca sebagai peringatan.
 */
export const genteng: readonly Rona[] = [
  [158, 122, 108],
  [146, 112, 100],
  [170, 138, 122],
  [134, 108, 99],
  [176, 152, 138],
  [141, 133, 130],
  [122, 124, 129],
];
const beton: readonly Rona[] = [
  [186, 187, 188],
  [170, 173, 178],
  [200, 198, 193],
  [156, 161, 169],
  [178, 184, 190],
];
const dinding: readonly Rona[] = [
  [226, 222, 214],
  [214, 211, 206],
  [232, 230, 226],
  [205, 207, 208],
  [219, 213, 202],
];

class Jaring {
  private buf = new ArrayBuffer(1 << 20);
  private f = new Float32Array(this.buf);
  private s = new Int16Array(this.buf);
  private b = new Int8Array(this.buf);
  private c = new Uint8Array(this.buf);
  n = 0;
  readonly indeks: number[] = [];

  titik(
    x: number,
    y: number,
    dasar: number,
    t: number,
    u: number,
    v: number,
    nx: number,
    ny: number,
    nz: number,
    jenis: number,
    w: Rona,
    r: number,
  ): number {
    if ((this.n + 1) * LANGKAH > this.buf.byteLength) {
      const baru = new ArrayBuffer(this.buf.byteLength * 2);
      new Uint8Array(baru).set(this.c);
      this.buf = baru;
      this.f = new Float32Array(baru);
      this.s = new Int16Array(baru);
      this.b = new Int8Array(baru);
      this.c = new Uint8Array(baru);
    }
    const o = this.n * LANGKAH;
    this.f.set([x, y, dasar, t], o / 4);
    this.s.set([Math.min(32767, u * 10), Math.min(32767, v * 10)], o / 2 + 8);
    this.b.set([nx * 127, ny * 127, nz * 127, jenis], o + 20);
    this.c.set([w[0], w[1], w[2], r * 255], o + 24);
    return this.n++;
  }

  hasil(): ArrayBuffer {
    return this.buf.slice(0, this.n * LANGKAH);
  }
}

type Titik2 = readonly [number, number];

/** Luas bertanda; positif bila berlawanan jarum jam di layar (y ke selatan). */
function luas(r: readonly Titik2[]): number {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    a += (r[j]![0] - r[i]![0]) * (r[j]![1] + r[i]![1]);
  return a / 2;
}

/** Membuang titik ganda dan titik di tengah sisi lurus, yang mengacaukan bentuk atap. */
export function rapikan(r: readonly Titik2[]): Titik2[] {
  const unik = r.filter((p, i) => {
    const q = r[(i + r.length - 1) % r.length]!;
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.25;
  });
  return unik.filter((p, i) => {
    const a = unik[(i + unik.length - 1) % unik.length]!;
    const b = unik[(i + 1) % unik.length]!;
    const silang = (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]);
    const skala = Math.hypot(p[0] - a[0], p[1] - a[1]) * Math.hypot(b[0] - p[0], b[1] - p[1]);
    return Math.abs(silang) > skala * 0.06;
  });
}

/** Cincin yang digeser ke dalam sejauh d; undefined bila bentuknya jadi rusak. */
export function susutkan(r: readonly Titik2[], d: number): Titik2[] | undefined {
  const arah = Math.sign(luas(r));
  const hasil = r.map((p, i): Titik2 => {
    const a = r[(i + r.length - 1) % r.length]!;
    const b = r[(i + 1) % r.length]!;
    const la = Math.hypot(p[0] - a[0], p[1] - a[1]);
    const lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const n1: Titik2 = [((p[1] - a[1]) / la) * arah, (-(p[0] - a[0]) / la) * arah];
    const n2: Titik2 = [((b[1] - p[1]) / lb) * arah, (-(b[0] - p[0]) / lb) * arah];
    const k = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    const m = Math.min(3, 1 / Math.max(0.2, k));
    return [p[0] - (n1[0] + n2[0]) * d * m, p[1] - (n1[1] + n2[1]) * d * m];
  });
  const [l0, l1] = [Math.abs(luas(r)), Math.abs(luas(hasil))];
  return Math.sign(luas(hasil)) === arah && l1 < l0 && l1 > l0 * 0.08 ? hasil : undefined;
}

function satuBangunan(
  j: Jaring,
  cincin: readonly Titik2[][],
  dasar: number,
  bawah: number,
  atas: number,
  r: number,
  luasnya: number,
): void {
  const luar = cincin[0]!;
  const arah = Math.sign(luas(luar));
  const rumah = atas <= 9 && luasnya < 420 && cincin.length === 1;
  const pilih = (d: readonly Rona[], a: number) => d[Math.floor(a * d.length) % d.length]!;
  const wDinding = pilih(dinding, acak(r, 3.1));
  const wAtap = rumah && r < 0.86 ? pilih(genteng, acak(r, 7.7)) : pilih(beton, acak(r, 5.3));

  // Dinding; kaki bangunan ditanam 4 m supaya tidak menggantung di lereng.
  for (const c of cincin) {
    const a = Math.sign(luas(c)) * (c === luar ? 1 : -1) * (c === luar ? arah : -arah) * arah;
    let u = 0;
    for (let i = 0; i < c.length; i++) {
      const p = c[i]!;
      const q = c[(i + 1) % c.length]!;
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l < 0.05) continue;
      const nx = ((q[1] - p[1]) / l) * a;
      const ny = (-(q[0] - p[0]) / l) * a;
      const kaki = bawah > 0 ? bawah : -4;
      const s = [
        j.titik(p[0], p[1], dasar, kaki, u, kaki, nx, ny, 0, 0, wDinding, r),
        j.titik(q[0], q[1], dasar, kaki, u + l, kaki, nx, ny, 0, 0, wDinding, r),
        j.titik(q[0], q[1], dasar, atas, u + l, atas, nx, ny, 0, 0, wDinding, r),
        j.titik(p[0], p[1], dasar, atas, u, atas, nx, ny, 0, 0, wDinding, r),
      ] as const;
      j.indeks.push(s[0], s[1], s[2], s[0], s[2], s[3]);
      u += l;
    }
  }

  const bidang = (titik: readonly (readonly [number, number, number])[]) => {
    const [a, b, c] = titik as [
      readonly [number, number, number],
      readonly [number, number, number],
      readonly [number, number, number],
    ];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
    let n: [number, number, number] = [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    ];
    const p = Math.hypot(...n) || 1;
    const t = n[2] < 0 ? -p : p;
    n = [n[0] / t, n[1] / t, n[2] / t];
    const awal = titik.map((q) =>
      j.titik(q[0], q[1], dasar, q[2], q[0], q[1], n[0], n[1], n[2], 1, wAtap, r),
    );
    for (let i = 1; i + 1 < awal.length; i++) j.indeks.push(awal[0]!, awal[i]!, awal[i + 1]!);
  };
  const datar = (c: readonly Titik2[][], t: number, jenis: number) => {
    const rata = c.flat(2);
    const lubang: number[] = [];
    let n = 0;
    for (const x of c.slice(0, -1)) lubang.push((n += x.length));
    const awal = j.n;
    for (let i = 0; i < rata.length; i += 2)
      j.titik(rata[i]!, rata[i + 1]!, dasar, t, rata[i]!, rata[i + 1]!, 0, 0, 1, jenis, wAtap, r);
    for (const i of earcut(rata, lubang)) j.indeks.push(awal + i);
  };

  if (rumah && luar.length === 4) {
    const teritis = susutkan(luar, -0.45) ?? luar;
    const sisi = (i: number) =>
      Math.hypot(luar[(i + 1) % 4]![0] - luar[i]![0], luar[(i + 1) % 4]![1] - luar[i]![1]);
    const geser = sisi(0) + sisi(2) >= sisi(1) + sisi(3) ? 0 : 1;
    const p = [0, 1, 2, 3].map((i) => teritis[(i + geser) % 4]!) as [
      Titik2,
      Titik2,
      Titik2,
      Titik2,
    ];
    const pendek = (sisi((1 + geser) % 4) + sisi((3 + geser) % 4)) / 2;
    const panjang = (sisi(geser) + sisi((2 + geser) % 4)) / 2;
    const puncak = atas + Math.min(3.2, pendek * 0.27);
    const eave = atas - 0.1;
    const tengah = (a: Titik2, b: Titik2): Titik2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const [m0, m1] = [tengah(p[0], p[3]), tengah(p[1], p[2])];
    // Limasan bila r besar, pelana bila kecil.
    const masuk = r > 0.45 ? Math.min(0.46, (pendek * 0.5) / panjang) : 0;
    const r0: Titik2 = [m0[0] + (m1[0] - m0[0]) * masuk, m0[1] + (m1[1] - m0[1]) * masuk];
    const r1: Titik2 = [m1[0] + (m0[0] - m1[0]) * masuk, m1[1] + (m0[1] - m1[1]) * masuk];
    bidang([
      [...p[0], eave],
      [...p[1], eave],
      [...r1, puncak],
      [...r0, puncak],
    ]);
    bidang([
      [...p[2], eave],
      [...p[3], eave],
      [...r0, puncak],
      [...r1, puncak],
    ]);
    bidang([
      [...p[1], eave],
      [...p[2], eave],
      [...r1, puncak],
    ]);
    bidang([
      [...p[3], eave],
      [...p[0], eave],
      [...r0, puncak],
    ]);
    return;
  }
  if (rumah) {
    let keliling = 0;
    luar.forEach((p, i) => {
      const q = luar[(i + 1) % luar.length]!;
      keliling += Math.hypot(q[0] - p[0], q[1] - p[1]);
    });
    const d = Math.min(2.6, (luasnya / keliling) * 1.1);
    const dalam = susutkan(luar, d);
    if (dalam) {
      const t = atas + d * 0.55;
      luar.forEach((p, i) => {
        const k = (i + 1) % luar.length;
        bidang([
          [...p, atas],
          [...luar[k]!, atas],
          [...dalam[k]!, t],
          [...dalam[i]!, t],
        ]);
      });
      datar([dalam], t, 1);
      return;
    }
  }
  datar(cincin, atas, 2);
}

/** Tinggi 5 m adalah isian bawaan OpenMapTiles untuk bangunan tanpa data; diganti perkiraan. */
export function tinggiPerkiraan(tinggi: number, luasnya: number, r: number): number {
  if (tinggi !== 5) return tinggi;
  if (luasnya < 24) return 2.6 + r * 0.6;
  const dua = r > (luasnya > 90 ? 0.5 : 0.72);
  return (dua ? 6 : 3.1) + acak(r, 1.7) * 0.9;
}

export function bangunUbin(m: MasukanUbin): HasilUbin {
  const ubin = new VectorTile(new PbfReader(m.vektor));
  const sisi = lebarUbin(m.y);
  const j = new Jaring();
  // Petak ±4,7 m yang sudah terisi bangunan, jalan, atau air; pohon tidak tumbuh di sana.
  const N = 512;
  const isi = new Uint8Array(N * N);
  const tandai = (x: number, y: number, lebar: number) => {
    const k = Math.ceil(lebar / (sisi / N));
    const [cx, cy] = [Math.floor((x / sisi) * N), Math.floor((y / sisi) * N)];
    for (let b = Math.max(0, cy - k); b <= Math.min(N - 1, cy + k); b++)
      for (let a = Math.max(0, cx - k); a <= Math.min(N - 1, cx + k); a++) isi[b * N + a] = 1;
  };
  const nomorPetak = (x: number, y: number) =>
    Math.min(PETAK - 1, Math.floor((y / sisi) * PETAK)) * PETAK +
    Math.min(PETAK - 1, Math.floor((x / sisi) * PETAK));
  const antre: {
    petak: number;
    cincin: Titik2[][];
    cx: number;
    cy: number;
    l: number;
    tinggi: number;
    bawah: number;
  }[] = [];

  const bangunan = ubin.layers["building"];
  if (bangunan) {
    const skala = sisi / bangunan.extent;
    for (let i = 0; i < bangunan.length; i++) {
      const f = bangunan.feature(i);
      if (f.type !== 3 || f.properties["hide_3d"] === true) continue;
      const tinggi = Number(f.properties["render_height"] ?? 5);
      const bawah = Number(f.properties["render_min_height"] ?? 0);
      for (const poligon of classifyRings(f.loadGeometry())) {
        const cincin = poligon
          .map((c) => rapikan(c.map((p): Titik2 => [p.x * skala, p.y * skala])))
          .filter((c) => c.length >= 3);
        const luar = cincin[0];
        if (!luar) continue;
        const cx = luar.reduce((a, p) => a + p[0], 0) / luar.length;
        const cy = luar.reduce((a, p) => a + p[1], 0) / luar.length;
        // Bangunan di tepi ada di dua ubin; yang memuat titik tengahnya yang menggambar.
        if (cx < 0 || cy < 0 || cx >= sisi || cy >= sisi) continue;
        const l = Math.abs(luas(luar));
        if (l < 4) continue;
        antre.push({ petak: nomorPetak(cx, cy), cincin, cx, cy, l, tinggi, bawah });
        luar.forEach((p, k) => {
          const q = luar[(k + 1) % luar.length]!;
          const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 5);
          for (let s = 0; s <= n; s++)
            tandai(p[0] + ((q[0] - p[0]) * s) / n, p[1] + ((q[1] - p[1]) * s) / n, 3);
        });
        tandai(cx, cy, Math.min(20, Math.sqrt(l) / 2));
      }
    }
  }

  const petak = new Float64Array(PETAK * PETAK * 6);
  for (let i = 0; i < PETAK * PETAK; i++) petak.set([0, 0, 0, 0, Infinity, -Infinity], i * 6);
  antre.sort((a, b) => a.petak - b.petak);
  for (const { petak: n, cincin, cx, cy, l, tinggi, bawah } of antre) {
    const r = acak(Math.round(cx) + m.x, Math.round(cy) + m.y);
    const dasar = m.tanah(cx / sisi, cy / sisi);
    const atas = Math.max(bawah + 1, tinggiPerkiraan(tinggi, l, r));
    const awal = j.indeks.length;
    satuBangunan(j, cincin, dasar, bawah, atas, r, l);
    const o = n * 6;
    if (petak[o + 1] === 0) petak[o] = awal;
    petak[o + 1]! += j.indeks.length - awal;
    petak[o + 4] = Math.min(petak[o + 4]!, dasar - 4);
    petak[o + 5] = Math.max(petak[o + 5]!, dasar + atas + 4);
  }

  const tegak: { petak: number; urut: number; isi: number[] }[] = [];
  const { citra } = m;
  if (citra) {
    for (const nama of ["transportation", "waterway", "water"] as const) {
      const lapis = ubin.layers[nama];
      if (!lapis) continue;
      const skala = sisi / lapis.extent;
      for (let i = 0; i < lapis.length; i++) {
        const f = lapis.feature(i);
        const kelas = String(f.properties["class"]);
        const lebar = /motorway|trunk/.test(kelas) ? 14 : /primary|secondary/.test(kelas) ? 9 : 4;
        for (const g of f.loadGeometry()) {
          for (let k = 1; k < g.length; k++) {
            const [p, q] = [g[k - 1]!, g[k]!];
            const n = Math.ceil((Math.hypot(q.x - p.x, q.y - p.y) * skala) / 5);
            for (let s = 0; s <= n; s++)
              tandai(
                (p.x + ((q.x - p.x) * s) / n) * skala,
                (p.y + ((q.y - p.y) * s) / n) * skala,
                lebar,
              );
          }
        }
      }
    }
    // Sawah dan kolam hijau juga di citra, tetapi tidak berpohon.
    for (const [nama, kelas] of [
      ["landcover", /farmland|wetland/],
      ["water", /./],
    ] as const) {
      const lapis = ubin.layers[nama];
      if (!lapis) continue;
      for (let i = 0; i < lapis.length; i++) {
        const f = lapis.feature(i);
        if (f.type === 3 && kelas.test(String(f.properties["class"])))
          arsir(isi, N, f.loadGeometry(), N / lapis.extent);
      }
    }
    const langkah = 11;
    for (let y = langkah / 2; y < sisi; y += langkah) {
      for (let x = langkah / 2; x < sisi; x += langkah) {
        const [a, b] = [acak(x + m.x, y), acak(y + m.y, x)];
        const px = x + (a - 0.5) * langkah * 1.5;
        const py = y + (b - 0.5) * langkah * 1.5;
        if (px < 0 || py < 0 || px >= sisi || py >= sisi) continue;
        if (isi[Math.floor((py / sisi) * N) * N + Math.floor((px / sisi) * N)]) continue;
        const peluang = peluangPohon(citra(px / sisi, py / sisi));
        if (acak(px, py) > peluang) continue;
        const t = 5 + a * 6;
        const dasar = m.tanah(px / sisi, py / sisi);
        const n = nomorPetak(px, py);
        // Urutannya acak di dalam petak, jadi menggambar sebagian tetap tersebar rata.
        tegak.push({
          petak: n,
          urut: acak(py, px),
          isi: [px, py, dasar, t, t * (0.55 + b * 0.25), acak(a, b)],
        });
        petak[n * 6 + 4] = Math.min(petak[n * 6 + 4]!, dasar);
        petak[n * 6 + 5] = Math.max(petak[n * 6 + 5]!, dasar + t);
      }
    }
  }
  tegak.sort((a, b) => a.petak - b.petak || a.urut - b.urut);
  tegak.forEach((t, i) => {
    const o = t.petak * 6;
    if (petak[o + 3] === 0) petak[o + 2] = i;
    petak[o + 3]! += 1;
  });
  return {
    titik: j.hasil(),
    indeks: Uint32Array.from(j.indeks),
    pohon: Float32Array.from(tegak.flatMap((t) => t.isi)),
    jumlahBangunan: antre.length,
    petak,
  };
}

/**
 * Peluang ada pohon dari warna citra Sentinel-2. Tajuk pohon hijau dan gelap; sawah dan
 * rumput juga hijau tetapi terang.
 */
export function peluangPohon([r, g, b]: readonly [number, number, number]): number {
  const terang = 0.299 * r + 0.587 * g + 0.114 * b;
  const hijau = (g - Math.max(r, b)) / Math.max(20, terang);
  if (hijau < 0.02 || terang > 118) return 0;
  return Math.min(0.9, (hijau - 0.02) * 9) * Math.min(1, (118 - terang) / 40);
}

/** Mengisi bagian dalam poligon di kisi N x N (aturan ganjil-genap, per baris). */
export function arsir(
  isi: Uint8Array,
  N: number,
  cincin: readonly (readonly { x: number; y: number }[])[],
  skala: number,
): void {
  for (let b = 0; b < N; b++) {
    const y = (b + 0.5) / skala;
    const potong: number[] = [];
    for (const c of cincin) {
      for (let i = 0, k = c.length - 1; i < c.length; k = i++) {
        const [p, q] = [c[k]!, c[i]!];
        if (p.y > y !== q.y > y)
          potong.push((p.x + ((y - p.y) * (q.x - p.x)) / (q.y - p.y)) * skala);
      }
    }
    potong.sort((a, d) => a - d);
    for (let i = 0; i + 1 < potong.length; i += 2)
      isi.fill(
        1,
        b * N + Math.max(0, Math.round(potong[i]!)),
        b * N + Math.max(0, Math.min(N, Math.round(potong[i + 1]!))),
      );
  }
}
