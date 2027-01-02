"use client";

import { TandaTingkat, tingkat as tokenTingkat, type Tingkat } from "@siaga/ui";
import * as m from "motion/react-m";
import { useMemo } from "react";

import { useKamus } from "@/bahasa/konteks";
import type { Skenario } from "@/contoh/skenario";
import { akhirKejadian, type Kejadian } from "@/lib/kejadian";

const JAM = 3_600_000;

export interface Segmen {
  readonly mulai: number;
  readonly akhir: number;
  readonly level: Tingkat;
}

/**
 * Satu jalur per jenis bahaya, berisi tingkat tertinggi yang berlaku tiap saat. Sehari bisa
 * ada puluhan titik banjir; menumpuk batangnya satu per satu tidak muat dan tidak terbaca.
 */
export function jalurTingkat(kejadian: readonly Kejadian[], jenis: Kejadian["kind"]): Segmen[] {
  const batang = kejadian
    .filter((k) => k.kind === jenis)
    .map((k) => ({ a: Date.parse(k.occurred_at), b: akhirKejadian(k), level: k.level }))
    .filter((x) => x.b > x.a);
  const batas = [...new Set(batang.flatMap((x) => [x.a, x.b]))].sort((x, y) => x - y);
  const hasil: { mulai: number; akhir: number; level: Tingkat }[] = [];
  batas.slice(0, -1).forEach((mulai, i) => {
    const akhir = batas[i + 1] ?? mulai;
    const level = batang.reduce<number>(
      (n, x) => (x.a <= mulai && x.b >= akhir ? Math.max(n, x.level) : n),
      0,
    );
    if (level === 0) return;
    const lalu = hasil.at(-1);
    if (lalu?.akhir === mulai && lalu.level === level) lalu.akhir = akhir;
    else hasil.push({ mulai, akhir, level: level as Tingkat });
  });
  return hasil;
}

/**
 * Garis waktu 72 jam. Kejadian yang berlangsung digambar sebagai batang, gempa dan titik
 * api sebagai tanda di saat terjadinya, jadi urutan sebab-akibat terbaca tanpa diputar.
 */
export function GarisWaktu({
  pilihan,
  skenario: s,
  waktu,
  putar,
  kejadian,
  terpilih,
  onWaktu,
  onPutar,
  onSkenario,
}: {
  pilihan: readonly Skenario[];
  skenario: Skenario;
  waktu: number;
  putar: boolean;
  kejadian: readonly Kejadian[];
  terpilih: string | undefined;
  onWaktu: (w: number) => void;
  onPutar: () => void;
  onSkenario: (id: string) => void;
}) {
  const b = useKamus();
  const { hari, jam } = b.f;
  const jalur = useMemo(
    () => (["weather", "flood"] as const).map((j) => [j, jalurTingkat(kejadian, j)] as const),
    [kejadian],
  );
  const dipilih = kejadian.find((k) => k.kunci === terpilih);
  const rentang = s.selesai - s.mulai;
  const letak = (w: number) => Math.min(100, Math.max(0, ((w - s.mulai) / rentang) * 100));
  // Batas hari pukul 00.00 WIB.
  const hariPertama = Math.ceil((s.mulai + 7 * JAM) / (24 * JAM)) * 24 * JAM - 7 * JAM;
  const batasHari = [0, 1, 2, 3]
    .map((i) => hariPertama + i * 24 * JAM)
    .filter((w) => w < s.selesai);
  return (
    <section className="waktu" aria-label={b.waktu.label}>
      <div className="waktu-kepala">
        <button
          type="button"
          className="putar"
          aria-label={putar ? b.waktu.jeda : b.waktu.putar}
          onClick={onPutar}
        >
          <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
            <m.path
              initial={false}
              animate={{ d: putar ? "M5 4L8 4L8 16L5 16Z" : "M6 4L11 7L11 13L6 16Z" }}
              transition={{ duration: 0.18 }}
            />
            <m.path
              initial={false}
              animate={{ d: putar ? "M12 4L15 4L15 16L12 16Z" : "M11 7L16 10L16 10L11 13Z" }}
              transition={{ duration: 0.18 }}
            />
          </svg>
        </button>
        <p className="waktu-kini">
          <strong>{jam(waktu)}</strong>
          {s.id === "live" && waktu < s.selesai - 60_000 ? (
            <button
              type="button"
              onClick={() => {
                onWaktu(s.selesai);
              }}
            >
              {hari(waktu)}
              <span>{b.waktu.keSekarang}</span>
            </button>
          ) : (
            <span>{hari(waktu)}</span>
          )}
        </p>
        <label className="waktu-skenario">
          <span className="sr">{b.waktu.rentang}</span>
          <select
            value={s.id}
            onChange={(e) => {
              onSkenario(e.target.value);
            }}
          >
            {pilihan.map((x) => (
              <option key={x.id} value={x.id}>
                {b.skenario[x.id]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ul className="waktu-nama" aria-hidden="true">
        <li>{b.waktu.hujan}</li>
        <li>{b.waktu.sungai}</li>
        <li>{b.waktu.titik}</li>
      </ul>
      <div className="waktu-jalur">
        {batasHari.map((w) => (
          <span key={w} className="waktu-hari" style={{ left: `${letak(w)}%` }}>
            {letak(w) < 90 && hari(w)}
          </span>
        ))}
        <div className="waktu-lalu" style={{ width: `${letak(waktu)}%` }} />
        {jalur.map(([jenis, segmen]) =>
          segmen.map((g) => (
            <span
              key={`${jenis}${g.mulai}`}
              className="waktu-batang"
              data-jalur={jenis}
              style={{
                left: `${letak(g.mulai)}%`,
                width: `max(6px, ${letak(g.akhir) - letak(g.mulai)}%)`,
                background: tokenTingkat[g.level].warna,
              }}
            />
          )),
        )}
        {dipilih && (dipilih.kind === "weather" || dipilih.kind === "flood") && (
          <span
            className="waktu-pilih"
            data-jalur={dipilih.kind}
            style={{
              left: `${letak(Date.parse(dipilih.occurred_at))}%`,
              width: `max(6px, ${letak(akhirKejadian(dipilih)) - letak(Date.parse(dipilih.occurred_at))}%)`,
            }}
          />
        )}
        {kejadian
          .filter((k) => k.kind === "quake" || k.kind === "fire")
          .map((k) => (
            <span
              key={k.kunci}
              className="waktu-tanda"
              data-nanti={Date.parse(k.occurred_at) > waktu}
              data-terpilih={terpilih === k.kunci}
              style={{ left: `${letak(Date.parse(k.occurred_at))}%`, zIndex: k.level }}
            >
              <TandaTingkat tingkat={k.level} ukuran={16} />
            </span>
          ))}
        <div className="waktu-nanti" style={{ left: `${letak(waktu)}%` }} />
        <div className="waktu-jarum" style={{ left: `${letak(waktu)}%` }} data-putar={putar} />
        <input
          type="range"
          aria-label={b.waktu.tampil}
          aria-valuetext={`${hari(waktu)}, ${jam(waktu)}`}
          min={s.mulai}
          max={s.selesai}
          step={JAM / 4}
          value={waktu}
          onChange={(e) => {
            onWaktu(Number(e.target.value));
          }}
        />
      </div>
    </section>
  );
}
