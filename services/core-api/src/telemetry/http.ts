import { context, SpanKind, SpanStatusCode, trace, type Span } from "@opentelemetry/api";
import type { FastifyInstance, FastifyRequest } from "fastify";

import type { Telemetry } from "./telemetry.js";

// Batas bucket dari konvensi semantik http.server.request.duration, ditambah
// 0,2 dtk: target NFR p95 < 200 ms harus terbaca tanpa interpolasi.
export const HTTP_BUCKETS = [
  0.005, 0.01, 0.025, 0.05, 0.075, 0.1, 0.2, 0.25, 0.5, 0.75, 1, 2.5, 5, 7.5, 10,
];

const PROBES = new Set(["/healthz", "/readyz"]);

/**
 * Span server dan durasi per rute. Dipasang sebelum rute Nest supaya berlaku
 * untuk semuanya. Probe Kubernetes dilewati. traceparent dari luar sengaja
 * diabaikan: API ini publik, dan klien tidak boleh menentukan sampling.
 */
export function instrumentHttp(app: FastifyInstance, tel: Telemetry): void {
  const duration = tel.meter.createHistogram("http.server.request.duration", {
    unit: "s",
    description: "Lama permintaan HTTP sampai respons selesai dikirim",
    advice: { explicitBucketBoundaries: HTTP_BUCKETS },
  });
  const active = new WeakMap<FastifyRequest, { span: Span; start: number }>();

  app.addHook("onRequest", (req, _reply, done) => {
    const path = req.url.split("?", 1)[0] ?? "";
    if (PROBES.has(path)) {
      done();
      return;
    }
    const span = tel.tracer.startSpan(`${req.method} ${routeOf(req) ?? "tidak dikenal"}`, {
      kind: SpanKind.SERVER,
      root: true,
      attributes: {
        "http.request.method": req.method,
        "url.path": path,
        "url.scheme": req.protocol,
      },
    });
    active.set(req, { span, start: performance.now() });
    context.with(trace.setSpan(context.active(), span), done);
  });

  app.addHook("onResponse", (req, reply, done) => {
    const cur = active.get(req);
    if (cur) {
      active.delete(req);
      const route = routeOf(req);
      const attributes = {
        "http.request.method": req.method,
        "http.response.status_code": reply.statusCode,
        ...(route === undefined ? {} : { "http.route": route }),
      };
      cur.span.setAttributes(attributes);
      if (reply.statusCode >= 500) cur.span.setStatus({ code: SpanStatusCode.ERROR });
      // Konteks span ikut supaya contoh (exemplar) bisa dikaitkan.
      duration.record(
        (performance.now() - cur.start) / 1_000,
        attributes,
        trace.setSpan(context.active(), cur.span),
      );
      cur.span.end();
    }
    done();
  });
}

/** Pola rute (/v1/hazards/:id), bukan URL asli, supaya jumlah seri terbatas. */
function routeOf(req: FastifyRequest): string | undefined {
  const url = (req.routeOptions as { url?: string } | undefined)?.url;
  return url === undefined || url.includes("*") ? undefined : url;
}
