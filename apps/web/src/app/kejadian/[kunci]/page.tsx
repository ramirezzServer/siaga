import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { semuaKejadian } from "@/contoh/skenario";
import { DetailKejadian } from "@/kejadian/detail";

interface Props {
  params: Promise<{ kunci: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return semuaKejadian.map((k) => ({ kunci: k.kunci }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { kunci } = await params;
  return { title: semuaKejadian.find((k) => k.kunci === kunci)?.title ?? "Kejadian" };
}

export default async function Halaman({ params }: Props) {
  const { kunci } = await params;
  const k = semuaKejadian.find((x) => x.kunci === kunci);
  if (!k) notFound();
  return <DetailKejadian kejadian={k} />;
}
