import { Map as PetaMapLibre, setWorkerUrl } from "maplibre-gl";

import { keLatLon, kePeta, type Titik } from "@/relief/geo";
import { FOV, keKameraKota, type Pose } from "@/relief/kamera";

import { ALAMAT_OSM, gayaKota, type KeadaanKota } from "./gaya";

setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);

/**
 * Peta skala kota: jalan dan bangunan OpenStreetMap di atas medan dan citra yang sama
 * dengan relief. Tidak punya kendali sendiri; kameranya selalu mengikuti pose adegan.
 */
export class PetaKota {
  private readonly peta: PetaMapLibre;
  private pasang = 0;
  private basi = true;
  private terakhir = "";

  constructor(
    private readonly wadah: HTMLElement,
    private keadaan: KeadaanKota,
    pose: Pose,
    pikselRatio: number,
    gagal: () => void,
  ) {
    this.peta = new PetaMapLibre({
      container: wadah,
      style: gayaKota(keadaan),
      interactive: false,
      attributionControl: false,
      maxPitch: 80,
      maxZoom: 19,
      pixelRatio: pikselRatio,
      fadeDuration: 180,
      canvasContextAttributes: { antialias: !keadaan.ringan },
      ...keKameraKota(pose, wadah.clientHeight || 1),
    });
    this.peta.setVerticalFieldOfView(FOV);
    // Kanvasnya hanya gambar; kendali dan nama untuk pembaca layar ada di kanvas relief.
    this.peta.getCanvas().tabIndex = -1;
    this.peta.getCanvas().setAttribute("aria-hidden", "true");
    this.peta.on("render", () => {
      this.basi = false;
    });
    // Ubin yang gagal tidak menghentikan peta. Daftar sumber OpenFreeMap yang gagal
    // berarti tidak akan ada jalan sama sekali.
    this.peta.on("error", (e) => {
      console.warn("peta kota:", e.error.message);
      const { message: pesan } = e.error;
      if (pesan.includes(ALAMAT_OSM) && !pesan.includes(`${ALAMAT_OSM}/`)) gagal();
    });
  }

  ubah(sebagian: Partial<KeadaanKota>): void {
    this.keadaan = { ...this.keadaan, ...sebagian };
    // Beberapa perubahan dalam satu langkah React cukup dipasang sekali.
    clearTimeout(this.pasang);
    this.pasang = window.setTimeout(() => {
      this.peta.setStyle(gayaKota(this.keadaan));
    }, 0);
  }

  setPiksel(rasio: number): void {
    this.peta.setPixelRatio(rasio);
  }

  /** Jalan dan medan di pandangan saat ini sudah lengkap. Citra boleh menyusul. */
  get termuat(): boolean {
    if (this.basi || !this.peta.getSource("osm")) return false;
    return (
      this.peta.isSourceLoaded("osm") &&
      (this.keadaan.ringan || this.peta.isSourceLoaded("ketinggian"))
    );
  }

  /** `serentak`: gambar sekarang juga, supaya seirama dengan penanda di atasnya. */
  ikuti(pose: Pose, geser: Titik, serentak: boolean): void {
    const { clientHeight: tinggi } = this.wadah;
    const kunci = `${pose.x} ${pose.y} ${pose.jarak} ${pose.azimut} ${pose.miring} ${geser.x} ${geser.y} ${tinggi}`;
    if (kunci === this.terakhir || tinggi === 0) return;
    this.terakhir = kunci;
    this.basi = true;
    this.peta.jumpTo({
      ...keKameraKota(pose, tinggi),
      padding: {
        left: Math.max(0, geser.x * 2),
        right: Math.max(0, -geser.x * 2),
        top: Math.max(0, geser.y * 2),
        bottom: Math.max(0, -geser.y * 2),
      },
    });
    if (serentak) this.peta.redraw();
  }

  tampil(bobot: number): void {
    this.wadah.style.opacity = bobot.toFixed(3);
    this.wadah.style.visibility = bobot > 0.002 ? "visible" : "hidden";
  }

  kePeta(layar: Titik): Titik {
    const { lat, lng } = this.peta.unproject([layar.x, layar.y]);
    return kePeta(lat, lng);
  }

  keLayar(t: Titik): Titik {
    const { lat, lon } = keLatLon(t.x, t.y);
    return this.peta.project([lon, lat]);
  }

  hancur(): void {
    clearTimeout(this.pasang);
    this.peta.remove();
  }
}
