"use client";

import type { Tema } from "@siaga/ui";
import { LazyMotion, MotionConfig } from "motion/react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type { Citra } from "@/kota/gaya";
import type { PetaKota } from "@/kota/kota";
import { useJalur } from "@/lib/tautan";
import type { Adegan, Jangkar, Mutu } from "@/relief/adegan";
import { kePeta } from "@/relief/geo";
import { muatWilayah, type Wilayah } from "@/relief/data";

import { Atribusi } from "./atribusi";
import { PetaDatar } from "./peta-datar";

/** Fitur animasi (tarik, tata letak) diunduh setelah halaman hidup; menghemat JS awal. */
const fiturGerak = () => import("./fitur-gerak").then((f) => f.default);

export type PilihanMutu = "otomatis" | Mutu;

interface IsiPanggung {
  readonly adegan: Adegan | undefined;
  readonly kanvas: HTMLCanvasElement | null;
  /** Relief tidak bisa dipakai (tanpa WebGL2 atau gagal dimuat); peta datar menggantikan. */
  readonly datar: boolean;
  readonly wilayah: Wilayah | undefined;
  readonly tema: Tema;
  readonly citra: Citra;
  readonly mutu: PilihanMutu;
  readonly mutuNyata: Mutu;
  readonly kabar: string;
  setTema: (t: Tema) => void;
  setCitra: (c: Citra) => void;
  setMutu: (m: PilihanMutu) => void;
}

const Konteks = createContext<IsiPanggung | undefined>(undefined);

export function usePanggung(): IsiPanggung {
  const isi = useContext(Konteks);
  if (!isi) throw new Error("usePanggung dipakai di luar Panggung");
  return isi;
}

const poseHangat = { ...kePeta(-6.9175, 107.6098), jarak: 9, azimut: 0, miring: 0.9 };

const simpan = (kunci: string, nilai: string) => {
  try {
    localStorage.setItem(kunci, nilai);
  } catch {
    // Mode privat: pilihan hanya berlaku selama halaman terbuka.
  }
};
const baca = (kunci: string): string | null => {
  try {
    return localStorage.getItem(kunci);
  } catch {
    return null;
  }
};

/** Tebakan awal dari sinyal peramban; laju bingkai yang terukur tetap punya kata akhir. */
function tebakMutu(): Mutu {
  const n = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  const hemat = n.connection?.saveData === true || /2g|3g/.test(n.connection?.effectiveType ?? "");
  const memori = n.deviceMemory ?? 8;
  if (hemat || memori <= 2 || n.hardwareConcurrency <= 2) return "ringan";
  const hp = matchMedia("(pointer: coarse)").matches;
  return hp || memori <= 4 || n.hardwareConcurrency <= 4 ? "standar" : "ultra";
}

/**
 * Peta relief yang hidup di belakang semua halaman. Kanvasnya tidak pernah dibongkar
 * saat berpindah halaman, jadi dari landing ke peta ke detail kejadian kamera terbang
 * tanpa jeda muat. three.js diunduh setelah isi halaman tampil.
 */
export function Panggung({ children }: { children: ReactNode }) {
  const kanvasRef = useRef<HTMLCanvasElement>(null);
  const kotaRef = useRef<HTMLDivElement>(null);
  const [kanvas, setKanvas] = useState<HTMLCanvasElement | null>(null);
  const [adegan, setAdegan] = useState<Adegan>();
  const [datar, setDatar] = useState(false);
  const [wilayah, setWilayah] = useState<Wilayah>();
  const [tema, aturTema] = useState<Tema>("siang");
  const [citra, aturCitra] = useState<Citra>("satelit");
  const [mutu, aturMutu] = useState<PilihanMutu>("otomatis");
  const [mutuNyata, setMutuNyata] = useState<Mutu>("standar");
  const [kabar, setKabar] = useState("");
  const jalur = useJalur();
  const perluPeta = !jalur.startsWith("/kit");
  const interaktif = jalur.startsWith("/peta") || jalur.startsWith("/kejadian");

  useEffect(() => {
    const t = baca("siaga.tema");
    if (t === "malam") aturTema("malam");
    if (baca("siaga.citra") === "lukisan") aturCitra("lukisan");
    const m = baca("siaga.mutu");
    if (m === "ringan" || m === "standar" || m === "ultra") aturMutu(m);
  }, []);

  useEffect(() => {
    document.documentElement.dataset["tema"] = tema;
    adegan?.setTema(tema);
  }, [tema, adegan]);

  useEffect(() => {
    const henti = new AbortController();
    const batal = () => henti.signal.aborted;
    let hidup: Adegan | undefined;
    const el = kanvasRef.current;
    if (!el || !perluPeta) return;
    const ukur = new ResizeObserver(() => hidup?.setUkuran(el.clientWidth, el.clientHeight));
    const lihat = () => hidup?.setAktif(!document.hidden);
    const mulai = async () => {
      const w = await muatWilayah();
      if (batal()) return;
      setWilayah(w);
      const tersimpan = baca("siaga.mutu");
      const awal: Mutu =
        tersimpan === "ringan" || tersimpan === "standar" || tersimpan === "ultra"
          ? tersimpan
          : tebakMutu();
      const { Adegan: Kelas } = await import("@/relief/adegan");
      if (batal()) return;
      const tenang = matchMedia("(prefers-reduced-motion: reduce)").matches;
      hidup = new Kelas(el, awal, tenang);
      hidup.setTema(baca("siaga.tema") === "malam" ? "malam" : "siang");
      hidup.setUkuran(el.clientWidth, el.clientHeight);
      ukur.observe(el);
      document.addEventListener("visibilitychange", lihat);
      await hidup.muat(w);
      if (batal()) return;
      setMutuNyata(awal);
      setAdegan(hidup);
      setKanvas(el);
    };
    mulai().catch((e: unknown) => {
      if (batal()) return;
      console.warn("relief tidak tersedia, memakai peta datar:", e);
      setDatar(true);
    });
    return () => {
      henti.abort();
      ukur.disconnect();
      document.removeEventListener("visibilitychange", lihat);
      hidup?.hancur();
      setAdegan(undefined);
      setKanvas(null);
    };
  }, [perluPeta]);

  // Beranda tetap lukisan: teksnya dirancang di atas warna itu, dan citra baru diunduh
  // saat peta dibuka.
  const foto = citra === "satelit" && interaktif;
  useEffect(() => {
    if (!adegan) return;
    adegan.onCitra = (tampil) => {
      document.documentElement.dataset["citra"] = tampil ? "satelit" : "lukisan";
    };
    adegan.setCitra(foto);
  }, [foto, adegan]);

  const ringan = mutuNyata === "ringan";
  // Peta kota hanya diunduh saat kamera mulai mendekat.
  useEffect(() => {
    const el = kotaRef.current;
    if (!adegan || !el) return;
    let batal = false;
    let kota: PetaKota | undefined;
    const lepas = () => {
      adegan.setKota(undefined);
      kota?.hancur();
      kota = undefined;
    };
    const gagal = (e?: unknown) => {
      if (batal) return;
      if (e) console.warn("peta kota tidak tersedia:", e);
      lepas();
      adegan.setKotaMungkin(false);
      setKabar("Peta jalan belum bisa dimuat. Peta relief tetap bisa dipakai.");
    };
    adegan.onDekat = () => {
      const mulai = async () => {
        const { PetaKota: Kelas } = await import("@/kota/kota");
        if (batal) return;
        // Dibuka di Bandung bila belum ada tujuan, supaya shader dan ubin pertamanya siap.
        const pose = adegan.pose.jarak < 420 ? adegan.pose : poseHangat;
        kota = new Kelas(
          el,
          adegan.keadaanKota,
          pose,
          adegan.pikselRatio,
          adegan.tanpaGerak,
          gagal,
        );
        adegan.setKota(kota);
      };
      mulai().catch(gagal);
    };
    return () => {
      batal = true;
      adegan.onDekat = undefined;
      lepas();
    };
    // Peta ringan dan rinci disusun berbeda sejak awal, jadi dibuat ulang saat berganti.
  }, [adegan, ringan]);
  useEffect(() => {
    if (!adegan) return;
    adegan.setKotaMungkin(interaktif);
    if (!interaktif || mutuNyata === "ringan") return;
    const t = setTimeout(() => {
      adegan.siapkanKota();
    }, 2600);
    return () => {
      clearTimeout(t);
    };
  }, [adegan, interaktif, mutuNyata]);

  // Turun satu tingkat saat perangkat tidak sanggup, kecuali pengguna memilih sendiri.
  useEffect(() => {
    if (!adegan) return;
    adegan.onLambat = () => {
      if (mutu !== "otomatis" || mutuNyata === "ringan") return;
      const turun: Mutu = mutuNyata === "ultra" ? "standar" : "ringan";
      adegan.setMutu(turun);
      setMutuNyata(turun);
      setKabar(`Detail peta diturunkan ke ${turun} supaya tetap lancar. Ubah di Tampilan.`);
    };
  }, [adegan, mutu, mutuNyata]);

  useEffect(() => {
    if (!kabar) return;
    const t = setTimeout(() => {
      setKabar("");
    }, 6000);
    return () => {
      clearTimeout(t);
    };
  }, [kabar]);

  const setTema = useCallback((t: Tema) => {
    aturTema(t);
    simpan("siaga.tema", t);
  }, []);
  const setCitra = useCallback((c: Citra) => {
    aturCitra(c);
    simpan("siaga.citra", c);
  }, []);
  const setMutu = useCallback(
    (m: PilihanMutu) => {
      aturMutu(m);
      simpan("siaga.mutu", m);
      const nyata = m === "otomatis" ? tebakMutu() : m;
      setMutuNyata(nyata);
      adegan?.setMutu(nyata);
    },
    [adegan],
  );

  const isi = useMemo<IsiPanggung>(
    () => ({
      adegan,
      kanvas,
      datar,
      wilayah,
      tema,
      citra,
      mutu,
      mutuNyata,
      kabar,
      setTema,
      setCitra,
      setMutu,
    }),
    [
      adegan,
      kanvas,
      datar,
      wilayah,
      tema,
      citra,
      mutu,
      mutuNyata,
      kabar,
      setTema,
      setCitra,
      setMutu,
    ],
  );

  return (
    <Konteks.Provider value={isi}>
      <LazyMotion features={fiturGerak} strict>
        <MotionConfig reducedMotion="user">
          <div
            className="panggung"
            data-siap={adegan !== undefined}
            data-interaktif={interaktif}
            hidden={!perluPeta}
          >
            {datar && wilayah && <PetaDatar wilayah={wilayah} />}
            <canvas
              ref={kanvasRef}
              tabIndex={interaktif && !datar ? 0 : -1}
              role="application"
              aria-label="Peta Jawa Barat. Panah untuk menggeser, plus dan minus untuk memperbesar, Shift dan panah untuk memutar. Semua kejadian juga ada di daftar."
              aria-hidden={!interaktif || datar}
            />
            <div ref={kotaRef} className="kota" />
            {interaktif && adegan && <Atribusi satelit={foto} />}
          </div>
          {children}
          <p className="kabar" role="status" data-ada={kabar !== ""}>
            {kabar}
          </p>
        </MotionConfig>
      </LazyMotion>
    </Konteks.Provider>
  );
}

/** Menempelkan elemen ke titik peta selama komponennya terpasang. */
export function useJangkar(posisi: Omit<Jangkar, "el">): (el: HTMLElement | null) => void {
  const { adegan } = usePanggung();
  const { x, y, angkat, urutan, sampai } = posisi;
  return useCallback(
    (el: HTMLElement | null) => {
      if (!el || !adegan) return;
      return adegan.pasangJangkar({
        el,
        x,
        y,
        ...(angkat === undefined ? {} : { angkat }),
        ...(urutan === undefined ? {} : { urutan }),
        ...(sampai === undefined ? {} : { sampai }),
      });
    },
    [adegan, x, y, angkat, urutan, sampai],
  );
}
