import { monitorEventLoopDelay } from "node:perf_hooks";

import type { Telemetry } from "./telemetry.js";

/**
 * Metrik proses Node: RSS (dibandingkan dengan batas memori container), heap
 * V8, dan p99 keterlambatan event loop sejak pengambilan sebelumnya.
 */
export function instrumentRuntime(tel: Telemetry): void {
  if (!tel.signals.has("metrics")) return;
  tel.meter
    .createObservableUpDownCounter("process.memory.usage", {
      unit: "By",
      description: "RSS proses",
    })
    .addCallback((r) => {
      r.observe(process.memoryUsage.rss());
    });
  tel.meter
    .createObservableUpDownCounter("v8js.memory.heap.used", {
      unit: "By",
      description: "Heap V8 terpakai",
    })
    .addCallback((r) => {
      r.observe(process.memoryUsage().heapUsed);
    });
  // Nilai mentahnya memuat selang pengambilan sampel itu sendiri (10 ms).
  const resolution = 10;
  const delay = monitorEventLoopDelay({ resolution });
  delay.enable();
  tel.meter
    .createObservableGauge("nodejs.eventloop.delay.p99", {
      unit: "s",
      description: "p99 keterlambatan event loop",
    })
    .addCallback((r) => {
      r.observe(Math.max(0, delay.percentile(99) / 1e9 - resolution / 1_000));
      delay.reset();
    });
}
