#!/usr/bin/env python3
"""Membangun aset peta relief web (apps/web/public/relief) dari sumber terbuka.

Sumber:
  - Ketinggian: Terrain Tiles (AWS Open Data, format terrarium, zoom 9), atribusi wajib.
  - Batas wilayah: cahyadsn/wilayah_boundaries, lewat scripts/fetch-region-data.sh 32.
  - Titik pantau: docs/calibration/titik-sungai-32.csv.

Alur sungai ditelusuri dari akumulasi aliran relief dan, untuk sungai yang menjadi batas
kabupaten, dari garis batasnya. Cukup untuk peta skala provinsi, bukan untuk navigasi.

Pakai (dari akar repo):
  scripts/fetch-region-data.sh 32
  pip install numpy scipy pillow shapely scikit-image
  python3 scripts/bangun-relief.py
Butuh pnpm/npx untuk mapshaper (penyederhanaan batas yang menjaga topologi).

Hanya membangun ulang indeks kelurahan (tanpa unduhan ketinggian):
  python3 scripts/bangun-relief.py kelurahan
"""

import csv
import glob
import heapq
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.request

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from shapely.geometry import LineString, MultiPolygon, Polygon, mapping
from shapely.ops import unary_union
from skimage.graph import MCP_Geometric

ZOOM, UBIN_X, UBIN_Y = 9, 407, 264
N = 1024  # 4 x 4 ubin 256 piksel
ATAS, BAWAH = 32, 944  # baris yang dipakai; sama dengan POTONG dan TINGGI di geo.ts
KM_PER_PX = 0.3034
CACHE = ".cache/terrarium"
WILAYAH = ".cache/wilayah_boundaries/db"
TUJUAN = "apps/web/public/relief"
MAPSHAPER = "mapshaper@0.8.41"

# Jalur sungai dari hulu ke hilir (lintang, bujur): titik yang wajib dilewati.
SUNGAI = {
    "Citarum": [
        (-7.205, 107.66),
        (-7.05, 107.755),
        (-6.99, 107.625),
        (-6.94, 107.53),
        (-6.9, 107.37),
        (-6.7, 107.37),
        (-6.525, 107.39),
        (-6.3, 107.29),
        (-6.1, 107.15),
        (-5.94, 107.0),
    ],
    "Cimanuk": [
        (-7.37, 107.79),
        (-7.21, 107.9),
        (-6.857, 108.095),
        (-6.76, 108.14),
        (-6.47, 108.3),
        (-6.33, 108.32),
        (-6.235, 108.23),
    ],
    "Kali Bekasi": [
        (-6.62, 106.93),
        (-6.4, 106.97),
        (-6.235, 107.0),
        (-6.09, 107.02),
    ],
    "Cikeas": [
        (-6.6, 106.88),
        (-6.42, 106.93),
        (-6.33, 106.97),
    ],
    "Cisadane": [
        (-6.74, 106.77),
        (-6.6, 106.775),
        (-6.39, 106.66),
        (-6.18, 106.63),
        (-6.02, 106.63),
    ],
    "Ciliwung": [
        (-6.7, 106.97),
        (-6.633, 106.837),
        (-6.58, 106.8),
        (-6.39, 106.83),
        (-6.21, 106.85),
        (-6.12, 106.83),
    ],
    "Cisanggarung": [
        (-7.02, 108.47),
        (-6.975, 108.62),
        (-6.92, 108.74),
        (-6.785, 108.83),
    ],
    "Cipunagara": [
        (-6.76, 107.83),
        (-6.55, 107.85),
        (-6.28, 107.82),
        (-6.2, 107.85),
    ],
    "Cilamaya": [
        (-6.7, 107.59),
        (-6.42, 107.55),
        (-6.2, 107.6),
    ],
    "Citanduy": [
        (-7.14, 108.13),
        (-7.29, 108.25),
        (-7.34, 108.36),
        (-7.37, 108.54),
        (-7.66, 108.79),
    ],
    "Cimandiri": [
        (-6.84, 106.93),
        (-6.97, 106.72),
        (-7.0, 106.545),
    ],
    "Ciwulan": [
        (-7.3, 107.9),
        (-7.45, 108.09),
        (-7.765, 108.03),
    ],
    "Cilaki": [
        (-7.21, 107.58),
        (-7.35, 107.62),
        (-7.52, 107.58),
    ],
    "Cibuni": [
        (-7.17, 107.37),
        (-7.2, 107.1),
        (-7.43, 106.8),
    ],
    "Cikaso": [
        (-7.05, 106.85),
        (-7.2, 106.72),
        (-7.37, 106.6),
    ],
}
# Sungai yang sebagian alurnya menjadi batas kabupaten atau provinsi.
SUNGAI_BATAS = {"Citarum", "Cilamaya", "Citanduy", "Cibuni", "Cisanggarung", "Kali Bekasi", "Cikeas"}


def ke_px(lon, lat):
    x = (lon + 180) / 360 * 2**ZOOM - UBIN_X
    y = (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * 2**ZOOM - UBIN_Y
    return float(x * 256), float(y * 256)


def satu(v):
    return round(float(v), 1)


def muat_ketinggian():
    os.makedirs(CACHE, exist_ok=True)
    h = np.zeros((N, N), np.float32)
    for j in range(4):
        for i in range(4):
            jalur = f"{CACHE}/{ZOOM}-{UBIN_X + i}-{UBIN_Y + j}.png"
            if not os.path.exists(jalur):
                url = (
                    "https://s3.amazonaws.com/elevation-tiles-prod/v2/terrarium/"
                    f"{ZOOM}/{UBIN_X + i}/{UBIN_Y + j}.png"
                )
                urllib.request.urlretrieve(url, jalur)
            a = np.asarray(Image.open(jalur).convert("RGB")).astype(np.float32)
            h[j * 256 : (j + 1) * 256, i * 256 : (i + 1) * 256] = (
                a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
            )
    # Bintik: piksel pesisir yang melompat jauh dari median tetangganya.
    med = nd.median_filter(h, 5)
    bintik = (np.abs(h - med) > np.maximum(250, 0.35 * np.abs(med) + 60)) & (med < 120)
    h[bintik] = med[bintik]
    return h


def baris_sql(berkas):
    isi = open(berkas, encoding="utf-8").read()
    for m in re.finditer(r"\('([\d.]+)','((?:[^']|'')*)',([-\d.]+),([-\d.]+),'(\[.*?\])'", isi):
        yield m[1], m[2].replace("''", "'"), float(m[3]), float(m[4]), json.loads(m[5])


def geometri(p):
    def dalam(a):
        return 0 if isinstance(a[0], (int, float)) else 1 + dalam(a[0])

    hasil = []
    for q in [p] if dalam(p) == 2 else p:
        cincin = [[(c[1], c[0]) for c in r] for r in q]
        g = Polygon(cincin[0], cincin[1:]).buffer(0)
        hasil += [g] if g.geom_type == "Polygon" else list(g.geoms)
    return MultiPolygon([g for g in hasil if not g.is_empty])


def muat_wilayah():
    """Batas kab/kota disusun dari poligon kelurahan: data kab/kota aslinya terlalu kasar."""
    kel, per_kab = [], {}
    for berkas in sorted(glob.glob(f"{WILAYAH}/kel/32/*.sql")):
        for kode, nama, lat, lon, p in baris_sql(berkas):
            kel.append((kode, nama, lat, lon))
            per_kab.setdefault(kode[:5], []).append(geometri(p).buffer(0.00025))
    kec = {k: n for k, n, *_ in baris_sql(f"{WILAYAH}/kec/wilayah_boundaries_kec_32.sql")}
    fitur = []
    for kode, nama, lat, lon, _ in baris_sql(f"{WILAYAH}/kab/wilayah_boundaries_kab_32.sql"):
        u = unary_union(per_kab[kode]).buffer(-0.00025)
        bagian = u.geoms if u.geom_type == "MultiPolygon" else [u]
        # Lubang kecil adalah celah antarkelurahan; lubang besar adalah kota di dalam kabupaten.
        g = MultiPolygon(
            [
                Polygon(p.exterior, [r for r in p.interiors if Polygon(r).area > 0.0008])
                for p in bagian
                if p.area > 2e-5
            ]
        )
        sifat = {"kode": kode, "nama": nama, "lat": lat, "lon": lon}
        fitur.append({"type": "Feature", "properties": sifat, "geometry": mapping(g)})
    return fitur, kec, kel


def sederhanakan(fitur):
    with tempfile.TemporaryDirectory() as d:
        masuk, keluar = f"{d}/masuk.geojson", f"{d}/keluar.geojson"
        with open(masuk, "w") as f:
            json.dump({"type": "FeatureCollection", "features": fitur}, f)
        bersih = ["-clean", "gap-fill-area=12km2", "snap-interval=0.0006"]
        subprocess.run(
            ["npx", "--yes", MAPSHAPER, masuk, "-snap", "interval=0.0006", *bersih]
            + ["-simplify", "6%", "weighted", "keep-shapes", "-clean", "gap-fill-area=12km2"]
            + ["-o", keluar, "precision=0.0003"],
            check=True,
        )
        return json.load(open(keluar))["features"]


def daftar_poligon(f):
    g = f["geometry"]
    return g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]


def akumulasi(h):
    """Luas hulu (km²) tiap piksel: isi cekungan dari laut ke darat, lalu alirkan balik."""
    luar = np.full(N * N, -1, np.int32)
    sudah = np.zeros((N, N), bool)
    antre, urut = [], []
    for i in range(N):
        for j in range(N):
            if h[i, j] <= 0 or i in (0, N - 1) or j in (0, N - 1):
                heapq.heappush(antre, (float(h[i, j]), i, j))
                sudah[i, j] = True
    arah = ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1))
    while antre:
        z, i, j = heapq.heappop(antre)
        urut.append(i * N + j)
        for di, dj in arah:
            a, b = i + di, j + dj
            if 0 <= a < N and 0 <= b < N and not sudah[a, b]:
                sudah[a, b] = True
                luar[a * N + b] = i * N + j
                heapq.heappush(antre, (max(float(h[a, b]), z + 1e-3), a, b))
    acc = np.ones(N * N)
    for c in reversed(urut):
        if luar[c] >= 0:
            acc[luar[c]] += acc[c]
    return acc.reshape(N, N) * 0.3**2


def telusuri_sungai(h, batas):
    a = akumulasi(h)
    hasil = {}
    for nama, lewat in SUNGAI.items():
        biaya = 1.2 / (1 + np.log1p(a) * 1.6) ** 1.6 + 0.004
        if nama in SUNGAI_BATAS:
            biaya = np.where(batas, np.minimum(biaya, 0.02), biaya)
        biaya = np.where(h <= -3, 0.9, biaya)
        titik = []
        for i, (lat, lon) in enumerate(lewat):
            x, y = (int(v) for v in ke_px(lon, lat))
            if 0 < i < len(lewat) - 1:
                r = 7
                jendela = np.s_[y - r : y + r + 1, x - r : x + r + 1]
                s = a[jendela] + (batas[jendela] * 200 if nama in SUNGAI_BATAS else 0)
                dj, di = np.unravel_index(s.argmax(), s.shape)
                y, x = y - r + dj, x - r + di
            titik.append((y, x))
        jalur = []
        for dari, ke in zip(titik, titik[1:]):
            m = MCP_Geometric(biaya)
            m.find_costs([dari], [ke])
            t = m.traceback(ke)
            jalur += t if not jalur else t[1:]
        # Buang bagian bolak-balik di sekitar titik yang wajib dilewati.
        akhir = {p: i for i, p in enumerate(jalur)}
        bersih, i = [], 0
        while i < len(jalur):
            i = akhir[jalur[i]]
            bersih.append(jalur[i])
            i += 1
        p = np.array([(x + 0.5, y + 0.5) for y, x in bersih], float)
        for _ in range(3):
            p[1:-1] = (p[:-2] + 2 * p[1:-1] + p[2:]) / 4
        p = np.array(LineString(p).simplify(0.35).coords)
        hasil[nama] = np.array([[satu(x), satu(y)] for x, y in p])
    return hasil


def simpan_json(nama, isi):
    with open(f"{TUJUAN}/{nama}", "w", encoding="utf-8") as f:
        json.dump(isi, f, separators=(",", ":"), ensure_ascii=False)


def simpan_indeks_kelurahan():
    """Nomor kelurahan + 1 per setengah piksel (±152 m), urutannya sama dengan kelurahan.json.

    Nomornya dua bita: merah bita atas, hijau bita bawah.
    """
    kanvas = Image.new("I", (2 * N, 2 * N))
    gambar = ImageDraw.Draw(kanvas)
    luas = []
    nomor = 0
    for berkas in sorted(glob.glob(f"{WILAYAH}/kel/32/*.sql")):
        for *_, p in baris_sql(berkas):
            nomor += 1
            for g in geometri(p).geoms:
                luas.append((g.area, nomor, g))
    # Yang kecil digambar terakhir, jadi kelurahan di dalam kelurahan lain tidak tertutup.
    for _, n, g in sorted(luas, key=lambda x: -x[0]):
        gambar.polygon([tuple(2 * v for v in ke_px(*c)) for c in g.exterior.coords], fill=n)
    ids = np.asarray(kanvas).astype("u2")
    kab = np.asarray(Image.open(f"{TUJUAN}/wilayah.png"))
    ids = ids[2 * ATAS : 2 * BAWAH]
    # Celah antarpoligon dan pesisir ikut kelurahan terdekat, selama masih di dalam provinsi.
    _, (iy, ix) = nd.distance_transform_edt(ids == 0, return_indices=True)
    ids = np.where(kab > 0, ids[iy, ix], 0)
    gambar = np.zeros((*ids.shape, 3), "u1")
    gambar[..., 0], gambar[..., 1] = ids >> 8, ids & 255
    Image.fromarray(gambar).save(f"{TUJUAN}/kelurahan.webp", lossless=True, quality=100, method=6)
    return ids, nomor


def main():
    os.makedirs(TUJUAN, exist_ok=True)
    h = muat_ketinggian()
    fitur, kec, kel = muat_wilayah()

    # Daratan: petak terbesar di atas 0,4 m; tambak dan celah kecil ikut daratan.
    darat = h > 0.4
    label, _ = nd.label(nd.binary_closing(darat, iterations=2) | darat)
    darat = nd.binary_fill_holes(label == np.bincount(label.ravel())[1:].argmax() + 1)
    jarak = nd.gaussian_filter(nd.distance_transform_edt(~darat) - nd.distance_transform_edt(darat), 1.6)
    naik = nd.gaussian_filter(np.where(darat, np.maximum(h, 1), np.minimum(h, -1)), 0.55)
    q = np.round(np.where(darat, np.maximum(naik, 1), 0) / 3).astype(int)
    gambar = np.zeros((N, N, 3), "u1")
    gambar[..., 0], gambar[..., 1] = q >> 8, q & 255
    gambar[..., 2] = np.clip(np.round((jarak + 8) * 4), 0, 255)
    Image.fromarray(gambar[ATAS:BAWAH]).save(
        f"{TUJUAN}/relief.webp", lossless=True, quality=100, method=6
    )

    # Indeks kab/kota per setengah piksel; kota digambar terakhir karena di dalam kabupaten.
    kanvas = Image.new("L", (2 * N, 2 * N))
    gambar = ImageDraw.Draw(kanvas)
    for kota in (False, True):
        for i, f in enumerate(fitur):
            if f["properties"]["nama"].startswith("Kota") == kota:
                for p in daftar_poligon(f):
                    gambar.polygon([tuple(2 * v for v in ke_px(*c)) for c in p[0]], fill=i + 1)
    ids = np.asarray(kanvas).copy()
    darat2 = np.kron(darat, np.ones((2, 2), bool))
    kosong = (ids == 0) & darat2
    jauh, (iy, ix) = nd.distance_transform_edt(ids == 0, return_indices=True)
    # Celah dan pesisir ikut wilayah terdekat; daratan provinsi tetangga dibiarkan kosong.
    tetangga = nd.binary_dilation(nd.binary_opening(kosong, iterations=9), iterations=9, mask=kosong)
    isi = kosong & (jauh < 9) & ~tetangga
    ids[isi] = ids[iy[isi], ix[isi]]
    Image.fromarray(ids).crop((0, 2 * ATAS, 2 * N, 2 * BAWAH)).save(f"{TUJUAN}/wilayah.png", optimize=True)

    def cincin(r):
        return [v for c in r for v in (satu(ke_px(*c)[0]), satu(ke_px(*c)[1] - ATAS))]

    urutan = [f["properties"]["kode"] for f in fitur]
    kabupaten = []
    for f in sorted(sederhanakan(fitur), key=lambda f: urutan.index(f["properties"]["kode"])):
        a = f["properties"]
        x, y = ke_px(a["lon"], a["lat"])
        bagian = [p for p in daftar_poligon(f) if len(p[0]) > 6] or daftar_poligon(f)[:1]
        kabupaten.append(
            {
                "kode": a["kode"],
                "nama": a["nama"],
                "x": satu(x),
                "y": satu(y - ATAS),
                "garis": [cincin(p[0]) for p in bagian],
            }
        )
    simpan_json("kabupaten.json", kabupaten)

    kode_kec = sorted(kec)
    nomor = {k: i for i, k in enumerate(kode_kec)}
    simpan_json(
        "kelurahan.json",
        {
            "kecamatan": [[k, kec[k]] for k in kode_kec],
            "kelurahan": [
                [n, nomor[k[:8]], int(k[9] == "1"), satu(ke_px(lon, lat)[0]), satu(ke_px(lon, lat)[1] - ATAS)]
                for k, n, lat, lon in kel
            ],
        },
    )

    # Alur memakai garis batas kab/kota asli, yang untuk ruas sungai lebih rapi.
    garis = Image.new("L", (N, N))
    gambar = ImageDraw.Draw(garis)
    for *_, p in baris_sql(f"{WILAYAH}/kab/wilayah_boundaries_kab_32.sql"):
        for g in geometri(p).geoms:
            gambar.line([ke_px(*c) for c in g.exterior.coords], fill=1)
    alur = telusuri_sungai(h, np.asarray(garis) > 0)

    titik = []
    with open("docs/calibration/titik-sungai-32.csv", encoding="utf-8") as f:
        for r in csv.DictReader(b for b in f if not b.startswith("#")):
            nama = "Kali Bekasi" if r["sungai"] == "Cileungsi" else r["sungai"]
            p = alur[nama]
            x, y = ke_px(float(r["lon"]), float(r["lat"]))
            i = int(np.hypot(p[:, 0] - x, p[:, 1] - y).argmin())
            if r["id"].endswith("muara"):
                i = len(p) - 1
            titik.append(
                {"id": r["id"], "sungai": nama, "nama": r["nama"], "x": satu(p[i][0]), "y": satu(p[i][1] - ATAS), "i": i}
            )

    p = alur["Citarum"]
    km = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))] * KM_PER_PX
    tinggi = np.maximum(nd.map_coordinates(h, [p[:, 1], p[:, 0]], order=1), 0)
    # Dasar sungai tidak pernah naik ke hilir; kenaikan di relief berasal dari tebing.
    tinggi = np.minimum.accumulate(tinggi)
    letak = np.linspace(0, km[-1], 90)
    profil = [v for a, b in zip(letak, np.interp(letak, km, tinggi)) for v in (satu(a), round(float(b)))]
    simpan_json(
        "sungai.json",
        {
            "profilCitarum": profil,
            "alur": {n: [v for x, y in p.tolist() for v in (satu(x), satu(y - ATAS))] for n, p in alur.items()},
            "titik": titik,
        },
    )
    for nama in sorted(os.listdir(TUJUAN)):
        print(f"{nama}: {os.path.getsize(f'{TUJUAN}/{nama}') // 1024} KB")


if __name__ == "__main__":
    if sys.argv[1:] == ["kelurahan"]:
        simpan_indeks_kelurahan()
    else:
        main()
        simpan_indeks_kelurahan()
