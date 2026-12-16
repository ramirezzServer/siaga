import "reflect-metadata";

import { Logger, type LogLevel } from "@nestjs/common";

import { createApp } from "./app.js";
import { loadConfig, type Config } from "./config.js";
import { PgHazardReader } from "./hazards/adapters/pg-hazard-reader.js";
import { PgRegionReader } from "./regions/adapters/pg-region-reader.js";
import { createPool, PgReadinessProbe } from "./shared/adapters/postgres.js";
import { systemClock } from "./shared/domain/clock.js";
import { PgSourceReader } from "./sources/adapters/pg-source-reader.js";
import { instrumentDb } from "./telemetry/db.js";
import { instrumentRuntime } from "./telemetry/runtime.js";
import { setupTelemetry } from "./telemetry/telemetry.js";

// LOG_LEVEL (gaya Go) ke tingkat Nest: info = log.
const NEST_LEVELS: Record<Config["LOG_LEVEL"], LogLevel[]> = {
  error: ["fatal", "error"],
  warn: ["fatal", "error", "warn"],
  info: ["fatal", "error", "warn", "log"],
  debug: ["fatal", "error", "warn", "log", "debug"],
};

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const logger = new Logger("core-api");
  const telemetry = setupTelemetry(process.env, config.SIAGA_VERSION, (message) => {
    logger.warn(message);
  });
  instrumentRuntime(telemetry);
  const pool = createPool({
    url: config.DATABASE_URL,
    max: config.DB_POOL_MAX,
    statementTimeoutMs: config.DB_STATEMENT_TIMEOUT_MS,
  });
  // Koneksi idle yang putus (misal PostgreSQL restart) tidak boleh mematikan proses.
  pool.on("error", (err) => {
    logger.warn(`koneksi pool putus: ${err.message}`);
  });
  const db = instrumentDb(pool, telemetry);
  const app = await createApp({
    hazards: new PgHazardReader(db),
    regions: new PgRegionReader(db),
    sources: new PgSourceReader(db),
    readiness: new PgReadinessProbe(db),
    clock: systemClock,
    version: config.SIAGA_VERSION,
    corsOrigins: config.CORS_ORIGINS,
    logLevels: NEST_LEVELS[config.LOG_LEVEL],
    logJson: config.LOG_FORMAT === "json",
    telemetry,
  });
  app
    .getHttpAdapter()
    .getInstance()
    .addHook("onClose", async () => {
      await pool.end();
      await telemetry.shutdown();
    });
  await app.listen({ port: config.PORT, host: config.HOST });
  const signals = [...telemetry.signals].join(", ") || "mati";
  logger.log(
    `siap di ${config.HOST}:${String(config.PORT)} (versi ${config.SIAGA_VERSION}, telemetri ${signals})`,
  );
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
