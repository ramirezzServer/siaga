"use client";

import { gerak, IkonBahaya, TandaTingkat, tingkat as tokenTingkat, type Tingkat } from "@siaga/ui";
import { AnimatePresence, useDragControls } from "motion/react";
import * as m from "motion/react-m";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useKamus } from "@/bahasa/konteks";
import type { Skenario } from "@/contoh/skenario";
import { useData } from "@/data/penyedia";
import { useTerdampak } from "@/data/terdampak";
import { diLembar } from "@/data/ubah";
import { CariKelurahan } from "@/lib/cari-kelurahan";
import {
  aktifPada,
  alurBanjir,
  areaCuaca,
  jendelaHujan,
  kmTerdampak,
  sudahTerjadi,
  type Kejadian,
} from "@/lib/kejadian";
import { Kepala } from "@/lib/kepala";
import { useLokasi } from "@/lib/lokasi";
import {
  angkaBanjir,
  genting,
  judul,
  judulKelompok,
  kapan,
  kelompokkan,
  keterangan,
  langkah,
  puncakBanjir,
  sebutTingkat,
} from "@/lib/sebut";
import { Tautan } from "@/lib/tautan";
import { LabelPeta } from "@/panggung/label";
import { useJangkar, usePanggung } from "@/panggung/panggung";
import { Penanda } from "@/panggung/penanda";
import { JangkauanDatar } from "@/panggung/peta-datar";
import type { TitikPeta } from "@/relief/adegan";
import { kelurahanDi, muatIndeksKelurahan, type Kelurahan } from "@/relief/data";
import { KM_PER_PX, type Titik } from "@/relief/geo";
import { FOV, JARAK_MAKS, jarakUntuk, poseAwal } from "@/relief/kamera";
import { pasangKendali } from "@/relief/kendali";

import { GarisWaktu } from "./garis-waktu";
import { MenuTampilan } from "./menu-tampilan";

type JenisLapisan = "quake" | "weather" | "flood" | "fire";
const semuaLapisan: JenisLapisan[] = ["quake", "weather", "flood", "fire"];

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

/** Cadangan selama indeks batas belum termuat. */
const terdekat = (semua: readonly Kelurahan[], t: Titik): Kelurahan | undefined => {
  let hasil: Kelurahan | undefined;
  let min = Infinity;
  for (const k of semua) {
    const d = (k.x - t.x) ** 2 + (k.y - t.y) ** 2;
    if (d < min) [min, hasil] = [d, k];
  }
  return hasil;
};

/** Separuh lebar provinsi di peta, ditambah tepi tipis. */
const SEPARUH_JABAR = 515;

/** Seluruh provinsi di bagian layar yang tidak tertutup panel. */
const poseSemua = (lebar: boolean) => {
  const bebas = (window.innerWidth - (lebar ? 392 : 0)) / window.innerHeight;
  const muat = SEPARUH_JABAR / Math.tan((FOV * Math.PI) / 360) / bebas;
  return {
    ...poseAwal,
    x: 562,
    y: 455,
    miring: 0.5,
    jarak: Math.min(JARAK_MAKS, Math.max(1300, muat)),
  };
};

export function PetaKomando() {
  const b = useKamus();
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
    () => tampil.filter((k) => aktifPada(k, waktu)).sort((a, b) => genting(a, b)),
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
    if (lebar) adegan.setRuang(lebarPanel / 2, -78);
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
      const s = alurBanjir(k, wilayah?.sungai);
      // Satu sungai bisa punya beberapa titik pantau; yang tertinggi yang mewarnainya.
      if (s) status[s] = Math.max(status[s] ?? 1, k.level) as Tingkat;
    }
    adegan.setSungai(status, lapisan.has("flood"));
  }, [adegan, kunciSungai, lapisan, wilayah]);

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
      // Gempa jauh yang terasa sampai sini: tunjukkan provinsinya, bukan laut di luar peta.
      if (!diLembar(k)) {
        adegan.terbangKe(poseSemua(lebar), 1.7);
        return;
      }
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
          jarak: Math.min(jarakUntuk(r, adegan.aspek), poseSemua(lebar).jarak),
          azimut: 0,
          miring: k.kind === "weather" ? 0.78 : 0.62,
        },
        1.7,
      );
    },
    [adegan, guncang, lengkapi, lebar],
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

  const indeks = useRef<Uint16Array>(undefined);
  useEffect(() => {
    let batal = false;
    muatIndeksKelurahan().then(
      (i) => {
        if (!batal) indeks.current = i;
      },
      () => undefined,
    );
    return () => {
      batal = true;
    };
  }, []);

  // Lewat ref: memasang ulang pendengar saat data berubah memutus seretan yang sedang berjalan.
  const pilihTempat = useRef<(k: Kelurahan | undefined) => void>(() => undefined);
  useEffect(() => {
    pilihTempat.current = (k) => {
      if (!k) {
        buka(undefined);
        return;
      }
      sudahDatang.current = true;
      setLokasi(k);
      setKunciPilih(undefined);
      guncang(undefined, false);
      setSingkap((s) => (s === "intip" ? "setengah" : s));
    };
  }, [buka, guncang, setLokasi]);

  useEffect(() => {
    if (!kanvas || !adegan || !wilayah) return;
    const cari = (t: Titik) =>
      indeks.current
        ? kelurahanDi(indeks.current, wilayah.kelurahan, t)
        : terdekat(wilayah.kelurahan, t);
    return pasangKendali(kanvas, adegan, {
      arah: (t, layar) => {
        adegan.sorotKab(t?.kab ?? -1);
        setTunjuk(t && !t.laut && t.kab >= 0 ? { layar, t, kel: cari(t) } : undefined);
      },
      klik: (t) => {
        pilihTempat.current(t.laut || t.kab < 0 ? undefined : cari(t));
      },
    });
  }, [kanvas, adegan, wilayah]);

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

  const sungaiPilih = pilih && alurBanjir(pilih, wilayah?.sungai);
  const seSungai = sungaiPilih
    ? aktif.filter((k) => k !== pilih && alurBanjir(k, wilayah?.sungai) === sungaiPilih)
    : [];
  const penting = aktif.filter((k) => k.level > 1);
  const info = aktif.filter((k) => k.level === 1);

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
            seSungai={seSungai}
            onPilih={buka}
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
            judul={
              waktu < sk.selesai - 60_000
                ? b.peta.saatItu(`${b.f.hari(waktu)}, ${b.f.jam(waktu)}`)
                : b.peta.berlangsung
            }
            kosong={
              keadaan === "memuat"
                ? b.peta.memuat
                : lapisan.size === 0
                  ? b.peta.kosongLapisan
                  : b.landing.aman
            }
            isi={penting}
            waktu={waktu}
            onPilih={buka}
            onSorot={setSorot}
          />
          {info.length > 0 && (
            <details className="daftar-info">
              <summary>
                <strong>{b.peta.info(b.f.angka(info.length))}</strong>
                <span>{b.peta.infoKet}</span>
              </summary>
              <Daftar isi={info} waktu={waktu} onPilih={buka} onSorot={setSorot} />
            </details>
          )}
          {lewat.length > 0 && (
            <Daftar
              judul={b.peta.sudahBerakhir}
              isi={lewat}
              waktu={waktu}
              batas={5}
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
      <h1 className="sr">{b.peta.judul}</h1>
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
            tampil
              .filter(diLembar)
              .map((k) => (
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
        <aside className="panel" aria-label={b.peta.panel}>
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
            ringkas={
              penting.length > 0
                ? b.peta.ringkas(b.f.angka(kelompokkan(penting).length))
                : keadaan === "memuat"
                  ? b.peta.memuat
                  : b.peta.ringkasKosong
            }
          >
            {isiPanel}
          </LembarBawah>
        </>
      )}

      <div className="alat">
        <div className="saklar" role="group" aria-label={b.peta.lapisan}>
          {semuaLapisan.map((l) => {
            const nyala = lapisan.has(l);
            return (
              <button
                key={l}
                type="button"
                aria-label={b.peta.namaLapisan[l]}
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
                <span>{b.peta.namaLapisan[l]}</span>
              </button>
            );
          })}
        </div>
        <MenuTampilan />
      </div>

      {!datar && (
        <div className="zum" role="group" aria-label={b.peta.pandangan}>
          <button
            type="button"
            aria-label={b.peta.perbesar}
            onClick={() => adegan?.keposisi({ ...adegan.pose, jarak: adegan.pose.jarak * 0.65 }, 7)}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M10 4v12M4 10h12" />
            </svg>
          </button>
          <button
            type="button"
            aria-label={b.peta.perkecil}
            onClick={() => adegan?.keposisi({ ...adegan.pose, jarak: adegan.pose.jarak / 0.65 }, 7)}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M4 10h12" />
            </svg>
          </button>
          <Kompas />
          <button
            type="button"
            aria-label={b.peta.semua}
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
            <span>{b.peta.diAtasLaut(b.f.angka(tunjuk.t.tinggi))}</span>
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
  const b = useKamus();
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
      aria-label={b.peta.utara}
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
  judul: kepala,
  isi,
  waktu,
  kosong,
  batas = Infinity,
  redup = false,
  onPilih,
  onSorot,
}: {
  judul?: string;
  isi: readonly Kejadian[];
  waktu: number;
  kosong?: string;
  /** Jumlah baris sebelum tombol "tampilkan lagi". */
  batas?: number;
  redup?: boolean;
  onPilih: (k: Kejadian) => void;
  onSorot: (k: Kejadian | undefined) => void;
}) {
  const b = useKamus();
  const { wilayah } = usePanggung();
  const [semua, setSemua] = useState(false);
  const kelompok = useMemo(() => kelompokkan(isi), [isi]);
  const sisa = semua ? 0 : Math.max(0, kelompok.length - batas);
  return (
    <section className="daftar" data-redup={redup}>
      {kepala && <h2>{kepala}</h2>}
      {isi.length === 0 && kosong && <p className="daftar-kosong">{kosong}</p>}
      <ul>
        <AnimatePresence initial={false}>
          {kelompok.slice(0, kelompok.length - sisa).map((g) => {
            const k = g.utama;
            return (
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
                    <strong>{judulKelompok(g, b, wilayah)}</strong>
                    <span>
                      {keterangan(k, waktu, b)}
                      {g.lain.length > 0 && `, ${b.sebut.titik(g.lain.length + 1)}`}
                      {k.contoh && <em>{b.peta.contoh}</em>}
                    </span>
                  </span>
                </button>
              </m.li>
            );
          })}
        </AnimatePresence>
      </ul>
      {sisa > 0 && (
        <button
          type="button"
          className="daftar-lagi"
          onClick={() => {
            setSemua(true);
          }}
        >
          {b.peta.lainnya(b.f.angka(sisa))}
        </button>
      )}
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
  const b = useKamus();
  const t = b.peta.lokasi;
  const { wilayah } = usePanggung();
  const jarak = new Map<Kejadian, number>();
  for (const k of wilayah ? aktif : []) {
    const km = wilayah && kmTerdampak(k, lokasi, wilayah.sungai);
    if (km !== undefined) jarak.set(k, km);
  }
  // Dua titik pantau di sungai yang sama cukup disebut sekali.
  const kena = kelompokkan([...jarak.keys()]).map((g) => g.utama);
  const teratas = kena[0];
  const sebut = (k: Kejadian) => {
    const km = jarak.get(k) ?? 0;
    const teks = km < 1 ? t.dekat : b.f.km(km);
    switch (k.kind) {
      case "quake":
        return t.gempa(b.f.desimal(k.magnitude ?? 0), teks);
      case "weather":
        return t.hujan;
      case "flood":
        return t.sungai(k.flood?.river ?? b.waktu.sungai, teks);
      case "fire":
      case "aq":
        return t.api(teks);
    }
  };
  return (
    <section className="lokasi" aria-live="polite">
      <header>
        <button
          type="button"
          className="lokasi-nama"
          title={t.terbang(lokasi.nama)}
          onClick={onTerbang}
        >
          <strong>{lokasi.nama}</strong>
          <span>
            {lokasi.kecamatan}, {lokasi.kabupaten}
          </span>
        </button>
        <button
          type="button"
          className="tutup"
          aria-label={b.peta.hapus(lokasi.nama)}
          onClick={onHapus}
        >
          <Silang />
        </button>
      </header>
      {teratas ? (
        <>
          <p className="lokasi-langkah">{teratas.level === 1 ? t.pantau : langkah(teratas, b)}</p>
          <ul>
            {kena.map((k) => (
              <li key={k.kunci}>
                <button
                  type="button"
                  onClick={() => {
                    onPilih(k);
                  }}
                >
                  <TandaTingkat tingkat={k.level} jenis={k.kind} ukuran={26} />
                  <span>
                    <strong>{sebutTingkat(k, b)}.</strong> {sebut(k)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>{t.aman}</p>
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

/** Angka pokok kejadian: paling banyak empat baris, tanpa istilah model. */
function faktaPokok(k: Kejadian, b: ReturnType<typeof useKamus>): [string, string][] {
  const t = b.peta.fakta;
  const { angka, desimal, jam, hari } = b.f;
  if (k.quake) {
    const q = k.quake;
    return [
      [t.magnitudo, desimal(q.magnitude)],
      [t.kedalaman, `${angka(q.depth_km)} km`],
      [
        t.terasa,
        q.felt_radius_km > 0 ? `±${angka(Math.round(q.felt_radius_km))} km` : t.tidakTerasa,
      ],
      ...(q.tsunami === "unknown"
        ? []
        : ([[t.tsunami, q.tsunami === "none" ? t.tsunamiTidak : t.tsunamiYa]] as [
            string,
            string,
          ][])),
    ];
  }
  if (k.flood) {
    const f = k.flood;
    const { tengah, atas, ambang, tingkat } = angkaBanjir(k);
    const nilai = (n: number | undefined) =>
      n === undefined ? t.belumAda : `${angka(n)} ${b.satuan[f.unit]}`;
    const puncak = puncakBanjir(k);
    return [
      [f.indicator === "discharge" ? t.puncakDebit : t.puncakHujan(jendelaHujan(f)), nilai(tengah)],
      ...(atas === undefined ? [] : ([[t.bisaSampai, nilai(atas)]] as [string, string][])),
      [t.ambang(b.tingkat[tingkat]), nilai(ambang)],
      ...(puncak ? ([[t.hariPuncak, hari(puncak)]] as [string, string][]) : []),
    ];
  }
  if (k.weather)
    return [
      [t.mulai, `${hari(k.occurred_at)}, ${jam(k.occurred_at)}`],
      [t.berakhir, `${hari(k.expires_at)}, ${jam(k.expires_at)}`],
      [t.luas, `${angka(Math.round(k.weather.area_km2))} km²`],
    ];
  if (k.fire)
    return [
      [t.deteksi, angka(k.fire.detection_count)],
      [t.terakhir, `${hari(k.fire.last_detected_at)}, ${jam(k.fire.last_detected_at)}`],
    ];
  return [[t.terjadi, `${hari(k.occurred_at)}, ${jam(k.occurred_at)}`]];
}

function RingkasKejadian({
  k,
  waktu,
  seSungai,
  onPilih,
  onTutup,
  onUlang,
}: {
  k: Kejadian;
  waktu: number;
  /** Titik pantau lain di sungai yang sama. */
  seSungai: readonly Kejadian[];
  onPilih: (k: Kejadian) => void;
  onTutup: () => void;
  onUlang: () => void;
}) {
  const b = useKamus();
  const { wilayah } = usePanggung();
  const { daftar = [], jumlah = 0 } = useTerdampak(k, 3);
  const t = tokenTingkat[k.level];
  const jangkau = b.peta.jangkau(
    b.f.angka(jumlah),
    daftar
      .slice(0, 3)
      .map((x) => x.nama)
      .join(", "),
  );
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
        {b.peta.kembali}
      </button>
      <header style={{ background: t.warna, color: t.tinta }}>
        <TandaTingkat tingkat={k.level} jenis={k.kind} ukuran={44} />
        <p>
          <strong>{sebutTingkat(k, b)}</strong>
          <span>{[b.bahaya[k.kind], kapan(k, waktu, b)].filter(Boolean).join(", ")}</span>
        </p>
      </header>
      <h2>{judul(k, b, wilayah)}</h2>
      {aktifPada(k, waktu) && <p className="ringkas-langkah">{langkah(k, b)}</p>}
      {!diLembar(k) && <p>{b.peta.luarPeta}</p>}
      <dl>
        {faktaPokok(k, b).map(([a, c]) => (
          <div key={a}>
            <dt>{a}</dt>
            <dd>{c}</dd>
          </div>
        ))}
      </dl>
      {k.flood?.indicator === "rainfall" && <p>{b.peta.hujanDas}</p>}
      {jumlah > 0 && daftar.length > 0 && (
        <p>
          {jangkau[0]}
          <strong>{jangkau[1]}</strong>
          {jangkau[2]}
        </p>
      )}
      <div className="ringkas-tombol">
        <Tautan href={`/kejadian/${k.kunci}`} className="tombol">
          {b.peta.rincian}
        </Tautan>
        {k.quake && k.quake.felt_radius_km > 0 && (
          <button type="button" className="tombol tombol-garis" onClick={onUlang}>
            {b.peta.ulang}
          </button>
        )}
      </div>
      {seSungai.length > 0 && (
        <section className="ringkas-lain">
          <h3>{b.peta.titikLain}</h3>
          <ul>
            {seSungai.map((x) => (
              <li key={x.kunci}>
                <button
                  type="button"
                  onClick={() => {
                    onPilih(x);
                  }}
                >
                  <TandaTingkat tingkat={x.level} ukuran={22} />
                  <span>
                    <strong>{judul(x, b).split(", ").slice(1).join(", ") || judul(x, b)}</strong>{" "}
                    {keterangan(x, waktu, b)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="ringkas-sumber">
        {b.peta.sumber}:{" "}
        {k.flood
          ? k.flood.indicator === "rainfall"
            ? b.peta.modelHujan
            : b.peta.modelDebit
          : b.sumber[k.primary_source]}
        .{k.contoh && ` ${b.peta.sumberContoh}`}
      </p>
    </article>
  );
}

function useLuring(): boolean {
  const [luring, setLuring] = useState(false);
  useEffect(() => {
    const atur = () => {
      setLuring(!navigator.onLine);
    };
    atur();
    window.addEventListener("online", atur);
    window.addEventListener("offline", atur);
    return () => {
      window.removeEventListener("online", atur);
      window.removeEventListener("offline", atur);
    };
  }, []);
  return luring;
}

/** Menyebut terus terang data apa yang sedang dilihat. */
function KabarData({ arsip }: { arsip: boolean }) {
  const { peta: t } = useKamus();
  const { keadaan, siaran } = useData();
  const luring = useLuring();
  if (arsip) return null;
  if (keadaan === "contoh")
    return (
      <p className="kabar-data" data-jenis="contoh">
        <strong>{t.kabarContoh[0]}</strong> {t.kabarContoh[1]}
      </p>
    );
  if (keadaan === "live" && (luring || siaran !== "tersambung"))
    return (
      <p className="kabar-data" data-jenis="jeda">
        {luring ? t.kabarLuring : t.kabarJeda}
      </p>
    );
  return null;
}

function KeadaanSumber({ arsip }: { arsip: boolean }) {
  const b = useKamus();
  const { sumber } = useData();
  const telat = arsip ? [] : sumber.filter((s) => s.keadaan === "terlambat");
  return (
    <section className="keadaan">
      {telat.map((s) => (
        <p key={s.id}>
          <strong>{b.peta.telat(s.nama)}</strong>{" "}
          {b.peta.telatIsi(
            s.menit === undefined ? undefined : b.f.lalu(-s.menit * 60_000, 0),
            b.isiSumber[s.id].toLowerCase(),
          )}
        </p>
      ))}
      <p>{b.peta.atribusi}</p>
      <p>
        {b.peta.bukanResmi}
        <a href="tel:112">112</a>.
      </p>
    </section>
  );
}

const jarakSingkap: Record<Singkap, () => number> = {
  // HP mendatar terlalu pendek untuk mengintipkan baris pertama daftar.
  intip: () => window.innerHeight - (window.innerHeight <= 520 ? 60 : 168),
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
  const { peta: t } = useKamus();
  const kendali = useDragControls();
  // Tinggi layar berubah saat HP diputar atau papan ketik muncul; posisi lembar ikut.
  const [tinggi, setTinggi] = useState(0);
  useEffect(() => {
    const atur = () => {
      setTinggi(window.innerHeight);
    };
    atur();
    window.addEventListener("resize", atur);
    return () => {
      window.removeEventListener("resize", atur);
    };
  }, []);
  if (tinggi === 0) return null;
  const urut: Singkap[] = ["penuh", "setengah", "intip"];
  return (
    <m.section
      className="lembar-bawah"
      aria-label={t.panel}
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
        aria-label={`${ringkas}. ${singkap === "intip" ? t.buka : t.tutup}`}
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
