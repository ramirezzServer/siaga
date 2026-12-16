import { context, SpanKind, SpanStatusCode, trace } from "@opentelemetry/api";
import type pg from "pg";

import type { Db, Queryable } from "../shared/adapters/postgres.js";
import type { Telemetry } from "./telemetry.js";

const DB_BUCKETS = [0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.2, 0.5, 1, 5, 10];

/**
 * Membungkus pool dengan span dan durasi per query, plus isi pool. Nama span
 * hanya ringkasan ("SELECT hazard.event"), tidak pernah nilai parameter.
 * Lama query lewat pool termasuk menunggu koneksi bebas.
 */
export function instrumentDb(pool: pg.Pool, tel: Telemetry): Db {
  const duration = tel.meter.createHistogram("db.client.operation.duration", {
    unit: "s",
    description: "Lama query PostgreSQL",
    advice: { explicitBucketBoundaries: DB_BUCKETS },
  });
  tel.meter
    .createObservableUpDownCounter("db.client.connection.count", {
      unit: "{connection}",
      description: "Koneksi pool menurut keadaan",
    })
    .addCallback((r) => {
      r.observe(pool.idleCount, { "db.client.connection.state": "idle" });
      r.observe(pool.totalCount - pool.idleCount, { "db.client.connection.state": "used" });
    });
  tel.meter
    .createObservableUpDownCounter("db.client.connection.pending_requests", {
      unit: "{request}",
      description: "Permintaan yang menunggu koneksi bebas",
    })
    .addCallback((r) => {
      r.observe(pool.waitingCount);
    });

  const traced = (q: Queryable): Queryable["query"] =>
    (async (text: string, values?: unknown[]) => {
      const summary = summarize(text);
      const attributes = { "db.system.name": "postgresql", "db.query.summary": summary };
      // Tanpa permintaan (probe kesiapan) tidak ada span yatim, hanya metrik.
      const parent = trace.getSpan(context.active());
      const span = parent
        ? tel.tracer.startSpan(summary, { kind: SpanKind.CLIENT, attributes })
        : undefined;
      const start = performance.now();
      let error: string | undefined;
      try {
        return await q.query(text, values);
      } catch (err) {
        error = errorType(err);
        span?.setStatus({ code: SpanStatusCode.ERROR });
        span?.setAttribute("error.type", error);
        throw err;
      } finally {
        duration.record((performance.now() - start) / 1_000, {
          ...attributes,
          ...(error === undefined ? {} : { "error.type": error }),
        });
        span?.end();
      }
    }) as Queryable["query"];

  return {
    query: traced(pool),
    connect: async () => {
      const client = await pool.connect();
      return {
        query: traced(client),
        release: () => {
          client.release();
        },
      };
    },
  };
}

const summaries = new Map<string, string>();

/** Ringkasan SQL: operasi dan tabel pertama. Teks query core-api semuanya konstan. */
export function summarize(sql: string): string {
  const known = summaries.get(sql);
  if (known !== undefined) return known;
  const op = /^\s*([a-z]+)/i.exec(sql)?.[1]?.toUpperCase() ?? "QUERY";
  const table = (firstTable(topLevel(sql)) ?? firstTable(sql))?.toLowerCase();
  const summary = table === undefined ? op : `${op} ${table}`;
  if (summaries.size < 200) summaries.set(sql, summary);
  return summary;
}

function firstTable(sql: string): string | undefined {
  return /\bFROM\s+([a-z_]+\.[a-z_]+)/i.exec(sql)?.[1];
}

/** SQL tanpa isi tanda kurung, supaya tabel subquery tidak dikira tabel utama. */
function topLevel(sql: string): string {
  let depth = 0;
  let out = "";
  for (const ch of sql) {
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (depth === 0) out += ch;
  }
  return out;
}

/** SQLSTATE atau kode galat Node bila ada, selain itu nama kelas galat. */
function errorType(err: unknown): string {
  const code = (err as { code?: unknown } | null)?.code;
  if (typeof code === "string") return code;
  return err instanceof Error ? err.name : "unknown";
}
