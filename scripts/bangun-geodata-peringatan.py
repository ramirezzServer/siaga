#!/usr/bin/env python3
"""Membangun data geografi aturan peringatan per lokasi (ADR 0048).

  pesisir  desa-pesisir-32.csv: desa/kelurahan yang berjarak <= 2 km dari laut,
           dari batas wilayah cahyadsn (scripts/fetch-region-data.sh 32).
  subdas   titik-sungai-32.csv (salinan milik ingest) dan sel-sub-das-32.csv: sel hujan 9 km dan sub-DAS yang paling banyak
           mengisinya, dari catchments_32.csv milik ingest.
  sungai   ruas-sungai-32.csv: alur sungai di sekitar setiap titik pantau, dari
           OpenStreetMap (Overpass, ODbL). Butuh internet; jawaban per titik
           disimpan di .cache/ruas-sungai, jadi yang terputus bisa dilanjutkan.

Butuh: sudo apt install python3-shapely. Hasil pesisir dan subdas sama persis bila diulang.
"""

import ast
import csv
import glob
import http.client
import json
import math
import os
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request

from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import linemerge, transform, unary_union

TUJUAN = "services/alert-engine/internal/adapters/geodata/data"
BATAS = ".cache/wilayah_boundaries/db"
SITELIST = "services/ingest/internal/adapters/sitelist/data"
KM = 111.32
LINTANG = -6.9
SKALA = math.cos(math.radians(LINTANG))

JARAK_PESISIR_KM = 2.0
# Batas provinsi dan desa digambar terpisah, jadi ada celah di antaranya. Celah
# lebih sempit dari dua kali nilai ini ditutup supaya tidak dianggap laut.
TUTUP_CELAH_KM = 0.75

# Ruas yang diwakili satu titik pantau debit: alur sungai yang sama paling jauh
# sekian km dari titiknya, kira-kira satu sel GloFAS (5 km) ke hulu dan ke hilir.
JANGKAUAN_RUAS_KM = 7.5
# Alur lebih pendek dari ini janggal: titiknya mungkin jauh dari sungainya.
RUAS_MINIMAL_KM = 5
SIMPANAN = ".cache/ruas-sungai"
OVERPASS = "https://overpass-api.de/api/interpreter"


def km(lon, lat):
    return (lon * KM * SKALA, lat * KM)


def poligon(path):
    """Kolom path: bersarang dengan kedalaman yang tidak seragam, pasangan [lat, lon]."""
    hasil = []

    def turun(x):
        if isinstance(x[0][0], (int, float)):
            if len(x) >= 4:
                p = Polygon([km(lon, lat) for lat, lon in x])
                hasil.append(p if p.is_valid else p.buffer(0))
            return
        for y in x:
            turun(y)

    turun(path)
    return unary_union(hasil)


def baca_batas(pola, kode_pola):
    baris = re.compile(r"^\s*\('(" + kode_pola + r")','((?:[^'\\]|''|\\.)*)',[^,]+,[^,]+,'(\[.*\])'")
    for berkas in sorted(glob.glob(pola)):
        with open(berkas, encoding="utf-8") as f:
            for teks in f:
                m = baris.match(teks)
                if m:
                    yield m[1], m[2].replace("''", "'").replace("\\'", "'"), poligon(ast.literal_eval(m[3]))


def tulis(nama, kepala, kolom, isi):
    with open(f"{TUJUAN}/{nama}", "w", encoding="utf-8", newline="") as f:
        for k in kepala:
            f.write(f"# {k}\n")
        w = csv.writer(f, lineterminator="\n")
        w.writerow(kolom)
        w.writerows(isi)
    print(f"{nama}: {len(isi)} baris")


def pesisir():
    darat = [g for _, _, g in baca_batas(f"{BATAS}/prov/*.sql", r"3[1-6]")]
    desa = list(baca_batas(f"{BATAS}/kel/32/*.sql", r"32\.\d\d\.\d\d\.\d{4}"))
    if len(darat) != 6 or len(desa) < 5000:
        sys.exit(f"batas wilayah tidak lengkap: {len(darat)} provinsi, {len(desa)} desa")
    kotak = box(*km(105.9, -8.3), *km(109.3, -5.5))
    darat = unary_union([g.intersection(kotak) for g in darat] + [g for _, _, g in desa])
    darat = darat.buffer(TUTUP_CELAH_KM).buffer(-TUTUP_CELAH_KM)
    laut = kotak.difference(darat)
    # Laut lepas adalah bagian yang menyentuh tepi utara atau selatan kotak;
    # sisanya lubang di data batas (waduk, celah antarprovinsi).
    bagian = list(laut.geoms) if hasattr(laut, "geoms") else [laut]
    (_, bawah, _, atas) = kotak.bounds
    utara = unary_union([b for b in bagian if b.bounds[3] >= atas - 0.01])
    selatan = unary_union([b for b in bagian if b.bounds[1] <= bawah + 0.01])
    isi = []
    for kode, nama, g in desa:
        u, s = g.distance(utara), g.distance(selatan)
        if min(u, s) <= JARAK_PESISIR_KM:
            isi.append([kode, nama, "utara" if u < s else "selatan", f"{min(u, s):.1f}"])
    tulis(
        "desa-pesisir-32.csv",
        [
            f"Desa/kelurahan Jawa Barat yang berjarak <= {JARAK_PESISIR_KM:g} km dari laut (scripts/bangun-geodata-peringatan.py pesisir).",
            "Dihitung dari batas wilayah cahyadsn/wilayah_boundaries (MIT). Bukan peta bahaya tsunami resmi.",
        ],
        ["kode", "nama", "laut", "jarak_km"],
        sorted(isi),
    )


def subdas():
    luas, sel = {}, {}
    with open(f"{SITELIST}/catchments_32.csv", encoding="utf-8") as f:
        teks = f.readlines()
    for t in teks:
        if m := re.match(r"#\s+(\w+)\s+([\d.]+) km²\s+unit", t):
            luas[m[1].lower()] = float(m[2])
    for r in csv.DictReader(t for t in teks if not t.startswith("#")):
        isi = float(r["bobot"]) * luas[r["subdas"]]
        kunci = (r["sel_lat"], r["sel_lon"])
        sel.setdefault(kunci, []).append((isi, r["subdas"]))
    hasil = []
    for (lat, lon), calon in sorted(sel.items()):
        km2, nama = max(calon)
        # Sel 0,0703 x ±0,076 derajat. Sel yang hanya tersentuh tepinya dibuang:
        # sebagian besar isinya di luar sub-DAS.
        luas_sel = 0.0703 * KM * 0.076 * KM * SKALA
        if km2 / luas_sel >= 0.25:
            hasil.append([nama, lat, lon, f"{km2 / luas_sel:.2f}"])
    tulis(
        "sel-sub-das-32.csv",
        [
            "Sel hujan ECMWF IFS dan sub-DAS Citarum Hulu yang paling banyak mengisinya, minimal seperempat sel",
            "(scripts/bangun-geodata-peringatan.py subdas). Turunan HydroBASINS v1c, HydroSHEDS (Lehner & Grill 2013).",
        ],
        ["subdas", "sel_lat", "sel_lon", "bagian_sel"],
        hasil,
    )
    salin_titik()


def salin_titik():
    """Titik pantau dipakai alert-engine saat alurnya belum ada di ruas-sungai-32.csv."""
    with open(f"{SITELIST}/rivers_32.csv", encoding="utf-8") as dari, open(f"{TUJUAN}/titik-sungai-32.csv", "w", encoding="utf-8") as ke:
        ke.write(dari.read())


def titik():
    with open(f"{SITELIST}/rivers_32.csv", encoding="utf-8") as f:
        daftar = list(csv.DictReader(t for t in f if not t.startswith("#")))
    with open(f"{TUJUAN}/letak-sungai-32.csv", encoding="utf-8") as f:
        letak = {r["titik"]: r for r in csv.DictReader(t for t in f if not t.startswith("#"))}
    for s in daftar:
        if s["id"] in letak:
            s["lat"], s["lon"] = letak[s["id"]]["lat"], letak[s["id"]]["lon"]
    return daftar


def baku(nama):
    """Ci Tarum, Citarum, Sungai Citarum, Kali Citarum -> citarum."""
    n = unicodedata.normalize("NFKD", nama).encode("ascii", "ignore").decode().lower()
    n = re.sub(r"^(sungai|kali|wai|batang)\s+", "", n.strip())
    return re.sub(r"[^a-z]", "", n)


def ruas(situs, unsur):
    """Alur sungai bernama sama di dalam jangkauan titik; kosong bila OSM tidak punya."""
    cari = baku(situs["sungai"])
    pusat = Point(km(float(situs["lon"]), float(situs["lat"])))
    garis = []
    for e in unsur:
        tag = e.get("tags", {})
        nama = {baku(tag.get(k, "")) for k in ("name", "name:id", "alt_name", "official_name")}
        if cari in nama and len(e.get("geometry", [])) >= 2:
            garis.append(LineString([km(g["lon"], g["lat"]) for g in e["geometry"]]))
    if not garis:
        return []
    satu = unary_union(garis).intersection(pusat.buffer(JANGKAUAN_RUAS_KM))
    if satu.is_empty:
        return []
    satu = linemerge(satu) if satu.geom_type == "MultiLineString" else satu
    # Ketelitian 50 m sudah jauh di bawah ambang 2 km.
    satu = satu.simplify(0.05)
    daftar = list(satu.geoms) if hasattr(satu, "geoms") else [satu]
    balik = lambda x, y: (x / (KM * SKALA), y / KM)  # noqa: E731
    return [transform(balik, g) for g in daftar if g.geom_type == "LineString" and g.length >= 0.1]


def unduh(s):
    """Semua alur bernama di sekitar titik. Jawaban lengkap disimpan per letak titik."""
    simpanan = f"{SIMPANAN}/{s['id']}_{s['lat']}_{s['lon']}.json"
    if os.path.exists(simpanan):
        with open(simpanan, encoding="utf-8") as f:
            return json.load(f)
    q = f'[out:json][timeout:60];way["waterway"~"^(river|canal|stream)$"]["name"](around:{JANGKAUAN_RUAS_KM * 1000:.0f},{s["lat"]},{s["lon"]});out tags geom;'
    minta = urllib.request.Request(
        OVERPASS,
        data=urllib.parse.urlencode({"data": q}).encode(),
        headers={"User-Agent": "SIAGA (github.com/ramirezzServer/siaga)"},
    )
    for coba in range(6):
        try:
            with urllib.request.urlopen(minta, timeout=90) as r:
                jawab = json.load(r)
            # Kehabisan waktu atau memori dijawab 200 dengan isi terpotong.
            if "remark" in jawab:
                raise ValueError(jawab["remark"])
            unsur = jawab["elements"]
            break
        except (OSError, ValueError, KeyError, http.client.HTTPException) as e:
            if coba == 5:
                sys.exit(f"Overpass gagal untuk {s['id']}: {e}. Berkas lama tidak diubah; jalankan lagi untuk melanjutkan dari titik ini.")
            print(f"  {s['id']}: {e}; dicoba lagi", file=sys.stderr)
            time.sleep(10 * (coba + 1))
    os.makedirs(SIMPANAN, exist_ok=True)
    with open(simpanan + ".tmp", "w", encoding="utf-8") as f:
        json.dump(unsur, f)
    os.replace(simpanan + ".tmp", simpanan)
    time.sleep(2)
    return unsur


def sekitar(s, unsur):
    """Nama sungai terpanjang di sekitar titik dan jarak terdekatnya, untuk memeriksa titik yang janggal."""
    pusat = Point(km(float(s["lon"]), float(s["lat"])))
    nama = {}
    for e in unsur:
        if len(e.get("geometry", [])) >= 2:
            g = LineString([km(x["lon"], x["lat"]) for x in e["geometry"]])
            p, j = nama.get(e["tags"]["name"], (0, math.inf))
            nama[e["tags"]["name"]] = (p + g.length, min(j, g.distance(pusat)))
    urut = sorted(nama.items(), key=lambda x: -x[1][0])[:8]
    return "; ".join(f"{n} {p:.0f} km, jarak {j:.1f} km" for n, (p, j) in urut) or "tidak ada"


def sungai():
    isi, kosong = [], []
    for s in titik():
        unsur = unduh(s)
        daftar = ruas(s, unsur)
        panjang = sum(math.dist(km(*a), km(*b)) for g in daftar for a, b in zip(g.coords, g.coords[1:]))
        print(f"  {s['id']:<28} {len(daftar)} garis, {panjang:5.1f} km")
        if panjang < RUAS_MINIMAL_KM:
            print(f"    JANGGAL di {s['lat']} {s['lon']}; sungai lain di sekitarnya: {sekitar(s, unsur)}")
        if not daftar:
            kosong.append(s["id"])
        for g in daftar:
            isi.append([s["id"], ";".join(f"{lat:.4f} {lon:.4f}" for lon, lat in g.coords)])
    if len(kosong) > 10:
        sys.exit(f"{len(kosong)} titik tanpa alur ({', '.join(kosong)}); hasil tidak ditulis.")
    tulis(
        "ruas-sungai-32.csv",
        [
            f"Alur sungai paling jauh {JANGKAUAN_RUAS_KM:g} km dari setiap titik pantau debit (scripts/bangun-geodata-peringatan.py sungai).",
            "Data (c) kontributor OpenStreetMap, ODbL 1.0. Kolom alur: pasangan lintang bujur dipisah titik koma.",
        ],
        ["titik", "alur"],
        isi,
    )
    if kosong:
        print("Tanpa alur, jadi memakai titiknya sendiri:", ", ".join(kosong))


PERINTAH = {"pesisir": pesisir, "subdas": subdas, "sungai": sungai}
if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in PERINTAH:
        sys.exit(__doc__)
    PERINTAH[sys.argv[1]]()
