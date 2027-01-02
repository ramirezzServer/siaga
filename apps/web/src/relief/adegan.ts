import { ketinggian, lapisan, tingkat as tokenTingkat, type Tema, type Tingkat } from "@siaga/ui";
import * as THREE from "three";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { Line2 } from "three/examples/jsm/lines/Line2.js";

import type { KeadaanKota } from "@/kota/gaya";
import type { PetaKota } from "@/kota/kota";

import { CitraSatelit } from "./citra";
import { muatRelief, type Relief, type Wilayah } from "./data";
import { LEBAR, TINGGI, type Titik } from "./geo";
import { lamaGuncang, majuGelombang } from "./gerak";
import {
  antara,
  bobotKota,
  FOV,
  halus,
  JARAK_MIN,
  JARAK_MIN_KOTA,
  JARAK_MUAT_KOTA,
  jepitPose,
  LEBIH,
  lebihUntuk,
  poseAwal,
  samaPose,
  susul,
  type Pose,
} from "./kamera";
import {
  awanFrag,
  awanVert,
  MAKS_GELOMBANG,
  MAKS_RADIUS,
  reliefFrag,
  reliefVert,
  titikFrag,
  titikVert,
} from "./shader";

// Warna token dipakai apa adanya; shader bekerja langsung di sRGB.
THREE.ColorManagement.enabled = false;

/** Lebar laut tambahan di sekeliling lembar data, px, dan jumlah petaknya. */
const LUAR = 900;
const PINGGIR = 14;
const SATUAN_PER_METER = LEBIH / 303.4;

export type Mutu = "ringan" | "standar" | "ultra";

/** `citra`: zoom ubin satelit di relief; 11 berarti tekstur 4096 px. */
const profilMutu: Record<
  Mutu,
  { segmen: number; dpr: number; awan: boolean; hujan: number; citra: number }
> = {
  ringan: { segmen: 256, dpr: 1, awan: false, hujan: 0, citra: 9 },
  standar: { segmen: 448, dpr: 1.5, awan: true, hujan: 260, citra: 10 },
  ultra: { segmen: 768, dpr: 2, awan: true, hujan: 700, citra: 11 },
};

export interface AreaCuaca {
  readonly id: string;
  readonly garis: readonly number[];
  readonly tingkat: Tingkat;
}

export interface RadiusGempa extends Titik {
  readonly radius: number;
  readonly tingkat: Tingkat;
}

/** Elemen HTML yang menempel di titik peta (penanda, label). */
export interface Jangkar extends Titik {
  readonly el: HTMLElement;
  /** Angkat dari permukaan, satuan peta. */
  readonly angkat?: number;
  /** Ada bila elemen ikut penataan label: makin kecil makin diutamakan. */
  readonly urutan?: number;
  /** Jarak kamera terjauh saat label masih ditampilkan. */
  readonly sampai?: number;
}

export interface TitikPeta extends Titik {
  /** Indeks kab/kota, -1 di luar Jawa Barat. */
  readonly kab: number;
  readonly tinggi: number;
  readonly laut: boolean;
}

interface Gelombang {
  readonly pusat: Titik;
  readonly radius: number;
  readonly mulai: number;
  readonly lama: number;
}

interface Terbang {
  readonly dari: Pose;
  readonly ke: Pose;
  readonly mulai: number;
  readonly lama: number;
}

/** Memotong sudut garis (Chaikin); ujungnya tetap. Alur asli mengikuti piksel relief. */
function haluskan(g: readonly number[]): number[] {
  const hasil = [g[0]!, g[1]!];
  for (let i = 0; i + 3 < g.length; i += 2) {
    const [ax, ay, bx, by] = [g[i]!, g[i + 1]!, g[i + 2]!, g[i + 3]!];
    hasil.push(
      ax * 0.75 + bx * 0.25,
      ay * 0.75 + by * 0.25,
      ax * 0.25 + bx * 0.75,
      ay * 0.25 + by * 0.75,
    );
  }
  hasil.push(g[g.length - 2]!, g[g.length - 1]!);
  return hasil;
}

/** [x, y, jari-jari] tiap bulatan awan, dalam satuan tinggi awan. */
const bentukAwan: readonly (readonly [number, number, number])[] = [
  [-1.72, -0.34, 0.2],
  [-1.4, -0.12, 0.36],
  [-0.92, 0.2, 0.5],
  [-0.86, -0.3, 0.34],
  [-0.22, 0.42, 0.6],
  [-0.18, -0.26, 0.42],
  [0.5, 0.2, 0.56],
  [0.55, -0.34, 0.34],
  [1.08, -0.06, 0.4],
  [1.5, -0.3, 0.24],
  [1.84, -0.42, 0.13],
];

const warnaThree = (daftar: readonly string[]) => daftar.map((w) => new THREE.Color(w));
const MERAH_KE_KUNING: Record<Tingkat, string> = {
  1: "#ffffff",
  2: tokenTingkat[2].warna,
  3: tokenTingkat[3].warna,
  4: tokenTingkat[4].warna,
};

/**
 * Peta relief Jawa Barat di satu kanvas. Kelas ini tidak tahu apa-apa soal React atau
 * halaman: pemanggil mengirim data dan cara pandang, lalu mendengarkan titik yang
 * ditunjuk. Bingkai hanya digambar saat ada yang bergerak.
 */
export class Adegan {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly adegan = new THREE.Scene();
  private readonly kamera = new THREE.PerspectiveCamera(FOV, 1, 4, 6000);
  private readonly benda = new THREE.Group();
  private readonly bersama: Record<string, THREE.IUniform>;
  private readonly bahanRelief: THREE.ShaderMaterial;
  private readonly bahanTitik: THREE.ShaderMaterial;
  private jaring: THREE.Mesh | undefined;
  private relief: Relief | undefined;
  private readonly bahanGaris: LineMaterial[] = [];
  private garisKab: { bahan: LineMaterial } | undefined;
  private garisSorot: LineSegments2[] = [];
  private bahanSorot: LineMaterial | undefined;
  private readonly sungai = new Map<string, { dasar: LineMaterial; arus: LineMaterial }>();
  private grupCuaca = new THREE.Group();
  private bahanAwan: THREE.ShaderMaterial[] = [];
  private awan: THREE.Mesh[] = [];
  private hujan: THREE.LineSegments | undefined;
  private tirai: { kanvas: HTMLCanvasElement; tekstur: THREE.CanvasTexture } | undefined;
  private area: readonly AreaCuaca[] = [];

  private kini: Pose = poseAwal;
  private target: Pose = poseAwal;
  private terbang: Terbang | undefined;
  private laju = 9;
  private geserLayar = { x: 0, y: 0 };
  private geserTarget = { x: 0, y: 0 };
  private gelombang: Gelombang[] = [];
  private guncang: { mulai: number; lama: number } | undefined;
  private lebar = 1;
  private tinggi = 1;
  private jam = 0;
  private terakhir = 0;
  private rangka = 0;
  private perlu = 2;
  private sorot = -1;
  private sorotKuat = 0;
  private tumbuhMulai = -1;
  private tema: Tema = "siang";
  private aktif = true;
  private bingkaiLambat = 0;
  private bingkaiDihitung = 0;
  private readonly jangkar = new Set<Jangkar>();
  private tataLabel = 0;
  private readonly labelTampil = new WeakMap<HTMLElement, boolean>();

  private lebih = LEBIH;
  /** Tinggi titik yang dilihat kamera, satuan peta. */
  private tinggiPusat = 0;
  private naik = 1;
  private citra: CitraSatelit | undefined;
  private citraMau = false;
  private citraKuat = 0;
  private kota: PetaKota | undefined;
  private kotaMungkin = false;
  private kotaDiminta = false;
  private kotaKuat = 0;
  private kotaIkut = 0;
  private jedaUkur = 0;
  private tunda = 0;
  private arusJalan = false;

  /** Dipanggil sekali saat kamera menuju skala kota, supaya petanya sempat dimuat. */
  onDekat: (() => void) | undefined;
  /** Citra satelit benar-benar tampil; bila sumbernya mati, peta tetap lukisan. */
  onCitra: ((tampil: boolean) => void) | undefined;
  /** Dipanggil bila perangkat tidak sanggup menjaga 30 bingkai per detik. */
  onLambat: ((fps: number) => void) | undefined;
  onGerak: ((pose: Pose) => void) | undefined;

  constructor(
    private readonly kanvas: HTMLCanvasElement,
    private mutu: Mutu,
    private readonly tenang: boolean,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      canvas: kanvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.bersama = {
      tRelief: { value: null },
      uUkuran: { value: new THREE.Vector2(LEBAR, TINGGI) },
      uTinggi: { value: SATUAN_PER_METER },
      uTumbuh: { value: tenang ? 1 : 0 },
      uGelombang: {
        value: Array.from({ length: MAKS_GELOMBANG }, () => new THREE.Vector4()),
      },
      uWarnaGelombang: {
        value: Array.from({ length: MAKS_GELOMBANG }, () => new THREE.Color()),
      },
      uSkala: { value: 1 },
    };
    this.bahanRelief = new THREE.ShaderMaterial({
      vertexShader: reliefVert,
      fragmentShader: reliefFrag,
      uniforms: {
        ...this.bersama,
        tKab: { value: null },
        tHujan: { value: null },
        uDarat: { value: warnaThree(lapisan.siang.darat) },
        uLaut: { value: warnaThree(lapisan.siang.laut) },
        uLuar: { value: new THREE.Color(lapisan.siang.luar) },
        uGaris: { value: new THREE.Color(lapisan.siang.batas) },
        uBatas: { value: [...ketinggian] },
        uWaktu: { value: 0 },
        uSorot: { value: -1 },
        uSorotKuat: { value: 0 },
        uRadius: { value: Array.from({ length: MAKS_RADIUS }, () => new THREE.Vector4()) },
        uWarnaRadius: { value: Array.from({ length: MAKS_RADIUS }, () => new THREE.Color()) },
        uWarnaHujan: { value: new THREE.Color(lapisan.siang.laut[1]) },
        uHujan: { value: 1 },
        uGelap: { value: 0 },
        tCitraDasar: { value: null },
        tCitra: { value: null },
        uCitra: { value: 0 },
      },
    });
    this.bahanTitik = new THREE.ShaderMaterial({
      vertexShader: titikVert,
      fragmentShader: titikFrag,
      transparent: true,
      depthWrite: false,
      uniforms: {
        ...this.bersama,
        uGuncang: { value: new THREE.Vector4(0, 0, 0, 0) },
        uGuncangKuat: { value: 0 },
        uPiksel: { value: 1 },
        uWarnaNyala: { value: new THREE.Color(tokenTingkat[3].warna) },
        uWarnaDiam: { value: new THREE.Color(lapisan.siang.batas) },
      },
    });
    this.adegan.add(this.benda);
    this.benda.add(this.grupCuaca);
    this.terapkanWarna();
  }

  async muat(wilayah: Wilayah): Promise<void> {
    const relief = await muatRelief();
    this.relief = relief;
    const n = LEBAR * TINGGI;
    // Setengah presisi: selalu bisa diperhalus linear di WebGL2, termasuk di HP.
    const isi = new Uint16Array(n * 2);
    for (let i = 0; i < n; i++) {
      isi[i * 2] = THREE.DataUtils.toHalfFloat(relief.tinggi[i]!);
      isi[i * 2 + 1] = THREE.DataUtils.toHalfFloat(relief.pantai[i]!);
    }
    const t = new THREE.DataTexture(isi, LEBAR, TINGGI, THREE.RGFormat, THREE.HalfFloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    this.bersama["tRelief"]!.value = t;
    const kab = new THREE.DataTexture(relief.kab, LEBAR * 2, TINGGI * 2, THREE.RedFormat);
    kab.unpackAlignment = 1;
    kab.needsUpdate = true;
    this.bahanRelief.uniforms["tKab"]!.value = kab;

    const kanvas = document.createElement("canvas");
    kanvas.width = LEBAR;
    kanvas.height = TINGGI;
    const tekstur = new THREE.CanvasTexture(kanvas);
    tekstur.flipY = false;
    tekstur.generateMipmaps = false;
    tekstur.minFilter = THREE.LinearFilter;
    this.tirai = { kanvas, tekstur };
    this.bahanRelief.uniforms["tHujan"]!.value = tekstur;

    this.buatJaring();
    this.buatGaris(wilayah);
    const posisi = new Float32Array(wilayah.kelurahan.length * 3);
    wilayah.kelurahan.forEach((k, i) => {
      posisi[i * 3] = k.x;
      posisi[i * 3 + 1] = k.y;
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(posisi, 3));
    const titik = new THREE.Points(geo, this.bahanTitik);
    titik.frustumCulled = false;
    titik.renderOrder = 3;
    this.benda.add(titik);

    this.terapkanWarna();
    if (this.area.length > 0) this.setCuaca(this.area);
    if (this.citraMau) this.muatCitra();
    await this.renderer.compileAsync(this.adegan, this.kamera);
    if (!this.tenang) {
      this.tumbuhMulai = this.jam;
      this.naik = 0;
    }
    this.gambarUlang();
  }

  // --- Geometri ---------------------------------------------------------------

  private buatJaring(): void {
    this.jaring?.geometry.dispose();
    const s = profilMutu[this.mutu].segmen;
    // Di luar lembar data cukup petak besar: isinya hanya laut datar.
    const sumbu = (panjang: number, n: number): number[] => [
      ...Array.from({ length: PINGGIR }, (_, i) => -LUAR + (i * LUAR) / PINGGIR),
      ...Array.from({ length: n + 1 }, (_, i) => (i * panjang) / n),
      ...Array.from({ length: PINGGIR }, (_, i) => panjang + ((i + 1) * LUAR) / PINGGIR),
    ];
    const xs = sumbu(LEBAR, s);
    const ys = sumbu(TINGGI, Math.round((s * TINGGI) / LEBAR));
    const kolom = xs.length - 1;
    const baris = ys.length - 1;
    const posisi = new Float32Array(xs.length * ys.length * 3);
    const indeks = new Uint32Array(kolom * baris * 6);
    let p = 0;
    for (const y of ys) {
      for (const x of xs) {
        posisi[p++] = x;
        posisi[p++] = y;
        posisi[p++] = 0;
      }
    }
    p = 0;
    for (let j = 0; j < baris; j++) {
      for (let i = 0; i < kolom; i++) {
        const a = j * (kolom + 1) + i;
        const b = a + kolom + 1;
        indeks[p++] = a;
        indeks[p++] = b;
        indeks[p++] = a + 1;
        indeks[p++] = a + 1;
        indeks[p++] = b;
        indeks[p++] = b + 1;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(posisi, 3));
    geo.setIndex(new THREE.BufferAttribute(indeks, 1));
    if (this.jaring) {
      this.jaring.geometry = geo;
    } else {
      this.jaring = new THREE.Mesh(geo, this.bahanRelief);
      this.jaring.frustumCulled = false;
      this.benda.add(this.jaring);
    }
  }

  /** Garis datar [x, y, ...] menjadi titik 3D yang mengikuti permukaan. */
  private tempel(garis: readonly number[], angkat: number, rapat = 2.5): number[] {
    const hasil: number[] = [];
    for (let i = 0; i + 1 < garis.length; i += 2) {
      const x = garis[i]!;
      const y = garis[i + 1]!;
      const lagi = i + 3 < garis.length;
      const dx = lagi ? garis[i + 2]! - x : 0;
      const dy = lagi ? garis[i + 3]! - y : 0;
      const n = lagi ? Math.max(1, Math.ceil(Math.hypot(dx, dy) / rapat)) : 1;
      for (let k = 0; k < n; k++) {
        const px = x + (dx * k) / n;
        const py = y + (dy * k) / n;
        hasil.push(
          px - LEBAR / 2,
          this.sampel(px, py) * SATUAN_PER_METER + angkat,
          py - TINGGI / 2,
        );
      }
    }
    return hasil;
  }

  private ruas(titik: readonly number[], tujuan: number[]): void {
    for (let i = 0; i + 5 < titik.length; i += 3) {
      tujuan.push(
        titik[i]!, titik[i + 1]!, titik[i + 2]!,
        titik[i + 3]!, titik[i + 4]!, titik[i + 5]!,
      ); // prettier-ignore
    }
  }

  private bahan(opsi: ConstructorParameters<typeof LineMaterial>[0]): LineMaterial {
    const b = new LineMaterial({ transparent: true, depthWrite: false, ...opsi });
    this.bahanGaris.push(b);
    return b;
  }

  private buatGaris(w: Wilayah): void {
    const semua: number[] = [];
    this.bahanSorot = this.bahan({ linewidth: 2.4, opacity: 0 });
    for (const k of w.kabupaten) {
      const milik: number[] = [];
      for (const g of k.garis) this.ruas(this.tempel(g, 0.9), milik);
      semua.push(...milik);
      const obj = new LineSegments2(
        new LineSegmentsGeometry().setPositions(milik),
        this.bahanSorot,
      );
      obj.visible = false;
      obj.renderOrder = 2;
      this.garisSorot.push(obj);
      this.benda.add(obj);
    }
    const bahan = this.bahan({ linewidth: 1.1, opacity: 0.5 });
    const kab = new LineSegments2(new LineSegmentsGeometry().setPositions(semua), bahan);
    kab.renderOrder = 1;
    this.benda.add(kab);
    this.garisKab = { bahan };

    for (const [nama, alur] of Object.entries(w.sungai.alur)) {
      const titik = this.tempel(haluskan(haluskan(haluskan(alur))), 1.1, 1.8);
      const geo = new LineGeometry().setPositions(titik);
      const dasar = this.bahan({ linewidth: 2.2 });
      const arus = this.bahan({
        linewidth: 2.2,
        dashed: true,
        dashSize: 4,
        gapSize: 15,
        opacity: 0.95,
      });
      const a = new Line2(geo, dasar);
      const b = new Line2(geo, arus);
      a.computeLineDistances();
      a.renderOrder = 2;
      b.renderOrder = 2;
      b.visible = !this.tenang;
      this.benda.add(a, b);
      this.sungai.set(nama, { dasar, arus });
    }
  }

  // --- Data yang ditampilkan ----------------------------------------------------

  setTema(tema: Tema): void {
    this.tema = tema;
    this.kabariKota();
    this.terapkanWarna();
    if (this.area.length > 0) this.setCuaca(this.area);
    this.gambarUlang();
  }

  private terapkanWarna(): void {
    const l = lapisan[this.tema];
    const u = this.bahanRelief.uniforms;
    u["uDarat"]!.value = warnaThree(l.darat);
    u["uLaut"]!.value = warnaThree(l.laut);
    u["uLuar"]!.value = new THREE.Color(l.luar);
    u["uGaris"]!.value = new THREE.Color(l.batas);
    u["uWarnaHujan"]!.value = new THREE.Color(this.tema === "siang" ? l.laut[1] : l.darat[7]);
    u["uGelap"]!.value = this.tema === "malam" ? 1 : 0;
    this.bahanTitik.uniforms["uWarnaDiam"]!.value = new THREE.Color(l.batas);
    this.renderer.setClearColor(new THREE.Color(l.laut[0]), 1);
    const foto = this.pakaiFoto;
    this.onCitra?.(foto);
    this.garisKab?.bahan.color.set(foto ? "#ffffff" : l.batas);
    this.bahanSorot?.color.set(this.tema === "siang" && !foto ? "#0b1a3a" : "#ffffff");
    this.warnaiSungai();
  }

  private statusSungai: Readonly<Partial<Record<string, Tingkat>>> = {};
  private sungaiTampil = true;

  setSungai(status: Readonly<Partial<Record<string, Tingkat>>>, tampil = true): void {
    this.statusSungai = status;
    this.sungaiTampil = tampil;
    this.kabariKota();
    this.warnaiSungai();
    this.gambarUlang();
  }

  private warnaiSungai(): void {
    const l = lapisan[this.tema];
    const foto = this.pakaiFoto;
    for (const [nama, { dasar, arus }] of this.sungai) {
      const t = this.statusSungai[nama];
      const naik = t !== undefined && t > 1;
      dasar.color.set(naik ? MERAH_KE_KUNING[t] : foto ? "#8cc4ff" : l.sungai);
      dasar.linewidth = naik ? 4.5 : 2;
      dasar.visible = this.sungaiTampil;
      arus.color.set(naik ? "#ffffff" : this.tema === "siang" && !foto ? "#a9c8f7" : "#ffffff");
      arus.linewidth = naik ? 1.8 : 1.3;
      arus.visible = this.sungaiTampil && !this.tenang;
    }
  }

  private daftarRadius: readonly RadiusGempa[] = [];

  setRadius(daftar: readonly RadiusGempa[]): void {
    this.daftarRadius = daftar;
    this.kabariKota();
    const r = this.bahanRelief.uniforms["uRadius"]!.value as THREE.Vector4[];
    const w = this.bahanRelief.uniforms["uWarnaRadius"]!.value as THREE.Color[];
    for (let i = 0; i < MAKS_RADIUS; i++) {
      const g = daftar[i];
      r[i]!.set(g?.x ?? 0, g?.y ?? 0, g?.radius ?? 0, g ? 1 : 0);
      if (g) w[i]!.set(g.tingkat === 1 ? "#0b1a3a" : MERAH_KE_KUNING[g.tingkat]);
    }
    this.gambarUlang();
  }

  /**
   * Gelombang merambat dari episenter sampai radius dirasakan; kelurahan yang dilewati
   * menyala. Kecepatannya untuk dilihat mata, bukan kecepatan gelombang seismik.
   */
  setGempa(g: RadiusGempa | undefined, animasi: boolean): void {
    const u = this.bahanTitik.uniforms;
    if (!g) {
      u["uGuncangKuat"]!.value = 0;
      this.guncang = undefined;
      this.gelombang = [];
      this.gambarUlang();
      return;
    }
    (u["uGuncang"]!.value as THREE.Vector4).set(g.x, g.y, animasi ? 0 : g.radius + 1, g.radius);
    (u["uWarnaNyala"]!.value as THREE.Color).set(
      g.tingkat === 1 ? "#0b1a3a" : MERAH_KE_KUNING[Math.max(3, g.tingkat) as Tingkat],
    );
    u["uGuncangKuat"]!.value = 1;
    if (animasi && !this.tenang) {
      const lama = lamaGuncang(g.radius);
      this.guncang = { mulai: this.jam, lama };
      this.rambat(g, g.radius, g.tingkat, lama);
    } else {
      (u["uGuncang"]!.value as THREE.Vector4).z = g.radius + 1;
      this.guncang = undefined;
    }
    this.gambarUlang();
  }

  /** Jarak muka gelombang dari episenter saat ini, px. */
  get mukaGempa(): number {
    return (this.bahanTitik.uniforms["uGuncang"]!.value as THREE.Vector4).z;
  }

  private giliran = 0;
  rambat(pusat: Titik, radius: number, tingkat: Tingkat, lama = 2.2): void {
    if (this.tenang) return;
    const i = this.giliran++ % MAKS_GELOMBANG;
    this.gelombang[i] = { pusat, radius, mulai: this.jam, lama };
    (this.bersama["uWarnaGelombang"]!.value as THREE.Color[])[i]!.set(MERAH_KE_KUNING[tingkat]);
    this.gambarUlang();
  }

  setCuaca(area: readonly AreaCuaca[]): void {
    this.area = area;
    this.kabariKota();
    if (!this.tirai) return;
    const ctx = this.tirai.kanvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, LEBAR, TINGGI);
    for (const obj of [...this.grupCuaca.children]) {
      this.grupCuaca.remove(obj);
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
        (obj.geometry as THREE.BufferGeometry).dispose();
      }
    }
    this.bahanAwan = [];
    this.awan = [];
    this.hujan = undefined;
    const profil = profilMutu[this.mutu];
    const tetes: number[] = [];
    for (const a of area) {
      ctx.beginPath();
      for (let i = 0; i < a.garis.length; i += 2) ctx.lineTo(a.garis[i]!, a.garis[i + 1]!);
      ctx.closePath();
      ctx.fillStyle = `rgb(255 ${a.tingkat * 60} 0)`;
      ctx.fill();
      const ruas: number[] = [];
      this.ruas(this.tempel([...a.garis, a.garis[0]!, a.garis[1]!], 1.4), ruas);
      const tepi = new LineSegments2(
        new LineSegmentsGeometry().setPositions(ruas),
        this.bahan({ linewidth: 2.6, color: new THREE.Color(MERAH_KE_KUNING[a.tingkat]).getHex() }),
      );
      tepi.renderOrder = 2;
      this.grupCuaca.add(tepi);
      if (profil.awan) this.tambahAwan(a);
      const xs = a.garis.filter((_, i) => i % 2 === 0);
      const ys = a.garis.filter((_, i) => i % 2 === 1);
      const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
      const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
      const jumlah = this.tenang ? 0 : Math.round(profil.hujan / area.length);
      for (let i = 0, coba = 0; i < jumlah && coba < jumlah * 6; coba++) {
        const x = x0 + Math.random() * (x1 - x0);
        const y = y0 + Math.random() * (y1 - y0);
        if (!ctx.isPointInPath(x, y)) continue;
        const acak = Math.random();
        const dasar = this.sampel(x, y) * SATUAN_PER_METER;
        for (const ujung of [0, 1])
          tetes.push(x - LEBAR / 2, y - TINGGI / 2, dasar, acak + ujung * 2);
        i++;
      }
    }
    if (tetes.length > 0) this.tambahHujan(tetes);
    this.tirai.tekstur.needsUpdate = true;
    this.ukurGaris();
    this.gambarUlang();
  }

  private tambahHujan(tetes: number[]): void {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(new Float32Array((tetes.length / 4) * 3), 3),
    );
    geo.setAttribute("aTetes", new THREE.Float32BufferAttribute(tetes, 4));
    const bahan = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uWaktu: this.bahanRelief.uniforms["uWaktu"]!,
        uAda: { value: 1 },
        uLebih: { value: 1 },
        uWarna: {
          value: new THREE.Color(this.tema === "siang" ? lapisan.siang.laut[0] : "#ffffff"),
        },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aTetes; uniform float uWaktu; uniform float uLebih; varying float vA;
        void main() {
          float ujung = step(1.5, aTetes.w); float r = aTetes.w - ujung * 2.0;
          float f = fract(uWaktu * (0.5 + r * 0.3) + r * 7.0);
          float y = aTetes.z * uLebih + (1.0 - f) * 62.0 + ujung * 7.0;
          vA = smoothstep(0.0, 0.15, f) * (1.0 - ujung * 0.9);
          gl_Position = projectionMatrix * viewMatrix * vec4(aTetes.x + ujung * 1.6, y, aTetes.y, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uWarna; uniform float uAda; varying float vA;
        void main() { gl_FragColor = vec4(uWarna, vA * 0.55 * uAda); }`,
    });
    const obj = new THREE.LineSegments(geo, bahan);
    obj.frustumCulled = false;
    obj.renderOrder = 4;
    this.hujan = obj;
    this.grupCuaca.add(obj);
  }

  private tambahAwan(a: AreaCuaca): void {
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < a.garis.length; i += 2) {
      x0 = Math.min(x0, a.garis[i]!);
      x1 = Math.max(x1, a.garis[i]!);
      y0 = Math.min(y0, a.garis[i + 1]!);
      y1 = Math.max(y1, a.garis[i + 1]!);
    }
    const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
    const [lx, ly] = [x1 - x0, y1 - y0];
    // Punggung awan menggelembung, dasarnya lebih rata, ekornya menipis ke timur.
    const skala = Math.min(lx * 0.3, ly * 0.62);
    const bulatan = bentukAwan.map(
      ([px, py, r]) => new THREE.Vector3(px * skala, py * skala, r * skala),
    );
    const ukuran = new THREE.Vector2(skala * 4.6, skala * 2.6);
    const biru = lapisan.siang;
    const pita = [
      biru.darat[0],
      biru.darat[3],
      biru.laut[4],
      biru.laut[3],
      biru.laut[2],
      biru.laut[0],
    ];
    const bahan = new THREE.ShaderMaterial({
      vertexShader: awanVert,
      fragmentShader: awanFrag,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uBulatan: { value: bulatan },
        uUkuranAwan: { value: ukuran },
        uPita: { value: warnaThree(pita) },
        uAda: { value: 0 },
        uWaktu: this.bahanRelief.uniforms["uWaktu"]!,
      },
    });
    const awan = new THREE.Mesh(new THREE.PlaneGeometry(ukuran.x, ukuran.y), bahan);
    awan.rotation.order = "YXZ";
    this.awan.push(awan);
    awan.position.set(cx - LEBAR / 2, 92, cy - TINGGI / 2 - ly * 0.12);
    awan.renderOrder = 5;
    this.bahanAwan.push(bahan);
    this.grupCuaca.add(awan);
  }

  private awanTampil = 0;
  private hujanTampil = true;
  /** `awan` 0..1: awan menutupi peta, jadi di peta komando hanya dipakai tipis atau tidak sama sekali. */
  setTampilCuaca(tampil: boolean, awan: number): void {
    this.hujanTampil = tampil;
    this.awanTampil = tampil ? awan : 0;
    this.grupCuaca.visible = tampil;
    this.bahanRelief.uniforms["uHujan"]!.value = tampil ? 1 : 0;
    this.gambarUlang();
  }

  sorotKab(i: number): void {
    if (i === this.sorot) return;
    this.sorot = i;
    this.garisSorot.forEach((g, j) => {
      g.visible = j === i;
    });
    if (i >= 0) {
      this.bahanRelief.uniforms["uSorot"]!.value = i + 1;
      this.sorotKuat = 0;
    }
    this.gambarUlang();
  }

  /** Citra satelit di permukaan relief; `false` mengembalikan lukisan kertas berlapis. */
  setCitra(pakai: boolean): void {
    if (pakai === this.citraMau) return;
    this.citraMau = pakai;
    this.kabariKota();
    if (pakai) this.muatCitra();
    this.terapkanWarna();
    this.gambarUlang();
  }

  private get pakaiFoto(): boolean {
    return this.citraMau && this.citra?.siap === true;
  }

  private muatCitra(): void {
    const r = this.relief;
    if (!r || this.citra) return;
    const zoom = Math.min(
      profilMutu[this.mutu].citra,
      9 + Math.floor(Math.log2(this.renderer.capabilities.maxTextureSize / 1024)),
    );
    const adaDarat = (x0: number, y0: number, x1: number, y1: number) => {
      for (let y = Math.max(0, y0); y < Math.min(TINGGI, y1); y += 4)
        for (let x = x0; x < Math.min(LEBAR, x1); x += 4)
          if (r.kab[Math.floor(y * 2) * LEBAR * 2 + Math.floor(x * 2)]! > 0) return true;
      return false;
    };
    let dulu = false;
    this.citra = new CitraSatelit(this.renderer, zoom, adaDarat, () => {
      if (!dulu && this.citra?.siap) {
        dulu = true;
        this.terapkanWarna();
      }
      this.gambarUlang();
    });
    this.bahanRelief.uniforms["tCitraDasar"]!.value = this.citra.dasar;
    this.bahanRelief.uniforms["tCitra"]!.value = this.citra.tajam;
  }

  // --- Skala kota ---------------------------------------------------------------

  /** Boleh mendekat sampai skala jalan; `false` mengembalikan kamera ke batas relief. */
  setKotaMungkin(mungkin: boolean): void {
    this.kotaMungkin = mungkin;
    this.kotaDiminta = this.kota !== undefined;
    if (!mungkin && this.target.jarak < JARAK_MIN) this.keposisi(this.target, 5);
    this.gambarUlang();
  }

  /** Memuat peta kota sebelum dibutuhkan, selagi peta diam. */
  siapkanKota(): void {
    if (!this.kotaMungkin || this.kotaDiminta) return;
    this.kotaDiminta = true;
    this.onDekat?.();
  }

  setKota(kota: PetaKota | undefined): void {
    this.kota = kota;
    this.kotaDiminta = kota !== undefined;
    this.kotaKuat = 0;
    this.kotaIkut = 0;
    this.jedaUkur = 5;
    this.gambarUlang();
  }

  /** Semua yang perlu diketahui peta kota supaya isinya sama dengan relief. */
  get keadaanKota(): KeadaanKota {
    return {
      tema: this.tema,
      citra: this.citraMau ? "satelit" : "lukisan",
      ringan: this.mutu === "ringan",
      sungai: this.statusSungai,
      sungaiTampil: this.sungaiTampil,
      area: this.area,
      radius: this.daftarRadius,
    };
  }

  private kabariKota(): void {
    this.kota?.ubah(this.keadaanKota);
  }

  get tanpaGerak(): boolean {
    return this.tenang;
  }

  get pikselRatio(): number {
    return this.renderer.getPixelRatio();
  }

  get jarakMin(): number {
    return this.kotaMungkin ? JARAK_MIN_KOTA : JARAK_MIN;
  }

  /** Mengatur pertukaran relief dan peta kota. Mengembalikan true selama masih berubah. */
  private majukanKota(dt: number): boolean {
    const dekat = Math.min(this.target.jarak, this.kini.jarak) < JARAK_MUAT_KOTA;
    if (dekat && this.kotaMungkin && !this.kotaDiminta) {
      this.kotaDiminta = true;
      this.onDekat?.();
    }
    const k = this.kota;
    if (!k) return false;
    const mau = this.kotaMungkin ? bobotKota(this.kini.jarak) : 0;
    // Tidak dimunculkan sebelum jalannya lengkap; sesudah muncul ia ikut sampai ditinggalkan.
    const tuju = this.kotaKuat > 0.02 || k.termuat ? mau : 0;
    this.kotaKuat += (tuju - this.kotaKuat) * (1 - Math.exp(-dt * 9));
    if (Math.abs(tuju - this.kotaKuat) < 0.004) this.kotaKuat = tuju;
    if (this.kotaKuat > 0) k.ikuti(this.kini, this.geserLayar, true);
    else if (dekat && this.jam - this.kotaIkut > 0.2) {
      this.kotaIkut = this.jam;
      // Selagi terbang, yang dimuat adalah tempat tujuannya.
      if (this.terbang && this.terbang.ke.jarak < JARAK_MUAT_KOTA)
        k.ikuti(this.terbang.ke, this.geserTarget, false);
      else if (this.kini.jarak < JARAK_MUAT_KOTA) k.ikuti(this.kini, this.geserLayar, false);
    }
    k.tampil(this.kotaKuat);
    return this.kotaKuat !== tuju || (mau > 0 && tuju === 0);
  }

  // --- Kamera -------------------------------------------------------------------

  get pose(): Pose {
    return this.target;
  }

  get aspek(): number {
    return (
      (this.lebar - Math.abs(this.geserTarget.x) * 2) /
      (this.tinggi - Math.abs(this.geserTarget.y) * 2)
    );
  }

  keposisi(pose: Pose, laju = 9): void {
    this.terbang = undefined;
    this.laju = laju;
    this.target = jepitPose(pose, this.jarakMin);
    if (this.tenang) this.kini = this.target;
    this.gambarUlang();
  }

  terbangKe(pose: Pose, lama = 1.9): void {
    const ke = jepitPose(pose, this.jarakMin);
    // Putar lewat arah terdekat.
    const putar = Math.round((this.kini.azimut - ke.azimut) / (2 * Math.PI)) * 2 * Math.PI;
    const akhir = { ...ke, azimut: ke.azimut + putar };
    if (this.tenang) {
      this.kini = this.target = akhir;
    } else {
      this.terbang = { dari: this.kini, ke: akhir, mulai: this.jam, lama };
      this.target = akhir;
    }
    this.gambarUlang();
  }

  /** Geser pusat pandang (px layar) supaya peta berpusat di area yang tidak tertutup panel. */
  setRuang(x: number, y: number): void {
    this.geserTarget = { x, y };
    if (this.tenang) this.geserLayar = { x, y };
    this.gambarUlang();
  }

  setUkuran(lebar: number, tinggi: number): void {
    this.lebar = Math.max(1, lebar);
    this.tinggi = Math.max(1, tinggi);
    const dpr = Math.min(window.devicePixelRatio, profilMutu[this.mutu].dpr);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.lebar, this.tinggi, false);
    this.bahanTitik.uniforms["uPiksel"]!.value = dpr;
    this.kamera.aspect = this.lebar / this.tinggi;
    this.ukurGaris();
    this.gambarUlang();
  }

  private ukurGaris(): void {
    for (const b of this.bahanGaris) b.resolution.set(this.lebar, this.tinggi);
  }

  setMutu(mutu: Mutu): void {
    if (mutu === this.mutu) return;
    this.mutu = mutu;
    if (this.jaring) this.buatJaring();
    this.setUkuran(this.lebar, this.tinggi);
    this.kota?.setPiksel(this.pikselRatio);
    this.setCuaca(this.area);
    if (this.citra) {
      this.citra.hancur();
      this.citra = undefined;
      this.citraKuat = 0;
      if (this.citraMau) this.muatCitra();
    }
  }

  private tempatkanKamera(): void {
    const { x, y, jarak, azimut, miring } = this.kini;
    // Dari jauh kamera membidik setengah lereng supaya tidak naik turun saat digeser; di
    // skala kota ia membidik tanah, sama dengan MapLibre.
    const ty = this.permukaan(x, y) * (0.6 + 0.4 * bobotKota(jarak));
    this.tinggiPusat = ty;
    const datar = Math.sin(miring) * jarak;
    this.kamera.position.set(
      x - LEBAR / 2 + Math.sin(azimut) * datar,
      ty + Math.cos(miring) * jarak,
      y - TINGGI / 2 + Math.cos(azimut) * datar,
    );
    this.kamera.up.set(
      -Math.sin(azimut),
      miring < 0.02 ? 0 : 1,
      -Math.cos(azimut) * (miring < 0.02 ? 1 : 0),
    );
    this.kamera.lookAt(x - LEBAR / 2, ty, y - TINGGI / 2);
    const g = this.geserLayar;
    this.kamera.setViewOffset(this.lebar, this.tinggi, -g.x, -g.y, this.lebar, this.tinggi);
    this.kamera.near = Math.min(20, jarak * 0.05);
    this.kamera.far = jarak * 6 + 800;
    this.kamera.updateProjectionMatrix();
    this.kamera.updateMatrixWorld();
    this.bersama["uSkala"]!.value = (2 * Math.tan((FOV * Math.PI) / 360) * jarak) / this.tinggi;
  }

  // --- Permukaan dan pemilihan ----------------------------------------------------

  private sampel(x: number, y: number): number {
    const r = this.relief;
    if (!r) return 0;
    const cx = Math.min(LEBAR - 1.001, Math.max(0, x - 0.5));
    const cy = Math.min(TINGGI - 1.001, Math.max(0, y - 0.5));
    const [i, j] = [Math.floor(cx), Math.floor(cy)];
    const [fx, fy] = [cx - i, cy - j];
    const n = j * LEBAR + i;
    const t = r.tinggi;
    return (
      (t[n]! * (1 - fx) + t[n + 1]! * fx) * (1 - fy) +
      (t[n + LEBAR]! * (1 - fx) + t[n + LEBAR + 1]! * fx) * fy
    );
  }

  private permukaan(x: number, y: number): number {
    return (this.sampel(x, y) * SATUAN_PER_METER * this.lebih) / LEBIH;
  }

  private readonly sinar = new THREE.Raycaster();

  /** Titik peta di bawah posisi layar, dengan menyusuri sinar sampai menembus permukaan. */
  ambil(sx: number, sy: number): TitikPeta | undefined {
    if (!this.relief) return undefined;
    if (this.kota && this.kotaKuat > 0.5) return this.titikDi(this.kota.kePeta({ x: sx, y: sy }));
    const ndc = new THREE.Vector2((sx / this.lebar) * 2 - 1, 1 - (sy / this.tinggi) * 2);
    this.sinar.setFromCamera(ndc, this.kamera);
    const { origin: o, direction: d } = this.sinar.ray;
    if (d.y >= -0.01) return undefined;
    const atas = 3100 * SATUAN_PER_METER;
    let t = Math.max(0, (atas - o.y) / d.y);
    const habis = -o.y / d.y;
    const langkah = (habis - t) / 48;
    for (let i = 0; i < 48; i++) {
      const y = o.y + d.y * (t + langkah);
      if (
        y <=
        this.permukaan(
          o.x + d.x * (t + langkah) + LEBAR / 2,
          o.z + d.z * (t + langkah) + TINGGI / 2,
        )
      )
        break;
      t += langkah;
    }
    t += langkah * 0.5;
    const x = o.x + d.x * t + LEBAR / 2;
    const y = o.z + d.z * t + TINGGI / 2;
    return this.titikDi({ x, y });
  }

  private titikDi({ x, y }: Titik): TitikPeta | undefined {
    const r = this.relief;
    if (!r) return undefined;
    if (x < 0 || y < 0 || x >= LEBAR || y >= TINGGI) return undefined;
    return {
      x,
      y,
      kab: r.kab[Math.floor(y * 2) * LEBAR * 2 + Math.floor(x * 2)]! - 1,
      tinggi: Math.round(this.sampel(x, y)),
      laut: r.pantai[Math.floor(y) * LEBAR + Math.floor(x)]! > 0,
    };
  }

  /** Titik di bidang datar setinggi pusat pandang; dipakai menyeret supaya tidak melompat di lereng. */
  bidang(sx: number, sy: number): Titik | undefined {
    const ndc = new THREE.Vector2((sx / this.lebar) * 2 - 1, 1 - (sy / this.tinggi) * 2);
    this.sinar.setFromCamera(ndc, this.kamera);
    const { origin: o, direction: d } = this.sinar.ray;
    if (d.y >= -0.05) return undefined;
    const t = (this.tinggiPusat - o.y) / d.y;
    return { x: o.x + d.x * t + LEBAR / 2, y: o.z + d.z * t + TINGGI / 2 };
  }

  // --- Elemen HTML di atas peta -----------------------------------------------------

  pasangJangkar(j: Jangkar): () => void {
    this.jangkar.add(j);
    this.tataLabel = 0;
    this.gambarUlang();
    return () => {
      this.jangkar.delete(j);
    };
  }

  private readonly bantu = new THREE.Vector3();

  private tempatkanJangkar(): void {
    const label: { j: Jangkar; sx: number; sy: number }[] = [];
    const penanda: [number, number, number][] = [];
    const bertumpuk: { el: HTMLElement; x: number; y: number; r: number; utama: number }[] = [];
    const kota = this.kotaKuat > 0 ? this.kota : undefined;
    const batasBawah =
      this.geserTarget.y < 0 ? this.tinggi + this.geserTarget.y * 2 + 24 : this.tinggi + 40;
    for (const j of this.jangkar) {
      this.bantu.set(
        j.x - LEBAR / 2,
        this.permukaan(j.x, j.y) * (this.bersama["uTumbuh"]!.value as number) + (j.angkat ?? 0),
        j.y - TINGGI / 2,
      );
      this.bantu.project(this.kamera);
      let sx = ((this.bantu.x + 1) / 2) * this.lebar;
      let sy = ((1 - this.bantu.y) / 2) * this.tinggi;
      const depan = this.bantu.z < 1;
      // Medan peta kota lebih rinci dari relief, jadi penanda ikut ketinggiannya.
      if (kota && depan && j.urutan === undefined) {
        const k = kota.keLayar(j);
        sx += (k.x - sx) * this.kotaKuat;
        sy += (k.y - sy) * this.kotaKuat;
      }
      j.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;
      if (j.urutan === undefined) {
        // Yang jatuh di balik panel bawah disembunyikan, tidak mengintip di sela-selanya.
        const terlihat = depan && sy < batasBawah;
        j.el.style.visibility = terlihat ? "visible" : "hidden";
        if (terlihat) {
          const pin = j.el.firstElementChild?.classList.contains("pin");
          const r = pin ? 44 : j.el.querySelector("[data-kecil]") ? 13 : 20;
          if (pin) penanda.push([sx, sy - 24, r]);
          else {
            const lapis = j.el.dataset["lapis"];
            bertumpuk.push({
              el: j.el,
              x: sx,
              y: sy,
              r,
              utama: lapis === "atas" ? 9 : Number(lapis),
            });
          }
        }
      } else {
        label.push({ j, sx: depan ? sx : -1e4, sy });
      }
    }
    // Penataan label mahal karena mengukur semua pasangan; cukup beberapa kali per detik.
    if (this.tataLabel-- > 0) return;
    this.tataLabel = 7;
    // Penanda yang tertindih penanda lebih genting mengecil menjadi titik sampai didekati.
    bertumpuk.sort((a, b) => b.utama - a.utama);
    const tampak: typeof bertumpuk = [];
    for (const p of bertumpuk) {
      const tindih = tampak.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < (p.r + q.r) * 0.78);
      if (!tindih) {
        tampak.push(p);
        penanda.push([p.x, p.y, p.r]);
      }
      if ((p.el.dataset["tindih"] === "ya") !== tindih) {
        if (tindih) p.el.dataset["tindih"] = "ya";
        else delete p.el.dataset["tindih"];
        // Kejadiannya tetap bisa dipilih dari daftar.
        p.el.inert = tindih;
      }
    }
    label.sort((a, b) => (a.j.urutan ?? 0) - (b.j.urutan ?? 0));
    const isi: [number, number, number, number][] = penanda.map(([x, y, r]) => [
      x - r,
      y - r,
      x + r,
      y + r,
    ]);
    // Bagian yang tertutup panel tidak dipakai untuk label.
    const kiri = Math.max(0, this.geserTarget.x * 2);
    const bawah = this.tinggi + Math.min(0, this.geserTarget.y * 2);
    for (const { j, sx, sy } of label) {
      const w = j.el.offsetWidth / 2 + 5;
      const t = j.el.offsetHeight / 2 + 2;
      const boleh =
        // Di skala kota, nama tempat berasal dari petanya sendiri.
        this.kotaKuat < 0.4 && this.kini.jarak <= (j.sampai ?? Infinity);
      // Nama kota yang tertutup penanda digeser sedikit, bukan dihilangkan.
      const geser: readonly (readonly [number, number])[] =
        (j.urutan ?? 0) <= 30
          ? [[0, 0], [0, t + 16], [0, -t - 20], [w + 16, 0], [-w - 16, 0], [w + 16, t + 12], [-w - 16, t + 12]] // prettier-ignore
          : [[0, 0]];
      const kotak = ([dx, dy]: readonly [number, number]) =>
        [sx + dx - w, sy + dy - t, sx + dx + w, sy + dy + t] as const;
      const pilih = !boleh
        ? undefined
        : geser.find((d) => {
            const k = kotak(d);
            return (
              k[0] > kiri &&
              k[2] < this.lebar &&
              k[1] > 0 &&
              k[3] < bawah &&
              !isi.some((o) => k[0] < o[2] && k[2] > o[0] && k[1] < o[3] && k[3] > o[1])
            );
          });
      const muat = pilih !== undefined;
      if (muat) {
        isi.push([...kotak(pilih)]);
        j.el.style.margin = `${pilih[1]}px 0 0 ${pilih[0]}px`;
      }
      if (this.labelTampil.get(j.el) !== muat) {
        this.labelTampil.set(j.el, muat);
        j.el.dataset["tampil"] = muat ? "ya" : "tidak";
      }
    }
  }

  // --- Putaran gambar -----------------------------------------------------------------

  gambarUlang(): void {
    this.perlu = 2;
    if (this.tunda !== 0) {
      clearTimeout(this.tunda);
      this.tunda = 0;
    }
    if (this.rangka === 0 && this.aktif) {
      this.terakhir = 0;
      this.rangka = requestAnimationFrame(this.bingkai);
    }
  }

  setAktif(aktif: boolean): void {
    if (aktif === this.aktif) return;
    this.aktif = aktif;
    if (aktif) this.gambarUlang();
    else {
      cancelAnimationFrame(this.rangka);
      clearTimeout(this.tunda);
      this.rangka = this.tunda = 0;
    }
  }

  private readonly bingkai = (ms: number): void => {
    this.rangka = 0;
    // Bingkai pertama setelah jeda: selisihnya bukan ukuran laju GPU.
    const mentah =
      this.terakhir === 0 ? (this.arusJalan ? 1 / 30 : 1 / 60) : (ms - this.terakhir) / 1000;
    const jeda = this.terakhir === 0;
    this.arusJalan = false;
    this.terakhir = ms;
    const dt = Math.min(0.05, mentah);
    this.jam += dt;
    if (!jeda) this.ukurLaju(mentah);

    const sebelum = this.kini;
    if (this.terbang) {
      const t = Math.min(1, (this.jam - this.terbang.mulai) / this.terbang.lama);
      this.kini = antara(this.terbang.dari, this.terbang.ke, halus(t));
      if (t >= 1) this.terbang = undefined;
    } else if (!samaPose(this.kini, this.target)) {
      this.kini = susul(this.kini, this.target, dt, this.laju);
    }
    const g = 1 - Math.exp(-dt * 7);
    this.geserLayar = {
      x: this.geserLayar.x + (this.geserTarget.x - this.geserLayar.x) * g,
      y: this.geserLayar.y + (this.geserTarget.y - this.geserLayar.y) * g,
    };
    const geserSisa =
      Math.abs(this.geserLayar.x - this.geserTarget.x) +
      Math.abs(this.geserLayar.y - this.geserTarget.y);

    let bergerak = geserSisa > 0.3 || this.terbang !== undefined || !samaPose(sebelum, this.kini);

    if (this.tumbuhMulai >= 0) {
      const t = Math.min(1, (this.jam - this.tumbuhMulai) / 2.1);
      this.naik = 1 - (1 - t) ** 4;
      this.bersama["uTumbuh"]!.value = this.naik;
      if (t >= 1) this.tumbuhMulai = -1;
      bergerak = true;
    }
    bergerak = this.majukanGelombang() || bergerak;
    this.ratakan();

    const masihAntre = this.citra?.pasang() ?? false;
    const citraTuju = this.pakaiFoto ? 1 : 0;
    if (this.citraKuat !== citraTuju) {
      const d = citraTuju - this.citraKuat;
      this.citraKuat =
        this.tenang || Math.abs(d) < 0.01
          ? citraTuju
          : this.citraKuat + d * (1 - Math.exp(-dt * 4));
      bergerak = true;
    }
    this.bahanRelief.uniforms["uCitra"]!.value = this.citraKuat;
    bergerak = this.majukanKota(dt) || masihAntre || bergerak;

    const su = this.bahanRelief.uniforms["uSorotKuat"]!;
    const sorotTujuan = this.sorot >= 0 ? 1 : 0;
    if (Math.abs(this.sorotKuat - sorotTujuan) > 0.01) {
      this.sorotKuat += (sorotTujuan - this.sorotKuat) * (1 - Math.exp(-dt * 12));
      bergerak = true;
    }
    su.value = this.sorotKuat;
    if (this.bahanSorot) this.bahanSorot.opacity = this.sorotKuat;

    // Awan memudar saat didekati atau dilihat tegak lurus, supaya tidak menutupi peta.
    const awan =
      this.awanTampil *
      THREE.MathUtils.smoothstep(this.kini.jarak, 420, 760) *
      THREE.MathUtils.smoothstep(this.kini.miring, 0.3, 0.55);
    for (const b of this.bahanAwan) b.uniforms["uAda"]!.value = awan;
    // Awan menegak menghadap kamera supaya gradasinya tidak gepeng saat peta dimiringkan.
    for (const a of this.awan) {
      a.rotation.y = this.kini.azimut;
      a.rotation.x = -Math.PI / 2 + this.kini.miring * 0.85;
      a.position.y = 84 + Math.sin(this.jam * 0.6) * 2.5;
    }
    if (this.hujan) {
      const u = (this.hujan.material as THREE.ShaderMaterial).uniforms;
      u["uAda"]!.value = this.kini.miring > 0.2 ? 1 : 0;
      u["uLebih"]!.value = (this.lebih / LEBIH) * this.naik;
    }

    const tertutup = this.kotaKuat >= 1;
    const berarus =
      !tertutup &&
      !this.tenang &&
      (this.sungaiTampil || (this.hujanTampil && this.area.length > 0));
    if (berarus) {
      this.bahanRelief.uniforms["uWaktu"]!.value = this.jam;
      for (const { arus } of this.sungai.values()) arus.dashOffset = -this.jam * 7;
    }

    this.tempatkanKamera();
    if (bergerak || this.perlu > 0) {
      this.tempatkanJangkar();
      this.onGerak?.(this.kini);
    } else if (this.tataLabel > 0) {
      this.tataLabel = 0;
      this.tempatkanJangkar();
    }
    if (this.relief && !tertutup) this.renderer.render(this.adegan, this.kamera);
    if (this.perlu > 0) this.perlu--;

    if (bergerak || this.perlu > 0) this.rangka = requestAnimationFrame(this.bingkai);
    else if (berarus) {
      // Arus sungai dan hujan cukup 30 kali per detik; layar 165 Hz tidak perlu diikuti.
      this.terakhir = 0;
      this.tunda = window.setTimeout(() => {
        this.tunda = 0;
        this.arusJalan = true;
        this.rangka = requestAnimationFrame(this.bingkai);
      }, 24);
    } else this.terakhir = 0;
  };

  /** Menyamakan tinggi relief dan garis di atasnya dengan jarak pandang. */
  private ratakan(): void {
    this.lebih = lebihUntuk(this.kini.jarak);
    const f = this.lebih / LEBIH;
    this.bersama["uTinggi"]!.value = SATUAN_PER_METER * f;
    const skala = Math.max(this.naik * f, 0.001);
    for (const obj of this.benda.children) {
      if (obj instanceof LineSegments2 || obj === this.grupCuaca) obj.scale.y = skala;
    }
  }

  private majukanGelombang(): boolean {
    const u = this.bersama["uGelombang"]!.value as THREE.Vector4[];
    let ada = false;
    for (let i = 0; i < MAKS_GELOMBANG; i++) {
      const g = this.gelombang[i];
      const t = g ? (this.jam - g.mulai) / g.lama : 1;
      if (!g || t >= 1) {
        u[i]!.w = 0;
        continue;
      }
      ada = true;
      u[i]!.set(
        g.pusat.x,
        g.pusat.y,
        majuGelombang(t) * g.radius,
        Math.min(1, t * 9) * (1 - t) ** 0.8,
      );
    }
    if (this.guncang) {
      const t = Math.min(1, (this.jam - this.guncang.mulai) / this.guncang.lama);
      const v = this.bahanTitik.uniforms["uGuncang"]!.value as THREE.Vector4;
      v.z = majuGelombang(t) * v.w + (t >= 1 ? 80 : 0);
      if (t >= 1) this.guncang = undefined;
      ada = true;
    }
    return ada;
  }

  /** Lapor lambat hanya bila 2 detik berturut-turut di bawah 30 bingkai per detik. */
  private ukurLaju(dt: number): void {
    // Membangun peta kota sempat menahan bingkai; itu bukan tanda perangkat lemah.
    if (this.jedaUkur > 0) {
      this.jedaUkur -= dt;
      return;
    }
    if (dt > 0.5 || this.tumbuhMulai >= 0) return;
    this.bingkaiDihitung += dt;
    this.bingkaiLambat =
      dt > 1 / 30 ? this.bingkaiLambat + dt : Math.max(0, this.bingkaiLambat - dt * 2);
    if (this.bingkaiLambat > 2 && this.bingkaiDihitung > 4) {
      this.bingkaiLambat = 0;
      this.bingkaiDihitung = 0;
      this.onLambat?.(1 / dt);
    }
  }

  hancur(): void {
    this.setAktif(false);
    this.jangkar.clear();
    this.citra?.hancur();
    this.adegan.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.LineSegments) {
        (o.geometry as THREE.BufferGeometry).dispose();
      }
    });
    this.renderer.dispose();
  }
}
