import { ConsoleLogger, type ConsoleLoggerOptions, type LogLevel } from "@nestjs/common";
import { context, SeverityNumber, type Logger as OtelLogger } from "@opentelemetry/api";

const SEVERITY: Record<LogLevel, readonly [SeverityNumber, string]> = {
  fatal: [SeverityNumber.FATAL, "FATAL"],
  error: [SeverityNumber.ERROR, "ERROR"],
  warn: [SeverityNumber.WARN, "WARN"],
  log: [SeverityNumber.INFO, "INFO"],
  debug: [SeverityNumber.DEBUG, "DEBUG"],
  verbose: [SeverityNumber.TRACE, "TRACE"],
};

/**
 * Log Nest ke stdout seperti biasa, dan salinannya ke OTLP dengan konteks span
 * yang aktif (log galat bisa dibuka dari trace-nya). severity_text sama dengan
 * slog layanan Go supaya panel "Peringatan dan galat" memuat semuanya.
 */
export class TelemetryLogger extends ConsoleLogger {
  constructor(
    options: ConsoleLoggerOptions,
    private readonly otel: OtelLogger,
  ) {
    super(options);
  }

  override log(message: unknown, ...rest: unknown[]): void {
    super.log(message, ...rest);
    this.emit("log", message, rest);
  }
  override error(message: unknown, ...rest: unknown[]): void {
    super.error(message, ...rest);
    this.emit("error", message, rest);
  }
  override warn(message: unknown, ...rest: unknown[]): void {
    super.warn(message, ...rest);
    this.emit("warn", message, rest);
  }
  override debug(message: unknown, ...rest: unknown[]): void {
    super.debug(message, ...rest);
    this.emit("debug", message, rest);
  }
  override verbose(message: unknown, ...rest: unknown[]): void {
    super.verbose(message, ...rest);
    this.emit("verbose", message, rest);
  }
  override fatal(message: unknown, ...rest: unknown[]): void {
    super.fatal(message, ...rest);
    this.emit("fatal", message, rest);
  }

  private emit(level: LogLevel, message: unknown, rest: unknown[]): void {
    if (!this.isLevelEnabled(level)) return;
    const [severityNumber, severityText] = SEVERITY[level];
    // Konvensi Nest: argumen teks terakhir adalah konteks (nama logger).
    const scope = rest.at(-1);
    this.otel.emit({
      severityNumber,
      severityText,
      body: message instanceof Error ? (message.stack ?? message.message) : toText(message),
      attributes: typeof scope === "string" ? { "log.context": scope } : {},
      context: context.active(),
    });
  }
}

function toText(v: unknown): string {
  if (typeof v === "string") return v;
  try {
    // undefined dan fungsi tidak punya bentuk JSON walau tipenya string.
    const json: unknown = JSON.stringify(v);
    return typeof json === "string" ? json : String(v);
  } catch {
    return String(v);
  }
}
