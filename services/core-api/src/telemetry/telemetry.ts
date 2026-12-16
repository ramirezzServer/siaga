import { hostname } from "node:os";

import {
  context,
  createNoopLogger,
  createNoopMeter,
  diag,
  DiagLogLevel,
  trace,
  type Logger as OtelLogger,
  type Meter,
  type Tracer,
} from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-proto";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-proto";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { BatchLogRecordProcessor, LoggerProvider } from "@opentelemetry/sdk-logs";
import { MeterProvider, PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import {
  BatchSpanProcessor,
  ParentBasedSampler,
  TraceIdRatioBasedSampler,
  TracerProvider,
} from "@opentelemetry/sdk-trace";

import { metricInterval, plan, resourceAttributes, sampleRatio, type Signal } from "./plan.js";

/** Alat telemetri yang disuntikkan; versi no-op bila OTLP tidak diisi. */
export interface Telemetry {
  readonly signals: ReadonlySet<Signal>;
  readonly tracer: Tracer;
  readonly meter: Meter;
  readonly logs: OtelLogger;
  /** Mengirim sisa antrean lalu berhenti. Tidak pernah melempar galat. */
  shutdown(): Promise<void>;
}

const SERVICE = "core-api";

/** Telemetri mati: semua panggilan tidak berbuat apa-apa. */
export function noopTelemetry(): Telemetry {
  return {
    signals: new Set(),
    tracer: trace.getTracer(SERVICE),
    meter: createNoopMeter(),
    logs: createNoopLogger(),
    shutdown: () => Promise.resolve(),
  };
}

/** Menyiapkan OTLP/HTTP dari variabel OTEL_* (endpoint dan header dibaca exporter). */
export function setupTelemetry(
  env: Record<string, string | undefined>,
  version: string,
  warn: (message: string) => void,
): Telemetry {
  const signals = plan(env);
  const off = noopTelemetry();
  if (signals.size === 0) return off;

  diag.setLogger(throttled(warn, Date.now, 60_000), { logLevel: DiagLogLevel.ERROR });
  // Konteks span mengikuti rantai async permintaan (handler ke query).
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());

  const resource = resourceFromAttributes(
    resourceAttributes(env, {
      service: SERVICE,
      version,
      host: hostname(),
      pid: process.pid,
    }),
  );
  const stops: (() => Promise<void>)[] = [];
  let { tracer, meter, logs } = off;
  if (signals.has("traces")) {
    const provider = new TracerProvider({
      resource,
      sampler: new ParentBasedSampler({ root: new TraceIdRatioBasedSampler(sampleRatio(env)) }),
      spanProcessors: [new BatchSpanProcessor({ exporter: new OTLPTraceExporter() })],
    });
    tracer = provider.getTracer(SERVICE, version);
    stops.push(() => provider.shutdown());
  }
  if (signals.has("metrics")) {
    const provider = new MeterProvider({
      resource,
      readers: [
        new PeriodicExportingMetricReader({
          exporter: new OTLPMetricExporter(),
          exportIntervalMillis: metricInterval(env),
          exportTimeoutMillis: Math.min(30_000, metricInterval(env)),
        }),
      ],
    });
    meter = provider.getMeter(SERVICE, version);
    stops.push(() => provider.shutdown());
  }
  if (signals.has("logs")) {
    const provider = new LoggerProvider({
      resource,
      processors: [new BatchLogRecordProcessor({ exporter: new OTLPLogExporter() })],
    });
    logs = provider.getLogger(SERVICE, version);
    stops.push(() => provider.shutdown());
  }
  return {
    signals,
    tracer,
    meter,
    logs,
    shutdown: async () => {
      // Tujuan OTLP yang mati tidak boleh menahan proses berhenti.
      let timer: NodeJS.Timeout | undefined;
      const limit = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, 5_000);
      });
      await Promise.race([Promise.allSettled(stops.map((stop) => stop())), limit]);
      clearTimeout(timer);
    },
  };
}

/** Galat SDK jadi peringatan, pesan yang sama paling banyak sekali per selang (sama dengan otelx). */
export function throttled(warn: (message: string) => void, now: () => number, intervalMs: number) {
  const last = new Map<string, number>();
  const report = (message: string, ...args: unknown[]): void => {
    const text = [message, ...args.map((a) => (a instanceof Error ? a.message : String(a)))]
      .join(" ")
      .slice(0, 500);
    const at = last.get(text);
    if (at !== undefined && now() - at < intervalMs) return;
    if (last.size > 256) last.clear();
    last.set(text, now());
    warn(`galat OpenTelemetry; telemetri mungkin tidak terkirim: ${text}`);
  };
  const quiet = (): void => undefined;
  return { error: report, warn: quiet, info: quiet, debug: quiet, verbose: quiet };
}
