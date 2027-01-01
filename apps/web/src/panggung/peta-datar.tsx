import { tingkat as tokenTingkat } from "@siaga/ui";

import { ruasDekat, type Kejadian } from "@/lib/kejadian";
import type { Sungai, Wilayah } from "@/relief/data";
import { KM_PER_PX, LEBAR, TINGGI } from "@/relief/geo";

const jalur = (garis: readonly number[]) => {
  let d = "";
  for (let i = 0; i < garis.length; i += 2)
    d += `${i === 0 ? "M" : "L"}${garis[i] ?? 0} ${garis[i + 1] ?? 0}`;
  return d;
};

/** Pengganti relief tanpa WebGL: batas kab/kota dan sungai dalam SVG. */
export function PetaDatar({ wilayah }: { wilayah: Wilayah }) {
  return (
    <svg className="peta-datar" viewBox={`0 0 ${LEBAR} ${TINGGI}`} aria-hidden="true">
      {wilayah.kabupaten.map((k) => (
        <path key={k.kode} className="datar-kab" d={k.garis.map((g) => `${jalur(g)}Z`).join("")} />
      ))}
      {Object.entries(wilayah.sungai.alur).map(([nama, g]) => (
        <path key={nama} className="datar-sungai" d={jalur(g)} />
      ))}
    </svg>
  );
}

/** Jangkauan kejadian di peta datar: area cuaca, ruas sungai, dan radius gempa terpilih. */
export function JangkauanDatar({
  kejadian,
  pilih,
  sungai,
}: {
  kejadian: readonly Kejadian[];
  pilih: Kejadian | undefined;
  sungai: Sungai;
}) {
  return (
    <svg className="peta-datar" viewBox={`0 0 ${LEBAR} ${TINGGI}`} aria-hidden="true">
      {kejadian.map((k) => {
        const { warna } = tokenTingkat[k.level];
        const ruas =
          k.kind === "flood" && k.flood?.indicator === "discharge"
            ? ruasDekat(k, sungai)
            : undefined;
        return (
          <g key={k.kunci} stroke={warna} fill="none">
            {k.cincin?.map((c, i) => (
              <path key={i} className="datar-area" d={`${jalur(c)}Z`} fill={warna} />
            ))}
            {ruas && <path className="datar-ruas" d={jalur(ruas)} />}
          </g>
        );
      })}
      {pilih?.quake && (
        <circle
          className="datar-radius"
          cx={pilih.x}
          cy={pilih.y}
          r={pilih.quake.felt_radius_km / KM_PER_PX}
          stroke={tokenTingkat[pilih.level].warna}
        />
      )}
    </svg>
  );
}
