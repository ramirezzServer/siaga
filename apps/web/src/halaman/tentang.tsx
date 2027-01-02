import type { Kamus } from "@/bahasa/id";
import { tentangEn, tentangId } from "@/bahasa/tentang";
import { Kepala } from "@/lib/kepala";

export function Tentang({ b }: { b: Kamus }) {
  const t = b.kode === "id" ? tentangId : tentangEn;
  return (
    <div className="halaman">
      <Kepala nada="laut" />
      <main id="isi" className="halaman-isi">
        <h1>{t.judul}</h1>
        {t.isi.map((p) => (
          <p key={p} className="pengantar">
            {p}
          </p>
        ))}
        <section>
          <h2>{t.resmiJudul}</h2>
          <ul className="kanal">
            {t.resmi.map(([nama, ket, ke]) => (
              <li key={nama}>
                <a href={ke}>{nama}</a>
                <span>{ket}</span>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h2>{t.hitungJudul}</h2>
          <dl className="hitungan">
            {t.hitung.map(([nama, isi]) => (
              <div key={nama}>
                <dt>{nama}</dt>
                <dd>{isi}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section>
          <h2>{t.batasJudul}</h2>
          <ul className="butir">
            {t.batas.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </section>
        <section>
          <h2>{t.privasiJudul}</h2>
          <p>{t.privasi}</p>
        </section>
        <section>
          <h2>{t.dataJudul}</h2>
          <p>{b.landing.kaki}</p>
          <p>
            <a href="https://github.com/ramirezzServer/siaga">{b.landing.kode}</a>
          </p>
        </section>
      </main>
    </div>
  );
}
