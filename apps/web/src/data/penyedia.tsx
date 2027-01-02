"use client";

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

import { cianjur, sumber as sumberContoh, terkini, type Skenario } from "@/contoh/skenario";
import { tempelSungai, type Kejadian } from "@/lib/kejadian";
import { usePanggung } from "@/panggung/panggung";

import type { KeadaanSiaran, Siaran } from "./siaran";
import { dariRincian, gabung, relevan, ringkasSumber, type Sumber } from "./ubah";

const JAM = 3_600_000;
const RENTANG = 72 * JAM;
/** Siaran membawa perubahan; pengambilan berkala hanya jaring pengaman. */
const SEGARKAN = { tersambung: 5 * 60_000, lain: 60_000 } as const;
const SEREMPAK = 4;
/** Klien API dan siaran diunduh setelah halaman tampil, di luar JS awal. */
const jaringan = () => import("./jaringan");
const ALAMAT_SIARAN = process.env["NEXT_PUBLIC_REALTIME_URL"] ?? "http://localhost:8085";

/**
 * `memuat` belum ada jawaban, `live` dari core-api, `contoh` core-api tidak terjangkau.
 * Data contoh dan data live tidak pernah dicampur dalam satu tampilan.
 */
export type Keadaan = "memuat" | "live" | "contoh";

interface IsiData {
  readonly keadaan: Keadaan;
  readonly siaran: KeadaanSiaran;
  readonly skenario: readonly [Skenario, Skenario];
  readonly sumber: readonly Sumber[];
  /** Kejadian yang baru saja diumumkan siaran. */
  readonly baru: Kejadian | undefined;
  /** Mengambil rincian satu kejadian bila belum ada. */
  lengkapi: (id: string) => void;
}

const Konteks = createContext<IsiData | undefined>(undefined);

export function useData(): IsiData {
  const isi = useContext(Konteks);
  if (!isi) throw new Error("useData dipakai di luar PenyediaData");
  return isi;
}

/** Yang rinciannya langsung tampak di peta: poligon hujan, sungai, dan radius gempa. */
const perluRincian = (k: Kejadian, kini: number): boolean =>
  !k.lengkap && (Date.parse(k.expires_at) > kini || (k.kind === "quake" && k.level >= 2));

export function PenyediaData({ children }: { children: ReactNode }) {
  const [keadaan, setKeadaan] = useState<Keadaan>("memuat");
  const [siaran, setSiaran] = useState<KeadaanSiaran>("menyambung");
  const [kejadian, setKejadian] = useState<readonly Kejadian[]>([]);
  const [sumber, setSumber] = useState<readonly Sumber[]>([]);
  const [baru, setBaru] = useState<Kejadian>();
  const [kini, setKini] = useState(0);
  const sedang = useRef(new Set<string>());
  const { wilayah } = usePanggung();

  const pasangRincian = useCallback(async (id: string, signal?: AbortSignal) => {
    if (sedang.current.has(id)) return undefined;
    sedang.current.add(id);
    try {
      const { ambilRincian } = await jaringan();
      const d = await ambilRincian(id, signal);
      if (!d || d.status === "merged" || d.drill) {
        setKejadian((s) => s.filter((k) => k.id !== id));
        return undefined;
      }
      const k = dariRincian(d);
      if (!relevan(k)) return undefined;
      setKejadian((s) => {
        const ada = s.find((x) => x.id === id);
        // Jawaban lama bisa tiba setelah siaran membawa revisi yang lebih baru.
        if (ada && ada.revision > k.revision) return s;
        const sisa = s.filter((x) => x.id !== id);
        return [...sisa, k].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
      });
      return k;
    } finally {
      sedang.current.delete(id);
    }
  }, []);

  useEffect(() => {
    const henti = new AbortController();
    const { signal } = henti;
    let jam: ReturnType<typeof setTimeout> | undefined;
    let sambungan: Siaran | undefined;
    let tersambung = false;

    const segarkan = async () => {
      clearTimeout(jam);
      try {
        const saat = Date.now();
        const batas = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
        const { ambilFeed, ambilSumber, Siaran: KelasSiaran } = await jaringan();
        const [feed, status] = await Promise.all([
          ambilFeed(saat - RENTANG, batas),
          // Status sumber yang gagal tidak boleh menahan kejadian.
          ambilSumber(batas).catch(() => undefined),
        ]);
        const sah = feed.filter((s) => s.status !== "merged" && !s.drill);
        setKejadian((lama) => gabung(lama, sah).filter(relevan));
        if (status) setSumber(ringkasSumber(status.items, Date.parse(status.generated_at)));
        setKini(saat);
        setKeadaan("live");
        sambungan ??= new KelasSiaran(ALAMAT_SIARAN, {
          keadaan: (k) => {
            tersambung = k === "tersambung";
            setSiaran(k);
          },
          siap: (ulang) => {
            if (ulang) void segarkan();
          },
          kejadian: (p) => {
            if (!p.hazardId) return;
            pasangRincian(p.hazardId, signal)
              .then((k) => {
                setKini(Date.now());
                if (k && p.change === "CHANGE_CREATED") setBaru(k);
              })
              .catch(() => undefined);
          },
        });
      } catch {
        if (signal.aborted) return;
        // Yang sudah tampil dibiarkan; contoh hanya dipakai bila data live belum pernah ada.
        setKeadaan((k) => (k === "live" ? k : "contoh"));
      }
      if (!signal.aborted)
        jam = setTimeout(() => void segarkan(), tersambung ? SEGARKAN.tersambung : SEGARKAN.lain);
    };
    void segarkan();
    const detak = setInterval(() => {
      setKini((k) => (k === 0 ? 0 : Date.now()));
    }, 30_000);
    const kembali = () => {
      if (!document.hidden) void segarkan();
    };
    document.addEventListener("visibilitychange", kembali);
    return () => {
      henti.abort();
      clearTimeout(jam);
      clearInterval(detak);
      document.removeEventListener("visibilitychange", kembali);
      sambungan?.hancur();
    };
  }, [pasangRincian]);

  // Rincian menyusul sedikit demi sedikit, yang terbaru lebih dulu.
  const antrean = kejadian.filter((k) => perluRincian(k, kini)).map((k) => k.id);
  const kunciAntrean = antrean.slice(0, SEREMPAK).join();
  useEffect(() => {
    if (kunciAntrean === "") return;
    for (const id of kunciAntrean.split(","))
      pasangRincian(id).catch(() => {
        // Ditandai lengkap tanpa isi supaya tidak diminta terus; revisi berikutnya mencoba lagi.
        setKejadian((s) => s.map((k) => (k.id === id ? { ...k, lengkap: true } : k)));
      });
  }, [kunciAntrean, pasangRincian]);

  const lengkapi = useCallback(
    (id: string) => {
      if (kejadian.some((k) => k.id === id && !k.lengkap && !k.contoh))
        pasangRincian(id).catch(() => undefined);
    },
    [kejadian, pasangRincian],
  );

  const isi = useMemo<IsiData>(() => {
    const live: Skenario = {
      id: "live",
      mulai: kini - RENTANG,
      selesai: kini,
      kejadian: wilayah ? kejadian.map((k) => tempelSungai(k, wilayah.sungai)) : kejadian,
    };
    return {
      keadaan,
      siaran,
      skenario: [keadaan === "contoh" ? terkini : live, cianjur],
      sumber: keadaan === "contoh" ? sumberContoh : sumber,
      baru,
      lengkapi,
    };
  }, [keadaan, siaran, kejadian, kini, sumber, baru, lengkapi, wilayah]);

  return <Konteks.Provider value={isi}>{children}</Konteks.Provider>;
}
