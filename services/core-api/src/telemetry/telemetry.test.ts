import "reflect-metadata";

import { context, SeverityNumber, SpanKind, SpanStatusCode, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import {
  InMemoryLogRecordExporter,
  LoggerProvider,
  SimpleLogRecordProcessor,
} from "@opentelemetry/sdk-logs";
import {
  AggregationTemporality,
  InMemoryMetricExporter,
  MeterProvider,
  PeriodicExportingMetricReader,
} from "@opentelemetry/sdk-metrics";
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from "@opentelemetry/sdk-trace";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { FakeHazardReader, FakeRegionReader, FakeSourceReader } from "../../test/support/fakes.js";
import { region } from "../../test/support/records.js";
import { createApp } from "../app.js";
import { LIST_SQL } from "../hazards/adapters/pg-hazard-reader.js";
import { withSnapshot } from "../shared/adapters/postgres.js";
import { systemClock } from "../shared/domain/clock.js";
import { instrumentDb, summarize } from "./db.js";
import { metricInterval, plan, resourceAttributes, sampleRatio } from "./plan.js";
import { noopTelemetry, setupTelemetry, throttled, type Telemetry } from "./telemetry.js";

describe("plan", () => {
  const url = "http://otel-collector:4318";

  it("mati tanpa endpoint atau dengan OTEL_SDK_DISABLED", () => {
    expect(plan({}).size).toBe(0);
    expect(plan({ OTEL_EXPORTER_OTLP_ENDPOINT: " " }).size).toBe(0);
    expect(plan({ OTEL_EXPORTER_OTLP_ENDPOINT: url, OTEL_SDK_DISABLED: "TRUE" }).size).toBe(0);
  });

  it("menyalakan sinyal per endpoint dan exporter", () => {
    expect([...plan({ OTEL_EXPORTER_OTLP_ENDPOINT: url })]).toEqual(["traces", "metrics", "logs"]);
    expect([...plan({ OTEL_EXPORTER_OTLP_ENDPOINT: url, OTEL_LOGS_EXPORTER: "none" })]).toEqual([
      "traces",
      "metrics",
    ]);
    expect([...plan({ OTEL_EXPORTER_OTLP_METRICS_ENDPOINT: url })]).toEqual(["metrics"]);
  });

  it("menolak exporter dan protokol lain", () => {
    expect(() =>
      plan({ OTEL_EXPORTER_OTLP_ENDPOINT: url, OTEL_TRACES_EXPORTER: "zipkin" }),
    ).toThrow(/zipkin/);
    expect(() =>
      plan({ OTEL_EXPORTER_OTLP_ENDPOINT: url, OTEL_EXPORTER_OTLP_PROTOCOL: "grpc" }),
    ).toThrow(/http\/protobuf/);
  });

  it("membaca sampler dan jeda metrik", () => {
    expect(sampleRatio({})).toBe(1);
    expect(sampleRatio({ OTEL_TRACES_SAMPLER: "always_off" })).toBe(0);
    expect(
      sampleRatio({
        OTEL_TRACES_SAMPLER: "parentbased_traceidratio",
        OTEL_TRACES_SAMPLER_ARG: "0.2",
      }),
    ).toBe(0.2);
    expect(() =>
      sampleRatio({ OTEL_TRACES_SAMPLER: "traceidratio", OTEL_TRACES_SAMPLER_ARG: "20" }),
    ).toThrow(/0\.\.1/);
    expect(() => sampleRatio({ OTEL_TRACES_SAMPLER: "jaeger_remote" })).toThrow(/tidak didukung/);
    expect(metricInterval({})).toBe(60_000);
    expect(metricInterval({ OTEL_METRIC_EXPORT_INTERVAL: "15000" })).toBe(15_000);
    expect(() => metricInterval({ OTEL_METRIC_EXPORT_INTERVAL: "1s" })).toThrow();
  });

  it("menyusun resource sama dengan layanan Go", () => {
    const o = { service: "core-api", version: "abc", host: "pod-1", pid: 7 };
    expect(resourceAttributes({}, o)).toEqual({
      "service.name": "core-api",
      "service.namespace": "siaga",
      "service.version": "abc",
      "service.instance.id": "pod-1-7",
      "deployment.environment.name": "lokal",
    });
    const env = {
      SIAGA_ENV: "produksi",
      OTEL_RESOURCE_ATTRIBUTES: "k8s.pod.name=core%2D1,rusak,k8s.node.name=%zz",
    };
    expect(resourceAttributes(env, { ...o, host: "" })).toMatchObject({
      "service.instance.id": "core-api-7",
      "deployment.environment.name": "produksi",
      "k8s.pod.name": "core-1",
      "k8s.node.name": "%zz",
    });
  });
});

describe("setup", () => {
  it("tanpa endpoint tidak menyalakan apa pun", async () => {
    const t = setupTelemetry({}, "uji", () => undefined);
    expect(t.signals.size).toBe(0);
    t.tracer.startSpan("x").end();
    await t.shutdown();
  });

  it("menahan galat yang sama dan meneruskan yang berbeda", () => {
    const seen: string[] = [];
    let now = 0;
    const l = throttled(
      (m) => seen.push(m),
      () => now,
      60_000,
    );
    l.error("gagal", new Error("ECONNREFUSED"));
    l.error("gagal", new Error("ECONNREFUSED"));
    l.error("gagal", new Error("401"));
    now = 60_000;
    l.error("gagal", new Error("ECONNREFUSED"));
    expect(seen).toHaveLength(3);
    expect(seen[0]).toContain("gagal ECONNREFUSED");
  });
});

describe("instrumentasi", () => {
  const spans = new InMemorySpanExporter();
  const records = new InMemoryLogRecordExporter();
  const points = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
  const reader = new PeriodicExportingMetricReader({
    exporter: points,
    exportIntervalMillis: 3_600_000,
  });
  const meters = new MeterProvider({ readers: [reader] });
  const tel: Telemetry = {
    signals: new Set(["traces", "metrics", "logs"]),
    tracer: new TracerProvider({
      spanProcessors: [new SimpleSpanProcessor({ exporter: spans })],
    }).getTracer("uji"),
    meter: meters.getMeter("uji"),
    logs: new LoggerProvider({
      processors: [new SimpleLogRecordProcessor({ exporter: records })],
    }).getLogger("uji"),
    shutdown: () => Promise.resolve(),
  };

  beforeAll(() => {
    context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  });
  afterAll(async () => {
    context.disable();
    await meters.shutdown();
  });
  beforeEach(() => {
    spans.reset();
    records.reset();
    points.reset();
  });

  /** Titik data satu metrik setelah ekspor paksa. */
  async function metric(name: string) {
    await reader.forceFlush();
    return points
      .getMetrics()
      .flatMap((rm) => rm.scopeMetrics)
      .flatMap((sm) => sm.metrics)
      .filter((m) => m.descriptor.name === name)
      .at(-1)?.dataPoints;
  }

  /** Pool palsu: baris tetap, atau galat untuk teks yang memuat "rusak". */
  function fakePool(): pg.Pool {
    const query = (text: string) =>
      text.includes("rusak")
        ? Promise.reject(Object.assign(new Error("batal"), { code: "57014" }))
        : Promise.resolve({ rows: [] });
    return {
      query,
      connect: () => Promise.resolve({ query, release: () => undefined }),
      idleCount: 1,
      totalCount: 3,
      waitingCount: 0,
    } as unknown as pg.Pool;
  }

  it("meringkas SQL tanpa parameter", () => {
    expect(summarize(LIST_SQL)).toBe("SELECT hazard.event");
    expect(summarize("SELECT 1")).toBe("SELECT");
    expect(summarize("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY")).toBe("BEGIN");
  });

  it("span server per rute dengan query sebagai anaknya", async () => {
    const db = instrumentDb(fakePool(), tel);
    const regions = new FakeRegionReader();
    regions.rows = [region()];
    const list = regions.list.bind(regions);
    regions.list = async (f) => {
      await db.query("SELECT 1 FROM ref.region");
      await withSnapshot(db, (q) => q.query("SELECT 1 FROM ref.region"));
      return list(f);
    };
    const hazards = new FakeHazardReader();
    hazards.failWith = new Error("bug");
    const app = await createApp({
      hazards,
      regions,
      sources: new FakeSourceReader(),
      readiness: { check: () => Promise.resolve() },
      clock: systemClock,
      version: "uji",
      corsOrigins: [],
      logLevels: ["error"],
      logJson: true,
      telemetry: tel,
    });
    const remote = "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01";
    const ok = await app.inject({
      url: "/v1/regions?q=coblong",
      headers: { traceparent: remote },
    });
    expect(ok.statusCode).toBe(200);
    await app.inject({ url: "/v1/hazards" });
    await app.inject({ url: "/tidak/ada" });
    await app.inject({ url: "/healthz" });
    await app.close();

    const servers = spans.getFinishedSpans().filter((s) => s.kind === SpanKind.SERVER);
    expect(servers.map((s) => s.name)).toEqual([
      "GET /v1/regions",
      "GET /v1/hazards",
      "GET tidak dikenal",
    ]);
    const [list200, fail500] = servers;
    expect(list200?.attributes).toMatchObject({
      "http.route": "/v1/regions",
      "http.response.status_code": 200,
      "url.path": "/v1/regions",
    });
    // traceparent klien publik tidak dipakai.
    expect(list200?.spanContext().traceId).not.toBe("0af7651916cd43dd8448eb211c80319c");
    expect(fail500?.status.code).toBe(SpanStatusCode.ERROR);

    const queries = spans.getFinishedSpans().filter((s) => s.kind === SpanKind.CLIENT);
    expect(queries.map((s) => s.name)).toEqual([
      "SELECT ref.region",
      "BEGIN",
      "SELECT ref.region",
      "COMMIT",
    ]);
    for (const q of queries) {
      expect(q.spanContext().traceId).toBe(list200?.spanContext().traceId);
      expect(q.parentSpanContext?.spanId).toBe(list200?.spanContext().spanId);
    }

    const durations = await metric("http.server.request.duration");
    expect(durations?.map((p) => p.attributes["http.route"]).sort()).toEqual([
      "/v1/hazards",
      "/v1/regions",
      undefined,
    ]);

    // Galat 500 ikut ke OTLP dengan trace permintaannya.
    const log = records.getFinishedLogRecords().at(0);
    expect(log?.severityNumber).toBe(SeverityNumber.ERROR);
    expect(log?.body).toContain("GET /v1/hazards -> 500");
    expect(log?.spanContext?.traceId).toBe(fail500?.spanContext().traceId);
  });

  it("query gagal: galat diteruskan, tercatat, tanpa span yatim", async () => {
    const db = instrumentDb(fakePool(), tel);
    await expect(db.query("SELECT rusak FROM ts.source_status")).rejects.toThrow("batal");
    expect(spans.getFinishedSpans()).toHaveLength(0);

    const root = tel.tracer.startSpan("uji");
    await context.with(trace.setSpan(context.active(), root), async () => {
      await expect(db.query("SELECT rusak FROM ts.source_status")).rejects.toThrow("batal");
    });
    expect(spans.getFinishedSpans()[0]?.attributes["error.type"]).toBe("57014");

    const points = await metric("db.client.operation.duration");
    expect(points?.some((p) => p.attributes["error.type"] === "57014")).toBe(true);
    const pool = await metric("db.client.connection.count");
    expect(pool?.map((p) => [p.attributes["db.client.connection.state"], p.value])).toEqual([
      ["idle", 1],
      ["used", 2],
    ]);
  });

  it("telemetri mati tidak mengubah hasil query", async () => {
    const db = instrumentDb(fakePool(), noopTelemetry());
    await expect(db.query("SELECT 1")).resolves.toEqual({ rows: [] });
  });
});
