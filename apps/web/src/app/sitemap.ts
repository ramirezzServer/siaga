import type { MetadataRoute } from "next";

import { SITUS } from "@/halaman/situs";

/** Kejadian tidak didaftarkan: umurnya beberapa jam, lebih pendek dari jadwal mesin pencari. */
export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/peta", "/tentang"].map((jalur) => ({
    url: `${SITUS}${jalur}`,
    alternates: { languages: { id: `${SITUS}${jalur}`, en: `${SITUS}/en${jalur}` } },
  }));
}
