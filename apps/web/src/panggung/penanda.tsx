"use client";

import { gerak, TandaTingkat } from "@siaga/ui";
import * as m from "motion/react-m";
import type { CSSProperties } from "react";

import { useKamus } from "@/bahasa/konteks";
import type { Kejadian } from "@/lib/kejadian";
import { judul, sebutTingkat } from "@/lib/sebut";

import { useJangkar, usePanggung } from "./panggung";

/** Penanda kejadian: tombol HTML di atas peta, jadi bisa dipilih lewat papan ketik. */
export function Penanda({
  kejadian: k,
  aktif,
  terpilih,
  onPilih,
  onSorot,
}: {
  kejadian: Kejadian;
  aktif: boolean;
  terpilih: boolean;
  onPilih?: (k: Kejadian) => void;
  onSorot?: (k: Kejadian | undefined) => void;
}) {
  const { kanvas, datar, wilayah } = usePanggung();
  const b = useKamus();
  // Info hanya catatan; penandanya tidak boleh menutupi yang butuh perhatian.
  const kecil = k.level === 1 && !terpilih;
  const pasang = useJangkar({ x: k.x, y: k.y, angkat: 1 });
  return (
    <div
      ref={pasang}
      className="jangkar"
      data-lapis={terpilih ? "atas" : aktif ? k.level : 0}
      data-datar={datar || undefined}
      style={datar ? ({ "--x": k.x, "--y": k.y } as CSSProperties) : undefined}
    >
      <m.button
        type="button"
        className="penanda"
        data-terpilih={terpilih}
        data-aktif={aktif}
        data-kecil={kecil || undefined}
        aria-label={`${sebutTingkat(k, b)}: ${judul(k, b, wilayah)}`}
        aria-pressed={terpilih}
        initial={{ scale: 0, y: -26 }}
        animate={{
          scale: terpilih ? 1.28 : aktif ? 1 : 0.72,
          y: 0,
          opacity: aktif || terpilih ? 1 : 0.72,
        }}
        exit={{ scale: 0, transition: { duration: gerak.cepat } }}
        transition={{ type: "spring", stiffness: 520, damping: 24 }}
        whileHover={{ scale: terpilih ? 1.32 : 1.14 }}
        whileTap={{ scale: 0.94 }}
        onClick={() => onPilih?.(k)}
        // Roda tetikus di atas penanda tetap memperbesar peta.
        onWheel={(e) => kanvas?.dispatchEvent(new WheelEvent("wheel", e.nativeEvent))}
        onPointerEnter={() => onSorot?.(k)}
        onPointerLeave={() => onSorot?.(undefined)}
        onFocus={() => onSorot?.(k)}
        onBlur={() => onSorot?.(undefined)}
      >
        <TandaTingkat tingkat={k.level} jenis={k.kind} ukuran={kecil ? 24 : 36} />
      </m.button>
    </div>
  );
}
