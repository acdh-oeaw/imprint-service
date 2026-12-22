import { once } from "node:events";

import { createApp } from "./app";
import { env } from "./env";
import { createLogger } from "./logger";
import { createRedmineClient } from "./redmine";

const app = createApp({
	logger: createLogger(env.LOG_LEVEL),
	redmine: createRedmineClient({
		baseUrl: env.REDMINE_API_BASE_URL,
		user: env.REDMINE_USER,
		password: env.REDMINE_PASSWORD,
	}),
});

const server = Bun.serve({ fetch: app.fetch, port: env.PORT });

/**
 * The service runs as PID 1 in its container, where signals without a handler are ignored. Stops
 * accepting connections, and lets in-flight requests finish before exiting.
 */
async function shutdownOnSignal(): Promise<void> {
	/** `process.on("SIGTERM")` does not type-check, because `@types/bun` hides the signal events. */
	await Promise.race([once(process, "SIGINT"), once(process, "SIGTERM")]);
	await server.stop();
	process.exit(0);
}

void shutdownOnSignal();
