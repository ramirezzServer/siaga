import type { Adegan, TitikPeta } from "./adegan";
import type { Titik } from "./geo";
import { JARAK_MAKS, JARAK_MIN, type Pose } from "./kamera";

export interface PendengarKendali {
  arah?: (t: TitikPeta | undefined, layar: Titik) => void;
  klik?: (t: TitikPeta, layar: Titik) => void;
  mulai?: () => void;
}

const SERET_MIN = 5;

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
  let cubit: { jarak: number; sudut: number; pose: Pose } | undefined;

  const lokal = (e: { clientX: number; clientY: number }): Titik => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const dekat = (titik: Titik, kali: number, laju: number) => {
    const p = adegan.pose;
    const g = adegan.bidang(titik.x, titik.y) ?? p;
    const jarak = Math.min(JARAK_MAKS, Math.max(JARAK_MIN, p.jarak * kali));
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
      };
      awal = undefined;
      return;
    }
    pegang = adegan.bidang(t.x, t.y);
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
      adegan.keposisi(
        {
          ...cubit.pose,
          jarak: (cubit.pose.jarak * cubit.jarak) / d,
          azimut: cubit.pose.azimut - (sudut - cubit.sudut),
        },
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
    adegan.keposisi(
      { ...p, x: p.x + (pegang.x - kini.x) * 0.5, y: p.y + (pegang.y - kini.y) * 0.5 },
      22,
    );
  };
  const naik = (e: PointerEvent) => {
    if (!jari.delete(e.pointerId)) return;
    delete el.dataset["seret"];
    if (awal && !awal.geser && !awal.putar && e.type === "pointerup") {
      const titik = adegan.ambil(awal.titik.x, awal.titik.y);
      if (titik) dengar.klik?.(titik, awal.titik);
    } else if (awal?.geser) {
      adegan.keposisi(adegan.pose, 7);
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
