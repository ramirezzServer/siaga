import * as THREE from "three";

import { EOX } from "@/kota/gaya";

import { LEBAR, POTONG, TINGGI, UBIN_X, UBIN_Y } from "./geo";

/** Sisi lembar 4 x 4 ubin zoom 9, px. */
const PETAK = 1024;
const SEREMPAK = 8;

export interface Ubin {
  readonly z: number;
  readonly kolom: number;
  readonly baris: number;
  /** Letak di tekstur, px. */
  readonly x: number;
  readonly y: number;
}

/**
 * Ubin yang menutupi lembar relief di `zoom`. `perlu` menerima kotak ubin dalam koordinat
 * peta (x0, y0, x1, y1) supaya laut dan provinsi tetangga tidak ikut diunduh tajam.
 */
export function daftarUbin(
  zoom: number,
  perlu: (x0: number, y0: number, x1: number, y1: number) => boolean,
): Ubin[] {
  const kali = 2 ** (zoom - 9);
  const sisi = 256 / kali;
  const hasil: (Ubin & { jauh: number })[] = [];
  for (let j = 0; j < PETAK / sisi; j++) {
    for (let i = 0; i < PETAK / sisi; i++) {
      const [x0, y0] = [i * sisi, j * sisi - POTONG];
      if (y0 + sisi <= 0 || y0 >= TINGGI) continue;
      if (!perlu(x0, y0, x0 + sisi, y0 + sisi)) continue;
      hasil.push({
        z: zoom,
        kolom: UBIN_X * kali + i,
        baris: UBIN_Y * kali + j,
        x: i * 256,
        y: j * 256,
        jauh: Math.hypot(x0 + sisi / 2 - LEBAR / 2, y0 + sisi / 2 - TINGGI / 2),
      });
    }
  }
  return hasil.sort((a, b) => a.jauh - b.jauh);
}

/**
 * Citra Sentinel-2 untuk relief: lembar dasar zoom 9 dulu, lalu ubin tajam dari tengah ke
 * tepi. Ubin yang belum datang transparan, jadi lembar dasarnya yang terlihat.
 */
export class CitraSatelit {
  readonly dasar = this.tekstur(PETAK);
  readonly tajam: THREE.Texture;
  /** Lembar dasar sudah cukup untuk ditampilkan. */
  siap = false;
  private readonly henti = new AbortController();
  private antre: { gambar: ImageBitmap; ubin: Ubin; tujuan: THREE.Texture }[] = [];

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly zoom: number,
    private readonly perlu: (x0: number, y0: number, x1: number, y1: number) => boolean,
    private readonly kabari: () => void,
  ) {
    this.tajam = zoom > 9 ? this.tekstur(PETAK * 2 ** (zoom - 9)) : this.dasar;
    void this.muat();
  }

  private tekstur(sisi: number): THREE.DataTexture {
    const t = new THREE.DataTexture(null, sisi, sisi);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    // Hanya memesan ruang; isinya disalin ubin demi ubin.
    t.source.dataReady = false;
    t.needsUpdate = true;
    return t;
  }

  private async muat(): Promise<void> {
    this.dasar.anisotropy = this.tajam.anisotropy = 4;
    this.renderer.initTexture(this.dasar);
    if (this.tajam !== this.dasar) this.renderer.initTexture(this.tajam);
    const berhasil = await this.ambil(
      daftarUbin(9, () => true),
      this.dasar,
    );
    // Sumber mati: tetap lukisan, tanpa lubang setengah jadi.
    if (this.henti.signal.aborted || berhasil === 0) return;
    this.siap = true;
    this.kabari();
    if (this.tajam !== this.dasar) await this.ambil(daftarUbin(this.zoom, this.perlu), this.tajam);
  }

  private async ambil(daftar: readonly Ubin[], tujuan: THREE.Texture): Promise<number> {
    const sisa = [...daftar];
    let berhasil = 0;
    const kerja = async () => {
      for (let u = sisa.shift(); u && !this.henti.signal.aborted; u = sisa.shift()) {
        try {
          const r = await fetch(`${EOX}/${u.z}/${u.baris}/${u.kolom}.jpg`, {
            signal: this.henti.signal,
          });
          if (!r.ok) continue;
          const gambar = await createImageBitmap(await r.blob(), { colorSpaceConversion: "none" });
          this.antre.push({ gambar, ubin: u, tujuan });
          berhasil++;
          this.kabari();
        } catch {
          // Satu ubin hilang hanya membuat petaknya kurang tajam.
        }
      }
    };
    await Promise.all(Array.from({ length: SEREMPAK }, kerja));
    return berhasil;
  }

  /** Dipanggil tiap bingkai; paling banyak empat ubin supaya animasi tidak tersendat. */
  pasang(): boolean {
    const giliran = this.antre.splice(0, 4);
    giliran.forEach(({ gambar, ubin, tujuan }, i) => {
      const asal = new THREE.Texture(gambar);
      asal.flipY = false;
      asal.generateMipmaps = false;
      asal.minFilter = THREE.LinearFilter;
      asal.needsUpdate = true;
      // Mipmap dihitung sekali per tekstur tiap bingkai, di ubin terakhirnya.
      tujuan.generateMipmaps = !giliran.slice(i + 1).some((g) => g.tujuan === tujuan);
      this.renderer.copyTextureToTexture(asal, tujuan, null, new THREE.Vector2(ubin.x, ubin.y));
      asal.dispose();
      gambar.close();
    });
    return this.antre.length > 0;
  }

  hancur(): void {
    this.henti.abort();
    for (const { gambar } of this.antre) gambar.close();
    this.antre = [];
    this.dasar.dispose();
    this.tajam.dispose();
  }
}
