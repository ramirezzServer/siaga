import { createClient } from "@siaga/api-client";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { semuaKejadian } from "@/contoh/skenario";
import { dariRincian } from "@/data/ubah";
import { DetailKejadian } from "@/kejadian/detail";
import { KejadianGagal } from "@/kejadian/gagal";
import type { Kejadian } from "@/lib/kejadian";

interface Props {
  params: Promise<{ kunci: string }>;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Contoh dari berkas, selebihnya dari core-api; teks peringatannya sudah ada di HTML pertama. */
const cari = cache(async (kunci: string): Promise<Kejadian | "tidak-ada" | "gagal"> => {
  const contoh = semuaKejadian.find((k) => k.kunci === kunci);
  if (contoh) return contoh;
  if (!UUID.test(kunci)) return "tidak-ada";
  try {
    const api = createClient({
      baseUrl: process.env["CORE_API_URL"] ?? "http://127.0.0.1:8083",
      fetch: (r) => fetch(r, { next: { revalidate: 30 }, signal: AbortSignal.timeout(5000) }),
    });
    const { data, response } = await api.GET("/v1/hazards/{id}", {
      params: { path: { id: kunci }, query: { include: "area" } },
    });
    if (data) return dariRincian(data);
    return response.status === 404 ? "tidak-ada" : "gagal";
  } catch {
    return "gagal";
  }
});

export function generateStaticParams() {
  return semuaKejadian.map((k) => ({ kunci: k.kunci }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const k = await cari((await params).kunci);
  return { title: typeof k === "string" ? "Kejadian" : k.title };
}

export default async function Halaman({ params }: Props) {
  const k = await cari((await params).kunci);
  if (k === "tidak-ada") notFound();
  if (k === "gagal") return <KejadianGagal />;
  return <DetailKejadian kejadian={k} />;
}
