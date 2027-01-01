"use client";

import { useEffect, useMemo, useState } from "react";

import { daftarTerdampak, type Kejadian } from "@/lib/kejadian";
import { angka, desimal } from "@/lib/waktu";
import { usePanggung } from "@/panggung/panggung";

import { klien } from "./klien";

export interface TempatTerdampak {
  readonly kunci: string;
  readonly nama: string;
  readonly kecamatan: string;
  readonly kabupaten: string;
  /** Jarak, atau bagian wilayah yang tercakup peringatan cuaca. */
  readonly ukuran: string;
}

interface Hasil {
  readonly daftar: readonly TempatTerdampak[] | undefined;
  readonly jumlah: number | undefined;
  /** Dihitung core-api dari batas wilayah, bukan di peramban dari titik tengah. */
  readonly resmi: boolean;
  readonly gagal: boolean;
}

const HALAMAN = 500;
const km = (n: number) => `${n < 10 ? desimal(n) : angka(Math.round(n))} km`;

/**
 * Kelurahan terdampak. Kejadian live memakai hitungan core-api; contoh, banjir, dan titik api
 * (yang tidak dihitung core-api) memakai perkiraan di peramban. `batas` untuk cuplikan singkat.
 */
export function useTerdampak(k: Kejadian, batas?: number): Hasil {
  const { wilayah } = usePanggung();
  const [unduh, setUnduh] = useState<{ id: string; hasil: Hasil }>();
  // Kunci kejadian live adalah id core-api; kejadian dari berkas punya kunci sendiri.
  const dariServer = k.kunci === k.id && (k.kind === "quake" || k.kind === "weather");

  useEffect(() => {
    if (!dariServer) return;
    const henti = new AbortController();
    const ambil = async () => {
      const daftar: TempatTerdampak[] = [];
      let cursor: string | undefined;
      let jumlah: number;
      do {
        const { data } = await klien().GET("/v1/hazards/{id}/regions", {
          params: {
            path: { id: k.id },
            query: { limit: batas ?? HALAMAN, ...(cursor ? { cursor } : {}) },
          },
          signal: henti.signal,
        });
        if (!data) throw new Error("daftar wilayah tidak tersedia");
        jumlah = data.total;
        for (const r of data.items)
          daftar.push({
            kunci: r.code,
            nama: r.name,
            kecamatan: r.district.name,
            kabupaten: r.city.name,
            ukuran:
              r.coverage === null
                ? km(r.distance_km)
                : `${Math.max(1, Math.round(r.coverage * 100))}% wilayah`,
          });
        cursor = batas === undefined ? (data.next_cursor ?? undefined) : undefined;
      } while (cursor);
      setUnduh({ id: k.id, hasil: { daftar, jumlah, resmi: true, gagal: false } });
    };
    ambil().catch(() => {
      if (!henti.signal.aborted)
        setUnduh({
          id: k.id,
          hasil: { daftar: undefined, jumlah: undefined, resmi: true, gagal: true },
        });
    });
    return () => {
      henti.abort();
    };
  }, [dariServer, k.id, k.revision, batas]);

  const lokal = useMemo<Hasil>(() => {
    if (dariServer || !wilayah)
      return { daftar: undefined, jumlah: undefined, resmi: dariServer, gagal: false };
    const semua = daftarTerdampak(k, wilayah.kelurahan, wilayah.sungai);
    return {
      daftar: semua.map(({ kelurahan: x, km: jarak }) => ({
        kunci: `${x.kodeKecamatan}${x.nama}${x.x}`,
        nama: x.nama,
        kecamatan: x.kecamatan,
        kabupaten: x.kabupaten,
        ukuran: km(jarak),
      })),
      jumlah: semua.length,
      resmi: false,
      gagal: false,
    };
  }, [dariServer, k, wilayah]);

  return dariServer && unduh?.id === k.id ? unduh.hasil : lokal;
}
