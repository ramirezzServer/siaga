/**
 * Teks halaman Tentang, terpisah dari kamus supaya tidak ikut terunduh di halaman lain:
 * halamannya dirender server.
 */
export const tentangId = {
  judul: "Tentang SIAGA",
  isi: [
    "SIAGA mengumpulkan gempa, peringatan cuaca, prakiraan debit sungai, dan titik api di Jawa Barat ke satu peta, lalu menerjemahkannya menjadi tingkat bahaya dan satu langkah yang bisa dilakukan.",
    "Ini proyek portofolio independen, bukan layanan resmi BMKG, BNPB, atau BPBD. Untuk keputusan keselamatan, ikuti kanal resmi di bawah.",
  ] as readonly string[],
  hitungJudul: "Cara tingkatnya dihitung",
  hitung: [
    [
      "Gempa",
      "Radius dirasakan dihitung dari magnitudo dan kedalaman, dikalibrasi dengan laporan warga yang dicatat BMKG. Laporan BMKG dan USGS untuk gempa yang sama digabung.",
    ],
    ["Cuaca", "Mengikuti peringatan dini BMKG apa adanya, termasuk wilayah dan masa berlakunya."],
    [
      "Potensi banjir",
      "Debit prakiraan dibandingkan dengan catatan 1997 sampai 2024 di titik yang sama. Waspada berarti setinggi 10% hari tertinggi, Siaga 2%, Bahaya 0,5%.",
    ],
    [
      "Titik api",
      "Deteksi satelit NASA, tanpa sumber panas tetap seperti pabrik dan kilang. Bisa juga pembakaran lahan.",
    ],
  ] as readonly (readonly [string, string])[],
  batasJudul: "Batasnya",
  batas: [
    "Potensi banjir berasal dari model, bukan alat ukur di sungai. Sungai kecil dan drainase kota tidak terpantau.",
    "Daftar kelurahan terdampak adalah estimasi dari jarak atau batas wilayah.",
    "Tinggi bangunan, bentuk atap, dan letak pohon di peta kota sebagian diperkirakan dari data OpenStreetMap dan citra satelit.",
    "SIAGA belum mengirim pemberitahuan. Halaman ini harus dibuka untuk melihat kejadian baru.",
  ] as readonly string[],
  resmiJudul: "Kanal resmi",
  resmi: [
    ["112", "Darurat, gratis dari semua operator", "tel:112"],
    ["113", "Pemadam kebakaran", "tel:113"],
    ["BMKG", "Gempa, cuaca, dan peringatan dini", "https://www.bmkg.go.id"],
    ["BNPB", "Penanggulangan bencana nasional", "https://www.bnpb.go.id"],
    ["BPBD Jawa Barat", "Penanggulangan bencana di provinsi", "https://bpbd.jabarprov.go.id"],
  ] as readonly (readonly [string, string, string])[],
  dataJudul: "Data yang dipakai",
  privasiJudul: "Privasi",
  privasi:
    "Tanpa akun dan tanpa pelacak. Kelurahan dan pengaturan tampilan yang kamu pilih hanya disimpan di peramban ini.",
};

export const tentangEn: typeof tentangId = {
  judul: "About SIAGA",
  isi: [
    "SIAGA gathers earthquakes, weather warnings, river flow forecasts, and hotspots across West Java into one map, then turns them into a hazard level and one thing you can do.",
    "This is an independent portfolio project, not an official service of BMKG, BNPB, or BPBD. For safety decisions, use the official channels below.",
  ],
  hitungJudul: "How levels are worked out",
  hitung: [
    [
      "Earthquakes",
      "The felt radius comes from magnitude and depth, calibrated against public reports recorded by BMKG. BMKG and USGS reports of the same earthquake are merged.",
    ],
    [
      "Weather",
      "Follows BMKG early warnings as published, including their area and validity period.",
    ],
    [
      "Flood risk",
      "Forecast flow is compared with 1997 to 2024 records at the same point. Caution is as high as the top 10% of days, Alert the top 2%, Danger the top 0.5%.",
    ],
    [
      "Hotspots",
      "NASA satellite detections, without fixed heat sources such as factories and refineries. They can also be land clearing.",
    ],
  ],
  batasJudul: "Its limits",
  batas: [
    "Flood risk comes from a model, not from river gauges. Small streams and city drains are not covered.",
    "The list of affected villages is an estimate from distance or boundaries.",
    "Building heights, roof shapes, and tree positions on the city map are partly estimated from OpenStreetMap data and satellite imagery.",
    "SIAGA does not send notifications yet. You need to open this page to see new events.",
  ],
  resmiJudul: "Official channels",
  resmi: [
    ["112", "Emergencies, free from any operator", "tel:112"],
    ["113", "Fire service", "tel:113"],
    ["BMKG", "Earthquakes, weather, and early warnings", "https://www.bmkg.go.id"],
    ["BNPB", "National disaster management", "https://www.bnpb.go.id"],
    ["BPBD West Java", "Provincial disaster management", "https://bpbd.jabarprov.go.id"],
  ],
  dataJudul: "Data used",
  privasiJudul: "Privacy",
  privasi:
    "No account and no trackers. The village and display settings you choose are kept only in this browser.",
};
