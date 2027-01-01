"use client";

import {
  gerak,
  IkonBahaya,
  namaBahaya,
  TandaTingkat,
  tingkat as tokenTingkat,
  type Tingkat,
} from "@siaga/ui";
import { AnimatePresence, useDragControls } from "motion/react";
import * as m from "motion/react-m";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { Skenario } from "@/contoh/skenario";
import { useData } from "@/data/penyedia";
import { useTerdampak } from "@/data/terdampak";
import { CariKelurahan } from "@/lib/cari-kelurahan";
import {
  aktifPada,
  ambangBanjir,
  areaCuaca,
  kmTerdampak,
  langkah,
  nilaiBanjir,
  satuanBanjir,
  sudahTerjadi,
  type Kejadian,
} from "@/lib/kejadian";
import { Kepala } from "@/lib/kepala";
import { useLokasi } from "@/lib/lokasi";
import { Tautan } from "@/lib/tautan";
import { angka, desimal, hari, jam, lalu } from "@/lib/waktu";
import { LabelPeta } from "@/panggung/label";
import { useJangkar, usePanggung } from "@/panggung/panggung";
import { Penanda } from "@/panggung/penanda";
import { JangkauanDatar } from "@/panggung/peta-datar";
import type { TitikPeta } from "@/relief/adegan";
import type { Kelurahan } from "@/relief/data";
import { KM_PER_PX, type Titik } from "@/relief/geo";
import { jarakUntuk, poseAwal } from "@/relief/kamera";
import { pasangKendali } from "@/relief/kendali";

import { GarisWaktu } from "./garis-waktu";
import { MenuTampilan } from "./menu-tampilan";

type JenisLapisan = "quake" | "weather" | "flood" | "fire";
const semuaLapisan: JenisLapisan[] = ["quake", "weather", "flood", "fire"];
const namaLapisan: Record<JenisLapisan, string> = {
  quake: "Gempa",
  weather: "Hujan",
  flood: "Sungai",
  fire: "Titik api",
};

type Singkap = "intip" | "setengah" | "penuh";

function useLebar(): boolean {
  const [lebar, setLebar] = useState(true);
  useEffect(() => {
    const m = matchMedia("(min-width: 900px)");
    const atur = () => {
      setLebar(m.matches);
    };
    atur();
    m.addEventListener("change", atur);
    return () => {
      m.removeEventListener("change", atur);
    };
  }, []);
  return lebar;
}

/** "Gempa, ..." di tengah kalimat; singkatan seperti "USGS" tidak berubah. */
const awalKecil = (t: string) =>
  /^[A-Z][a-z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t;

const terdekat = (semua: readonly Kelurahan[], t: Titik): Kelurahan | undefined => {
  let hasil: Kelurahan | undefined;
  let min = Infinity;
  for (const k of semua) {
    const d = (k.x - t.x) ** 2 + (k.y - t.y) ** 2;
    if (d < min) [min, hasil] = [d, k];
  }
  return hasil;
};

const poseSemua = (lebar: boolean) => ({
  ...poseAwal,
  y: 455,
  miring: 0.5,
  jarak: lebar ? 1360 : 2100,
});

export function PetaKomando() {
  const { adegan, kanvas, wilayah, datar } = usePanggung();
  const { lokasi, setLokasi } = useLokasi();
  const lebar = useLebar();
  const { keadaan, skenario, baru, lengkapi } = useData();
  const [arsip, setArsip] = useState(false);
  const sk: Skenario = skenario[arsip ? 1 : 0];
  const [waktu, setWaktu] = useState(sk.selesai);
  const [putar, setPutar] = useState(false);
  const [lapisan, setLapisan] = useState<ReadonlySet<JenisLapisan>>(() => new Set(semuaLapisan));
  const [kunciPilih, setKunciPilih] = useState<string>();
  // Dicari ulang tiap data berubah, jadi panel ikut revisi terbaru.
  const pilih = useMemo(() => sk.kejadian.find((k) => k.kunci === kunciPilih), [sk, kunciPilih]);
  const [sorot, setSorot] = useState<Kejadian>();
  const [singkap, setSingkap] = useState<Singkap>("intip");
  const [tunjuk, setTunjuk] = useState<{
    layar: Titik;
    t: TitikPeta;
    kel: Kelurahan | undefined;
  }>();

  const tampil = useMemo(
    () => sk.kejadian.filter((k) => lapisan.has(k.kind as JenisLapisan) && sudahTerjadi(k, waktu)),
    [sk, lapisan, waktu],
  );
  const aktif = useMemo(
    () =>
      tampil
        .filter((k) => aktifPada(k, waktu))
        .sort((a, b) => b.level - a.level || b.occurred_at.localeCompare(a.occurred_at)),
    [tampil, waktu],
  );
  const lewat = useMemo(
    () =>
      tampil
        .filter((k) => !aktifPada(k, waktu))
        .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)),
    [tampil, waktu],
  );

  // Jarum yang ada di ujung garis waktu ikut maju bersama data live.
  const ujung = useRef(sk.selesai);
  useEffect(() => {
    const lama = ujung.current;
    ujung.current = sk.selesai;
    setWaktu((w) => (w >= lama - 1000 || w < sk.mulai ? sk.selesai : w));
  }, [sk.mulai, sk.selesai]);

  // --- Peta mengikuti keadaan halaman ---
  const lebarPanel = 392;
  useEffect(() => {
    if (!adegan) return;
    if (lebar) adegan.setRuang(lebarPanel / 2, -48);
    else adegan.setRuang(0, singkap === "intip" ? -70 : -window.innerHeight * 0.24);
  }, [adegan, lebar, singkap]);

  useEffect(() => {
    if (!adegan) return;
    adegan.terbangKe(poseSemua(lebar), 1.6);
    // Sekali saat masuk; sesudahnya kamera milik pengguna.
  }, [adegan]);

  const kunciCuaca = aktif
    .filter((k) => k.cincin)
    .map((k) => `${k.kunci}.${k.revision}`)
    .join();
  useEffect(() => {
    if (!adegan) return;
    const area = aktif.flatMap(areaCuaca);
    adegan.setCuaca(area);
    adegan.setTampilCuaca(true, 0);
  }, [adegan, kunciCuaca]);

  const kunciSungai = aktif
    .filter((k) => k.flood)
    .map((k) => `${k.kunci}.${k.revision}`)
    .join();
  useEffect(() => {
    if (!adegan) return;
    const status: Partial<Record<string, Tingkat>> = {};
    for (const k of aktif) {
      const s = k.flood?.river;
      // Satu sungai bisa punya beberapa titik pantau; yang tertinggi yang mewarnainya.
      if (s) status[s] = Math.max(status[s] ?? 1, k.level) as Tingkat;
    }
    adegan.setSungai(status, lapisan.has("flood"));
  }, [adegan, kunciSungai, lapisan]);

  // Gempa yang baru terjadi saat garis waktu diputar merambat di peta.
  const waktuLama = useRef(waktu);
  useEffect(() => {
    const dari = waktuLama.current;
    waktuLama.current = waktu;
    if (!adegan || waktu <= dari || waktu - dari > 3 * 3_600_000) return;
    for (const k of sk.kejadian) {
      const t = Date.parse(k.occurred_at);
      if (k.quake && t > dari && t <= waktu && lapisan.has("quake")) {
        adegan.rambat(k, k.quake.felt_radius_km / KM_PER_PX, k.level, 2.6);
      }
    }
  }, [adegan, waktu, sk, lapisan]);

  const radius = sorot?.quake ? sorot : pilih?.quake ? pilih : undefined;
  useEffect(() => {
    adegan?.setRadius(
      radius?.quake
        ? [
            {
              x: radius.x,
              y: radius.y,
              radius: radius.quake.felt_radius_km / KM_PER_PX,
              tingkat: radius.level,
            },
          ]
        : [],
    );
  }, [adegan, radius]);

  const guncang = useCallback(
    (k: Kejadian | undefined, animasi: boolean) => {
      adegan?.setGempa(
        k?.quake
          ? { x: k.x, y: k.y, radius: k.quake.felt_radius_km / KM_PER_PX, tingkat: k.level }
          : undefined,
        animasi,
      );
    },
    [adegan],
  );

  const sudahGuncang = useRef<string>(undefined);
  const buka = useCallback(
    (k: Kejadian | undefined) => {
      setKunciPilih(k?.kunci);
      if (k && !k.lengkap) lengkapi(k.id);
      setPutar(false);
      sudahGuncang.current = k?.quake ? k.kunci : undefined;
      guncang(k, true);
      if (!k) return;
      setSingkap((s) => (s === "intip" ? "setengah" : s));
      if (!adegan) return;
      const r = k.quake
        ? (k.quake.felt_radius_km / KM_PER_PX) * 0.95
        : k.kind === "weather"
          ? 130
          : 75;
      // Episenter di laut: geser pandangan ke arah daratan supaya kelurahan yang kena terlihat.
      const ke = k.quake ? { x: k.x + (520 - k.x) * 0.2, y: k.y + (430 - k.y) * 0.22 } : k;
      adegan.terbangKe(
        {
          x: ke.x,
          y: ke.y,
          jarak: jarakUntuk(r, adegan.aspek),
          azimut: 0,
          miring: k.kind === "weather" ? 0.78 : 0.62,
        },
        1.7,
      );
    },
    [adegan, guncang, lengkapi],
  );

  // Rincian yang menyusul setelah kejadian dipilih: gelombangnya digambar saat radiusnya ada.
  const radiusPilih = pilih?.quake?.felt_radius_km;
  useEffect(() => {
    if (!pilih || radiusPilih === undefined) return;
    if (sudahGuncang.current !== pilih.kunci) guncang(pilih, true);
    sudahGuncang.current = pilih.kunci;
  }, [pilih, radiusPilih, guncang]);

  // Gempa baru dari siaran merambat di peta tanpa memindahkan kamera pengguna.
  useEffect(() => {
    if (!adegan || !baru?.quake || arsip) return;
    adegan.rambat(baru, baru.quake.felt_radius_km / KM_PER_PX, baru.level, 2.6);
  }, [adegan, baru, arsip]);

  const sudahDatang = useRef(false);
  const keTempat = useCallback(
    (k: Kelurahan) => {
      sudahDatang.current = true;
      setLokasi(k);
      setKunciPilih(undefined);
      guncang(undefined, false);
      setSingkap((s) => (s === "penuh" ? "setengah" : s));
      adegan?.terbangKe({ x: k.x, y: k.y, jarak: 7, azimut: 0, miring: 0.95 }, 2.6);
    },
    [adegan, guncang, setLokasi],
  );

  // Lokasi yang dipilih di beranda langsung didatangi.
  useEffect(() => {
    if (sudahDatang.current || !adegan || !lokasi) return;
    sudahDatang.current = true;
    const t = setTimeout(() => {
      adegan.terbangKe({ x: lokasi.x, y: lokasi.y, jarak: 420, azimut: 0, miring: 0.68 }, 2);
    }, 500);
    return () => {
      clearTimeout(t);
    };
  }, [adegan, lokasi]);

  useEffect(() => {
    if (!kanvas || !adegan || !wilayah) return;
    return pasangKendali(kanvas, adegan, {
      arah: (t, layar) => {
        adegan.sorotKab(t?.kab ?? -1);
        setTunjuk(
          t && !t.laut && t.kab >= 0
            ? { layar, t, kel: terdekat(wilayah.kelurahan, t) }
            : undefined,
        );
      },
      klik: (t) => {
        if (t.laut || t.kab < 0) {
          buka(undefined);
          return;
        }
        const k = terdekat(wilayah.kelurahan, t);
        if (k) {
          sudahDatang.current = true;
          setLokasi(k);
          setKunciPilih(undefined);
          guncang(undefined, false);
          setSingkap((s) => (s === "intip" ? "setengah" : s));
        }
      },
    });
  }, [kanvas, adegan, wilayah, buka, guncang, setLokasi]);

  useEffect(() => {
    return () => {
      adegan?.sorotKab(-1);
      adegan?.setRadius([]);
    };
  }, [adegan]);

  // Putar: satu jam data per 260 ms, dengan langkah kecil supaya garis waktu bergerak mulus.
  useEffect(() => {
    if (!putar) return;
    let rangka = 0;
    let lama = performance.now();
    const maju = (kini: number) => {
      const dt = Math.min(64, kini - lama);
      lama = kini;
      setWaktu((w) => {
        const baru = w + (dt / 260) * 3_600_000;
        if (baru < sk.selesai) return baru;
        setPutar(false);
        return sk.selesai;
      });
      rangka = requestAnimationFrame(maju);
    };
    rangka = requestAnimationFrame(maju);
    return () => {
      cancelAnimationFrame(rangka);
    };
  }, [putar, sk]);

  const gantiSkenario = (id: string) => {
    const tuju = skenario.find((s) => s.id === id);
    if (!tuju) return;
    const langsung = tuju.id === "cianjur-2022";
    setArsip(langsung);
    buka(undefined);
    const awal = langsung
      ? Date.parse(tuju.kejadian[0]?.occurred_at ?? "") - 5 * 3_600_000
      : tuju.selesai;
    ujung.current = tuju.selesai;
    waktuLama.current = awal;
    setWaktu(awal);
    setPutar(langsung);
    adegan?.terbangKe(poseSemua(lebar), 1.4);
  };

  const isiPanel = (
    <AnimatePresence mode="wait" initial={false}>
      {pilih ? (
        <m.div
          key={pilih.kunci}
          className="panel-halaman"
          initial={{ opacity: 0, x: 28 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 28 }}
          transition={{ duration: gerak.cepat * 1.4, ease: gerak.lapis }}
        >
          <RingkasKejadian
            k={pilih}
            waktu={waktu}
            onTutup={() => {
              buka(undefined);
            }}
            onUlang={() => {
              guncang(pilih, true);
            }}
          />
        </m.div>
      ) : (
        <m.div
          key="daftar"
          className="panel-halaman"
          initial={{ opacity: 0, x: -28 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -28 }}
          transition={{ duration: gerak.cepat * 1.4, ease: gerak.lapis }}
        >
          <KabarData arsip={arsip} />
          {lokasi && (
            <PeriksaLokasi
              lokasi={lokasi}
              aktif={aktif}
              onPilih={buka}
              onTerbang={() => {
                keTempat(lokasi);
              }}
              onHapus={() => {
                setLokasi(undefined);
              }}
            />
          )}
          <Daftar
            judul="Sedang berlangsung"
            kosong={
              keadaan === "memuat"
                ? "Memuat data terbaru."
                : "Tidak ada kejadian aktif pada waktu ini."
            }
            isi={aktif}
            waktu={waktu}
            onPilih={buka}
            onSorot={setSorot}
          />
          {lewat.length > 0 && (
            <Daftar
              judul="Sudah berakhir"
              isi={lewat}
              waktu={waktu}
              onPilih={buka}
              onSorot={setSorot}
              redup
            />
          )}
          <KeadaanSumber arsip={arsip} />
        </m.div>
      )}
    </AnimatePresence>
  );

  return (
    <div className="komando" data-lebar={lebar}>
      <h1 className="sr">Peta bahaya Jawa Barat</h1>
      <LabelPeta />
      <div className="lapisan-penanda">
        {datar && wilayah && (
          <JangkauanDatar
            kejadian={tampil.filter((k) => aktifPada(k, waktu))}
            pilih={pilih}
            sungai={wilayah.sungai}
          />
        )}
        <AnimatePresence>
          {(adegan ?? datar) &&
            tampil.map((k) => (
              <Penanda
                key={k.kunci}
                kejadian={k}
                aktif={aktifPada(k, waktu)}
                terpilih={pilih?.kunci === k.kunci}
                onPilih={buka}
                onSorot={setSorot}
              />
            ))}
        </AnimatePresence>
        {adegan && lokasi && <PinLokasi key={`${lokasi.kodeKecamatan}${lokasi.nama}`} k={lokasi} />}
      </div>

      {lebar ? (
        <aside className="panel" aria-label="Kejadian">
          <Kepala nada="kertas" />
          <div className="panel-cari">
            <CariKelurahan onPilih={keTempat} />
          </div>
          <div className="panel-gulir">{isiPanel}</div>
        </aside>
      ) : (
        <>
          <div className="atas-sempit">
            <Kepala nada="laut" />
            <CariKelurahan onPilih={keTempat} />
          </div>
          <LembarBawah
            singkap={singkap}
            onSingkap={setSingkap}
            ringkas={`${aktif.length} kejadian berlangsung`}
          >
            {isiPanel}
          </LembarBawah>
        </>
      )}

      <div className="alat">
        <div className="saklar" role="group" aria-label="Lapisan peta">
          {semuaLapisan.map((l) => {
            const nyala = lapisan.has(l);
            return (
              <button
                key={l}
                type="button"
                aria-label={namaLapisan[l]}
                aria-pressed={nyala}
                onClick={() => {
                  setLapisan((s) => {
                    const baru = new Set(s);
                    if (!baru.delete(l)) baru.add(l);
                    return baru;
                  });
                }}
              >
                <IkonBahaya jenis={l} ukuran={18} />
                <span>{namaLapisan[l]}</span>
              </button>
            );
          })}
        </div>
        <MenuTampilan />
      </div>

      {!datar && (
        <div className="zum" role="group" aria-label="Pandangan peta">
          <button
            type="button"
            aria-label="Perbesar"
            onClick={() => adegan?.keposisi({ ...adegan.pose, jarak: adegan.pose.jarak * 0.65 }, 7)}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M10 4v12M4 10h12" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Perkecil"
            onClick={() => adegan?.keposisi({ ...adegan.pose, jarak: adegan.pose.jarak / 0.65 }, 7)}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M4 10h12" />
            </svg>
          </button>
          <Kompas />
          <button
            type="button"
            aria-label="Lihat seluruh Jawa Barat"
            onClick={() => adegan?.terbangKe(poseSemua(lebar), 1.3)}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" />
            </svg>
          </button>
        </div>
      )}

      <AnimatePresence>
        {tunjuk?.kel && (
          <m.div
            className="tooltip"
            style={{ left: tunjuk.layar.x, top: tunjuk.layar.y }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
          >
            <strong>{tunjuk.kel.nama}</strong>
            <span>
              {tunjuk.kel.kecamatan}, {tunjuk.kel.kabupaten}
            </span>
            <span>{angka(tunjuk.t.tinggi)} m di atas laut</span>
          </m.div>
        )}
      </AnimatePresence>

      <GarisWaktu
        pilihan={skenario}
        skenario={sk}
        waktu={waktu}
        putar={putar}
        terpilih={pilih?.kunci}
        kejadian={sk.kejadian.filter((k) => lapisan.has(k.kind as JenisLapisan))}
        onWaktu={(w) => {
          setPutar(false);
          setWaktu(w);
        }}
        onPutar={() => {
          if (!putar && waktu >= sk.selesai - 60_000) {
            waktuLama.current = sk.mulai;
            setWaktu(sk.mulai);
          }
          if (pilih) buka(undefined);
          setPutar((p) => !p);
        }}
        onSkenario={gantiSkenario}
      />
    </div>
  );
}

function Kompas() {
  const { adegan } = usePanggung();
  const jarum = useRef<SVGGElement>(null);
  useEffect(() => {
    if (!adegan) return;
    adegan.onGerak = (p) => {
      jarum.current?.setAttribute("transform", `rotate(${(p.azimut * 180) / Math.PI} 10 10)`);
    };
    return () => {
      adegan.onGerak = undefined;
    };
  }, [adegan]);
  return (
    <button
      type="button"
      aria-label="Hadapkan ke utara"
      onClick={() => adegan?.terbangKe({ ...adegan.pose, azimut: 0 }, 0.7)}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <g ref={jarum}>
          <path d="M10 2.5l3.2 7.5H6.800z" className="jarum-utara" />
          <path d="M10 17.500l3.2-7.500H6.800z" className="jarum-selatan" />
        </g>
      </svg>
    </button>
  );
}

function PinLokasi({ k }: { k: Kelurahan }) {
  const pasang = useJangkar({ x: k.x, y: k.y, angkat: 1 });
  return (
    <div ref={pasang} className="jangkar" data-lapis="atas">
      <m.div
        className="pin"
        initial={{ y: -40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 500, damping: 22 }}
      >
        <svg viewBox="0 0 28 36" width="28" height="36" aria-hidden="true">
          <path d="M14 35C6 25 2 19.5 2 13.500a12 12 0 0 1 24 0C26 19.5 22 25 14 35z" />
          <circle cx="14" cy="13.5" r="4.5" />
        </svg>
        <span>{k.nama}</span>
      </m.div>
    </div>
  );
}

function Daftar({
  judul,
  isi,
  waktu,
  kosong,
  redup = false,
  onPilih,
  onSorot,
}: {
  judul: string;
  isi: readonly Kejadian[];
  waktu: number;
  kosong?: string;
  redup?: boolean;
  onPilih: (k: Kejadian) => void;
  onSorot: (k: Kejadian | undefined) => void;
}) {
  return (
    <section className="daftar" data-redup={redup}>
      <h2>
        {judul} <span>{isi.length}</span>
      </h2>
      {isi.length === 0 && kosong && <p className="daftar-kosong">{kosong}</p>}
      <ul>
        <AnimatePresence initial={false}>
          {isi.map((k) => (
            <m.li
              key={k.kunci}
              layout="position"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.26, ease: gerak.lapis }}
            >
              <button
                type="button"
                onClick={() => {
                  onPilih(k);
                }}
                onPointerEnter={() => {
                  onSorot(k);
                }}
                onPointerLeave={() => {
                  onSorot(undefined);
                }}
              >
                <TandaTingkat tingkat={k.level} jenis={k.kind} ukuran={36} />
                <span className="daftar-isi">
                  <strong>{k.title}</strong>
                  <span>
                    {tokenTingkat[k.level].nama}, {lalu(k.occurred_at, waktu)}
                    {k.contoh && <em>contoh</em>}
                  </span>
                </span>
              </button>
            </m.li>
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}

function PeriksaLokasi({
  lokasi,
  aktif,
  onPilih,
  onTerbang,
  onHapus,
}: {
  lokasi: Kelurahan;
  aktif: readonly Kejadian[];
  onPilih: (k: Kejadian) => void;
  onTerbang: () => void;
  onHapus: () => void;
}) {
  const { wilayah } = usePanggung();
  const kena = wilayah
    ? aktif.flatMap((k) => {
        const km = kmTerdampak(k, lokasi, wilayah.sungai);
        return km === undefined ? [] : [{ k, km }];
      })
    : [];
  const teratas = kena[0];
  return (
    <section className="lokasi" aria-live="polite">
      <header>
        <button type="button" className="lokasi-nama" onClick={onTerbang}>
          <strong>{lokasi.nama}</strong>
          <span>
            {lokasi.kecamatan}, {lokasi.kabupaten}
          </span>
        </button>
        <button
          type="button"
          className="tutup"
          aria-label={`Hapus ${lokasi.nama}`}
          onClick={onHapus}
        >
          <Silang />
        </button>
      </header>
      {teratas ? (
        <>
          <p className="lokasi-langkah">{langkah(teratas.k.kind, teratas.k.level)}</p>
          <ul>
            {kena.map(({ k, km }) => (
              <li key={k.kunci}>
                <button
                  type="button"
                  onClick={() => {
                    onPilih(k);
                  }}
                >
                  <TandaTingkat tingkat={k.level} jenis={k.kind} ukuran={26} />
                  <span>
                    {k.kind === "quake"
                      ? `Gempa M${desimal(k.magnitude ?? 0)}, pusatnya ${angka(Math.round(km))} km dari sini`
                      : k.kind === "weather"
                        ? "Di dalam wilayah peringatan hujan"
                        : k.kind === "flood"
                          ? `${k.flood?.river ?? "Sungai"} ${km < 1 ? "kurang dari 1" : angka(Math.round(km))} km dari sini`
                          : `Titik api ${angka(Math.round(km))} km dari sini`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>Tidak ada kejadian aktif yang menjangkau tempat ini.</p>
      )}
    </section>
  );
}

export function Silang() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
      <path
        d="M5 5l10 10M15 5L5 15"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function RingkasKejadian({
  k,
  waktu,
  onTutup,
  onUlang,
}: {
  k: Kejadian;
  waktu: number;
  onTutup: () => void;
  onUlang: () => void;
}) {
  const { daftar = [], jumlah = 0 } = useTerdampak(k, 3);
  const t = tokenTingkat[k.level];
  const f = k.flood;
  const puncak = f?.days.find((d) => d.date === f.peak_date);
  const ambang = f && ambangBanjir(f);
  const fakta: [string, string][] = k.quake
    ? [
        ["Magnitudo", desimal(k.quake.magnitude)],
        ["Kedalaman", `${angka(k.quake.depth_km)} km`],
        [
          "Terasa sampai",
          k.quake.felt_radius_km > 0
            ? `±${angka(Math.round(k.quake.felt_radius_km))} km`
            : "tidak terasa",
        ],
      ]
    : f
      ? [
          [
            f.indicator === "discharge" ? "Puncak debit" : "Puncak hujan",
            puncak ? `${angka(nilaiBanjir(f, puncak))} ${satuanBanjir[f.unit]}` : "belum ada",
          ],
          ["Ambang Siaga", ambang ? `${angka(ambang.siaga)} ${satuanBanjir[f.unit]}` : "tidak ada"],
          ["Hari puncak", hari(f.peak_date ?? k.occurred_at)],
        ]
      : k.weather
        ? [
            ["Mulai", jam(k.occurred_at)],
            ["Berakhir", jam(k.expires_at)],
            ["Luas", `${angka(k.weather.area_km2)} km²`],
          ]
        : k.fire
          ? [
              ["Deteksi", String(k.fire.detection_count)],
              ["Terakhir terlihat", jam(k.fire.last_detected_at)],
            ]
          : [["Terjadi", jam(k.occurred_at)]];
  return (
    <article className="ringkas">
      <button type="button" className="kembali" onClick={onTutup}>
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
          <path
            d="M12 4l-6 6 6 6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        Semua kejadian
      </button>
      <header style={{ background: t.warna, color: t.tinta }}>
        <TandaTingkat tingkat={k.level} jenis={k.kind} ukuran={44} />
        <p>
          <strong>{t.nama}</strong>
          <span>
            {namaBahaya[k.kind]},{" "}
            {aktifPada(k, waktu) ? lalu(k.occurred_at, waktu) : "sudah berakhir"}
          </span>
        </p>
      </header>
      <h2>{k.title}</h2>
      <p className="ringkas-langkah">{langkah(k.kind, k.level)}</p>
      <dl>
        {fakta.map(([a, b]) => (
          <div key={a}>
            <dt>{a}</dt>
            <dd>{b}</dd>
          </div>
        ))}
      </dl>
      {jumlah > 0 && daftar.length > 0 && (
        <p>
          Perkiraan menjangkau <strong>{angka(jumlah)}</strong> kelurahan dan desa, antara lain{" "}
          {daftar
            .slice(0, 3)
            .map((x) => x.nama)
            .join(", ")}
          .
        </p>
      )}
      <div className="ringkas-tombol">
        <Tautan href={`/kejadian/${k.kunci}`} className="tombol">
          Buka rincian
        </Tautan>
        {k.quake && k.quake.felt_radius_km > 0 && (
          <button type="button" className="tombol tombol-garis" onClick={onUlang}>
            Ulangi gelombang
          </button>
        )}
      </div>
      <p className="ringkas-sumber">
        Sumber:{" "}
        {
          {
            bmkg: "BMKG",
            usgs: "USGS",
            openmeteo:
              k.flood?.indicator === "rainfall" ? "Open-Meteo, ECMWF IFS" : "Open-Meteo, GloFAS v4",
            openaq: "OpenAQ",
            firms: "NASA FIRMS",
            drill: "Latihan",
          }[k.primary_source]
        }
        {k.contoh && ". Kejadian ini contoh untuk tahap desain, bukan data nyata"}.
      </p>
    </article>
  );
}

/** Menyebut terus terang data apa yang sedang dilihat. */
function KabarData({ arsip }: { arsip: boolean }) {
  const { keadaan, siaran } = useData();
  if (arsip) return null;
  if (keadaan === "contoh")
    return (
      <p className="kabar-data" data-jenis="contoh">
        <strong>Ini data contoh.</strong> Server SIAGA sedang tidak terjangkau. Halaman ini beralih
        ke data langsung begitu tersambung lagi.
      </p>
    );
  if (keadaan === "live" && siaran !== "tersambung")
    return (
      <p className="kabar-data" data-jenis="jeda">
        Siaran langsung terputus. Data diperbarui tiap menit sampai tersambung lagi.
      </p>
    );
  return null;
}

function KeadaanSumber({ arsip }: { arsip: boolean }) {
  const { sumber } = useData();
  const telat = arsip ? [] : sumber.filter((s) => s.keadaan === "terlambat");
  return (
    <section className="keadaan">
      {telat.map((s) => (
        <p key={s.nama}>
          <strong>Data {s.nama} terlambat.</strong>{" "}
          {s.menit === undefined
            ? "Belum pernah diterima"
            : `Terakhir diterima ${s.menit < 90 ? `${Math.round(s.menit)} menit` : `${Math.round(s.menit / 60)} jam`} lalu`}
          , jadi {awalKecil(s.isi)} mungkin belum lengkap.
        </p>
      ))}
      <p>
        Gempa: BMKG, USGS. Cuaca: BMKG. Sungai: Open-Meteo, GloFAS. Titik api: NASA FIRMS. Tinggi
        sebagian bangunan adalah perkiraan.
      </p>
      <p>Bukan layanan resmi. Darurat: 112.</p>
    </section>
  );
}

const jarakSingkap: Record<Singkap, () => number> = {
  intip: () => window.innerHeight - 168,
  setengah: () => window.innerHeight * 0.46,
  penuh: () => 52,
};

function LembarBawah({
  singkap,
  onSingkap,
  ringkas,
  children,
}: {
  singkap: Singkap;
  onSingkap: (s: Singkap) => void;
  ringkas: string;
  children: React.ReactNode;
}) {
  const kendali = useDragControls();
  const [siap, setSiap] = useState(false);
  useEffect(() => {
    setSiap(true);
  }, []);
  if (!siap) return null;
  const urut: Singkap[] = ["penuh", "setengah", "intip"];
  return (
    <m.section
      className="lembar-bawah"
      aria-label="Kejadian"
      drag="y"
      dragControls={kendali}
      dragListener={false}
      dragConstraints={{ top: jarakSingkap.penuh(), bottom: jarakSingkap.intip() }}
      dragElastic={0.06}
      initial={{ y: window.innerHeight }}
      animate={{ y: jarakSingkap[singkap]() }}
      transition={gerak.pegas}
      onDragEnd={(_, info) => {
        const y = jarakSingkap[singkap]() + info.offset.y + info.velocity.y * 0.16;
        const dekat = urut.reduce((a, b) =>
          Math.abs(jarakSingkap[b]() - y) < Math.abs(jarakSingkap[a]() - y) ? b : a,
        );
        onSingkap(dekat);
      }}
    >
      <button
        type="button"
        className="gagang"
        aria-expanded={singkap !== "intip"}
        onPointerDown={(e) => {
          kendali.start(e);
        }}
        onClick={() => {
          onSingkap(singkap === "intip" ? "setengah" : "intip");
        }}
      >
        <span className="gagang-garis" />
        {ringkas}
      </button>
      <div
        className="lembar-gulir"
        style={{
          height: `calc(100dvh - ${jarakSingkap[singkap === "intip" ? "setengah" : singkap]()}px - 56px)`,
        }}
      >
        {children}
      </div>
    </m.section>
  );
}
