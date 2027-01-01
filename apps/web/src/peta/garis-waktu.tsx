"use client";

import { TandaTingkat, tingkat as tokenTingkat } from "@siaga/ui";
import { motion } from "motion/react";
import { useMemo } from "react";

import type { Skenario } from "@/contoh/skenario";
import { akhirKejadian, type Kejadian } from "@/lib/kejadian";
import { hari, jam } from "@/lib/waktu";

const JAM = 3_600_000;

/** Baris untuk tiap kejadian: batang yang tumpang tindih turun ke baris berikutnya. */
export function susunBaris(kejadian: readonly Kejadian[]): ReadonlyMap<string, number> {
  const akhir: number[] = [];
  const hasil = new Map<string, number>();
  const batang = kejadian
    .filter((k) => k.kind === "weather" || k.kind === "flood")
    .sort(
      (a, b) =>
        (a.kind === b.kind ? 0 : a.kind === "weather" ? -1 : 1) ||
        a.occurred_at.localeCompare(b.occurred_at),
    );
  let awalJenis = 0;
  let jenis = batang[0]?.kind;
  for (const k of batang) {
    if (k.kind !== jenis) {
      jenis = k.kind;
      awalJenis = akhir.length;
    }
    let i = awalJenis;
    while ((akhir[i] ?? -Infinity) > Date.parse(k.occurred_at)) i++;
    akhir[i] = akhirKejadian(k);
    hasil.set(k.kunci, i);
  }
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
  const baris = useMemo(() => susunBaris(s.kejadian), [s]);
  const rentang = s.selesai - s.mulai;
  const letak = (w: number) => Math.min(100, Math.max(0, ((w - s.mulai) / rentang) * 100));
  // Batas hari pukul 00.00 WIB.
  const hariPertama = Math.ceil((s.mulai + 7 * JAM) / (24 * JAM)) * 24 * JAM - 7 * JAM;
  const batasHari = [0, 1, 2, 3]
    .map((i) => hariPertama + i * 24 * JAM)
    .filter((w) => w < s.selesai);
  return (
    <section className="waktu" aria-label="Garis waktu 72 jam">
      <div className="waktu-kepala">
        <button
          type="button"
          className="putar"
          aria-label={putar ? "Jeda" : "Putar ulang 72 jam"}
          onClick={onPutar}
        >
          <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
            <motion.path
              initial={false}
              animate={{ d: putar ? "M5 4L8 4L8 16L5 16Z" : "M6 4L11 7L11 13L6 16Z" }}
              transition={{ duration: 0.18 }}
            />
            <motion.path
              initial={false}
              animate={{ d: putar ? "M12 4L15 4L15 16L12 16Z" : "M11 7L16 10L16 10L11 13Z" }}
              transition={{ duration: 0.18 }}
            />
          </svg>
        </button>
        <p className="waktu-kini">
          <strong>{jam(waktu)}</strong>
          <span>{hari(waktu)}</span>
        </p>
        <label className="waktu-skenario">
          <span className="sr">Rentang data</span>
          <select
            value={s.id}
            onChange={(e) => {
              onSkenario(e.target.value);
            }}
          >
            {pilihan.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nama}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="waktu-jalur">
        {batasHari.map((w) => (
          <span key={w} className="waktu-hari" style={{ left: `${letak(w)}%` }}>
            {letak(w) < 90 && hari(w)}
          </span>
        ))}
        <div className="waktu-lalu" style={{ width: `${letak(waktu)}%` }} />
        {kejadian.map((k) => {
          const a = letak(Date.parse(k.occurred_at));
          const b = letak(akhirKejadian(k));
          const batang = k.kind === "weather" || k.kind === "flood";
          const nanti = Date.parse(k.occurred_at) > waktu;
          return (
            <span
              key={k.kunci}
              className={batang ? "waktu-batang" : "waktu-tanda"}
              data-nanti={nanti}
              data-terpilih={terpilih === k.kunci}
              style={{
                left: `${a}%`,
                ...(batang
                  ? {
                      top: `calc(24px + ${baris.get(k.kunci) ?? 0} * var(--baris))`,
                      width: `max(10px, ${b - a}%)`,
                      background: tokenTingkat[k.level].warna,
                    }
                  : {}),
              }}
            >
              {!batang && <TandaTingkat tingkat={k.level} ukuran={16} />}
            </span>
          );
        })}
        <div className="waktu-jarum" style={{ left: `${letak(waktu)}%` }} data-putar={putar} />
        <input
          type="range"
          aria-label="Waktu yang ditampilkan"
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
