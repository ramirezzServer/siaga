import { POTONG } from "./geo";

/** Batas gelombang dan radius yang bisa tampil bersamaan. */
export const MAKS_GELOMBANG = 4;
export const MAKS_RADIUS = 4;

const umum = /* glsl */ `
#define GELOMBANG ${MAKS_GELOMBANG}
#define RADIUS ${MAKS_RADIUS}
uniform sampler2D tRelief;      // r: ketinggian (m), g: jarak ke pantai (px)
uniform vec2 uUkuran;
uniform float uTinggi;          // satuan peta per meter
uniform float uTumbuh;          // 0..1, relief naik saat dimuat
uniform vec4 uGelombang[GELOMBANG]; // x, y, jarak muka gelombang, kekuatan
uniform vec3 uWarnaGelombang[GELOMBANG];

// 1 di dalam lembar data, memudar ke 0 di tepinya.
float tepiLembar(vec2 p) {
  vec2 t = min(p, uUkuran - p);
  return smoothstep(0.0, 110.0, t.x) * smoothstep(0.0, 46.0, t.y);
}

float riak(vec2 p) {
  float s = 0.0;
  for (int i = 0; i < GELOMBANG; i++) {
    vec4 g = uGelombang[i];
    if (g.w <= 0.001) continue;
    float d = distance(p, g.xy) - g.z;
    s += g.w * exp(-d * d / 220.0) * sin(d * 0.34) * 2.6;
  }
  return s * smoothstep(0.0, 1.0, tepiLembar(p));
}
`;

export const reliefVert = /* glsl */ `
${umum}
varying vec2 vP;
varying float vJarak;
void main() {
  vP = position.xy;
  float h = texture2D(tRelief, vP / uUkuran).r * smoothstep(0.0, 0.6, tepiLembar(vP));
  vec3 dunia = vec3(vP.x - uUkuran.x * 0.5, h * uTinggi * uTumbuh + riak(vP), vP.y - uUkuran.y * 0.5);
  vec4 mv = viewMatrix * vec4(dunia, 1.0);
  vJarak = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

export const reliefFrag = /* glsl */ `
precision highp float;
${umum}
#define DARAT 8
#define LAUT 5
uniform sampler2D tKab;
uniform sampler2D tHujan;       // r: di dalam area peringatan cuaca, g: tingkat / 4
uniform vec3 uDarat[DARAT];
uniform vec3 uLaut[LAUT];
uniform vec3 uLuar;
uniform vec3 uGaris;
uniform float uBatas[DARAT];
uniform float uWaktu;
uniform float uSkala;           // satuan peta per piksel layar di titik pandang
uniform float uSorot;
uniform float uSorotKuat;
uniform vec4 uRadius[RADIUS];   // x, y, radius px, kekuatan
uniform vec3 uWarnaRadius[RADIUS];
uniform vec3 uWarnaHujan;
uniform float uHujan;
uniform float uGelap;
uniform sampler2D tCitraDasar;  // citra satelit zoom 9, 1024 x 1024 px peta
uniform sampler2D tCitra;       // ubin tajam; alfa 0 selama belum datang
uniform float uCitra;           // 0 lukisan, 1 satelit
varying vec2 vP;
varying float vJarak;

float acak(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float derau(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(acak(i), acak(i + vec2(1, 0)), f.x), mix(acak(i + vec2(0, 1)), acak(i + vec2(1, 1)), f.x), f.y);
}

// Lapisan ke berapa (0..7) untuk ketinggian h, dengan tepi selebar w.
float lapisDarat(float h, float w) {
  float k = 0.0;
  for (int i = 1; i < DARAT; i++) k += smoothstep(uBatas[i] - w, uBatas[i] + w, h);
  return k;
}
vec3 warnaDarat(float k) {
  vec3 c = uDarat[0];
  for (int i = 1; i < DARAT; i++) c = mix(c, uDarat[i], clamp(k - float(i - 1), 0.0, 1.0));
  return c;
}
// Gradasi megamendung di laut: pita mengikuti pantai, makin jauh makin tua.
float lapisLaut(float d, float w) {
  return smoothstep(7.0 - w, 7.0 + w, d) + smoothstep(18.0 - w, 18.0 + w, d)
       + smoothstep(31.0 - w, 31.0 + w, d) + smoothstep(46.0 - w, 46.0 + w, d);
}
vec3 warnaLaut(float k) {
  vec3 c = uLaut[4];
  for (int i = 1; i < LAUT; i++) c = mix(c, uLaut[4 - i], clamp(k - float(i - 1), 0.0, 1.0));
  return c;
}
float gelombangPantai(vec2 p) {
  return (derau(p * 0.021) - 0.5) * 13.0 + (derau(p * 0.06) - 0.5) * 4.0;
}

void main() {
  vec2 uv = vP / uUkuran;
  vec2 s = texture2D(tRelief, uv).rg;
  float h = s.r;
  float d = s.g;
  float aaD = max(fwidth(d), 0.02);
  float laut = smoothstep(-aaD * 0.7, aaD * 0.7, d);
  float kabId = floor(texture2D(tKab, uv).r * 255.0 + 0.5);
  float dalam = step(0.5, kabId);

  // Cahaya dari barat laut; bayangan jatuh ke tenggara seperti kertas bertumpuk.
  vec2 arah = normalize(vec2(-0.75, -0.66));
  float geser = clamp(uSkala * 5.0, 0.35, 5.0);

  // Daratan
  float w = max(fwidth(h) * 0.75, 0.5);
  float k = lapisDarat(h, w);
  float k1 = lapisDarat(texture2D(tRelief, uv + arah * geser / uUkuran).r, w);
  float k2 = lapisDarat(texture2D(tRelief, uv + arah * geser * 0.45 / uUkuran).r, w);
  float bayang = clamp(k1 - k, 0.0, 1.0) * 0.55 + clamp(k2 - k, 0.0, 1.0) * 0.45;
  vec2 e = vec2(1.0) / uUkuran;
  float hx = texture2D(tRelief, uv + vec2(e.x, 0.0)).r - texture2D(tRelief, uv - vec2(e.x, 0.0)).r;
  float hy = texture2D(tRelief, uv + vec2(0.0, e.y)).r - texture2D(tRelief, uv - vec2(0.0, e.y)).r;
  float lereng = dot(vec2(hx, hy), -arah) / 620.0;
  vec3 darat = warnaDarat(k);
  // Kontur halus 100 m, baru terlihat saat didekati.
  float dekat = smoothstep(0.55, 0.16, uSkala);
  float hk = h / (uSkala < 0.16 ? 50.0 : 100.0);
  float garis = 1.0 - smoothstep(0.0, 1.0, abs(fract(hk - 0.5) - 0.5) / max(fwidth(hk), 1e-4));
  darat = mix(darat, uGaris, garis * dekat * 0.2 * step(20.0, h) * step(fwidth(hk), 0.5));
  darat *= 1.0 + clamp(lereng, -0.5, 0.35) * mix(0.34, 0.5, uGelap);
  darat = mix(darat, uLaut[0], bayang * 0.34);

  // Daratan di luar Jawa Barat: satu lembar polos.
  vec3 luar = uLuar * (1.0 + clamp(lereng, -0.5, 0.4) * 0.22);
  darat = mix(luar, darat, dalam);

  // Sorotan kab/kota di bawah kursor
  float sama = 1.0 - step(0.5, abs(kabId - uSorot));
  darat = mix(darat, uLaut[3], sama * dalam * uSorotKuat * 0.26);

  // Laut
  float dl = d + gelombangPantai(vP) * smoothstep(2.0, 16.0, d);
  float wl = max(aaD, 0.05) * 0.8;
  float m = lapisLaut(dl, wl);
  vec2 pb = vP + arah * geser * 1.2;
  float db = texture2D(tRelief, pb / uUkuran).g;
  float mb = lapisLaut(db + gelombangPantai(pb) * smoothstep(2.0, 16.0, db), wl);
  vec3 air = warnaLaut(m);
  air = mix(air, uLaut[0] * 0.72, clamp(m - mb, 0.0, 1.0) * 0.32);
  // Daratan menjatuhkan bayangan ke laut.
  air = mix(air, uLaut[0] * 0.7, (1.0 - smoothstep(-0.2, 0.9, db)) * 0.42);

  vec3 c = mix(darat, air, laut);

  // Citra satelit: diredupkan supaya kuning, jingga, dan merah bahaya tetap paling menonjol.
  if (uCitra > 0.001) {
    vec2 uc = vec2(vP.x, vP.y + ${POTONG}.0) / 1024.0;
    vec4 tajam = texture2D(tCitra, uc);
    vec3 foto = mix(texture2D(tCitraDasar, uc).rgb, tajam.rgb, tajam.a);
    float abu = dot(foto, vec3(0.299, 0.587, 0.114));
    vec3 malam = mix(vec3(abu), foto, 0.6) * vec3(0.34, 0.45, 0.72);
    foto = mix(mix(vec3(abu), foto, 1.1) * 0.98, malam, uGelap);
    vec3 bumi = foto * (1.0 + clamp(lereng, -0.6, 0.5) * 0.85);
    bumi = mix(bumi, uGaris, garis * dekat * 0.1 * step(20.0, h) * step(fwidth(hk), 0.5));
    bumi = mix(bumi, vec3(1.0), sama * dalam * uSorotKuat * 0.16);
    bumi = mix(mix(vec3(abu), foto, 0.35) * 0.62, bumi, dalam);
    // Laut dangkal apa adanya, lalu menggelap ke biru laut dalam.
    vec3 samudra = mix(foto, uLaut[0] * 0.62, smoothstep(2.0, 40.0, dl) * 0.85);
    c = mix(c, mix(bumi, samudra, laut), uCitra);
  }

  // Area peringatan cuaca: arsir hujan yang bergerak turun.
  vec4 hj = texture2D(tHujan, uv);
  if (hj.r > 0.01 && uHujan > 0.0) {
    float t = max(uSkala, 0.14);
    vec2 q = vec2(vP.x * 0.94 + vP.y * 0.34, vP.y * 0.94 - vP.x * 0.34) / t;
    float lajur = floor(q.x / 11.0);
    float fase = fract(q.y / 38.0 - uWaktu * (0.55 + acak(vec2(lajur, 3.0)) * 0.3) + acak(vec2(lajur, 7.0)));
    float garisHujan = smoothstep(1.7, 0.6, abs(mod(q.x, 11.0) - 5.5)) * smoothstep(0.0, 0.08, fase) * smoothstep(0.6, 0.5, fase);
    garisHujan *= smoothstep(0.03, 0.1, uSkala);
    float isi = smoothstep(0.35, 0.65, hj.r) * uHujan;
    c = mix(c, mix(uWarnaHujan, vec3(0.86, 0.93, 1.0), uCitra), isi * (0.2 + garisHujan * 0.62));
  }

  // Di luar lembar data hanya ada laut dalam; gelombang dan radius tetap digambar di sana.
  c = mix(uLaut[0] * mix(1.0, 0.62, uCitra), c, tepiLembar(vP));

  // Estimasi radius dirasakan
  for (int i = 0; i < RADIUS; i++) {
    vec4 r = uRadius[i];
    if (r.w <= 0.001) continue;
    float jr = distance(vP, r.xy);
    float sudut = atan(vP.y - r.y, vP.x - r.x);
    float putus = step(0.42, fract(sudut * r.z / (uSkala * 15.0)));
    float tepi = smoothstep(uSkala * 1.5, uSkala * 0.6, abs(jr - r.z));
    c = mix(c, uWarnaRadius[i], r.w * (tepi * putus + (1.0 - smoothstep(r.z - 1.0, r.z, jr)) * 0.07));
  }

  // Muka gelombang: tiga lapis, seperti tepi megamendung.
  for (int i = 0; i < GELOMBANG; i++) {
    vec4 g = uGelombang[i];
    if (g.w <= 0.001) continue;
    float jg = g.z - distance(vP, g.xy);
    float pita = smoothstep(0.0, 1.0, jg) * (1.0 - smoothstep(4.0, 5.0, jg))
               + 0.62 * smoothstep(8.0, 9.0, jg) * (1.0 - smoothstep(12.0, 13.0, jg))
               + 0.34 * smoothstep(17.0, 18.0, jg) * (1.0 - smoothstep(21.0, 22.0, jg));
    c = mix(c, uWarnaGelombang[i], clamp(pita * g.w, 0.0, 0.92));
  }

  gl_FragColor = vec4(c, 1.0);
}
`;

export const titikVert = /* glsl */ `
${umum}
uniform vec4 uGuncang;          // x, y, jarak muka gelombang, radius dirasakan
uniform float uGuncangKuat;
uniform float uPiksel;
uniform float uSkala;
varying float vNyala;
varying float vKilat;
void main() {
  vec2 p = position.xy;
  float h = texture2D(tRelief, p / uUkuran).r;
  float d = distance(p, uGuncang.xy);
  float kena = step(d, uGuncang.z) * step(d, uGuncang.w) * uGuncangKuat;
  float sejak = uGuncang.z - d;
  vKilat = kena * exp(-max(sejak, 0.0) * 0.045);
  vNyala = kena;
  vec3 dunia = vec3(p.x - uUkuran.x * 0.5, h * uTinggi * uTumbuh + riak(p) + 0.8 + vKilat * 5.0, p.y - uUkuran.y * 0.5);
  gl_Position = projectionMatrix * viewMatrix * vec4(dunia, 1.0);
  float dekat = smoothstep(0.3, 0.1, uSkala);
  float dasar = mix(1.5, 3.4, smoothstep(1.2, 0.2, uSkala));
  gl_PointSize = uPiksel * max(dekat * 3.0, vNyala * dasar * (1.0 + vKilat * 1.5));
  if (vNyala < 0.01 && dekat < 0.02) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

export const titikFrag = /* glsl */ `
precision highp float;
uniform vec3 uWarnaNyala;
uniform vec3 uWarnaDiam;
varying float vNyala;
varying float vKilat;
void main() {
  float r = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.36, r);
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(uWarnaDiam, uWarnaNyala, vNyala), a * mix(0.42, 0.9, vNyala));
}
`;

/** Awan megamendung: gabungan lingkaran, digambar sebagai pita bertingkat dari tepi. */
export const MAKS_BULATAN = 11;

export const awanVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const awanFrag = /* glsl */ `
precision highp float;
#define BULATAN ${MAKS_BULATAN}
uniform vec3 uBulatan[BULATAN];
uniform vec2 uUkuranAwan;
uniform vec3 uPita[6];
uniform float uAda;
uniform float uWaktu;
varying vec2 vUv;
float bentuk(vec2 p) {
  float d = 1e5;
  for (int i = 0; i < BULATAN; i++) {
    vec3 b = uBulatan[i];
    if (b.z <= 0.0) continue;
    float napas = sin(uWaktu * 0.5 + float(i) * 1.7) * 0.03 * b.z;
    d = min(d, length(p - b.xy) - b.z - napas);
  }
  return d;
}
void main() {
  vec2 p = (vUv - 0.5) * uUkuranAwan;
  float d = bentuk(p);
  float aa = fwidth(d);
  float a = smoothstep(aa, -aa, d);
  if (a * uAda < 0.01) discard;
  vec3 c = uPita[0];
  for (int i = 1; i < 6; i++) {
    float t = -float(i) * 3.1;
    c = mix(c, uPita[i], smoothstep(t + aa, t - aa, d));
  }
  gl_FragColor = vec4(c, a * uAda);
}
`;
