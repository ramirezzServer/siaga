/** Sinyal OTLP yang bisa dinyalakan sendiri-sendiri. */
export type Signal = "traces" | "metrics" | "logs";

type Env = Record<string, string | undefined>;

const SIGNALS: readonly Signal[] = ["traces", "metrics", "logs"];

/**
 * Sinyal yang aktif menurut variabel OTEL_*, dengan aturan yang sama dengan
 * layanan Go (libs/go/platform/otelx): mati sampai endpoint OTLP diisi, bisa
 * dimatikan per sinyal dengan OTEL_<SINYAL>_EXPORTER=none, dan hanya
 * http/protobuf. Salah isi menghentikan start, bukan diam-diam tanpa telemetri.
 */
export function plan(env: Env): ReadonlySet<Signal> {
  const get = (key: string): string => (env[key] ?? "").trim();
  const out = new Set<Signal>();
  if (get("OTEL_SDK_DISABLED").toLowerCase() === "true") return out;
  for (const s of SIGNALS) {
    const up = s.toUpperCase();
    const endpoint = get("OTEL_EXPORTER_OTLP_ENDPOINT") || get(`OTEL_EXPORTER_OTLP_${up}_ENDPOINT`);
    const exporter = get(`OTEL_${up}_EXPORTER`).toLowerCase();
    if (!endpoint || exporter === "none") continue;
    if (exporter !== "" && exporter !== "otlp") {
      throw new Error(`OTEL_${up}_EXPORTER=${exporter} tidak didukung (otlp atau none)`);
    }
    const protocol = get(`OTEL_EXPORTER_OTLP_${up}_PROTOCOL`) || get("OTEL_EXPORTER_OTLP_PROTOCOL");
    if (protocol !== "" && protocol !== "http/protobuf") {
      throw new Error(`protokol OTLP ${s} ${protocol} tidak didukung, hanya http/protobuf`);
    }
    out.add(s);
  }
  return out;
}

/**
 * Bagian trace yang direkam: 1 (semua) kecuali OTEL_TRACES_SAMPLER memilih
 * rasio. Nama sampler lain ditolak supaya tidak salah kira.
 */
export function sampleRatio(env: Env): number {
  const sampler = (env["OTEL_TRACES_SAMPLER"] ?? "").trim();
  switch (sampler) {
    case "":
    case "always_on":
    case "parentbased_always_on":
      return 1;
    case "always_off":
    case "parentbased_always_off":
      return 0;
    case "traceidratio":
    case "parentbased_traceidratio": {
      const raw = (env["OTEL_TRACES_SAMPLER_ARG"] ?? "").trim();
      const ratio = raw === "" ? 1 : Number(raw);
      if (!(ratio >= 0 && ratio <= 1)) {
        throw new Error(`OTEL_TRACES_SAMPLER_ARG=${raw} harus 0..1`);
      }
      return ratio;
    }
    default:
      throw new Error(`OTEL_TRACES_SAMPLER=${sampler} tidak didukung`);
  }
}

/** Jeda ekspor metrik (ms), bawaan SDK 60 detik; sama dengan layanan Go dan scrape Collector. */
export function metricInterval(env: Env): number {
  const raw = (env["OTEL_METRIC_EXPORT_INTERVAL"] ?? "").trim();
  const ms = raw === "" ? 60_000 : Number(raw);
  if (!Number.isInteger(ms) || ms < 1_000) {
    throw new Error(`OTEL_METRIC_EXPORT_INTERVAL=${raw} harus bilangan bulat >= 1000 (ms)`);
  }
  return ms;
}

/**
 * Atribut resource, sama dengan layanan Go: service.namespace siaga, instance
 * unik per proses, deployment.environment.name dari SIAGA_ENV.
 */
export function resourceAttributes(
  env: Env,
  o: { service: string; version: string; host: string; pid: number },
): Record<string, string> {
  const own = {
    "service.name": o.service,
    "service.namespace": "siaga",
    "service.version": o.version,
    "service.instance.id": `${o.host || o.service}-${String(o.pid)}`,
    "deployment.environment.name": (env["SIAGA_ENV"] ?? "").trim() || "lokal",
  };
  // OTEL_RESOURCE_ATTRIBUTES (nama pod, node) menimpa, sesuai spesifikasi.
  const extra: Record<string, string> = {};
  for (const pair of (env["OTEL_RESOURCE_ATTRIBUTES"] ?? "").split(",")) {
    const at = pair.indexOf("=");
    if (at <= 0) continue;
    extra[pair.slice(0, at).trim()] = decode(pair.slice(at + 1).trim());
  }
  return { ...own, ...extra };
}

function decode(v: string): string {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}
