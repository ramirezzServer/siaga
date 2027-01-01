import { keLatLon, LEBAR, TINGGI } from "./geo";

/** Cara pandang: titik yang dilihat, jarak, arah mata angin, dan kemiringan (0 = tegak lurus). */
export interface Pose {
  readonly x: number;
  readonly y: number;
  readonly jarak: number;
  readonly azimut: number;
  readonly miring: number;
}

/** Batas terdekat relief; lebih dekat dari ini piksel 300 m-nya terlihat. */
export const JARAK_MIN = 70;
/** Batas terdekat bila peta kota tersedia: kira-kira satu blok rumah. */
export const JARAK_MIN_KOTA = 2.6;
export const JARAK_MAKS = 2400;
const MIRING_MAKS = 1.15;

export const poseAwal: Pose = { x: 540, y: 425, jarak: 1180, azimut: 0, miring: 0.62 };

/** Relief dilebih-lebihkan 5,5 kali supaya gunung terbaca dari ketinggian provinsi. */
export const LEBIH = 5.5;
/** Di skala kota medan hampir apa adanya. */
export const LEBIH_KOTA = 1.5;
/** Peta kota mulai dimuat, mulai terlihat, dan menggantikan relief sepenuhnya. */
export const JARAK_MUAT_KOTA = 420;
const KOTA_MULAI = 250;
const KOTA_PENUH = 160;

const jepit = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const halus = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const campur = (a: number, b: number, t: number) => a + (b - a) * t;

export function jepitPose(p: Pose, jarakMin = JARAK_MIN): Pose {
  return {
    x: jepit(p.x, 20, LEBAR - 20),
    y: jepit(p.y, 20, TINGGI - 20),
    jarak: jepit(p.jarak, jarakMin, JARAK_MAKS),
    azimut: p.azimut,
    miring: jepit(p.miring, 0, MIRING_MAKS),
  };
}

const landai = (a: number, b: number, v: number) => {
  const t = jepit((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Relief merata selagi didekati, sampai sama dengan medan peta kota saat keduanya bertukar. */
export function lebihUntuk(jarak: number): number {
  return LEBIH_KOTA + (LEBIH - LEBIH_KOTA) * landai(KOTA_MULAI, 640, jarak);
}

/** Seberapa terlihat peta kota di jarak ini: 0 hanya relief, 1 hanya peta kota. */
export function bobotKota(jarak: number): number {
  return 1 - landai(Math.log(KOTA_PENUH), Math.log(KOTA_MULAI), Math.log(jarak));
}

/**
 * Pose relief sebagai kamera MapLibre. Keduanya memakai sudut pandang FOV yang sama dan
 * jarak kamera yang sama ke titik pusat, jadi gambarnya berimpit tanpa penyetelan.
 */
export function keKameraKota(p: Pose, tinggiLayar: number) {
  const { lat, lon } = keLatLon(p.x, p.y);
  const perPiksel = (2 * Math.tan((FOV * Math.PI) / 360) * p.jarak) / tinggiLayar;
  return {
    center: [lon, lat] as [number, number],
    // Peta relief = piksel dunia zoom 9 berubin 256, setara zoom 8 MapLibre (ubin 512).
    zoom: 8 - Math.log2(perPiksel),
    pitch: (p.miring * 180) / Math.PI,
    bearing: (-p.azimut * 180) / Math.PI,
  };
}

/**
 * Pose di antara dua pose. Perpindahan jauh ditarik mundur dulu di tengah jalan, supaya
 * pengguna sempat melihat ke arah mana peta bergerak.
 */
export function antara(a: Pose, b: Pose, t: number): Pose {
  const geser = Math.hypot(b.x - a.x, b.y - a.y);
  const puncak = Math.max(0, geser * 1.5 - Math.max(a.jarak, b.jarak));
  const log = Math.exp(campur(Math.log(a.jarak), Math.log(b.jarak), t));
  return {
    x: campur(a.x, b.x, t),
    y: campur(a.y, b.y, t),
    jarak: log + puncak * Math.sin(Math.PI * t) * 0.6,
    azimut: campur(a.azimut, b.azimut, t),
    miring: campur(a.miring, b.miring, t),
  };
}

/** Mendekati target secara eksponensial; hasilnya sama untuk laju bingkai berapa pun. */
export function susul(kini: Pose, target: Pose, dt: number, laju: number): Pose {
  const t = 1 - Math.exp(-dt * laju);
  return {
    x: campur(kini.x, target.x, t),
    y: campur(kini.y, target.y, t),
    jarak: Math.exp(campur(Math.log(kini.jarak), Math.log(target.jarak), t)),
    azimut: campur(kini.azimut, target.azimut, t),
    miring: campur(kini.miring, target.miring, t),
  };
}

export function samaPose(a: Pose, b: Pose): boolean {
  return (
    Math.abs(a.x - b.x) < 0.02 &&
    Math.abs(a.y - b.y) < 0.02 &&
    Math.abs(a.jarak / b.jarak - 1) < 2e-4 &&
    Math.abs(a.azimut - b.azimut) < 1e-4 &&
    Math.abs(a.miring - b.miring) < 1e-4
  );
}

/** Jarak kamera supaya lingkaran berjari-jari `radius` (px) muat di layar. */
export function jarakUntuk(radius: number, aspek: number): number {
  return jepit((radius / Math.tan((FOV * Math.PI) / 360) / Math.min(1, aspek)) * 1.15, 130, 1500);
}

export const FOV = 30;
