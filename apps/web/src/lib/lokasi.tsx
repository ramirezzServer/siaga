"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { usePanggung } from "@/panggung/panggung";
import type { Kelurahan } from "@/relief/data";

interface IsiLokasi {
  readonly lokasi: Kelurahan | undefined;
  setLokasi: (k: Kelurahan | undefined) => void;
}

const Konteks = createContext<IsiLokasi>({ lokasi: undefined, setLokasi: () => undefined });
const KUNCI = "siaga.lokasi";

/** Kelurahan pilihan pengguna; hanya disimpan di peramban ini. */
export function PenyediaLokasi({ children }: { children: ReactNode }) {
  const { wilayah } = usePanggung();
  const [lokasi, atur] = useState<Kelurahan>();

  useEffect(() => {
    if (!wilayah) return;
    try {
      const [kec, nama] = (localStorage.getItem(KUNCI) ?? "").split("|");
      const k = wilayah.kelurahan.find((x) => x.kodeKecamatan === kec && x.nama === nama);
      if (k) atur((lama) => lama ?? k);
    } catch {
      // Tanpa penyimpanan, pengguna memilih lagi.
    }
  }, [wilayah]);

  const setLokasi = useCallback((k: Kelurahan | undefined) => {
    atur(k);
    try {
      if (k) localStorage.setItem(KUNCI, `${k.kodeKecamatan}|${k.nama}`);
      else localStorage.removeItem(KUNCI);
    } catch {
      // Lihat di atas.
    }
  }, []);

  const isi = useMemo(() => ({ lokasi, setLokasi }), [lokasi, setLokasi]);
  return <Konteks.Provider value={isi}>{children}</Konteks.Provider>;
}

export const useLokasi = () => useContext(Konteks);
