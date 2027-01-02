"use client";

import { TandaTingkat, type Tingkat } from "@siaga/ui";
import {
  AnimatePresence,
  useInView,
  useMotionValue,
  useScroll,
  useSpring,
  useTransform,
} from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";

import { useKamus } from "@/bahasa/konteks";
import { cianjur, terkini } from "@/contoh/skenario";
import { useData } from "@/data/penyedia";
import { diLembar } from "@/data/ubah";
import { CariKelurahan } from "@/lib/cari-kelurahan";
import { aktifPada, alurBanjir, areaCuaca, daftarTerdampak } from "@/lib/kejadian";
import { Kepala } from "@/lib/kepala";
import { useLokasi } from "@/lib/lokasi";
import { Tautan, usePergi } from "@/lib/tautan";
import { genting, judul, judulKelompok, keterangan, kelompokkan } from "@/lib/sebut";
import { LabelPeta } from "@/panggung/label";
import { usePanggung } from "@/panggung/panggung";
import { Penanda } from "@/panggung/penanda";
import { KM_PER_PX, kePeta } from "@/relief/geo";
import type { Pose } from "@/relief/kamera";

import { TepiAwan } from "./tepi-awan";
import { Tirai } from "./tirai";
import { PitaTingkat } from "./pita-tingkat";

/** Cukup untuk sekali pandang; selebihnya ada di peta. */
const MAKS_RINGKAS = 4;

const gempa = cianjur.kejadian[0];
const hujan = terkini.kejadian.find((k) => k.kunci === "hujan-bandung-selatan");

type Bab = "awal" | "gempa" | "sungai" | "hujan" | "peta";

/** Layar lebar: teks di kiri, peta di kanan. Layar sempit: teks di bawah, peta di atas. */
function usePanggungLanding(bab: Bab) {
  const { adegan } = usePanggung();
  useEffect(() => {
    if (!adegan) return;
    const atur = () => {
      const lebar = window.innerWidth >= 900;
      if (lebar) adegan.setRuang(window.innerWidth * (bab === "awal" ? 0.22 : 0.19), 0);
      else adegan.setRuang(0, -window.innerHeight * 0.3);
    };
    atur();
    window.addEventListener("resize", atur);
    return () => {
      window.removeEventListener("resize", atur);
    };
  }, [adegan, bab]);
}

/** Maju mundur tepi tirai tiap babak, satuan gambar. */
const geserTirai: Record<Bab, number> = { awal: 0, gempa: 14, sungai: -6, hujan: 12, peta: -14 };

const di = (lat: number, lon: number, jarak: number, azimut: number, miring: number): Pose => ({
  ...kePeta(lat, lon),
  jarak,
  azimut,
  miring,
});

export function Landing() {
  const b = useKamus();
  const t = b.landing;
  const { adegan, wilayah, datar } = usePanggung();
  const { setLokasi } = useLokasi();
  const pergi = usePergi();
  const [bab, setBab] = useState<Bab>("awal");
  const { keadaan, skenario, sumber } = useData();
  const kini = skenario[0];
  const aktif = useMemo(
    () => kini.kejadian.filter((k) => aktifPada(k, kini.selesai)).sort((a, b) => genting(a, b)),
    [kini],
  );
  usePanggungLanding(bab);
  const penting = useMemo(() => aktif.filter((k) => k.level > 1), [aktif]);
  const kelompok = useMemo(() => kelompokkan(penting), [penting]);
  const atas = kelompok.slice(0, MAKS_RINGKAS);
  const gempaAkhir = kini.kejadian
    .filter((k) => k.kind === "quake" && k.level > 1)
    .sort((x, y) => y.occurred_at.localeCompare(x.occurred_at))[0];
  const gempaTampak = atas.some((g) => g.utama === gempaAkhir);

  // Status sungai dan cuaca untuk pembuka.
  useEffect(() => {
    if (!adegan) return;
    const sungai = Object.fromEntries(
      (bab === "sungai"
        ? [["Citarum", 3]]
        : aktif
            .filter((k) => k.kind === "flood")
            .sort((x, y) => x.level - y.level)
            .flatMap((k) => {
              const s = alurBanjir(k, wilayah?.sungai);
              return s ? [[s, k.level]] : [];
            })) as [string, Tingkat][],
    );
    adegan.setSungai(sungai, bab !== "gempa");
    // Cerita hujan memakai contoh; pembuka menggambar peringatan yang sedang berlaku.
    adegan.setCuaca(
      bab === "hujan" && hujan ? areaCuaca(hujan) : bab === "awal" ? aktif.flatMap(areaCuaca) : [],
    );
    adegan.setTampilCuaca(true, bab === "hujan" ? 1 : bab === "awal" ? 0.96 : 0);
    adegan.setRadius([]);
    if (bab !== "gempa") adegan.setGempa(undefined, false);
  }, [adegan, bab, aktif, wilayah]);

  useEffect(
    () => () => {
      adegan?.setGempa(undefined, false);
    },
    [adegan],
  );

  // Di layar sempit tirai harus menutup seluruh teks pembuka, berapa pun panjang daftarnya.
  const akar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = akar.current;
    const isi = el?.querySelector<HTMLElement>(".babak[data-nama='awal'] .babak-isi");
    const atas = isi?.querySelector("h1");
    if (!el || !isi || !atas) return;
    const ukur = () => {
      const perlu = isi.getBoundingClientRect().bottom - atas.getBoundingClientRect().top + 44;
      const batas = window.innerHeight * 0.9;
      const biasa = window.innerHeight * 0.62;
      el.style.setProperty(
        "--tirai-tinggi",
        bab === "awal" ? `${Math.min(batas, Math.max(biasa, perlu))}px` : "62svh",
      );
    };
    ukur();
    const amati = new ResizeObserver(ukur);
    for (const anak of isi.children) amati.observe(anak);
    window.addEventListener("resize", ukur);
    return () => {
      amati.disconnect();
      window.removeEventListener("resize", ukur);
    };
  }, [bab]);

  return (
    <div className="landing" ref={akar}>
      <Kepala nada="laut" />
      {bab !== "gempa" && bab !== "hujan" && <LabelPeta ringkas={bab === "awal"} />}
      <div className="lapisan-penanda" aria-hidden="true" inert>
        <AnimatePresence>
          {(adegan ?? datar) &&
            bab === "awal" &&
            penting
              .filter(diLembar)
              .map((k) => <Penanda key={k.kunci} kejadian={k} aktif terpilih={false} />)}
        </AnimatePresence>
      </div>
      <Tirai maju={geserTirai[bab]} />
      <main>
        <Babak nama="awal" onMasuk={setBab} tinggi="pendek" pose={di(-6.9, 107.62, 1330, 0, 0.66)}>
          <h1>{t.judul}</h1>
          <ul className="ringkasan">
            {atas.map((g) => (
              <li key={g.utama.kunci}>
                <Tautan href={`/kejadian/${g.utama.kunci}`}>
                  <TandaTingkat tingkat={g.utama.level} jenis={g.utama.kind} ukuran={34} />
                  <strong>{judulKelompok(g, b, wilayah)}</strong>
                  <span className="ringkasan-tempat">
                    {keterangan(g.utama, kini.selesai, b)}
                    {g.lain.length > 0 && `, ${b.sebut.titik(g.lain.length + 1)}`}
                  </span>
                </Tautan>
              </li>
            ))}
            {keadaan !== "memuat" && atas.length === 0 && (
              <li className="ringkasan-aman">{t.aman}</li>
            )}
          </ul>
          {keadaan !== "memuat" && (
            <p className="ringkasan-kaki">
              {gempaAkhir && !gempaTampak ? (
                <Tautan href={`/kejadian/${gempaAkhir.kunci}`}>
                  <strong>{t.gempaTerakhir}</strong> {judul(gempaAkhir, b)},{" "}
                  {b.f.lalu(gempaAkhir.occurred_at, kini.selesai)}
                </Tautan>
              ) : (
                !gempaAkhir && <span>{t.tanpaGempa}</span>
              )}
              <Tautan href="/peta">
                {kelompok.length > atas.length
                  ? t.lainnya(b.f.angka(kelompok.length - atas.length))
                  : t.semua}
              </Tautan>
            </p>
          )}
          <CariKelurahan
            contoh={b.cari.contohBeranda}
            onPilih={(k) => {
              setLokasi(k);
              pergi("/peta");
            }}
          />
          <p className="catatan-contoh" role="status">
            {keadaan === "contoh"
              ? t.contoh(b.f.tanggal(terkini.selesai))
              : keadaan === "memuat"
                ? t.memuat
                : t.langsung(b.f.jam(kini.selesai))}
          </p>
        </Babak>

        <BabakGempa onMasuk={setBab} />
        <BabakSungai onMasuk={setBab} />

        <Babak nama="hujan" onMasuk={setBab} pose={di(-7.02, 107.72, 700, -0.2, 0.8)}>
          <h2>{t.hujanJudul}</h2>
          {t.hujanIsi.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </Babak>

        <Babak nama="peta" onMasuk={setBab} pose={di(-6.9, 107.62, 1180, 0, 0.3)}>
          <h2>{t.petaJudul}</h2>
          <p>{t.petaIsi}</p>
          <Tautan href="/peta" className="tombol tombol-besar">
            {t.bukaPeta}
          </Tautan>
        </Babak>
      </main>

      <div className="lembar">
        <TepiAwan />
        <section className="isi" aria-labelledby="judul-tingkat">
          <h2 id="judul-tingkat">{t.tingkatJudul}</h2>
          <p className="pengantar">{t.tingkatIsi}</p>
          <PitaTingkat />
        </section>

        <section className="isi isi-dua" aria-labelledby="judul-sumber">
          <div>
            <h2 id="judul-sumber">{t.sumberJudul}</h2>
            <p className="pengantar">{t.sumberIsi}</p>
          </div>
          <ul className="sumber">
            {sumber.map((s) => (
              <li key={s.id} data-keadaan={s.keadaan}>
                <a href={s.tautan} target="_blank" rel="noreferrer">
                  {s.nama}
                </a>
                <span>{b.isiSumber[s.id]}</span>
                <span className="sumber-umur">
                  {s.keadaan === "tepat" ? "" : t.terlambat}
                  {s.menit === undefined
                    ? t.belumPernah
                    : b.f.lalu(kini.selesai - s.menit * 60_000, kini.selesai)}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="isi isi-dua" aria-labelledby="judul-batas">
          <h2 id="judul-batas">{t.batasJudul}</h2>
          <div className="prosa">
            {t.batasIsi.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
        </section>

        <section className="isi isi-dua" aria-labelledby="judul-sdg">
          <h2 id="judul-sdg">{t.sdgJudul}</h2>
          <ol className="sdg">
            {t.sdg.map(([n, nama]) => (
              <li key={n}>
                <strong>{n}</strong>
                <span>{nama}</span>
              </li>
            ))}
          </ol>
        </section>

        <footer className="kaki">
          <p>{t.kaki}</p>
          <nav aria-label={t.kanal}>
            <Tautan href="/tentang">{b.menu.tentang}</Tautan>
            <a href="https://www.bmkg.go.id">BMKG</a>
            <a href="https://www.bnpb.go.id">BNPB</a>
            <a href="https://bpbd.jabarprov.go.id">{t.bpbd}</a>
            <a href="https://github.com/ramirezzServer/siaga">{t.kode}</a>
          </nav>
        </footer>
      </div>
      {!wilayah && <p className="sr">{t.petaMemuat}</p>}
    </div>
  );
}

/** Satu layar cerita. Saat masuk tengah layar, kamera terbang ke `pose`. */
function Babak({
  nama,
  pose,
  onMasuk,
  children,
  tinggi = "biasa",
  acuan,
}: {
  nama: Bab;
  pose?: Pose;
  onMasuk: (b: Bab) => void;
  children: ReactNode;
  tinggi?: "pendek" | "biasa" | "panjang";
  acuan?: RefObject<HTMLElement | null>;
}) {
  const sendiri = useRef<HTMLElement>(null);
  const ref = acuan ?? sendiri;
  const { adegan } = usePanggung();
  const masuk = useInView(ref, { margin: "-50% 0px -50% 0px" });
  const poseRef = useRef(pose);
  poseRef.current = pose;

  useEffect(() => {
    if (!masuk) return;
    onMasuk(nama);
    const p = poseRef.current;
    if (!p) return;
    const sempit = window.innerWidth < 900;
    adegan?.terbangKe(sempit ? { ...p, jarak: p.jarak * 1.45 } : p, nama === "awal" ? 2.2 : 1.9);
  }, [masuk, adegan, nama, onMasuk]);

  return (
    <section ref={ref} className="babak" data-nama={nama} data-tinggi={tinggi}>
      <div className="babak-isi">{children}</div>
    </section>
  );
}

function BabakGempa({ onMasuk }: { onMasuk: (b: Bab) => void }) {
  const { landing: t, f } = useKamus();
  const ref = useRef<HTMLElement>(null);
  const { adegan, wilayah } = usePanggung();
  const masuk = useInView(ref, { margin: "-50% 0px -50% 0px" });
  const [putaran, setPutaran] = useState(0);
  const [jumlah, setJumlah] = useState(0);
  const jarak = useMemo(
    () =>
      wilayah && gempa
        ? daftarTerdampak(gempa, wilayah.kelurahan, wilayah.sungai).map((t) => t.km / KM_PER_PX)
        : [],
    [wilayah],
  );

  useEffect(() => {
    if (!masuk || !gempa?.quake || jarak.length === 0) return;
    const radius = gempa.quake.felt_radius_km / KM_PER_PX;
    const tenang = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (tenang || !adegan) {
      adegan?.setGempa({ x: gempa.x, y: gempa.y, radius, tingkat: gempa.level }, false);
      setJumlah(jarak.length);
      return;
    }
    setJumlah(0);
    let rangka = 0;
    // Kamera tiba dulu, baru tanah bergerak.
    const tunda = setTimeout(
      () => {
        adegan.setGempa({ x: gempa.x, y: gempa.y, radius, tingkat: gempa.level }, true);
        const maju = () => {
          // Jam peta, bukan jam dinding: angka dan gelombang tetap serempak di perangkat lambat.
          const muka = adegan.mukaGempa;
          let [a, b] = [0, jarak.length];
          while (a < b) {
            const m = (a + b) >> 1;
            if ((jarak[m] ?? 0) <= muka) a = m + 1;
            else b = m;
          }
          setJumlah(a);
          if (a < jarak.length) rangka = requestAnimationFrame(maju);
        };
        rangka = requestAnimationFrame(maju);
      },
      putaran === 0 ? 1500 : 60,
    );
    return () => {
      clearTimeout(tunda);
      cancelAnimationFrame(rangka);
    };
  }, [masuk, adegan, jarak, putaran]);

  if (!gempa) return null;
  return (
    <Babak nama="gempa" onMasuk={onMasuk} acuan={ref} pose={di(-6.95, 107.3, 1150, 0.2, 0.74)}>
      <h2>{t.gempaJudul}</h2>
      <p>{t.gempaIsi}</p>
      <p className="hitung">
        <span className="hitung-angka" aria-hidden="true">
          {f.angka(jumlah)}
        </span>
        <span className="sr">{f.angka(jarak.length)}</span>
        {t.gempaHitung}
      </p>
      <div className="babak-tombol">
        <button
          type="button"
          className="tombol"
          onClick={() => {
            setPutaran((p) => p + 1);
          }}
        >
          {t.ulang}
        </button>
        <Tautan href={`/kejadian/${gempa.kunci}`} className="tombol tombol-garis">
          {t.daftar}
        </Tautan>
      </div>
    </Babak>
  );
}

const jejak: [number, string, Pose][] = [
  [0, "Situ Cisanti", di(-7.16, 107.69, 330, 0.5, 0.98)],
  [0.17, "Dayeuhkolot", di(-6.99, 107.62, 330, 0.25, 0.9)],
  [0.42, "Waduk Saguling", di(-6.86, 107.4, 330, -0.25, 0.95)],
  [0.6, "Waduk Jatiluhur", di(-6.53, 107.37, 340, -0.35, 0.9)],
  [0.78, "Karawang", di(-6.28, 107.3, 380, -0.1, 0.8)],
  [1, "Muara Gembong", di(-6.0, 107.1, 420, 0, 0.72)],
];

function BabakSungai({ onMasuk }: { onMasuk: (b: Bab) => void }) {
  const { landing: t } = useKamus();
  const ref = useRef<HTMLElement>(null);
  const { adegan, wilayah } = usePanggung();
  const masuk = useInView(ref, { margin: "-50% 0px -50% 0px" });
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start center", "end center"] });
  const halus = useSpring(scrollYProgress, { stiffness: 120, damping: 28 });
  const [tempat, setTempat] = useState(0);

  useEffect(() => {
    if (!adegan || !masuk) return;
    const ikut = (p: number) => {
      const i = Math.max(
        0,
        jejak.findLastIndex(([t]) => t <= p),
      );
      setTempat(i);
      const a = jejak[i];
      const b = jejak[Math.min(jejak.length - 1, i + 1)];
      if (!a || !b) return;
      const maju = b[0] === a[0] ? 0 : (p - a[0]) / (b[0] - a[0]);
      const c = (x: number, y: number) => x + (y - x) * maju;
      adegan.keposisi(
        {
          x: c(a[2].x, b[2].x),
          y: c(a[2].y, b[2].y),
          jarak: c(a[2].jarak, b[2].jarak),
          azimut: c(a[2].azimut, b[2].azimut),
          miring: c(a[2].miring, b[2].miring),
        },
        2.6,
      );
    };
    ikut(scrollYProgress.get());
    return scrollYProgress.on("change", ikut);
  }, [adegan, masuk, scrollYProgress]);

  return (
    <Babak nama="sungai" onMasuk={onMasuk} tinggi="panjang" acuan={ref}>
      <h2>{t.sungaiJudul}</h2>
      <p>{t.sungaiIsi}</p>
      {wilayah && (
        <ProfilSungai
          profil={wilayah.sungai.profilCitarum}
          maju={halus}
          tempat={jejak[tempat]?.[1] ?? ""}
        />
      )}
    </Babak>
  );
}

function ProfilSungai({
  profil,
  maju,
  tempat,
}: {
  profil: readonly number[];
  maju: ReturnType<typeof useSpring>;
  tempat: string;
}) {
  const { landing: t, f: fmt } = useKamus();
  const L = 420;
  const T = 130;
  const km = profil[profil.length - 2] ?? 1;
  const y = (m: number) => T - Math.sqrt(m / 1600) * (T - 14) - 2;
  let d = "";
  for (let i = 0; i < profil.length; i += 2)
    d += `${i ? "L" : "M"}${((profil[i] ?? 0) / km) * L} ${y(profil[i + 1] ?? 0)}`;
  const tinggiDi = (p: number) => {
    const n = profil.length / 2 - 1;
    const i = Math.min(n - 1, Math.floor(p * n));
    const f = p * n - i;
    return (profil[i * 2 + 1] ?? 0) * (1 - f) + (profil[i * 2 + 3] ?? 0) * f;
  };
  const cx = useTransform(maju, (p) => Math.min(1, Math.max(0, p)) * L);
  const cy = useTransform(maju, (p) => y(tinggiDi(Math.min(1, Math.max(0, p)))));
  const lebar = useTransform(maju, (p) => Math.min(1, Math.max(0, p)) * L);
  const nol = useMotionValue(0);
  const mdpl = useTransform(
    [maju, nol],
    ([p]) => `${fmt.angka(Math.round(tinggiDi(Math.min(1, Math.max(0, Number(p))))))} m`,
  );
  return (
    <figure className="profil">
      <figcaption>
        <AnimatePresence mode="popLayout" initial={false}>
          <m.strong
            key={tempat}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -14 }}
            transition={{ duration: 0.3 }}
          >
            {tempat}
          </m.strong>
        </AnimatePresence>
        <m.span>{mdpl}</m.span>
      </figcaption>
      <svg viewBox={`-6 0 ${L + 12} ${T + 4}`} role="img" aria-label={t.profil}>
        <defs>
          <clipPath id="sudah">
            <m.rect x="-6" y="0" height={T + 4} style={{ width: lebar }} />
          </clipPath>
        </defs>
        <path d={`${d}L${L} ${T}L0 ${T}Z`} className="profil-tanah" />
        <path d={`${d}L${L} ${T}L0 ${T}Z`} className="profil-sudah" clipPath="url(#sudah)" />
        <path d={d} className="profil-garis" />
        <m.circle cx={cx} cy={cy} r="6" className="profil-titik" />
      </svg>
      <p>
        <span>{t.hulu}</span>
        <span>{t.keMuara(fmt.angka(Math.round(km)))}</span>
      </p>
    </figure>
  );
}
