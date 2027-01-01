"use client";

import { namaBahaya, TandaTingkat, tingkat as tokenTingkat, type Tingkat } from "@siaga/ui";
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

import { cianjur, terkini } from "@/contoh/skenario";
import { useData } from "@/data/penyedia";
import { CariKelurahan } from "@/lib/cari-kelurahan";
import { aktifPada, areaCuaca, daftarTerdampak } from "@/lib/kejadian";
import { Kepala } from "@/lib/kepala";
import { useLokasi } from "@/lib/lokasi";
import { Tautan, usePergi } from "@/lib/tautan";
import { angka, jam, lalu, tanggal } from "@/lib/waktu";
import { LabelPeta } from "@/panggung/label";
import { usePanggung } from "@/panggung/panggung";
import { Penanda } from "@/panggung/penanda";
import { KM_PER_PX, kePeta } from "@/relief/geo";
import type { Pose } from "@/relief/kamera";

import { TepiAwan } from "./tepi-awan";
import { Tirai } from "./tirai";
import { PitaTingkat } from "./pita-tingkat";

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
  const { adegan, wilayah, datar } = usePanggung();
  const { setLokasi } = useLokasi();
  const pergi = usePergi();
  const [bab, setBab] = useState<Bab>("awal");
  const { keadaan, skenario, sumber } = useData();
  const kini = skenario[0];
  const aktif = useMemo(
    () =>
      kini.kejadian
        .filter((k) => aktifPada(k, kini.selesai))
        .sort((a, b) => b.level - a.level || b.occurred_at.localeCompare(a.occurred_at)),
    [kini],
  );
  usePanggungLanding(bab);

  // Status sungai dan cuaca untuk pembuka.
  useEffect(() => {
    if (!adegan) return;
    const sungai = Object.fromEntries(
      (bab === "sungai"
        ? [["Citarum", 3]]
        : aktif
            .filter((k) => k.flood?.river)
            .sort((a, b) => a.level - b.level)
            .map((k) => [k.flood?.river, k.level])) as [string, Tingkat][],
    );
    adegan.setSungai(sungai, bab !== "gempa");
    // Cerita hujan memakai contoh; pembuka menggambar peringatan yang sedang berlaku.
    adegan.setCuaca(
      bab === "hujan" && hujan ? areaCuaca(hujan) : bab === "awal" ? aktif.flatMap(areaCuaca) : [],
    );
    adegan.setTampilCuaca(true, bab === "hujan" ? 1 : bab === "awal" ? 0.96 : 0);
    adegan.setRadius([]);
    if (bab !== "gempa") adegan.setGempa(undefined, false);
  }, [adegan, bab, aktif]);

  useEffect(
    () => () => {
      adegan?.setGempa(undefined, false);
    },
    [adegan],
  );

  return (
    <div className="landing">
      <Kepala nada="laut" />
      {bab !== "gempa" && bab !== "hujan" && <LabelPeta ringkas={bab === "awal"} />}
      <div className="lapisan-penanda" aria-hidden="true" inert>
        <AnimatePresence>
          {(adegan ?? datar) &&
            bab === "awal" &&
            aktif.map((k) => <Penanda key={k.kunci} kejadian={k} aktif terpilih={false} />)}
        </AnimatePresence>
      </div>
      <Tirai maju={geserTirai[bab]} />
      <main>
        <Babak nama="awal" onMasuk={setBab} tinggi="pendek" pose={di(-6.9, 107.62, 1330, 0, 0.66)}>
          <h1>Ada apa di Jawa Barat sekarang?</h1>
          <ul className="ringkasan">
            {aktif.slice(0, 4).map((k) => (
              <li key={k.kunci}>
                <Tautan href={`/kejadian/${k.kunci}`}>
                  <TandaTingkat tingkat={k.level} jenis={k.kind} ukuran={34} />
                  <span>
                    <strong>{tokenTingkat[k.level].nama}</strong> {namaBahaya[k.kind].toLowerCase()}
                  </span>
                  <span className="ringkasan-tempat">{k.summary}</span>
                </Tautan>
              </li>
            ))}
          </ul>
          <CariKelurahan
            contoh="Cek kelurahanmu, misalnya Dago"
            onPilih={(k) => {
              setLokasi(k);
              pergi("/peta");
            }}
          />
          <p className="catatan-contoh" role="status">
            {keadaan === "contoh"
              ? `Server SIAGA sedang tidak terjangkau, jadi ini contoh. Gempa memakai data BMKG ${tanggal(terkini.selesai)}; cuaca, banjir, dan titik api dibuat-buat.`
              : keadaan === "memuat"
                ? "Memuat data terbaru."
                : aktif.length === 0
                  ? `Tidak ada kejadian aktif. Diperiksa pukul ${jam(kini.selesai)}.`
                  : `Data langsung, pukul ${jam(kini.selesai)}.`}
          </p>
        </Babak>

        <BabakGempa onMasuk={setBab} />
        <BabakSungai onMasuk={setBab} />

        <Babak nama="hujan" onMasuk={setBab} pose={di(-7.02, 107.72, 700, -0.2, 0.8)}>
          <h2>Peringatan hujan digambar di wilayahnya</h2>
          <p>
            BMKG menerbitkan peringatan dini untuk kecamatan tertentu, sering kali hanya berlaku dua
            sampai tiga jam. SIAGA menggambar batasnya di peta dan menghapusnya begitu masa
            berlakunya habis.
          </p>
          <p>
            Kalimat BMKG ditampilkan utuh dengan nama sumbernya, terpisah dari penjelasan yang
            ditulis SIAGA.
          </p>
        </Babak>

        <Babak nama="peta" onMasuk={setBab} pose={di(-6.9, 107.62, 1180, 0, 0.3)}>
          <h2>Putar ulang tiga hari terakhir</h2>
          <p>
            Geser garis waktu untuk melihat kapan hujan turun, kapan sungai naik, dan kapan tanah
            bergerak. Klik di mana saja di peta untuk memeriksa kelurahan itu.
          </p>
          <Tautan href="/peta" className="tombol tombol-besar">
            Buka peta
          </Tautan>
        </Babak>
      </main>

      <div className="lembar">
        <TepiAwan />
        <section className="isi" aria-labelledby="judul-tingkat">
          <h2 id="judul-tingkat">Empat tingkat, empat bentuk</h2>
          <p className="pengantar">
            Warna hangat di SIAGA hanya berarti satu hal: ada bahaya. Bentuknya ikut berbeda, jadi
            tetap terbaca bila warnanya tidak terlihat.
          </p>
          <PitaTingkat />
        </section>

        <section className="isi isi-dua" aria-labelledby="judul-sumber">
          <div>
            <h2 id="judul-sumber">Datanya dari mana</h2>
            <p className="pengantar">
              Setiap angka punya sumber dan umur. Kalau satu sumber terlambat, SIAGA mengatakannya
              dan tidak menyembunyikan datanya.
            </p>
          </div>
          <ul className="sumber">
            {sumber.map((s) => (
              <li key={s.nama} data-keadaan={s.keadaan}>
                <a href={s.tautan} target="_blank" rel="noreferrer">
                  {s.nama}
                </a>
                <span>{s.isi}</span>
                <span className="sumber-umur">
                  {s.keadaan === "tepat" ? "" : "Terlambat, "}
                  {s.menit === undefined
                    ? "belum pernah diterima"
                    : lalu(kini.selesai - s.menit * 60_000, kini.selesai)}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="isi isi-dua" aria-labelledby="judul-batas">
          <h2 id="judul-batas">Yang tidak bisa dijanjikan SIAGA</h2>
          <div className="prosa">
            <p>
              Gempa tidak bisa diprediksi, dan SIAGA tidak mencobanya. Radius dirasakan dan potensi
              banjir adalah perkiraan dari model, selalu diberi label begitu.
            </p>
            <p>
              SIAGA adalah proyek portofolio independen, bukan layanan resmi BMKG, BNPB, atau BPBD.
              Dalam keadaan darurat, ikuti arahan petugas dan hubungi 112.
            </p>
            <p>
              Dibuat mendukung tiga tujuan pembangunan berkelanjutan: kehidupan sehat (3), kota dan
              permukiman berkelanjutan (11), dan penanganan perubahan iklim (13).
            </p>
          </div>
        </section>

        <footer className="kaki">
          <p>
            Gempa dan peringatan cuaca: BMKG. Pembanding gempa: USGS. Debit sungai dan hujan:
            Open-Meteo, GloFAS. Titik api: NASA FIRMS. Ketinggian: Terrain Tiles (SRTM, GMTED2010,
            ETOPO1). Batas wilayah: cahyadsn, Kemendagri.
          </p>
          <nav aria-label="Kanal resmi">
            <a href="https://www.bmkg.go.id">BMKG</a>
            <a href="https://www.bnpb.go.id">BNPB</a>
            <a href="https://bpbd.jabarprov.go.id">BPBD Jawa Barat</a>
            <a href="https://github.com/ramirezzServer/siaga">Kode sumber</a>
          </nav>
        </footer>
      </div>
      {!wilayah && <p className="sr">Peta sedang dimuat.</p>}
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
      <h2>Siapa saja yang merasakan?</h2>
      <p>
        21 November 2022, pukul 13.21, gempa M5,6 mengguncang Cianjur. Dari magnitudo dan
        kedalamannya, SIAGA memperkirakan seberapa jauh getarannya terasa, lalu menyebut
        kelurahannya satu per satu.
      </p>
      <p className="hitung">
        <span className="hitung-angka" aria-hidden="true">
          {angka(jumlah)}
        </span>
        <span className="sr">{angka(jarak.length)}</span>
        kelurahan dan desa di Jawa Barat diperkirakan merasakannya
      </p>
      <div className="babak-tombol">
        <button
          type="button"
          className="tombol"
          onClick={() => {
            setPutaran((p) => p + 1);
          }}
        >
          Ulangi gelombang
        </button>
        <Tautan href={`/kejadian/${gempa.kunci}`} className="tombol tombol-garis">
          Lihat daftarnya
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
      const t = b[0] === a[0] ? 0 : (p - a[0]) / (b[0] - a[0]);
      const c = (x: number, y: number) => x + (y - x) * t;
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
      <h2>Hujan di hulu, banjir di hilir</h2>
      <p>
        Citarum turun 1.500 meter dari Situ Cisanti ke Laut Jawa. SIAGA memantau debitnya di enam
        titik dan membandingkannya dengan catatan 28 tahun, supaya orang di hilir tahu sebelum
        airnya sampai.
      </p>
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
    ([p]) => `${angka(Math.round(tinggiDi(Math.min(1, Math.max(0, Number(p))))))} m`,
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
      <svg
        viewBox={`-6 0 ${L + 12} ${T + 4}`}
        role="img"
        aria-label="Penampang ketinggian Citarum dari hulu 1.560 meter sampai muara"
      >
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
        <span>Hulu</span>
        <span>{angka(Math.round(km))} km ke muara</span>
      </p>
    </figure>
  );
}
