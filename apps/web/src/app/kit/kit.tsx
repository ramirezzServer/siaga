"use client";

import {
  huruf,
  KartuPeringatan,
  kontras,
  lapisan,
  namaBahaya,
  TandaTingkat,
  tingkat,
  warna,
  type JenisBahaya,
  type Tingkat,
} from "@siaga/ui";

import { Kepala } from "@/lib/kepala";

const jenis: JenisBahaya[] = ["quake", "weather", "flood", "fire", "aq"];
const semuaTingkat: Tingkat[] = [1, 2, 3, 4];

/** Acuan token dan komponen untuk pengembangan; tidak ditautkan dari halaman publik. */
export function Kit() {
  return (
    <main className="kit">
      <Kepala nada="kertas" />
      <h1>Kit desain</h1>

      <section>
        <h2>Tanda</h2>
        <table className="kit-tanda" tabIndex={0}>
          <thead>
            <tr>
              <td />
              {jenis.map((j) => (
                <th key={j} scope="col">
                  {namaBahaya[j]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {semuaTingkat.map((t) => (
              <tr key={t}>
                <th scope="row">{tingkat[t].nama}</th>
                {jenis.map((j) => (
                  <td key={j}>
                    <TandaTingkat tingkat={t} jenis={j} ukuran={44} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Kartu peringatan</h2>
        <div className="kit-kartu">
          <KartuPeringatan
            tingkat={2}
            jenis="quake"
            judul="Gempa M4,5 terasa di Pangandaran"
            tempat="80 km dari Pangandaran"
            waktu="2 jam lalu"
            langkah="Periksa rumahmu dari retakan. Siapkan jalur keluar."
          />
          <KartuPeringatan
            tingkat={3}
            jenis="weather"
            judul="Hujan sangat lebat di Garut utara"
            tempat="Tarogong, Leles, Kadungora"
            waktu="Sampai 03.20 WIB"
            langkah="Tunda perjalanan dan jauhi tepi sungai."
            resmi={{
              sumber: "BMKG",
              isi: "Berpotensi terjadi hujan sedang hingga lebat yang dapat disertai kilat/petir dan angin kencang.",
              catatan: "contoh kalimat, bukan peringatan asli",
            }}
          />
          <KartuPeringatan
            tingkat={4}
            jenis="flood"
            judul="Citarum melewati ambang Bahaya"
            tempat="Dayeuhkolot"
            waktu="Sejak 21.30 WIB"
            langkah="Pindah ke tempat tinggi sekarang."
            latihan
          />
          <KartuPeringatan
            tingkat={1}
            jenis="fire"
            judul="Satu titik api terdeteksi"
            tempat="Kertasemaya, Indramayu"
            waktu="5 jam lalu"
            langkah="Tidak ada yang perlu kamu lakukan sekarang."
          />
        </div>
      </section>

      <section>
        <h2>Lapisan peta</h2>
        {(["siang", "malam"] as const).map((t) => (
          <div
            key={t}
            className="kit-lapisan"
            tabIndex={0}
            role="group"
            aria-label={`Lapisan peta tema ${t}`}
          >
            {[...lapisan[t].laut, ...lapisan[t].darat].map((w, i) => (
              <span
                key={`${w}${i}`}
                style={{
                  background: w,
                  color: kontras("#ffffff", w) > kontras("#0b1a3a", w) ? "#fff" : "#0b1a3a",
                  fontWeight: 600,
                }}
              >
                {w}
              </span>
            ))}
          </div>
        ))}
      </section>

      <section>
        <h2>Warna antarmuka</h2>
        <div className="kit-warna">
          {(["siang", "malam"] as const).map((t) => (
            <dl key={t} data-tema={t}>
              {Object.entries(warna[t]).map(([nama, w]) => (
                <div key={nama}>
                  <dt>
                    <i style={{ background: w }} /> {nama}
                  </dt>
                  <dd>{w}</dd>
                </div>
              ))}
            </dl>
          ))}
        </div>
      </section>

      <section>
        <h2>Huruf</h2>
        <p
          style={{
            fontSize: huruf.ukuran.judul1,
            fontStretch: "118%",
            fontWeight: 700,
            lineHeight: 1,
          }}
        >
          Cekungan Bandung
        </p>
        <p style={{ fontSize: huruf.ukuran.besar }}>
          Isi memakai lebar normal dan angka rata: 1.234,5 dan 9.876,0.
        </p>
        <p style={{ fontStretch: "82%", fontWeight: 600 }}>
          Label peta menyempit: Kabupaten Bandung Barat
        </p>
        <p style={{ fontStyle: "italic", fontStretch: "100%" }}>
          Perairan miring: Laut Jawa, Citarum, Teluk Palabuhanratu
        </p>
      </section>
    </main>
  );
}
