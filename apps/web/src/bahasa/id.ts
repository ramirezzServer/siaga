import type { Tingkat } from "@siaga/ui";

import { buatFormat } from "./format";

type Jenis = "quake" | "weather" | "flood" | "fire" | "aq";
type Arah = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";

/**
 * Semua teks antarmuka berbahasa Indonesia. Bentuk objek ini menjadi tipe `Kamus`, jadi
 * kunci yang belum diterjemahkan di `en.ts` menggagalkan `tsc` dan CI.
 */
export const id = {
  kode: "id" as "id" | "en",
  /** Awalan alamat; bahasa Indonesia ada di akar situs. */
  awalan: "",
  f: buatFormat("id-ID", {
    baruSaja: "baru saja",
    menit: (n) => `${n} menit`,
    jam: (n) => `${n} jam`,
    hari: (n) => `${n} hari`,
    lalu: (s) => `${s} lalu`,
    lagi: (s) => `${s} lagi`,
    hariIni: "hari ini",
    besok: "besok",
    kemarin: "kemarin",
  }),
  tingkat: { 1: "Info", 2: "Waspada", 3: "Siaga", 4: "Bahaya" } as Record<Tingkat, string>,
  arti: {
    1: "Tercatat, belum perlu tindakan.",
    2: "Perhatikan perkembangannya.",
    3: "Bersiap untuk bertindak.",
    4: "Bertindak sekarang.",
  } as Record<Tingkat, string>,
  contohTingkat: {
    1: ["Gempa M3 atau lebih yang tidak terasa di tempatmu", "Satu titik api terdeteksi satelit"],
    2: [
      "Kamu berada di dalam radius dirasakan gempa di bawah M5",
      "Debit sungai setinggi yang terjadi sekitar 36 hari dalam setahun",
    ],
    3: ["Gempa M5,0 sampai 5,9 terasa di tempatmu", "Peringatan cuaca BMKG berkategori parah"],
    4: [
      "Gempa M6 atau lebih dalam jarak 100 km",
      "Debit sungai setinggi yang terjadi sekali dalam 200 hari",
    ],
  } as Record<Tingkat, readonly string[]>,
  bahaya: {
    quake: "Gempa",
    weather: "Cuaca ekstrem",
    flood: "Potensi banjir",
    fire: "Titik api",
    aq: "Kualitas udara",
  } as Record<Jenis, string>,
  arah: {
    n: "utara",
    ne: "timur laut",
    e: "timur",
    se: "tenggara",
    s: "selatan",
    sw: "barat daya",
    w: "barat",
    nw: "barat laut",
  } as Record<Arah, string>,
  sumber: {
    bmkg: "BMKG",
    usgs: "USGS",
    openmeteo: "Open-Meteo",
    openaq: "OpenAQ",
    firms: "NASA FIRMS",
    drill: "Latihan",
  } as Record<"bmkg" | "usgs" | "openmeteo" | "openaq" | "firms" | "drill", string>,
  isiSumber: {
    bmkg: "Gempa, peringatan dini, dan prakiraan cuaca",
    usgs: "Gempa sebagai pembanding",
    openmeteo: "Debit sungai, hujan, dan kualitas udara",
    firms: "Titik api dari satelit",
    openaq: "Sensor kualitas udara",
  } as Record<"bmkg" | "usgs" | "openmeteo" | "firms" | "openaq", string>,

  satuan: { "m3/s": "m³/dtk", mm: "mm" } as Record<"m3/s" | "mm", string>,
  sebut: {
    gempa: (m: string, tempat: string) =>
      `Gempa M${m}${tempat === "" ? "" : tempat.startsWith("di laut") ? ` ${tempat}` : `, ${tempat}`}`,
    jarakArah: (km: string, arah: string, dari: string) => `${km}\u00a0km ${arah} ${dari}`,
    diLaut: (s: string) => `di laut, ${s}`,
    banjir: (sungai: string) => `Potensi banjir ${sungai}`,
    titikPantau: (sungai: string, titik: string) => `Potensi banjir ${sungai}, ${titik}`,
    subDas: (nama: string) => `Potensi banjir, daerah aliran ${nama}`,
    api: "Titik api",
    apiDi: (tempat: string) => `Titik api di ${tempat}`,
    apiDekat: (km: string, tempat: string) => `Titik api, ${km} dari ${tempat}`,
    hujan: "Peringatan hujan lebat",
    kemungkinan: (tingkat: string) => `Kemungkinan ${tingkat}`,
    puncak: (kapan: string) => `puncak ${kapan}`,
    sampai: (jam: string) => `sampai ${jam}`,
    berakhir: (kapan: string) => `berakhir ${kapan}`,
    terlihat: (kapan: string) => `terlihat ${kapan}`,
    titik: (n: number) => `${n} titik pantau`,
  },

  menu: {
    label: "Utama",
    beranda: "Beranda",
    peta: "Peta",
    tentang: "Tentang",
    keBeranda: "SIAGA Jawa Barat, beranda",
    bahasa: "EN",
    bahasaLabel: "Read SIAGA in English",
    lompat: "Lompat ke isi",
    tanpaJs: "Peta SIAGA butuh JavaScript. Untuk informasi resmi, buka bmkg.go.id. Darurat: 112.",
  },
  meta: {
    judul: "SIAGA Jawa Barat",
    peta: "Peta",
    tentang: "Tentang",
    kejadian: "Kejadian",
    uraian:
      "Gempa, cuaca ekstrem, potensi banjir, dan titik api di Jawa Barat dalam satu peta, sampai tingkat kelurahan.",
  },

  cari: {
    label: "Cari kelurahan, desa, atau kecamatan",
    contoh: "Cari kelurahan atau desa",
    contohBeranda: "Cek kelurahanmu, misalnya Dago",
    hasil: "Hasil pencarian",
    kosong: "Tidak ada di Jawa Barat. Coba nama kecamatannya.",
    memuat: "Memuat daftar tempat.",
    hapus: "Hapus tulisan",
  },

  kabar: {
    jalanGagal: "Peta jalan belum bisa dimuat. Peta relief tetap bisa dipakai.",
    mutuTurun: (m: string) =>
      `Detail peta diturunkan ke ${m} supaya tetap lancar. Ubah di Tampilan.`,
  },

  panggung: {
    kanvas:
      "Peta Jawa Barat. Panah untuk menggeser, plus dan minus untuk memperbesar, Shift dan panah untuk memutar. Semua kejadian juga ada di daftar.",
    sentinel: " oleh EOX, berisi data Copernicus Sentinel 2023 (CC BY-NC-SA 4.0). ",
    medan: "Medan: ",
    data: " © OpenMapTiles, data ",
    laut: ["Laut Jawa", "Samudra Hindia"] as readonly [string, string],
  },

  tampilan: {
    tombol: "Tampilan",
    warna: "Warna",
    siang: "Siang",
    malam: "Malam",
    permukaan: "Permukaan",
    satelit: "Satelit",
    lukisan: "Lukisan",
    detail: "Detail peta",
    mutu: {
      otomatis: ["Otomatis", "Menyesuaikan perangkat"],
      ringan: ["Ringan", "Hemat baterai dan data"],
      standar: ["Standar", "Medan dan bangunan 3D"],
      ultra: ["Ultra", "Paling tajam, lebih boros baterai"],
    } as Record<"otomatis" | "ringan" | "standar" | "ultra", readonly [string, string]>,
    sekarang: (ket: string, m: string) => `${ket}, sekarang ${m}`,
  },

  skenario: {
    live: "72 jam terakhir",
    terkini: "Contoh, 72 jam",
    "cianjur-2022": "Gempa Cianjur 2022",
  } as Record<"live" | "terkini" | "cianjur-2022", string>,

  waktu: {
    label: "Garis waktu 72 jam",
    jeda: "Jeda",
    putar: "Putar ulang 72 jam",
    rentang: "Rentang data",
    tampil: "Waktu yang ditampilkan",
    sekarang: "Sekarang",
    keSekarang: "Kembali ke sekarang",
    hujan: "Hujan",
    sungai: "Sungai",
    titik: "Gempa, api",
    belumAda: "Belum ada data",
  },

  peta: {
    judul: "Peta bahaya Jawa Barat",
    panel: "Kejadian",
    lapisan: "Lapisan peta",
    namaLapisan: {
      quake: "Gempa",
      weather: "Hujan",
      flood: "Sungai",
      fire: "Titik api",
    } as Record<"quake" | "weather" | "flood" | "fire", string>,
    perbesar: "Perbesar",
    perkecil: "Perkecil",
    utara: "Hadapkan ke utara",
    semua: "Lihat seluruh Jawa Barat",
    pandangan: "Pandangan peta",
    diAtasLaut: (m: string) => `${m} m di atas laut`,
    berlangsung: "Sedang berlangsung",
    saatItu: (kapan: string) => `Berlangsung ${kapan}`,
    sudahBerakhir: "Sudah berakhir",
    memuat: "Memuat data terbaru.",
    kosong: "Tidak ada kejadian aktif pada waktu ini.",
    kosongLapisan: "Semua lapisan dimatikan. Nyalakan lewat tombol di atas peta.",
    info: (n: string) => `${n} pemantauan tingkat Info`,
    infoKet: "Tercatat, belum perlu tindakan",
    lainnya: (n: string) => `Tampilkan ${n} lagi`,
    ringkas: (n: string) => `${n} kejadian berlangsung`,
    ringkasKosong: "Tidak ada kejadian aktif",
    buka: "Buka daftar kejadian",
    tutup: "Kecilkan daftar kejadian",
    contoh: "contoh",
    hapus: (nama: string) => `Hapus ${nama}`,
    lokasi: {
      gempa: (m: string, km: string) => `Gempa M${m}, pusatnya ${km} dari sini`,
      hujan: "Di dalam wilayah peringatan hujan",
      sungai: (sungai: string, km: string) => `${sungai} ${km} dari sini`,
      api: (km: string) => `Titik api ${km} dari sini`,
      dekat: "kurang dari 1 km",
      aman: "Tidak ada kejadian aktif yang menjangkau tempat ini.",
      terbang: (nama: string) => `Lihat ${nama} di peta`,
      pantau: "Hanya pemantauan, belum perlu tindakan.",
    },
    kembali: "Semua kejadian",
    sudahLewat: "sudah berakhir",
    fakta: {
      magnitudo: "Magnitudo",
      kedalaman: "Kedalaman",
      terasa: "Terasa sampai",
      tidakTerasa: "tidak terasa di permukaan",
      puncakDebit: "Perkiraan puncak",
      puncakHujan: (jam: number) => `Perkiraan hujan ${jam} jam`,
      bisaSampai: "Bisa mencapai",
      belumAda: "belum ada",
      ambang: (t: string) => `Ambang ${t}`,
      hariPuncak: "Hari puncak",
      mulai: "Mulai",
      berakhir: "Berlaku sampai",
      luas: "Luas wilayah",
      deteksi: "Deteksi satelit",
      terakhir: "Terakhir terlihat",
      terjadi: "Terjadi",
      tsunami: "Potensi tsunami",
      tsunamiTidak: "Tidak ada, menurut BMKG",
      tsunamiYa: "Ada, ikuti arahan BMKG",
    },
    jangkau: (n: string, contoh: string): readonly [string, string, string] => [
      "Perkiraan menjangkau ",
      n,
      ` kelurahan dan desa, antara lain ${contoh}.`,
    ],
    luarPeta:
      "Pusat gempanya di luar peta ini, tetapi getarannya diperkirakan terasa di Jawa Barat.",
    titikLain: "Titik pantau lain di sungai ini",
    hujanDas: "Hujan deras di daerah tangkapan ini bisa menaikkan sungai di hilirnya.",
    rincian: "Buka rincian",
    ulang: "Ulangi gelombang",
    sumber: "Sumber",
    sumberContoh: "Kejadian ini contoh untuk tahap desain, bukan data nyata.",
    modelDebit: "Open-Meteo, model GloFAS v4",
    modelHujan: "Open-Meteo, model ECMWF IFS",
    kabarContoh: [
      "Ini data contoh.",
      "Server SIAGA sedang tidak terjangkau. Halaman ini beralih ke data langsung begitu tersambung lagi.",
    ] as readonly [string, string],
    kabarJeda: "Siaran langsung terputus. Data tetap diperbarui tiap menit.",
    kabarLuring: "Perangkatmu sedang luring. Yang tampil adalah data terakhir yang diterima.",
    telat: (nama: string) => `Data ${nama} terlambat.`,
    telatIsi: (kapan: string | undefined, isi: string) =>
      `${kapan ? `Terakhir diterima ${kapan}` : "Belum pernah diterima"}. Mungkin belum lengkap: ${isi}.`,
    atribusi:
      "Gempa: BMKG, USGS. Cuaca: BMKG. Sungai: Open-Meteo, GloFAS. Titik api: NASA FIRMS. Tinggi sebagian bangunan adalah perkiraan.",
    bukanResmi: "Bukan layanan resmi. Darurat: ",
  },

  langkah: {
    info: "Tidak ada yang perlu kamu lakukan sekarang.",
    quake: [
      "Periksa rumahmu dari retakan. Siapkan jalur keluar.",
      "Keluar dari bangunan yang retak dan jauhi lereng. Gempa susulan bisa terjadi.",
    ],
    weather: [
      "Bawa jas hujan dan hindari berteduh di bawah pohon.",
      "Tunda perjalanan. Jauhi pohon besar, papan reklame, dan tepi sungai.",
    ],
    flood: [
      "Pantau ketinggian air di dekat rumahmu dan amankan dokumen.",
      "Pindahkan barang dan kendaraan ke tempat tinggi. Siapkan tas darurat.",
    ],
    fire: [
      "Jangan dekati lokasi. Laporkan ke 113 bila api mendekati permukiman.",
      "Jangan dekati lokasi. Laporkan ke 113 bila api mendekati permukiman.",
    ],
    aq: ["Kurangi kegiatan berat di luar ruangan.", "Kurangi kegiatan berat di luar ruangan."],
  } as { info: string } & Record<Jenis, readonly [string, string]>,
  panduan: {
    quake: [
      "Di dalam ruangan: merunduk, lindungi kepala, dan bertahan di bawah meja sampai guncangan berhenti.",
      "Setelah berhenti, keluar lewat tangga, bukan lift. Matikan kompor dan listrik bila sempat.",
      "Di luar: jauhi bangunan, tiang listrik, dan lereng.",
      "Di pantai: bila guncangan kuat atau lama, segera ke tempat tinggi tanpa menunggu peringatan.",
    ],
    weather: [
      "Masuk ke bangunan permanen. Mobil tertutup lebih aman daripada gubuk atau pohon.",
      "Cabut peralatan listrik dan jauhi jendela saat petir.",
      "Jangan menerobos genangan; arus setinggi lutut bisa menjatuhkan orang dewasa.",
    ],
    flood: [
      "Matikan listrik dari meteran sebelum air masuk.",
      "Bawa dokumen, obat rutin, air minum, dan pengisi daya.",
      "Pindah sebelum jalan terputus, terutama bila ada anak kecil, lansia, atau orang sakit.",
    ],
    fire: [
      "Tutup jendela bila ada asap dan pakai masker.",
      "Siapkan jalur keluar yang berlawanan dengan arah angin.",
    ],
    aq: ["Pakai masker yang rapat dan tutup jendela."],
  } as Record<Jenis, readonly string[]>,

  detail: {
    kembali: "Kembali ke peta",
    latihan: "LATIHAN, bukan kejadian sungguhan",
    apiCatatan: "Deteksi satelit bisa juga pembakaran lahan, bukan laporan dari lapangan",
    gempaPokok: (h: string, r: string) => `Kedalaman ${h} km, diperkirakan terasa sampai ${r} km`,
    banjirPokok: (q: string, atas: string | undefined, t: string, ambang: string) =>
      `Perkiraan puncak ${q}${atas ? `, bisa mencapai ${atas}` : ""}. Ambang ${t} ${ambang}.`,
    pukul: (hari: string, tahun: string, jam: string) => `${hari} ${tahun}, pukul ${jam}`,
    aktifGempa: "Dianggap aktif 6 jam sejak terjadi",
    luas: (n: string) => `Wilayah seluas ${n} km²`,
    sejak: (s: string) => `Di atas ambang sejak ${s}`,
    deteksi: (n: string) => `${n} deteksi satelit`,
    berlaku: (s: string) => `Berlaku sampai ${s}`,
    berakhir: (s: string) => `Berakhir ${s}`,
    puncak: (s: string) => `Puncak diperkirakan ${s}`,
    harian: "Diperbarui tiap hari dari model",
    mulai: (s: string) => `Mulai ${s}`,
    ditarik: "Kejadian ini sudah ditarik oleh sumbernya.",
    digabung: "Laporan ini digabung ke kejadian lain.",
    selesai: "Kejadian ini sudah berakhir.",
    gabungan: "Buka kejadian gabungannya",
    contoh: "Kejadian ini contoh untuk tahap desain. Angka dan waktunya bukan data nyata.",
    kalimatContoh: "contoh kalimat, bukan peringatan asli",
    teksAsli: "Baca teks lengkap BMKG",
    teksRingkas: "Ringkas lagi",
    kecamatan: (n: string) => `${n} kecamatan disebut BMKG`,
    bagan: "Infografis BMKG",
    resmiAsing: "",
    panduan: "Yang bisa kamu lakukan",
    dalam: "Seberapa dalam, seberapa jauh",
    dalamIsi: (h: string, r: string) =>
      `Pusat gempa ${h} km di bawah permukaan. Getarannya diperkirakan terasa sampai ${r} km di permukaan.`,
    dalamLabel: (h: string, r: string) =>
      `Penampang: pusat gempa di kedalaman ${h} km, terasa sampai ${r} km`,
    ujung: (n: string) => `terasa di permukaan, ${n} km dari ujung ke ujung`,
    pusat: (h: string) => `pusat gempa, ${h} km`,
    dalamCatatan:
      "Perkiraan dari magnitudo dan kedalaman, skala datar dan tegak sama. Kondisi tanah bisa membuatnya berbeda.",
    debit: (nama: string) => `Prakiraan debit ${nama}`,
    hujanDi: (nama: string) => `Prakiraan hujan di daerah aliran ${nama}`,
    grafik: (kapan: string) =>
      `Puncaknya diperkirakan ${kapan}. Batang adalah prakiraan tiap hari, garis mendatar adalah ambang tiap tingkat dari data 1997 sampai 2024.`,
    grafikHujan: (kapan: string, jam: number) =>
      `Hujan terderas diperkirakan ${kapan}. Batang adalah prakiraan hujan ${jam} jam, garis mendatar adalah ambang tiap tingkat.`,
    mungkin: (tingkat: string, nilai: string) =>
      `Garis putus-putus di atas batang adalah kemungkinan atasnya. Nilainya bisa mencapai ${nilai}, jadi tingkatnya ditulis ${tingkat} walau perkiraan tengahnya lebih rendah.`,
    debitCatatan:
      "Meter kubik per detik, dari model GloFAS. Ini perkiraan model, bukan pengukuran di sungai.",
    hujanCatatan: (jam: number) =>
      `Milimeter dalam ${jam} jam, dari model ECMWF. Ini indikasi potensi banjir, bukan pengukuran.`,
    kemungkinanAtas: "kemungkinan atas",
    kelurahan: "Kelurahan yang mungkin terdampak",
    kelurahanGagal: "Daftarnya belum bisa dimuat. Muat ulang halaman untuk mencoba lagi.",
    kelurahanMemuat: "Memuat daftar kelurahan dan desa.",
    kelurahanIsi: (n: string, resmi: boolean) =>
      `${n} kelurahan dan desa. Ini estimasi, dihitung dari ${resmi ? "batas" : "titik tengah"} wilayahnya.`,
    saring: "Saring, misalnya Cugenang",
    saringLabel: "Saring kelurahan terdampak",
    saringKosong: "Tidak ada yang cocok. Tempat itu mungkin di luar jangkauan kejadian ini.",
    lagi: (n: string) => `Tampilkan ${n} lagi`,
    bagian: (n: number) => `${n}% wilayah`,
    duaLaporan: "Dua laporan, satu gempa",
    duaLaporanIsi:
      "BMKG dan USGS mencatat gempa yang sama sebagai dua laporan. SIAGA menggabungkannya dan memakai BMKG sebagai acuan.",
    kolom: ["Sumber", "Waktu", "Magnitudo", "Kedalaman", "Posisi"] as readonly string[],
    posisi: (lat: string, ls: boolean, lon: string) => `${lat}° ${ls ? "LS" : "LU"}, ${lon}° BT`,
    sumber: "Sumber: ",
    dirasakan: "Wilayah yang melaporkan",
    dirasakanIsi:
      "Laporan warga yang dicatat BMKG, dalam skala MMI. Makin besar angkanya, makin kuat guncangannya.",
    shakemap: "Peta guncangan BMKG",
    bukanResmi: "SIAGA bukan layanan resmi. Ikuti arahan BMKG, BNPB, dan BPBD setempat. Darurat: ",
    bagikan: "Bagikan",
    tersalin: "Tautan tersalin",
  },
  gagal: {
    judul: "Rinciannya belum bisa dimuat",
    isi: [
      "Server SIAGA sedang tidak terjangkau. Untuk informasi resmi, buka ",
      ". Darurat: ",
    ] as readonly [string, string],
    ulang: "Coba lagi",
    buka: "Buka peta",
    hilang: "Halaman ini tidak ada",
    hilangIsi: "Alamatnya mungkin salah ketik, atau kejadiannya sudah dihapus dari arsip.",
  },

  landing: {
    judul: "Ada apa di Jawa Barat sekarang?",
    aman: "Tidak ada kejadian aktif tingkat Waspada ke atas.",
    lainnya: (n: string) => `Lihat ${n} kejadian lain di peta`,
    semua: "Buka peta lengkap",
    gempaTerakhir: "Gempa terakhir",
    tanpaGempa: "Tidak ada gempa dirasakan dalam 72 jam",
    contoh: (t: string) =>
      `Server SIAGA sedang tidak terjangkau, jadi ini contoh. Gempa memakai data BMKG ${t}; cuaca, banjir, dan titik api dibuat-buat.`,
    memuat: "Memuat data terbaru.",
    langsung: (j: string) => `Data langsung, diperiksa pukul ${j}.`,
    hujanJudul: "Peringatan hujan digambar di wilayahnya",
    hujanIsi: [
      "BMKG menerbitkan peringatan dini untuk kecamatan tertentu, sering kali hanya berlaku dua sampai tiga jam. SIAGA menggambar batasnya di peta dan menghapusnya begitu masa berlakunya habis.",
      "Kalimat BMKG ditampilkan utuh dengan nama sumbernya, terpisah dari penjelasan yang ditulis SIAGA.",
    ] as readonly string[],
    petaJudul: "Putar ulang tiga hari terakhir",
    petaIsi:
      "Geser garis waktu untuk melihat kapan hujan turun, kapan sungai naik, dan kapan tanah bergerak. Klik di mana saja di peta untuk memeriksa kelurahan itu.",
    bukaPeta: "Buka peta",
    tingkatJudul: "Empat tingkat, empat bentuk",
    tingkatIsi:
      "Warna hangat di SIAGA hanya berarti satu hal: ada bahaya. Bentuknya ikut berbeda, jadi tetap terbaca bila warnanya tidak terlihat.",
    tingkatLabel: "Tingkat bahaya",
    sumberJudul: "Datanya dari mana",
    sumberIsi:
      "Setiap angka punya sumber dan umur. Kalau satu sumber terlambat, SIAGA mengatakannya dan tidak menyembunyikan datanya.",
    terlambat: "Terlambat, ",
    belumPernah: "belum pernah diterima",
    batasJudul: "Yang tidak bisa dijanjikan SIAGA",
    batasIsi: [
      "Gempa tidak bisa diprediksi, dan SIAGA tidak mencobanya. Radius dirasakan dan potensi banjir adalah perkiraan dari model, selalu diberi label begitu.",
      "SIAGA adalah proyek portofolio independen, bukan layanan resmi BMKG, BNPB, atau BPBD. Dalam keadaan darurat, ikuti arahan petugas dan hubungi 112.",
    ] as readonly string[],
    sdgJudul: "Mendukung tiga tujuan pembangunan berkelanjutan",
    sdg: [
      [3, "Kehidupan sehat dan sejahtera"],
      [11, "Kota dan permukiman yang berkelanjutan"],
      [13, "Penanganan perubahan iklim"],
    ] as readonly (readonly [number, string])[],
    kaki: "Gempa dan peringatan cuaca: BMKG. Pembanding gempa: USGS. Debit sungai dan hujan: Open-Meteo, GloFAS. Titik api: NASA FIRMS. Ketinggian: Terrain Tiles (SRTM, GMTED2010, ETOPO1). Batas wilayah: cahyadsn, Kemendagri.",
    kanal: "Kanal resmi",
    bpbd: "BPBD Jawa Barat",
    kode: "Kode sumber",
    petaMemuat: "Peta sedang dimuat.",
    gempaJudul: "Siapa saja yang merasakan?",
    gempaIsi:
      "21 November 2022, pukul 13.21, gempa M5,6 mengguncang Cianjur. Dari magnitudo dan kedalamannya, SIAGA memperkirakan seberapa jauh getarannya terasa, lalu menyebut kelurahannya satu per satu.",
    gempaHitung: "kelurahan dan desa di Jawa Barat diperkirakan merasakannya",
    ulang: "Ulangi gelombang",
    daftar: "Lihat daftarnya",
    sungaiJudul: "Hujan di hulu, banjir di hilir",
    sungaiIsi:
      "Citarum turun 1.500 meter dari Situ Cisanti ke Laut Jawa. SIAGA memantau debitnya di enam titik dan membandingkannya dengan catatan 28 tahun, supaya orang di hilir tahu sebelum airnya sampai.",
    profil: "Penampang ketinggian Citarum dari hulu 1.560 meter sampai muara",
    hulu: "Hulu",
    keMuara: (km: string) => `${km} km ke muara`,
  },
};

export type Kamus = typeof id;
