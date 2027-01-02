"use client";

import {
  KartuPeringatan,
  TandaTingkat,
  tingkat as tokenTingkat,
  type TeksResmi,
  type Tingkat,
} from "@siaga/ui";
import * as m from "motion/react-m";
import { useEffect, useMemo, useState } from "react";

import type { Kamus } from "@/bahasa/id";
import { useKamus } from "@/bahasa/konteks";
import { useTerdampak } from "@/data/terdampak";
import { diLembar } from "@/data/ubah";
import { ratakan } from "@/lib/cari";
import {
  ambangBanjir,
  alurBanjir,
  areaCuaca,
  jendelaHujan,
  nilaiBanjir,
  tempelSungai,
  type Kejadian,
} from "@/lib/kejadian";
import { Kepala } from "@/lib/kepala";
import { Tautan } from "@/lib/tautan";
import {
  angkaBanjir,
  hanyaMungkin,
  judul,
  langkah,
  namaTitik,
  puncakBanjir,
  sebutTingkat,
} from "@/lib/sebut";
import { LabelPeta } from "@/panggung/label";
import { usePanggung } from "@/panggung/panggung";
import { Penanda } from "@/panggung/penanda";
import { JangkauanDatar } from "@/panggung/peta-datar";
import { KM_PER_PX } from "@/relief/geo";
import { jarakUntuk } from "@/relief/kamera";
import { pasangKendali } from "@/relief/kendali";

/** Tiga baris pertama kartu; judul halaman sudah menyebut tempatnya, jadi tidak diulang. */
function pokok(k: Kejadian, b: Kamus): { judul: string; tempat: string; waktu: string } {
  const t = b.detail;
  const { hari, jam, angka } = b.f;
  const saat = (w: string) => t.pukul(hari(w), b.f.tanggal(w).slice(-4), jam(w));
  const aktif = k.status === "active" || k.contoh;
  if (k.quake)
    return {
      judul: saat(k.occurred_at),
      tempat: t.gempaPokok(angka(k.quake.depth_km), angka(Math.round(k.quake.felt_radius_km))),
      waktu: aktif ? t.aktifGempa : "",
    };
  const masa = `${hari(k.expires_at)}, ${jam(k.expires_at)}`;
  if (k.flood) {
    const { tengah, atas, ambang, tingkat } = angkaBanjir(k);
    const satuan = b.satuan[k.flood.unit];
    const puncak = puncakBanjir(k);
    return {
      judul: aktif && puncak ? t.puncak(hari(puncak)) : t.berakhir(masa),
      tempat: t.banjirPokok(
        `${angka(tengah ?? 0)} ${satuan}`,
        atas === undefined ? undefined : angka(atas),
        b.tingkat[tingkat],
        `${angka(ambang ?? 0)} ${satuan}`,
      ),
      waktu: t.harian,
    };
  }
  if (k.fire)
    return {
      judul: b.sebut.terlihat(saat(k.fire.last_detected_at)).replace(/^./, (c) => c.toUpperCase()),
      tempat: t.deteksi(angka(k.fire.detection_count)),
      waktu: t.apiCatatan,
    };
  return {
    judul: aktif ? t.berlaku(masa) : t.berakhir(masa),
    tempat: k.weather ? t.luas(angka(Math.round(k.weather.area_km2))) : "",
    waktu: t.mulai(saat(k.occurred_at)),
  };
}

/** Kalimat BMKG apa adanya; daftar kecamatannya bisa ratusan, jadi dilipat. */
function teksResmi(k: Kejadian, b: Kamus): TeksResmi | undefined {
  const w = k.weather;
  if (!w) return undefined;
  const teks = (b.kode === "en" ? w.text_en : undefined) ?? w.text_id;
  const isi = [teks.description, teks.instruction].filter(Boolean).join("\n");
  const catatan = k.contoh
    ? b.detail.kalimatContoh
    : b.kode === "en" && !w.text_en
      ? b.detail.resmiAsing
      : undefined;
  return {
    sumber: "BMKG",
    isi,
    ...(catatan ? { catatan } : {}),
    ...(isi.length > 420 ? { lipat: b.detail.teksAsli } : {}),
  };
}

/** "IV Blitar, IV Malang, III Bantul" menjadi baris per kekuatan guncangan. */
export function susunDirasakan(teks: string): [string, string[]][] {
  const hasil = new Map<string, string[]>();
  for (const bagian of teks.split(/,\s*/)) {
    const [, kuat, tempat] =
      /^([IVX]+(?:\s*[-–]\s*[IVX]+)?)\s+(?!MMI)(.+)$/.exec(bagian.trim()) ?? [];
    if (!kuat || !tempat) return [];
    hasil.set(kuat, [...(hasil.get(kuat) ?? []), tempat]);
  }
  return [...hasil];
}

/** Detail kejadian: teks lebih dulu, peta di sampingnya sebagai pendamping. */
export function DetailKejadian({ kejadian }: { kejadian: Kejadian }) {
  const b = useKamus();
  const t = b.detail;
  const { adegan, kanvas, datar, wilayah } = usePanggung();
  const k = useMemo(
    () => (wilayah ? tempelSungai(kejadian, wilayah.sungai) : kejadian),
    [kejadian, wilayah],
  );
  const resmi = teksResmi(k, b);
  const aktif = k.status === "active" || k.contoh;

  useEffect(() => {
    if (!adegan) return;
    const r = k.quake ? k.quake.felt_radius_km / KM_PER_PX : k.kind === "weather" ? 120 : 70;
    const gempa = k.quake ? { x: k.x, y: k.y, radius: r, tingkat: k.level } : undefined;
    adegan.setCuaca(areaCuaca(k));
    adegan.setTampilCuaca(true, 0);
    const sungai = alurBanjir(k, wilayah?.sungai);
    adegan.setSungai(sungai ? { [sungai]: k.level } : {}, true);
    adegan.setRadius(gempa ? [gempa] : []);
    const atur = () => {
      if (window.innerWidth >= 1000)
        adegan.setRuang(Math.min(700, window.innerWidth * 0.52) / 2, 0);
      else adegan.setRuang(0, -window.innerHeight * 0.3);
    };
    atur();
    window.addEventListener("resize", atur);
    const jauh = !diLembar(k);
    const ke = jauh
      ? { x: 520, y: 455 }
      : k.quake
        ? { x: k.x + (520 - k.x) * 0.2, y: k.y + (430 - k.y) * 0.25 }
        : k;
    adegan.terbangKe(
      {
        ...ke,
        jarak: jauh ? 1500 : Math.min(1500, jarakUntuk(r * (k.quake ? 0.9 : 1), adegan.aspek)),
        azimut: 0,
        miring: 0.6,
      },
      1.8,
    );
    const t = setTimeout(() => {
      adegan.setGempa(gempa, true);
    }, 1300);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", atur);
      adegan.setGempa(undefined, false);
      adegan.setRadius([]);
    };
  }, [adegan, k, wilayah]);

  useEffect(() => {
    if (!kanvas || !adegan) return;
    return pasangKendali(kanvas, adegan, {});
  }, [kanvas, adegan]);

  return (
    <div className="detail">
      <LabelPeta ringkas />
      <div className="lapisan-penanda" aria-hidden="true" inert>
        {datar && wilayah && <JangkauanDatar kejadian={[k]} pilih={k} sungai={wilayah.sungai} />}
        {(adegan ?? datar) && diLembar(k) && <Penanda kejadian={k} aktif terpilih />}
      </div>
      <m.main
        id="isi"
        className="detail-lembar"
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <Kepala nada="kertas" />
        <div className="detail-atas">
          <Tautan href="/peta" className="kembali">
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
            {t.kembali}
          </Tautan>
          <Bagikan judul={judul(k, b, wilayah)} />
        </div>
        {k.drill && <p className="tanda-latihan">{t.latihan}</p>}
        <h1>{judul(k, b, wilayah)}</h1>
        <KartuPeringatan
          tingkat={k.level}
          jenis={k.kind}
          kata={{ tingkat: sebutTingkat(k, b), jenis: b.bahaya[k.kind], sumber: t.sumber }}
          {...pokok(k, b)}
          langkah={aktif ? langkah(k, b) : t.selesai}
          {...(resmi ? { resmi } : {})}
        />
        {(k.status === "retracted" || k.status === "merged") && (
          <p className="catatan-contoh">
            {k.status === "retracted" ? t.ditarik : t.digabung}{" "}
            {k.merged_into && <Tautan href={`/kejadian/${k.merged_into}`}>{t.gabungan}</Tautan>}
          </p>
        )}
        {k.contoh && <p className="catatan-contoh">{t.contoh}</p>}

        {k.quake && <PenampangGempa k={k} />}
        {k.flood && <GrafikDebit k={k} />}

        <section>
          <h2>{t.panduan}</h2>
          <ul className="panduan">
            {b.panduan[k.kind].map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </section>

        <DaftarKelurahan k={k} />
        {k.quake && <Dirasakan teks={k.quake.felt_description} peta={k.quake.shakemap_url} />}
        <Pembanding k={k} />

        <section className="detail-sumber">
          <p>
            {t.sumber}
            {(k.quake?.source_url ?? k.weather?.source_url) ? (
              <a href={k.quake?.source_url ?? k.weather?.source_url ?? ""}>
                {b.sumber[k.primary_source]}
              </a>
            ) : (
              b.sumber[k.primary_source]
            )}
            .
            {k.weather?.web_url && (
              <>
                {" "}
                <a href={k.weather.web_url}>{t.bagan}</a>.
              </>
            )}
          </p>
          <p>
            {t.bukanResmi}
            <a href="tel:112">112</a>.
          </p>
        </section>
      </m.main>
    </div>
  );
}

/** Irisan tanah: kedalaman pusat gempa dan seberapa jauh getarannya terasa, dengan skala sama. */
function PenampangGempa({ k }: { k: Kejadian }) {
  const { detail: t, f } = useKamus();
  const { angka } = f;
  const q = k.quake;
  if (!q || q.felt_radius_km <= 0) return null;
  const L = 600;
  const skala = (L / 2 - 30) / q.felt_radius_km;
  const R = Math.hypot(q.felt_radius_km, q.depth_km) * skala;
  const tanah = 66;
  const y = tanah + q.depth_km * skala;
  const T = Math.max(150, Math.min(y + 60, 260));
  const cincin = [0.25, 0.5, 0.75, 1];
  return (
    <section>
      <h2>{t.dalam}</h2>
      <p>{t.dalamIsi(angka(q.depth_km), angka(Math.round(q.felt_radius_km)))}</p>
      <figure className="penampang">
        <svg
          viewBox={`0 0 ${L} ${T}`}
          role="img"
          aria-label={t.dalamLabel(angka(q.depth_km), angka(Math.round(q.felt_radius_km)))}
        >
          <defs>
            <clipPath id="bawah">
              <rect x="0" y={tanah} width={L} height={T - tanah} />
            </clipPath>
          </defs>
          <rect x="0" y={tanah} width={L} height={T - tanah} className="tanah" />
          <g clipPath="url(#bawah)">
            {cincin.map((c, i) => (
              <m.circle
                key={c}
                cx={L / 2}
                cy={y}
                className="cincin"
                initial={{ r: 4, opacity: 0 }}
                whileInView={{ r: R * c, opacity: 1 - i * 0.2 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ duration: 1.3, delay: 0.1 + i * 0.1, ease: [0.22, 1, 0.36, 1] }}
              />
            ))}
          </g>
          <path d={`M0 ${tanah}H${L}`} className="garis-tanah" />
          <m.path
            d={`M30 ${tanah - 12}v-8H${L - 30}v8`}
            className="ukur"
            initial={{ pathLength: 0 }}
            whileInView={{ pathLength: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.9, delay: 0.5 }}
          />
          <text x={L / 2} y={tanah - 30} textAnchor="middle">
            {t.ujung(angka(Math.round(q.felt_radius_km * 2)))}
          </text>
          <circle cx={L / 2} cy={y} r="7" fill={tokenTingkat[k.level].warna} className="pusat" />
          <text x={L / 2 + 14} y={y + 24} className="di-tanah">
            {t.pusat(angka(q.depth_km))}
          </text>
        </svg>
        <figcaption>{t.dalamCatatan}</figcaption>
      </figure>
    </section>
  );
}

function GrafikDebit({ k }: { k: Kejadian }) {
  const b = useKamus();
  const t0 = b.detail;
  const { angka, hari } = b.f;
  const f = k.flood;
  const a = f && ambangBanjir(f);
  if (!f || !a || f.days.length === 0) return null;
  const debit = f.indicator === "discharge";
  const maks =
    Math.max(
      a.bahaya,
      ...f.days.map((d) => Math.max(nilaiBanjir(f, d), d.discharge_p75_m3s ?? 0)),
    ) * 1.06;
  const pct = (q: number) => `${(q / maks) * 100}%`;
  const ambang: [Tingkat, number][] = [
    [2, a.waspada],
    [3, a.siaga],
    [4, a.bahaya],
  ];
  const puncak = puncakBanjir(k);
  const kapan = hari(puncak ?? k.occurred_at);
  const jam = jendelaHujan(f);
  const { atas } = angkaBanjir(k);
  const nama = [f.river, namaTitik(k, b)].filter(Boolean).join(", ");
  return (
    <section>
      <h2>{debit ? t0.debit(nama) : t0.hujanDi(f.site_name.replace(/^sub-DAS /i, ""))}</h2>
      <p>{debit ? t0.grafik(kapan) : t0.grafikHujan(kapan, jam)}</p>
      {hanyaMungkin(k) && atas !== undefined && (
        <p>{t0.mungkin(b.tingkat[k.level], `${angka(atas)} ${b.satuan[f.unit]}`)}</p>
      )}
      <figure className="debit">
        <div className="debit-bidang">
          {ambang.map(([t, q]) => (
            <div
              key={t}
              className="debit-ambang"
              style={{ bottom: pct(q), borderColor: tokenTingkat[t].warna }}
            >
              <TandaTingkat tingkat={t} ukuran={16} />
              <span>{b.tingkat[t]}</span>
            </div>
          ))}
          <ol>
            {f.days.map((d, i) => {
              const q = nilaiBanjir(f, d);
              return (
                <li key={d.date}>
                  <m.div
                    className="debit-batang"
                    data-puncak={d.date === puncak}
                    data-pendek={q / maks < 0.14 || undefined}
                    data-tingkat={d.level}
                    initial={{ height: 0 }}
                    whileInView={{ height: pct(q) }}
                    viewport={{ once: true, margin: "-40px" }}
                    transition={{ duration: 0.7, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <span>{angka(q)}</span>
                  </m.div>
                  {debit && (d.discharge_p75_m3s ?? 0) > q && (
                    <i
                      className="debit-atas"
                      style={{ bottom: pct(d.discharge_p75_m3s ?? 0) }}
                      title={`${t0.kemungkinanAtas} ${angka(d.discharge_p75_m3s ?? 0)}`}
                    />
                  )}
                </li>
              );
            })}
          </ol>
        </div>
        <ol className="debit-hari" aria-hidden="true">
          {f.days.map((d) => (
            <li key={d.date}>
              {b.f.hariPisah(d.date).map((bagian) => (
                <span key={bagian}>{bagian}</span>
              ))}
            </li>
          ))}
        </ol>
        <figcaption>{debit ? t0.debitCatatan : t0.hujanCatatan(jam)}</figcaption>
      </figure>
    </section>
  );
}

const AWAL = 8;

function DaftarKelurahan({ k }: { k: Kejadian }) {
  const { detail: t, f } = useKamus();
  const [tampil, setTampil] = useState(AWAL);
  const [saring, setSaring] = useState("");
  const { daftar, jumlah, resmi, gagal } = useTerdampak(k);
  const cocok = useMemo(() => {
    const kata = ratakan(saring);
    if (!daftar || kata === "") return daftar ?? [];
    return daftar.filter((x) =>
      ` ${ratakan(`${x.nama} ${x.kecamatan} ${x.kabupaten}`)}`.includes(` ${kata}`),
    );
  }, [daftar, saring]);
  if (jumlah === 0) return null;
  return (
    <section>
      <h2>{t.kelurahan}</h2>
      <p>
        {gagal
          ? t.kelurahanGagal
          : jumlah === undefined
            ? t.kelurahanMemuat
            : t.kelurahanIsi(f.angka(jumlah), resmi)}
      </p>
      {daftar && daftar.length > AWAL && (
        <input
          type="search"
          className="saring"
          placeholder={t.saring}
          aria-label={t.saringLabel}
          value={saring}
          onChange={(e) => {
            setSaring(e.target.value);
            setTampil(AWAL);
          }}
        />
      )}
      {daftar && daftar.length > 0 && cocok.length === 0 && <p>{t.saringKosong}</p>}
      <ol className="kelurahan">
        {cocok.slice(0, tampil).map((x) => (
          <li key={x.kunci}>
            <span>
              <strong>{x.nama}</strong> {x.kecamatan}, {x.kabupaten}
            </span>
            <span>{x.ukuran}</span>
          </li>
        ))}
      </ol>
      {cocok.length > tampil && (
        <button
          type="button"
          className="tombol tombol-garis"
          onClick={() => {
            setTampil((n) => n + 40);
          }}
        >
          {t.lagi(f.angka(Math.min(40, cocok.length - tampil)))}
        </button>
      )}
    </section>
  );
}

/** Laporan warga per kekuatan guncangan, dan peta guncangan BMKG bila ada. */
function Dirasakan({ teks, peta }: { teks: string; peta: string | null }) {
  const { detail: t } = useKamus();
  const baris = susunDirasakan(teks);
  if (teks === "" && !peta) return null;
  return (
    <section>
      <h2>{t.dirasakan}</h2>
      <p>{t.dirasakanIsi}</p>
      {baris.length > 0 ? (
        <dl className="dirasakan">
          {baris.map(([kuat, tempat]) => (
            <div key={kuat}>
              <dt>{kuat}</dt>
              <dd>{tempat.join(", ")}</dd>
            </div>
          ))}
        </dl>
      ) : (
        teks && <p>{teks}.</p>
      )}
      {peta && (
        <p>
          <a href={peta} target="_blank" rel="noreferrer">
            {t.shakemap}
          </a>
        </p>
      )}
    </section>
  );
}

function Pembanding({ k }: { k: Kejadian }) {
  const { detail: t, f } = useKamus();
  // BMKG menerbitkan satu gempa di beberapa daftar; yang dibandingkan adalah lembaganya.
  const laporan = [
    ...new Map(
      [...(k.quake?.reports ?? [])]
        .sort((a, c) => Number(a.primary) - Number(c.primary))
        .map((r) => [r.source, r]),
    ).values(),
  ].reverse();
  if (laporan.length < 2) return null;
  return (
    <section>
      <h2>{t.duaLaporan}</h2>
      <p>{t.duaLaporanIsi}</p>
      <div className="banding">
        <table>
          <thead>
            <tr>
              {t.kolom.map((x) => (
                <th key={x} scope="col">
                  {x}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {laporan.map((r) => (
              <tr key={r.source}>
                <th scope="row">
                  {r.url ? <a href={r.url}>{r.source.toUpperCase()}</a> : r.source.toUpperCase()}
                </th>
                <td>{f.jamDetik(r.occurred_at)}</td>
                <td>{f.desimal(r.magnitude)}</td>
                <td>{f.angka(r.depth_km)} km</td>
                <td>
                  {t.posisi(
                    f.desimal(Math.abs(r.location.latitude)),
                    r.location.latitude < 0,
                    f.desimal(r.location.longitude),
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Kabar bahaya paling sering diteruskan lewat grup keluarga. */
function Bagikan({ judul: nama }: { judul: string }) {
  const { detail: t } = useKamus();
  const [salin, setSalin] = useState(false);
  useEffect(() => {
    if (!salin) return;
    const jeda = setTimeout(() => {
      setSalin(false);
    }, 2500);
    return () => {
      clearTimeout(jeda);
    };
  }, [salin]);
  const bagikan = async () => {
    const url = window.location.href;
    try {
      if (matchMedia("(pointer: coarse)").matches && "share" in navigator)
        await navigator.share({ title: nama, url });
      else {
        await navigator.clipboard.writeText(url);
        setSalin(true);
      }
    } catch {
      // Dibatalkan pengguna, atau peramban tidak mengizinkan.
    }
  };
  return (
    <button type="button" className="bagikan" onClick={() => void bagikan()}>
      <span aria-live="polite">{salin ? t.tersalin : t.bagikan}</span>
    </button>
  );
}
