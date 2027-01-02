import type { Adegan, TitikPeta } from "./adegan";
import type { Titik } from "./geo";
import { JARAK_MAKS, type Pose } from "./kamera";

export interface PendengarKendali {
  arah?: (t: TitikPeta | undefined, layar: Titik) => void;
  klik?: (t: TitikPeta, layar: Titik) => void;
  mulai?: () => void;
}

const SERET_MIN = 5;
/** Jeda sebelum klik dianggap tunggal; klik ganda berarti mendekat, bukan memilih tempat. */
const JEDA_KLIK = 230;
/** Jendela pengukuran kecepatan seret, dan laju pengereman luncurannya. */
const JENDELA_LUNCUR = 90;
const LAJU_LUNCUR = 4.2;

/**
 * Sasaran luncuran setelah seret dilepas: titik berhenti bila kecepatannya meluruh dengan
 * laju `LAJU_LUNCUR`, dibatasi supaya sentakan kecil tidak melempar peta ke provinsi lain.
 */
export function luncuran(
  jejak: readonly { readonly saat: number; readonly x: number; readonly y: number }[],
  kini: number,
  jarak: number,
): Titik | undefined {
  const baru = jejak.filter((j) => kini - j.saat <= JENDELA_LUNCUR);
  const [a, b] = [baru[0], baru.at(-1)];
  if (!a || !b || b.saat - a.saat < 12) return undefined;
  const dt = (b.saat - a.saat) / 1000;
  const [vx, vy] = [(b.x - a.x) / dt, (b.y - a.y) / dt];
  const laju = Math.hypot(vx, vy);
  // Lebih lambat dari ini, pengguna sedang menaruh peta, bukan melemparnya.
  if (laju < jarak * 0.12) return undefined;
  const maks = jarak * 0.55;
  const k = Math.min(1 / LAJU_LUNCUR, maks / laju);
  return { x: vx * k, y: vy * k };
}

/**
 * Gerakan tangan di atas peta: seret untuk menggeser, klik kanan atau Shift+seret untuk
 * memutar, roda dan cubit untuk mendekat ke titik di bawah kursor, panah dan +/− di
 * papan ketik. Mengembalikan fungsi pelepas.
 */
export function pasangKendali(
  el: HTMLElement,
  adegan: Adegan,
  dengar: PendengarKendali,
): () => void {
  const jari = new Map<number, Titik>();
  let pegang: Titik | undefined;
  let awal: { titik: Titik; pose: Pose; putar: boolean; geser: boolean } | undefined;
  let cubit: { jarak: number; sudut: number; pose: Pose; pegang: Titik | undefined } | undefined;
  /** Jejak pusat pandang selama seret, untuk luncuran. */
  let jejak: { saat: number; x: number; y: number }[] = [];
  let tungguKlik: ReturnType<typeof setTimeout> | undefined;
  const tengah = (a: Titik, b: Titik): Titik => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

  const lokal = (e: { clientX: number; clientY: number }): Titik => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const dekat = (titik: Titik, kali: number, laju: number) => {
    const p = adegan.pose;
    const g = adegan.bidang(titik.x, titik.y) ?? p;
    const jarak = Math.min(JARAK_MAKS, Math.max(adegan.jarakMin, p.jarak * kali));
    const s = 1 - jarak / p.jarak;
    adegan.keposisi({ ...p, jarak, x: p.x + (g.x - p.x) * s, y: p.y + (g.y - p.y) * s }, laju);
  };

  const turun = (e: PointerEvent) => {
    if (e.target !== el) return;
    el.setPointerCapture(e.pointerId);
    const t = lokal(e);
    jari.set(e.pointerId, t);
    dengar.mulai?.();
    if (jari.size === 2) {
      const [a, b] = [...jari.values()] as [Titik, Titik];
      cubit = {
        jarak: Math.hypot(a.x - b.x, a.y - b.y),
        sudut: Math.atan2(b.y - a.y, b.x - a.x),
        pose: adegan.pose,
        pegang: adegan.bidang((a.x + b.x) / 2, (a.y + b.y) / 2),
      };
      awal = undefined;
      return;
    }
    pegang = adegan.bidang(t.x, t.y);
    jejak = [];
    awal = {
      titik: t,
      pose: adegan.pose,
      putar: e.button === 2 || e.shiftKey || e.ctrlKey,
      geser: false,
    };
  };
  const gerak = (e: PointerEvent) => {
    const t = lokal(e);
    if (!jari.has(e.pointerId)) {
      if (e.pointerType === "mouse" && e.target === el) dengar.arah?.(adegan.ambil(t.x, t.y), t);
      return;
    }
    jari.set(e.pointerId, t);
    if (cubit && jari.size === 2) {
      const [a, b] = [...jari.values()] as [Titik, Titik];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const sudut = Math.atan2(b.y - a.y, b.x - a.x);
      const p = adegan.pose;
      const jarak = Math.min(
        JARAK_MAKS,
        Math.max(adegan.jarakMin, (cubit.pose.jarak * cubit.jarak) / Math.max(d, 1)),
      );
      // Tempat di antara dua jari tetap di antara dua jari, juga saat keduanya bergeser.
      const m = tengah(a, b);
      const g = adegan.bidang(m.x, m.y);
      const s = 1 - jarak / p.jarak;
      const pusat =
        g && cubit.pegang
          ? {
              x: p.x + (g.x - p.x) * s + (cubit.pegang.x - g.x) * 0.5,
              y: p.y + (g.y - p.y) * s + (cubit.pegang.y - g.y) * 0.5,
            }
          : { x: p.x, y: p.y };
      adegan.keposisi(
        { ...cubit.pose, ...pusat, jarak, azimut: cubit.pose.azimut - (sudut - cubit.sudut) },
        18,
      );
      return;
    }
    if (!awal) return;
    const [dx, dy] = [t.x - awal.titik.x, t.y - awal.titik.y];
    if (!awal.geser && Math.hypot(dx, dy) < SERET_MIN) return;
    if (!awal.geser) {
      awal.geser = true;
      el.dataset["seret"] = "ya";
      dengar.arah?.(undefined, t);
    }
    if (awal.putar) {
      adegan.keposisi(
        {
          ...awal.pose,
          azimut: awal.pose.azimut - dx * 0.006,
          miring: awal.pose.miring - dy * 0.005,
        },
        14,
      );
      return;
    }
    const kini = adegan.bidang(t.x, t.y);
    if (!pegang || !kini) return;
    const p = adegan.pose;
    // Titik yang dipegang tetap di bawah jari.
    const x = p.x + (pegang.x - kini.x) * 0.5;
    const y = p.y + (pegang.y - kini.y) * 0.5;
    jejak.push({ saat: e.timeStamp, x, y });
    if (jejak.length > 24) jejak.shift();
    adegan.keposisi({ ...p, x, y }, 22);
  };
  const naik = (e: PointerEvent) => {
    if (!jari.delete(e.pointerId)) return;
    delete el.dataset["seret"];
    if (awal && !awal.geser && !awal.putar && e.type === "pointerup") {
      const titik = adegan.ambil(awal.titik.x, awal.titik.y);
      const layar = awal.titik;
      clearTimeout(tungguKlik);
      if (titik)
        tungguKlik = setTimeout(() => {
          dengar.klik?.(titik, layar);
        }, JEDA_KLIK);
    } else if (awal?.geser) {
      const p = adegan.pose;
      const l = awal.putar || adegan.tanpaGerak ? undefined : luncuran(jejak, e.timeStamp, p.jarak);
      adegan.keposisi(l ? { ...p, x: p.x + l.x, y: p.y + l.y } : p, l ? LAJU_LUNCUR : 7);
    }
    awal = undefined;
    cubit = undefined;
    const sisa = [...jari.values()][0];
    if (sisa) {
      pegang = adegan.bidang(sisa.x, sisa.y);
      awal = { titik: sisa, pose: adegan.pose, putar: false, geser: true };
    }
  };
  const roda = (e: WheelEvent) => {
    e.preventDefault();
    dengar.mulai?.();
    const d = Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode === 1 ? 30 : 1)));
    dekat(lokal(e), Math.exp(d * (e.ctrlKey ? 0.009 : 0.0022)), 10);
  };
  const ganda = (e: MouseEvent) => {
    clearTimeout(tungguKlik);
    dekat(lokal(e), e.shiftKey ? 1.9 : 0.5, 7);
  };
  const tombol = (e: KeyboardEvent) => {
    const p = adegan.pose;
    const langkah = p.jarak * 0.09;
    const geser = (kanan: number, bawah: number): Pose => ({
      ...p,
      x: p.x + Math.cos(p.azimut) * kanan + Math.sin(p.azimut) * bawah,
      y: p.y - Math.sin(p.azimut) * kanan + Math.cos(p.azimut) * bawah,
    });
    const aksi: Partial<Record<string, () => Pose>> = {
      ArrowLeft: () => (e.shiftKey ? { ...p, azimut: p.azimut - 0.2 } : geser(-langkah, 0)),
      ArrowRight: () => (e.shiftKey ? { ...p, azimut: p.azimut + 0.2 } : geser(langkah, 0)),
      ArrowUp: () => (e.shiftKey ? { ...p, miring: p.miring - 0.12 } : geser(0, -langkah)),
      ArrowDown: () => (e.shiftKey ? { ...p, miring: p.miring + 0.12 } : geser(0, langkah)),
      "+": () => ({ ...p, jarak: p.jarak * 0.75 }),
      "=": () => ({ ...p, jarak: p.jarak * 0.75 }),
      "-": () => ({ ...p, jarak: p.jarak / 0.75 }),
    };
    const ke = aksi[e.key];
    if (!ke) return;
    e.preventDefault();
    dengar.mulai?.();
    adegan.keposisi(ke(), 7);
  };
  const keluar = () => dengar.arah?.(undefined, { x: 0, y: 0 });
  const cegah = (e: Event) => {
    e.preventDefault();
  };

  el.addEventListener("pointerdown", turun);
  el.addEventListener("pointermove", gerak);
  el.addEventListener("pointerup", naik);
  el.addEventListener("pointercancel", naik);
  el.addEventListener("pointerleave", keluar);
  el.addEventListener("wheel", roda, { passive: false });
  el.addEventListener("dblclick", ganda);
  el.addEventListener("keydown", tombol);
  el.addEventListener("contextmenu", cegah);
  return () => {
    clearTimeout(tungguKlik);
    el.removeEventListener("pointerdown", turun);
    el.removeEventListener("pointermove", gerak);
    el.removeEventListener("pointerup", naik);
    el.removeEventListener("pointercancel", naik);
    el.removeEventListener("pointerleave", keluar);
    el.removeEventListener("wheel", roda);
    el.removeEventListener("dblclick", ganda);
    el.removeEventListener("keydown", tombol);
    el.removeEventListener("contextmenu", cegah);
  };
}
