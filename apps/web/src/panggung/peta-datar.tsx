import type { Wilayah } from "@/relief/data";
import { LEBAR, TINGGI } from "@/relief/geo";

const jalur = (garis: readonly number[]) => {
  let d = "";
  for (let i = 0; i < garis.length; i += 2)
    d += `${i === 0 ? "M" : "L"}${garis[i] ?? 0} ${garis[i + 1] ?? 0}`;
  return d;
};

/** Pengganti relief tanpa WebGL: batas kab/kota dan sungai dalam SVG. */
export function PetaDatar({ wilayah }: { wilayah: Wilayah }) {
  return (
    <svg
      className="peta-datar"
      viewBox={`0 0 ${LEBAR} ${TINGGI}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      {wilayah.kabupaten.map((k) => (
        <path key={k.kode} className="datar-kab" d={k.garis.map((g) => `${jalur(g)}Z`).join("")} />
      ))}
      {Object.entries(wilayah.sungai.alur).map(([nama, g]) => (
        <path key={nama} className="datar-sungai" d={jalur(g)} />
      ))}
    </svg>
  );
}
