import type {
  CustomLayerInterface,
  CustomRenderMethodInput,
  Map as PetaMapLibre,
} from "maplibre-gl";

import { LEBIH_KOTA } from "@/relief/kamera";

import { EOX, KETINGGIAN } from "./gaya";
import type { PesanJawab, PesanMinta } from "./pekerja";
import { LANGKAH, lebarUbin, PETAK, ZOOM_UBIN } from "./ubin";

/** Zoom saat bangunan rinci mulai dimuat dan mulai tumbuh. */
const ZOOM_MUAT = 14.2;
const ZOOM_TAMPIL = 14.4;
const SIMPAN = 28;

const vertBangunan = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec4 aTitik;   // x, y, dasar, tinggi (m)
layout(location=1) in vec2 aUv;      // dm
layout(location=2) in vec4 aNormal;  // xyz, jenis
layout(location=3) in vec4 aWarna;
uniform mat4 uM;
uniform float uTumbuh;
out vec2 vUv; out vec3 vN; out vec4 vW; out float vT;
flat out float vJenis;
void main() {
  // Bangunan di tengah ubin tidak serentak: yang acaknya kecil lebih dulu.
  float t = clamp(uTumbuh * 1.6 - aWarna.a * 0.6, 0.0, 1.0);
  t = 1.0 - (1.0 - t) * (1.0 - t) * (1.0 - t);
  float h = aTitik.w < 0.0 ? aTitik.w : aTitik.w * t;
  gl_Position = uM * vec4(aTitik.xy, aTitik.z + h, 1.0);
  vUv = aUv / 10.0; vN = aNormal.xyz; vJenis = floor(aNormal.w * 127.0 + 0.5); vW = aWarna; vT = aTitik.w;
}`;

const fragBangunan = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv; in vec3 vN; in vec4 vW; in float vT;
flat in float vJenis;
uniform float uMalam;
uniform float uNada;  // 0 warna nyata, 1 selaras lukisan
uniform vec3 uNadaWarna;
out vec4 warna;
float acak(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5453); }
void main() {
  vec3 n = normalize(vN);
  vec3 matahari = normalize(vec3(-0.62, -0.5, 0.78));  // barat laut, sama dengan bayangan relief
  float sinar = max(dot(n, matahari), 0.0);
  float langit = 0.5 + 0.5 * n.z;
  vec3 c = vW.rgb;
  float lampu = 0.0;
  if (vJenis < 0.5) {
    // Dinding: lantai tiap 3,2 m dan jendela tiap 2,8 m, memudar saat terlalu kecil untuk dilihat.
    vec2 kisi = vec2(vUv.x / 2.8, vUv.y / 3.2);
    vec2 f = fract(kisi); vec2 w = fwidth(kisi);
    float jelas = 1.0 - smoothstep(0.12, 0.42, max(w.x, w.y));
    vec2 tepi = smoothstep(vec2(0.24, 0.3) - w, vec2(0.24, 0.3) + w, f) * (1.0 - smoothstep(vec2(0.76, 0.78) - w, vec2(0.76, 0.78) + w, f));
    float kaca = tepi.x * tepi.y * jelas * step(0.0, vUv.y);
    // Rumah berjendela samar, gedung berkaca; menara sempit tidak jadi papan catur.
    c = mix(c, vec3(0.40, 0.46, 0.53), kaca * mix(0.42, 0.7, smoothstep(6.0, 14.0, vT)));
    lampu = kaca * step(0.58, acak(floor(kisi) + floor(vW.a * 255.0)));
    c *= mix(0.72, 1.0, smoothstep(-0.5, 3.0, vUv.y));  // gelap di kaki bangunan
  } else if (vJenis < 1.5) {
    // Barisan genteng, hanya dari dekat.
    float baris = vT * 3.2;
    float lebar = fwidth(baris);
    c *= 1.0 - 0.1 * smoothstep(0.55, 0.95, fract(baris)) * (1.0 - smoothstep(0.2, 0.5, lebar));
  } else {
    // Atap dak: sambungan pelat tiap 6 m, bernoda tipis.
    vec2 pelat = vUv / 6.0; vec2 w = fwidth(pelat);
    vec2 g = smoothstep(vec2(0.0), w * 1.5 + 0.02, abs(fract(pelat) - 0.5) * -1.0 + 0.5);
    float jauh = smoothstep(0.1, 0.4, max(w.x, w.y));
    c *= mix(mix(0.95, 1.0, min(g.x, g.y)) * (0.97 + 0.05 * acak(floor(pelat))), 1.0, jauh);
  }
  vec3 siang = c * (vec3(1.06, 1.02, 0.95) * sinar * 0.72 + vec3(0.86, 0.91, 1.0) * (0.34 + langit * 0.24));
  vec3 malam = c * vec3(0.42, 0.50, 0.70) * (0.34 + 0.30 * langit + 0.22 * sinar);
  malam = mix(malam, vec3(0.93, 0.90, 0.80), lampu * 0.85);
  float abu = dot(vW.rgb, vec3(0.333));
  vec3 kertas = uNadaWarna * (0.62 + 0.34 * langit * (0.6 + abu * 0.5) + 0.2 * sinar);
  warna = vec4(mix(mix(siang, malam, uMalam), kertas, uNada), 1.0);
}`;

const vertPohon = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 aTajuk;   // arah mendatar satuan, tinggi 0..1
layout(location=1) in vec4 aPohon;   // x, y, dasar, tinggi
layout(location=2) in vec2 aRupa;    // lebar, rona
uniform mat4 uM;
uniform float uTumbuh;
out float vTerang; out float vRona;
void main() {
  float t = clamp(uTumbuh * 1.6 - aRupa.y * 0.6, 0.0, 1.0);
  t = 1.0 - (1.0 - t) * (1.0 - t);
  float putar = aRupa.y * 6.283;
  vec2 d = mat2(cos(putar), sin(putar), -sin(putar), cos(putar)) * aTajuk.xy;
  float gembung = 1.0 + 0.18 * sin(putar * 5.0 + aTajuk.z * 9.0);
  vec3 p = vec3(aPohon.xy + d * aRupa.x * 0.5 * gembung * t, aPohon.z + aTajuk.z * aPohon.w * t);
  gl_Position = uM * vec4(p, 1.0);
  vec3 n = normalize(vec3(d, (aTajuk.z - 0.5) * 1.6));
  vTerang = 0.5 + 0.5 * dot(n, normalize(vec3(-0.62, -0.5, 0.78)));
  vTerang *= mix(0.6, 1.0, aTajuk.z);
  vRona = aRupa.y;
}`;
const fragPohon = /* glsl */ `#version 300 es
precision highp float;
in float vTerang; in float vRona;
uniform float uMalam; uniform float uNada; uniform vec3 uNadaWarna;
out vec4 warna;
void main() {
  vec3 c = mix(vec3(0.20, 0.33, 0.19), vec3(0.34, 0.45, 0.24), vRona);
  vec3 siang = c * (0.45 + vTerang * 0.95);
  vec3 malam = c * vec3(0.30, 0.42, 0.52) * (0.4 + vTerang * 0.5);
  warna = vec4(mix(mix(siang, malam, uMalam), uNadaWarna * (0.55 + 0.35 * vTerang), uNada), 1.0);
}`;

/** Tajuk pohon: tiga cincin enam sisi dan satu pucuk. */
function bentukTajuk(): { titik: Float32Array<ArrayBuffer>; indeks: Uint16Array<ArrayBuffer> } {
  const titik: number[] = [0, 0, 0.16];
  const cincin: readonly (readonly [number, number])[] = [
    [0.72, 0.28],
    [1, 0.52],
    [0.66, 0.82],
  ];
  for (const [r, t] of cincin)
    for (let i = 0; i < 6; i++)
      titik.push(Math.cos((i * Math.PI) / 3) * r, Math.sin((i * Math.PI) / 3) * r, t);
  titik.push(0, 0, 1);
  const indeks: number[] = [];
  for (let i = 0; i < 6; i++) {
    const k = (i + 1) % 6;
    indeks.push(0, 1 + k, 1 + i);
    for (const c of [1, 7]) indeks.push(c + i, c + k, c + 6 + i, c + k, c + 6 + k, c + 6 + i);
    indeks.push(13 + i, 13 + k, 19);
  }
  return { titik: new Float32Array(titik), indeks: new Uint16Array(indeks) };
}

interface UbinGl {
  readonly x: number;
  readonly y: number;
  vao?: WebGLVertexArrayObject;
  vaoPohon?: WebGLVertexArrayObject;
  penyangga: WebGLBuffer[];
  bPohon?: WebGLBuffer;
  petak?: Float64Array;
  nIndeks: number;
  nPohon: number;
  lahir: number;
  terpakai: number;
  keadaan: "minta" | "siap" | "gagal";
}

interface Program {
  readonly p: WebGLProgram;
  readonly u: (nama: string) => WebGLUniformLocation | null;
}

export interface RupaBangunan {
  readonly malam: boolean;
  /** Warna kertas untuk permukaan lukisan; undefined berarti warna nyata. */
  readonly kertas: readonly [number, number, number] | undefined;
  readonly pohon: boolean;
}

/**
 * Lapisan bangunan dan pohon di atas medan MapLibre. Bentuknya dibangun pekerja per ubin
 * z14, lalu digambar dengan shader sendiri: atap miring, jendela, dan lampu saat malam.
 */
export class LapisanBangunan implements CustomLayerInterface {
  readonly id = "bangunan-rinci";
  readonly type = "custom" as const;
  readonly renderingMode = "3d" as const;
  private peta: PetaMapLibre | undefined;
  private gl: WebGL2RenderingContext | undefined;
  private rumah: Program | undefined;
  private pohon: Program | undefined;
  private tajuk: { titik: WebGLBuffer; indeks: WebGLBuffer; n: number } | undefined;
  private readonly ubin = new Map<string, UbinGl>();
  private pekerja: Worker[] = [];
  private giliran = 0;
  private hitung = 0;

  constructor(
    private rupa: RupaBangunan,
    private readonly tenang: boolean,
  ) {}

  setRupa(rupa: RupaBangunan): void {
    this.rupa = rupa;
    this.peta?.triggerRepaint();
  }

  onAdd(peta: PetaMapLibre, gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    if (!(gl instanceof WebGL2RenderingContext)) return;
    this.peta = peta;
    this.gl = gl;
    this.rumah = this.program(gl, vertBangunan, fragBangunan);
    this.pohon = this.program(gl, vertPohon, fragPohon);
    const t = bentukTajuk();
    this.tajuk = {
      titik: this.isi(gl, gl.ARRAY_BUFFER, t.titik),
      indeks: this.isi(gl, gl.ELEMENT_ARRAY_BUFFER, t.indeks),
      n: t.indeks.length,
    };
    this.pekerja = Array.from({ length: 2 }, () => {
      const w = new Worker(new URL("./pekerja.ts", import.meta.url), { type: "module" });
      w.onmessage = (e: MessageEvent<PesanJawab>) => {
        this.terima(e.data);
      };
      return w;
    });
  }

  onRemove(): void {
    for (const w of this.pekerja) w.terminate();
    this.pekerja = [];
    for (const u of this.ubin.values()) this.buang(u);
    this.ubin.clear();
    const { gl } = this;
    if (gl) {
      if (this.rumah) gl.deleteProgram(this.rumah.p);
      if (this.pohon) gl.deleteProgram(this.pohon.p);
      if (this.tajuk) {
        gl.deleteBuffer(this.tajuk.titik);
        gl.deleteBuffer(this.tajuk.indeks);
      }
    }
    this.gl = undefined;
    this.peta = undefined;
  }

  private program(gl: WebGL2RenderingContext, vert: string, frag: string): Program {
    const p = gl.createProgram();
    for (const [jenis, sumber] of [
      [gl.VERTEX_SHADER, vert],
      [gl.FRAGMENT_SHADER, frag],
    ] as const) {
      const s = gl.createShader(jenis);
      if (!s) throw new Error("shader tidak bisa dibuat");
      gl.shaderSource(s, sumber);
      gl.compileShader(s);
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(p);
    const letak = new Map<string, WebGLUniformLocation | null>();
    return {
      p,
      u: (nama) => {
        let l = letak.get(nama);
        if (l === undefined) letak.set(nama, (l = gl.getUniformLocation(p, nama)));
        return l;
      },
    };
  }

  private isi(gl: WebGL2RenderingContext, jenis: GLenum, data: BufferSource): WebGLBuffer {
    const b = gl.createBuffer();
    gl.bindBuffer(jenis, b);
    gl.bufferData(jenis, data, gl.STATIC_DRAW);
    return b;
  }

  private buang(u: UbinGl): void {
    const { gl } = this;
    if (!gl) return;
    for (const b of u.penyangga) gl.deleteBuffer(b);
    if (u.vao) gl.deleteVertexArray(u.vao);
    if (u.vaoPohon) gl.deleteVertexArray(u.vaoPohon);
  }

  private terima(d: PesanJawab): void {
    const u = this.ubin.get(d.kunci);
    const { gl, tajuk } = this;
    if (!u || !gl || !tajuk) return;
    if ("galat" in d) {
      u.keadaan = "gagal";
      return;
    }
    const lama = gl.getParameter(gl.VERTEX_ARRAY_BINDING) as WebGLVertexArrayObject | null;
    const lamaAb = gl.getParameter(gl.ARRAY_BUFFER_BINDING) as WebGLBuffer | null;
    u.vao = gl.createVertexArray();
    gl.bindVertexArray(u.vao);
    u.penyangga.push(this.isi(gl, gl.ARRAY_BUFFER, d.titik));
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, LANGKAH, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.SHORT, false, LANGKAH, 16);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.BYTE, true, LANGKAH, 20);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, LANGKAH, 24);
    u.penyangga.push(this.isi(gl, gl.ELEMENT_ARRAY_BUFFER, d.indeks as Uint32Array<ArrayBuffer>));
    u.nIndeks = d.indeks.length;
    u.petak = d.petak;

    u.nPohon = d.pohon.length / 6;
    if (u.nPohon > 0) {
      u.vaoPohon = gl.createVertexArray();
      gl.bindVertexArray(u.vaoPohon);
      gl.bindBuffer(gl.ARRAY_BUFFER, tajuk.titik);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      u.bPohon = this.isi(gl, gl.ARRAY_BUFFER, d.pohon as Float32Array<ArrayBuffer>);
      u.penyangga.push(u.bPohon);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 0);
      gl.vertexAttribDivisor(1, 1);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 24, 16);
      gl.vertexAttribDivisor(2, 1);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tajuk.indeks);
    }
    gl.bindVertexArray(lama);
    gl.bindBuffer(gl.ARRAY_BUFFER, lamaAb);
    u.keadaan = "siap";
    u.lahir = performance.now();
    this.peta?.triggerRepaint();
  }

  /** Ubin z14 yang terlihat, dari yang terdekat ke pusat pandang. */
  private terlihat(peta: PetaMapLibre): [number, number][] {
    const n = 2 ** ZOOM_UBIN;
    const kolom = (lng: number) => ((lng + 180) / 360) * n;
    const baris = (lat: number) =>
      ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
    const b = peta.getBounds();
    const c = peta.getCenter();
    const [cx, cy] = [kolom(c.lng) - 0.5, baris(c.lat) - 0.5];
    const hasil: [number, number][] = [];
    for (let y = Math.floor(baris(b.getNorth())); y <= Math.floor(baris(b.getSouth())); y++)
      for (let x = Math.floor(kolom(b.getWest())); x <= Math.floor(kolom(b.getEast())); x++)
        if (Math.hypot(x - cx, y - cy) < 2.3) hasil.push([x, y]);
    return hasil
      .sort((p, q) => Math.hypot(p[0] - cx, p[1] - cy) - Math.hypot(q[0] - cx, q[1] - cy))
      .slice(0, 12);
  }

  private minta(peta: PetaMapLibre, x: number, y: number): UbinGl | undefined {
    const pola = (peta.getSource("osm") as { tiles?: string[] } | undefined)?.tiles?.[0];
    if (!pola) return undefined;
    const kunci = `${x}/${y}`;
    const u: UbinGl = {
      x, y, penyangga: [], nIndeks: 0, nPohon: 0, lahir: 0, terpakai: 0, keadaan: "minta",
    }; // prettier-ignore
    this.ubin.set(kunci, u);
    const isi = (p: string, z: number, a: number, b: number) =>
      p.replace("{z}", String(z)).replace("{x}", String(a)).replace("{y}", String(b));
    this.pekerja[this.giliran++ % this.pekerja.length]?.postMessage({
      kunci,
      x,
      y,
      vektor: isi(pola, ZOOM_UBIN, x, y),
      tanah: isi(KETINGGIAN, ZOOM_UBIN - 2, x >> 2, y >> 2),
      lebih: LEBIH_KOTA,
      citra: this.rupa.pohon ? `${EOX}/${ZOOM_UBIN}/${y}/${x}.jpg` : undefined,
    } satisfies PesanMinta);
    return u;
  }

  render(gl: WebGLRenderingContext | WebGL2RenderingContext, arg: CustomRenderMethodInput): void {
    const { peta, rumah, pohon, tajuk } = this;
    if (!peta || !rumah || !pohon || !tajuk || !(gl instanceof WebGL2RenderingContext)) return;
    const zoom = peta.getZoom();
    if (zoom < ZOOM_MUAT) return;
    this.hitung++;
    const gambar: UbinGl[] = [];
    for (const [x, y] of this.terlihat(peta)) {
      const u = this.ubin.get(`${x}/${y}`) ?? this.minta(peta, x, y);
      if (!u) continue;
      u.terpakai = this.hitung;
      if (u.keadaan === "siap") gambar.push(u);
    }
    if (this.ubin.size > SIMPAN) {
      const basi = [...this.ubin].filter(
        ([, u]) => u.terpakai !== this.hitung && u.keadaan !== "minta",
      );
      basi.sort((a, b) => a[1].terpakai - b[1].terpakai);
      for (const [k, u] of basi.slice(0, this.ubin.size - SIMPAN)) {
        this.buang(u);
        this.ubin.delete(k);
      }
    }
    if (zoom < ZOOM_TAMPIL || gambar.length === 0) return;

    const dekat = Math.min(1, (zoom - ZOOM_TAMPIL) / 0.5);
    const kini = performance.now();
    const m = arg.defaultProjectionData.mainMatrix as unknown as ArrayLike<number>;
    const k = 1 / 2 ** ZOOM_UBIN;
    const c = peta.getCenter();
    const pusat =
      (m[3] ?? 0) * ((c.lng + 180) / 360) +
      (m[7] ?? 0) * ((1 - Math.asinh(Math.tan((c.lat * Math.PI) / 180)) / Math.PI) / 2) +
      (m[15] ?? 1);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.STENCIL_TEST);
    let bergerak = false as boolean;
    const siapkan = (p: Program) => {
      gl.useProgram(p.p);
      gl.uniform1f(p.u("uMalam"), this.rupa.malam ? 1 : 0);
      gl.uniform1f(p.u("uNada"), this.rupa.kertas ? 1 : 0);
      gl.uniform3fv(p.u("uNadaWarna"), this.rupa.kertas ?? [1, 1, 1]);
    };
    /** Nomor petak yang terlihat beserta jaraknya dibanding pusat pandang (1 = sama). */
    const tampak = (u: UbinGl, h: Float32Array): [number, number][] => {
      const hasil: [number, number][] = [];
      const lebar = lebarUbin(u.y) / PETAK;
      for (let n = 0; n < PETAK * PETAK; n++) {
        const [bawah, atas] = [u.petak?.[n * 6 + 4] ?? 0, u.petak?.[n * 6 + 5] ?? 0];
        if (!(atas > bawah)) continue;
        // Bit tetap menyala hanya bila semua sudut ada di luar sisi layar yang sama.
        let luar = 31;
        let dekatnya = Infinity;
        for (let s = 0; s < 8; s++) {
          const x = ((n % PETAK) + (s & 1)) * lebar + (s & 1 ? 40 : -40);
          const y = (Math.floor(n / PETAK) + ((s >> 1) & 1)) * lebar + ((s >> 1) & 1 ? 40 : -40);
          const z = s & 4 ? atas : bawah;
          const ke = (b: number) =>
            (h[b] ?? 0) * x + (h[4 + b] ?? 0) * y + (h[8 + b] ?? 0) * z + (h[12 + b] ?? 0);
          const [cx, cy, cw] = [ke(0), ke(1), ke(3)];
          dekatnya = Math.min(dekatnya, cw);
          luar &=
            (cx < -cw ? 1 : 0) |
            (cx > cw ? 2 : 0) |
            (cy < -cw ? 4 : 0) |
            (cy > cw ? 8 : 0) |
            (cw <= 0 ? 16 : 0);
        }
        if (luar !== 0) continue;
        hasil.push([n, Math.max(0.01, dekatnya) / pusat]);
      }
      return hasil;
    };
    const pasang = (p: Program, u: UbinGl): Float32Array => {
      // Dihitung dalam presisi ganda dulu; koordinat dunia terlalu besar untuk float 32 bit.
      const s = k / lebarUbin(u.y);
      const [tx, ty] = [u.x * k, u.y * k];
      const h = new Float32Array(16);
      for (let b = 0; b < 4; b++) {
        const [a0, a1, a2, a3] = [m[b] ?? 0, m[4 + b] ?? 0, m[8 + b] ?? 0, m[12 + b] ?? 0];
        h[b] = a0 * s;
        h[4 + b] = a1 * s;
        h[8 + b] = a2 * s;
        h[12 + b] = a0 * tx + a1 * ty + a3;
      }
      gl.uniformMatrix4fv(p.u("uM"), false, h);
      const umur = this.tenang ? 1 : Math.min(1, (kini - u.lahir) / 900);
      if (umur < 1) bergerak = true;
      gl.uniform1f(p.u("uTumbuh"), Math.min(umur, dekat));
      return h;
    };
    siapkan(rumah);
    for (const u of gambar) {
      if (!u.vao) continue;
      const h = pasang(rumah, u);
      gl.bindVertexArray(u.vao);
      // Petak yang bersebelahan di penyangga digabung jadi satu perintah gambar.
      let [awal, akhir] = [0, 0];
      const kirim = () => {
        if (akhir > awal) gl.drawElements(gl.TRIANGLES, akhir - awal, gl.UNSIGNED_INT, awal * 4);
      };
      for (const [n] of tampak(u, h)) {
        const [a, j] = [u.petak?.[n * 6] ?? 0, u.petak?.[n * 6 + 1] ?? 0];
        if (j === 0) continue;
        if (a !== akhir) {
          kirim();
          awal = a;
        }
        akhir = a + j;
      }
      kirim();
    }
    const rapat = Math.min(1, 0.35 + Math.max(0, zoom - 14.4) * 0.55);
    siapkan(pohon);
    for (const u of gambar) {
      if (!u.vaoPohon || !u.bPohon || !this.rupa.pohon) continue;
      const h = pasang(pohon, u);
      gl.bindVertexArray(u.vaoPohon);
      gl.bindBuffer(gl.ARRAY_BUFFER, u.bPohon);
      for (const [n, jauh] of tampak(u, h)) {
        const [a, j] = [u.petak?.[n * 6 + 2] ?? 0, u.petak?.[n * 6 + 3] ?? 0];
        // Di kejauhan pohon kurang dari satu piksel; sebagian saja sudah cukup.
        const gambarnya = Math.ceil(j * Math.min(1, Math.max(0.2, 1.5 / jauh ** 2)) * rapat);
        if (gambarnya === 0) continue;
        gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, a * 24);
        gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 24, a * 24 + 16);
        gl.drawElementsInstanced(gl.TRIANGLES, tajuk.n, gl.UNSIGNED_SHORT, 0, gambarnya);
      }
    }
    gl.bindVertexArray(null);
    if (bergerak) peta.triggerRepaint();
  }
}
