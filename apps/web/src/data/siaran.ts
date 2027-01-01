/**
 * Sambungan ke realtime-gateway (ADR 0037): WebSocket, atau SSE bila WebSocket diblokir
 * jaringan. Pesannya JSON Protobuf `siaga.realtime.v1`; hanya kolom yang dipakai yang ditulis
 * di sini supaya runtime Protobuf tidak ikut ke peramban.
 */
export interface PesanServer {
  readonly eventId?: string;
  readonly ready?: { readonly replayed?: number };
  readonly hazard?: {
    readonly change?: "CHANGE_CREATED" | "CHANGE_UPDATED" | "CHANGE_EXPIRED";
    readonly hazardId?: string;
    readonly revision?: number;
  };
  readonly heartbeat?: object;
  readonly reset?: object;
  readonly error?: { readonly message?: string };
}

export type KeadaanSiaran = "menyambung" | "tersambung" | "terputus";

export interface PendengarSiaran {
  keadaan: (k: KeadaanSiaran) => void;
  /** Langganan aktif; `ulang` benar bila keadaan harus diambil lagi lewat REST. */
  siap: (ulang: boolean) => void;
  kejadian: (p: NonNullable<PesanServer["hazard"]>) => void;
}

/** Tanda hidup datang tiap ±25 detik; lebih lama dari ini sambungannya dianggap mati. */
const SUNYI = 70_000;
const GAGAL_MAKS = 2;

/** Jeda sebelum mencoba lagi: 1, 2, 4, ... paling lama 60 detik, diacak supaya tidak serentak. */
export function jedaUlang(ke: number, acak = Math.random()): number {
  return Math.min(60_000, 1000 * 2 ** ke) * (0.6 + 0.4 * acak);
}

export class Siaran {
  private ws: WebSocket | undefined;
  private es: EventSource | undefined;
  private terakhir = "";
  private gagal = 0;
  private pernahSiap = false;
  private perluUlang = true;
  private tutup = false;
  private jam: ReturnType<typeof setTimeout> | undefined;
  private anjing: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly alamat: string,
    private readonly dengar: PendengarSiaran,
  ) {
    this.sambung();
  }

  private sambung(): void {
    if (this.tutup) return;
    this.dengar.keadaan("menyambung");
    // WebSocket yang tidak pernah berhasil biasanya dicegat proxy; SSE lewat HTTP biasa.
    if (this.gagal >= GAGAL_MAKS && !this.pernahSiap && this.gagal % 2 === 0) this.lewatSse();
    else this.lewatWs();
    this.jagai();
  }

  private lewatWs(): void {
    const ws = new WebSocket(`${this.alamat.replace(/^http/, "ws")}/v1/ws`);
    this.ws = ws;
    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          subscribe: this.terakhir === "" ? {} : { lastEventId: this.terakhir },
        }),
      );
    };
    ws.onmessage = (e) => {
      this.terima(String(e.data));
    };
    ws.onclose = () => {
      if (this.ws === ws) this.putus();
    };
  }

  private lewatSse(): void {
    const q = this.terakhir === "" ? "" : `?last_event_id=${encodeURIComponent(this.terakhir)}`;
    const es = new EventSource(`${this.alamat}/v1/events${q}`);
    this.es = es;
    es.onmessage = (e) => {
      this.terima(String(e.data));
    };
    es.onerror = () => {
      if (this.es === es) this.putus();
    };
  }

  private terima(teks: string): void {
    let p: PesanServer;
    try {
      p = JSON.parse(teks) as PesanServer;
    } catch {
      return;
    }
    this.jagai();
    if (p.eventId) this.terakhir = p.eventId;
    if (p.reset) this.perluUlang = true;
    if (p.ready) {
      this.gagal = 0;
      this.pernahSiap = true;
      this.dengar.keadaan("tersambung");
      this.dengar.siap(this.perluUlang);
      this.perluUlang = false;
    }
    if (p.hazard) this.dengar.kejadian(p.hazard);
  }

  private jagai(): void {
    clearTimeout(this.anjing);
    this.anjing = setTimeout(() => {
      this.putus();
    }, SUNYI);
  }

  private putus(): void {
    this.lepas();
    if (this.tutup) return;
    this.dengar.keadaan("terputus");
    this.jam = setTimeout(() => {
      this.sambung();
    }, jedaUlang(this.gagal++));
  }

  private lepas(): void {
    clearTimeout(this.jam);
    clearTimeout(this.anjing);
    const { ws, es } = this;
    this.ws = undefined;
    this.es = undefined;
    ws?.close();
    es?.close();
  }

  hancur(): void {
    this.tutup = true;
    this.lepas();
  }
}
