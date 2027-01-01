// Uji beban realtime-gateway (k6), NFR PRD "5.000 koneksi WebSocket serentak
// tanpa error" (ADR 0038). Dijalankan lewat scripts/realtime-load.sh, yang
// sekaligus menerbitkan kejadian uji ke stream HAZARD cluster lokal.
//
//   make realtime-load                 lewat Traefik di cluster k3d (rt.siaga.localhost)
//   make realtime-load TARGET=lokal    ke `make realtime` di laptop, tanpa kejadian uji
//
// Setiap klien berlangganan seperti peta: kebanyakan beberapa sel H3 di Bandung
// Raya, sebagian seluruh wilayah. Kejadian uji adalah pesan "berakhir" untuk
// kejadian yang tidak dikenal; gateway mengirimnya ke semua klien, jadi setiap
// klien harus menerima semuanya. Di tengah jalan seperlima klien memutus lalu
// menyambung lagi dengan lastEventId, dan tidak boleh kehilangan satu pun.
import { Counter, Rate, Trend } from "k6/metrics";
import { WebSocket } from "k6/websockets";

const URL = __ENV.WS_URL || "ws://127.0.0.1:8085/v1/ws";
const CONNECTIONS = Number(__ENV.CONNECTIONS || 5000);
const VUS = Math.min(100, CONNECTIONS);
const PER_VU = Math.ceil(CONNECTIONS / VUS);
const RAMP = Number(__ENV.RAMP || 20); // detik membuka semua koneksi
const HOLD = Number(__ENV.HOLD || 70); // detik semua koneksi ditahan
const EVENTS = Number(__ENV.EVENTS || 0); // kejadian uji yang akan diterbitkan
const PREFIX = "uji-beban-k6-"; // disusul waktu terbit dalam nanodetik

// 19 sel H3 resolusi 6 (±1.000 km²) di sekitar Bandung Raya, seukuran satu layar peta.
const CELLS = [
  "868c144cfffffff",
  "868c14617ffffff",
  "868c14637ffffff",
  "868c14687ffffff",
  "868c14697ffffff",
  "868c146a7ffffff",
  "868c146afffffff",
  "868c146b7ffffff",
  "868c14787ffffff",
  "868c1478fffffff",
  "868c14797ffffff",
  "868c1479fffffff",
  "868c147a7ffffff",
  "868c147afffffff",
  "868c147b7ffffff",
  "868c16b47ffffff",
  "868c16b4fffffff",
  "868c16b67ffffff",
  "868c16b6fffffff",
];

const ready = new Trend("siaga_siap", true); // mulai menyambung → ready
const latency = new Trend("siaga_siaran", true); // terbit di NATS → diterima klien
const opened = new Counter("siaga_koneksi_siap");
const broken = new Counter("siaga_koneksi_galat"); // galat atau putus tanpa diminta
const resets = new Counter("siaga_reset"); // diminta memuat ulang lewat REST
const complete = new Rate("siaga_kejadian_lengkap"); // klien yang menerima semua kejadian uji

const RECONNECTS = VUS * Math.ceil(PER_VU / 5);

export const options = {
  scenarios: {
    peta: {
      executor: "per-vu-iterations",
      vus: VUS,
      iterations: 1,
      maxDuration: `${RAMP + HOLD + 60}s`,
      gracefulStop: "10s",
    },
  },
  summaryTrendStats: ["avg", "med", "p(95)", "p(99)", "max"],
  thresholds: {
    siaga_koneksi_galat: ["count==0"],
    siaga_reset: ["count==0"],
    siaga_koneksi_siap: [`count==${VUS * PER_VU + RECONNECTS}`],
    siaga_siap: ["p(95)<2000"],
    ...(EVENTS > 0 ? { siaga_kejadian_lengkap: ["rate==1"], siaga_siaran: ["p(95)<1000"] } : {}),
  },
};

// Counter tanpa sampel tidak dievaluasi ambangnya; nol dicatat sejak awal.
function zero() {
  broken.add(0);
  resets.add(0);
}

class MapClient {
  constructor(cells) {
    this.cells = cells;
    this.last = "";
    this.seen = new Set();
  }

  open() {
    const started = Date.now();
    const ws = new WebSocket(URL, null, {
      headers: __ENV.HOST_HEADER ? { Host: __ENV.HOST_HEADER } : {},
    });
    this.ws = ws;
    this.leaving = false;
    let live = false;
    ws.onopen = () =>
      ws.send(JSON.stringify({ subscribe: { cells: this.cells, lastEventId: this.last } }));
    ws.onmessage = (e) => {
      const now = Date.now();
      const m = JSON.parse(e.data);
      this.last = m.eventId;
      if (m.ready) {
        live = true;
        opened.add(1);
        ready.add(now - started);
      } else if (m.reset) {
        resets.add(1);
      } else if (m.error) {
        broken.add(1);
        console.error(`ditolak gateway: ${m.error.message}`);
      } else if (m.hazard && m.hazard.hazardId.startsWith(PREFIX)) {
        this.seen.add(m.hazard.hazardId);
        // Yang dikirim ulang (sebelum ready) bukan ukuran latensi siaran.
        if (live)
          latency.add(Math.max(0, now - Number(m.hazard.hazardId.slice(PREFIX.length)) / 1e6));
      }
    };
    ws.onerror = (e) => {
      if (this.ws !== ws || this.leaving) return;
      broken.add(1);
      console.error(`koneksi galat: ${e.error}`);
    };
    ws.onclose = (e) => {
      if (this.ws !== ws || this.leaving) return;
      broken.add(1);
      console.error(`koneksi ditutup gateway: kode ${e.code}`);
    };
  }

  close() {
    this.leaving = true;
    this.ws.close();
  }
}

export default function () {
  zero();
  const clients = Array.from({ length: PER_VU }, () => {
    const all = Math.random() < 0.3;
    return new MapClient(all ? [] : CELLS);
  });
  // VU mulai bersamaan; geser sedikit supaya koneksi terbuka merata.
  const gap = (RAMP * 1000) / PER_VU;
  const shift = (gap * (__VU - 1)) / VUS;
  clients.forEach((c, i) => setTimeout(() => c.open(), shift + i * gap));

  const middle = (RAMP + HOLD / 3) * 1000;
  clients.forEach((c, i) => {
    if (i % 5 !== 0) return;
    setTimeout(() => c.close(), middle + shift);
    setTimeout(() => c.open(), middle + shift + 3000);
  });
  setTimeout(
    () => {
      for (const c of clients) {
        if (EVENTS > 0) complete.add(c.seen.size === EVENTS);
        c.close();
      }
    },
    (RAMP + HOLD) * 1000,
  );
}
