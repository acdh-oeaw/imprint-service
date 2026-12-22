import { structuredLogger, type StructuredLoggerEnv } from "@hono/structured-logger";
import type { Context } from "hono";
import type { RequestIdVariables } from "hono/request-id";
import pino, { type LevelWithSilent, type Logger } from "pino";

export type { Logger };

export type LoggerEnv = StructuredLoggerEnv<Logger>;

export function createLogger(level: LevelWithSilent): Logger {
	return pino({ level, serializers: { err: pino.stdSerializers.errWithCause } });
}

function logResponse(logger: Logger, c: Context, elapsedMs: number, error?: Error): void {
	const { status } = c.res;
	/** Client errors are expected, only log server errors at error level. */
	const level = status >= 500 ? "error" : status >= 400 ? "warn" : "info";

	logger[level](
		{
			req: { method: c.req.method, url: c.req.url },
			res: { status },
			responseTime: Math.round(elapsedMs),
			err: error,
		},
		"Request completed",
	);
}

/** Logs every request, and provides a request-specific child logger as `c.var.logger`. */
export function requestLogger(rootLogger: Logger) {
	return structuredLogger<{ Variables: RequestIdVariables }, Logger>({
		createLogger(c) {
			return rootLogger.child({ reqId: c.get("requestId") });
		},
		onResponse(logger, c, elapsedMs) {
			logResponse(logger, c, elapsedMs);
		},
		onError(logger, error, c, elapsedMs) {
			logResponse(logger, c, elapsedMs, error);
		},
	});
}
