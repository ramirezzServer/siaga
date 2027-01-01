// Anggaran JS awal (PRD: < 200 KB gzip). Membaca HTML hasil `next build` dan
// menjumlahkan skrip yang diunduh peramban modern sebelum interaksi apa pun.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const BATAS = 200_000;
const keluaran = join(dirname(fileURLToPath(import.meta.url)), "..", ".next");
let lewat = false;

for (const halaman of ["index", "peta"]) {
  const html = readFileSync(join(keluaran, "server", "app", `${halaman}.html`), "utf8");
  const skrip = new Set(
    [...html.matchAll(/<script[^>]*\ssrc="\/_next\/([^"?]+\.js)[^"]*"[^>]*>/g)]
      .filter((m) => !/nomodule/i.test(m[0]))
      .map((m) => m[1]),
  );
  if (skrip.size === 0) throw new Error(`tidak ada skrip di ${halaman}.html; pola HTML berubah?`);
  const total = [...skrip].reduce(
    (n, s) => n + gzipSync(readFileSync(join(keluaran, s)), { level: 9 }).length,
    0,
  );
  lewat ||= total >= BATAS;
  console.log(`/${halaman === "index" ? "" : halaman}: ${(total / 1000).toFixed(1)} KB gzip`);
}

if (lewat) {
  console.error(`JS awal melewati anggaran ${BATAS / 1000} KB.`);
  process.exit(1);
}
