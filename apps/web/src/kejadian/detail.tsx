"use client";

import { KartuPeringatan, TandaTingkat, tingkat as tokenTingkat, type Tingkat } from "@siaga/ui";
import * as m from "motion/react-m";
import { useEffect, useMemo, useState } from "react";

import { useTerdampak } from "@/data/terdampak";
import { ratakan } from "@/lib/cari";
import {
  ambangBanjir,
  areaCuaca,
  langkah,
  nilaiBanjir,
  panduan,
  satuanBanjir,
  type Kejadian,
} from "@/lib/kejadian";
import { Kepala } from "@/lib/kepala";
import { Tautan } from "@/lib/tautan";
import { angka, desimal, hari, jam, tanggal } from "@/lib/waktu";
import { LabelPeta } from "@/panggung/label";
import { usePanggung } from "@/panggung/panggung";
import { Penanda } from "@/panggung/penanda";
import { JangkauanDatar } from "@/panggung/peta-datar";
import { KM_PER_PX } from "@/relief/geo";
import { jarakUntuk } from "@/relief/kamera";
import { pasangKendali } from "@/relief/kendali";

const namaSumber: Record<Kejadian["primary_source"], string> = {
  bmkg: "BMKG",
  usgs: "USGS",
  openmeteo: "Open-Meteo",
  openaq: "OpenAQ",
  firms: "NASA FIRMS",
  drill: "Latihan",
};

/** Tiga baris pertama kartu; judul halaman sudah menyebut tempatnya, jadi tidak diulang. */
function pokok(k: Kejadian): { judul: string; tempat: string; waktu: string } {
  const sejak = `${hari(k.occurred_at)} ${tanggal(k.occurred_at).slice(-4)}, pukul ${jam(k.occurred_at)}`;
  if (k.quake)
    return { judul: k.summary, tempat: sejak, waktu: "Dianggap aktif 6 jam sejak terjadi" };
  const rincian = k.weather
    ? `Wilayah seluas ${angka(k.weather.area_km2)} km²`
    : k.flood
      ? `Di atas ambang sejak ${sejak}`
      : `${angka(k.fire?.detection_count ?? 0)} deteksi satelit`;
  return {
    judul: `Berlaku sampai ${hari(k.expires_at)}, ${jam(k.expires_at)}`,
    tempat: rincian,
    waktu: k.flood ? "Diperbarui tiap hari dari model" : `Mulai ${sejak}`,
  };
}

/** Detail kejadian: teks lebih dulu, peta di sampingnya sebagai pendamping. */
export function DetailKejadian({ kejadian: k }: { kejadian: Kejadian }) {
  const { adegan, kanvas, datar, wilayah } = usePanggung();

  useEffect(() => {
    if (!adegan) return;
    const r = k.quake ? k.quake.felt_radius_km / KM_PER_PX : k.kind === "weather" ? 120 : 70;
    const gempa = k.quake ? { x: k.x, y: k.y, radius: r, tingkat: k.level } : undefined;
    adegan.setCuaca(areaCuaca(k));
    adegan.setTampilCuaca(true, 0);
    adegan.setSungai(k.flood?.river ? { [k.flood.river]: k.level } : {}, true);
    adegan.setRadius(gempa ? [gempa] : []);
    const atur = () => {
      if (window.innerWidth >= 1000)
        adegan.setRuang(Math.min(700, window.innerWidth * 0.52) / 2, 0);
      else adegan.setRuang(0, -window.innerHeight * 0.3);
    };
    atur();
    window.addEventListener("resize", atur);
    const ke = k.quake ? { x: k.x + (520 - k.x) * 0.2, y: k.y + (430 - k.y) * 0.25 } : k;
    adegan.terbangKe(
      { ...ke, jarak: jarakUntuk(r * (k.quake ? 0.9 : 1), adegan.aspek), azimut: 0, miring: 0.6 },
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
  }, [adegan, k]);

  useEffect(() => {
    if (!kanvas || !adegan) return;
    return pasangKendali(kanvas, adegan, {});
  }, [kanvas, adegan]);

  return (
    <div className="detail">
      <LabelPeta ringkas />
      <div className="lapisan-penanda" aria-hidden="true" inert>
        {datar && wilayah && <JangkauanDatar kejadian={[k]} pilih={k} sungai={wilayah.sungai} />}
        {(adegan ?? datar) && <Penanda kejadian={k} aktif terpilih />}
      </div>
      <m.main
        className="detail-lembar"
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <Kepala nada="kertas" />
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
          Kembali ke peta
        </Tautan>
        {k.drill && <p className="tanda-latihan">LATIHAN, bukan kejadian sungguhan</p>}
        <h1>{k.title}</h1>
        <KartuPeringatan
          tingkat={k.level}
          jenis={k.kind}
          {...pokok(k)}
          langkah={langkah(k.kind, k.level)}
          {...(k.weather
            ? {
                resmi: {
                  sumber: "BMKG",
                  isi: k.weather.text_id.description,
                  ...(k.contoh ? { catatan: "contoh kalimat, bukan peringatan asli" } : {}),
                },
              }
            : {})}
        />
        {k.status !== "active" && !k.contoh && (
          <p className="catatan-contoh">
            {k.status === "retracted"
              ? "Kejadian ini sudah ditarik oleh sumbernya."
              : k.status === "merged"
                ? "Laporan ini digabung ke kejadian lain."
                : "Kejadian ini sudah berakhir."}{" "}
            {k.merged_into && (
              <Tautan href={`/kejadian/${k.merged_into}`}>Buka kejadian gabungannya</Tautan>
            )}
          </p>
        )}
        {k.contoh && (
          <p className="catatan-contoh">
            Kejadian ini contoh untuk tahap desain. Angka dan waktunya bukan data nyata.
          </p>
        )}

        {k.quake && <PenampangGempa k={k} />}
        {k.flood && <GrafikDebit k={k} />}

        <section>
          <h2>Yang bisa kamu lakukan</h2>
          <ul className="panduan">
            {panduan[k.kind].map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </section>

        <DaftarKelurahan k={k} />
        {k.quake && k.quake.reports.length > 1 && <Pembanding k={k} />}

        <section className="detail-sumber">
          <p>
            Sumber:{" "}
            {k.quake?.source_url ? (
              <a href={k.quake.source_url}>{namaSumber[k.primary_source]}</a>
            ) : (
              namaSumber[k.primary_source]
            )}
            .{k.quake?.felt_description && ` Wilayah yang melaporkan: ${k.quake.felt_description}.`}
          </p>
          <p>
            SIAGA bukan layanan resmi. Ikuti arahan BMKG, BNPB, dan BPBD setempat. Darurat:{" "}
            <a href="tel:112">112</a>.
          </p>
        </section>
      </m.main>
    </div>
  );
}

/** Irisan tanah: kedalaman pusat gempa dan seberapa jauh getarannya terasa, dengan skala sama. */
function PenampangGempa({ k }: { k: Kejadian }) {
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
      <h2>Seberapa dalam, seberapa jauh</h2>
      <p>
        Pusat gempa {angka(q.depth_km)} km di bawah permukaan. Getarannya diperkirakan terasa sampai{" "}
        {angka(Math.round(q.felt_radius_km))} km di permukaan.
      </p>
      <figure className="penampang">
        <svg
          viewBox={`0 0 ${L} ${T}`}
          role="img"
          aria-label={`Penampang: pusat gempa di kedalaman ${q.depth_km} km, terasa sampai ${Math.round(q.felt_radius_km)} km`}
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
            terasa di permukaan, {angka(Math.round(q.felt_radius_km * 2))} km dari ujung ke ujung
          </text>
          <circle cx={L / 2} cy={y} r="7" fill={tokenTingkat[k.level].warna} className="pusat" />
          <text x={L / 2 + 14} y={y + 24} className="di-tanah">
            pusat gempa, {angka(q.depth_km)} km
          </text>
        </svg>
        <figcaption>
          Perkiraan dari magnitudo dan kedalaman, skala datar dan tegak sama. Kondisi tanah bisa
          membuatnya berbeda.
        </figcaption>
      </figure>
    </section>
  );
}

/** Nama titik sering sudah memuat nama sungainya ("Citarum Dayeuhkolot"). */
const judulDebit = (sungai: string | null | undefined, titik: string) =>
  sungai && titik.startsWith(sungai) ? `Debit ${titik}` : `Debit ${sungai ?? "sungai"} di ${titik}`;

function GrafikDebit({ k }: { k: Kejadian }) {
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
  const kini = Date.parse(k.occurred_at);
  return (
    <section>
      <h2>{debit ? judulDebit(f.river, f.site_name) : `Hujan di ${f.site_name}`}</h2>
      <p>
        Puncaknya diperkirakan {hari(f.peak_date ?? k.occurred_at)}. Batang muda adalah prakiraan,
        garis mendatar adalah ambang tiap tingkat dari data 1997 sampai 2024.
      </p>
      <figure className="debit">
        <div className="debit-bidang">
          {ambang.map(([t, q]) => (
            <div
              key={t}
              className="debit-ambang"
              style={{ bottom: pct(q), borderColor: tokenTingkat[t].warna }}
            >
              <TandaTingkat tingkat={t} ukuran={16} />
              <span>{tokenTingkat[t].nama}</span>
            </div>
          ))}
          <ol>
            {f.days.map((d, i) => {
              const q = nilaiBanjir(f, d);
              return (
                <li key={d.date}>
                  <m.div
                    className="debit-batang"
                    data-prakiraan={Date.parse(d.date) > kini}
                    data-tingkat={d.level}
                    initial={{ height: 0 }}
                    whileInView={{ height: pct(q) }}
                    viewport={{ once: true, margin: "-40px" }}
                    transition={{ duration: 0.7, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <span>{angka(q)}</span>
                  </m.div>
                </li>
              );
            })}
          </ol>
        </div>
        <ol className="debit-hari" aria-hidden="true">
          {f.days.map((d) => (
            <li key={d.date}>
              {hari(d.date)
                .split(", ")
                .map((bagian) => (
                  <span key={bagian}>{bagian}</span>
                ))}
            </li>
          ))}
        </ol>
        <figcaption>
          {debit
            ? "Meter kubik per detik, dari model GloFAS. Ini perkiraan model, bukan pengukuran di sungai."
            : `Hujan 24 jam dalam ${satuanBanjir[f.unit]}, dari model ECMWF. Ini indikasi potensi banjir, bukan pengukuran.`}
        </figcaption>
      </figure>
    </section>
  );
}

const AWAL = 8;

function DaftarKelurahan({ k }: { k: Kejadian }) {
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
      <h2>Kelurahan yang mungkin terdampak</h2>
      <p>
        {gagal
          ? "Daftarnya belum bisa dimuat. Muat ulang halaman untuk mencoba lagi."
          : jumlah === undefined
            ? "Memuat daftar kelurahan dan desa."
            : `${angka(jumlah)} kelurahan dan desa. Ini estimasi, ${
                resmi ? "dihitung dari batas wilayahnya" : "dihitung dari titik tengah wilayahnya"
              }.`}
      </p>
      {daftar && daftar.length > AWAL && (
        <input
          type="search"
          className="saring"
          placeholder="Saring, misalnya Cugenang"
          aria-label="Saring kelurahan terdampak"
          value={saring}
          onChange={(e) => {
            setSaring(e.target.value);
            setTampil(AWAL);
          }}
        />
      )}
      {daftar && daftar.length > 0 && cocok.length === 0 && (
        <p>Tidak ada yang cocok. Tempat itu mungkin di luar jangkauan kejadian ini.</p>
      )}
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
            setTampil((t) => t + 40);
          }}
        >
          Tampilkan {angka(Math.min(40, cocok.length - tampil))} lagi
        </button>
      )}
    </section>
  );
}

function Pembanding({ k }: { k: Kejadian }) {
  return (
    <section>
      <h2>Dua laporan, satu gempa</h2>
      <p>
        BMKG dan USGS mencatat gempa yang sama sebagai dua laporan. SIAGA menggabungkannya dan
        memakai BMKG sebagai acuan.
      </p>
      <div className="banding">
        <table>
          <thead>
            <tr>
              <th scope="col">Sumber</th>
              <th scope="col">Waktu</th>
              <th scope="col">Magnitudo</th>
              <th scope="col">Kedalaman</th>
              <th scope="col">Posisi</th>
            </tr>
          </thead>
          <tbody>
            {k.quake?.reports.map((r) => (
              <tr key={r.source}>
                <th scope="row">
                  {r.url ? <a href={r.url}>{r.source.toUpperCase()}</a> : r.source.toUpperCase()}
                </th>
                <td>
                  {new Intl.DateTimeFormat("id-ID", {
                    timeZone: "Asia/Jakarta",
                    timeStyle: "medium",
                  }).format(new Date(r.occurred_at))}
                </td>
                <td>{desimal(r.magnitude)}</td>
                <td>{angka(r.depth_km)} km</td>
                <td>
                  {desimal(Math.abs(r.location.latitude))}° LS, {desimal(r.location.longitude)}° BT
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
