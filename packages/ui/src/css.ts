import { gerak, huruf, sudut, tingkat, warna, type Tema } from "./token.js";

const kebab = (s: string) => s.replace(/([A-Z]+)/g, (m) => `-${m.toLowerCase()}`);

function blokWarna(tema: Tema): string {
  return Object.entries(warna[tema])
    .map(([nama, nilai]) => `  --${kebab(nama)}: ${nilai};`)
    .join("\n");
}

/** Isi `token.css`. Tema malam dipasang lewat `data-tema="malam"` di elemen mana pun. */
export function buatCss(): string {
  const tetap = [
    ...Object.entries(tingkat).flatMap(([n, t]) => [
      `  --tingkat-${n}: ${t.warna};`,
      `  --tingkat-${n}-tinta: ${t.tinta};`,
    ]),
    `  --huruf: ${huruf.keluarga};`,
    ...Object.entries(huruf.lebar).map(([k, v]) => `  --lebar-${k}: ${String(v)}%;`),
    ...Object.entries(huruf.ukuran).map(([k, v]) => `  --teks-${k}: ${v};`),
    `  --cepat: ${String(gerak.cepat)}s;`,
    `  --sedang: ${String(gerak.sedang)}s;`,
    `  --lambat: ${String(gerak.lambat)}s;`,
    `  --lapis: cubic-bezier(${gerak.lapis.join(", ")});`,
    `  --sudut-kecil: ${sudut.kecil};`,
    `  --sudut-panel: ${sudut.panel};`,
  ].join("\n");
  return [
    "/* Dihasilkan dari src/token.ts; jangan diedit. */",
    `:root {\n  color-scheme: light;\n${blokWarna("siang")}\n${tetap}\n}`,
    `[data-tema="malam"] {\n  color-scheme: dark;\n${blokWarna("malam")}\n}`,
    "",
  ].join("\n\n");
}
