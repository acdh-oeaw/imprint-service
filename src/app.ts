import { type Context, type Handler, Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { requestId } from "hono/request-id";
import * as v from "valibot";

import { deprecated } from "./deprecated";
import { getApiErrorResponse, methodNotAllowedError, notFoundError } from "./errors";
import type { ImprintConfig } from "./imprint-config";
import { locales } from "./locales";
import { type Logger, type LoggerEnv, requestLogger } from "./logger";
import type { RedmineClient } from "./redmine";
import { defaultImprintConfig, formats, renderImprint, type RenderedImprint } from "./render";
import { createServiceImprintConfigs } from "./service-config";
import { validator } from "./validator";

/** Routes only support GET (and HEAD, which hono handles like GET). */
const methodNotAllowed: Handler<LoggerEnv> = (c) => {
	return c.json(methodNotAllowedError, 405, { Allow: "GET,HEAD" });
};

interface HealthResponse {
	status: "ok" | "error";
	checks?: Record<string, "ok" | "unavailable">;
}

/** Health responses must never be cached by proxies. */
const healthHeaders = { "Cache-Control": "no-store" };

const pathParamsSchema = v.object({
	id: v.pipe(v.string(), v.toNumber(), v.integer(), v.minValue(1)),
});

const searchParamsSchema = v.object({
	format: v.optional(v.picklist(formats), "html"),
	locale: v.optional(
		v.pipe(
			v.string(),
			/** `Intl.Locale` throws on malformed language tags, e.g. "de_AT". */
			v.rawTransform(({ dataset, addIssue, NEVER }) => {
				try {
					return new Intl.Locale(dataset.value).language;
				} catch {
					addIssue({ message: "Invalid language tag" });
					return NEVER;
				}
			}),
			v.picklist(locales),
		),
		"en",
	),
});

function sendImprint(c: Context, { body, contentType }: RenderedImprint): Response {
	return c.text(body, 200, { "Content-Type": contentType });
}

const legacySearchParamsSchema = v.object({
	...searchParamsSchema.entries,
	redmine: v.optional(v.picklist(["disabled", "enabled"]), "enabled"),
});

/** Successor of the legacy imprint route, keeping all search params except `redmine`. */
function getLegacyImprintSuccessor(c: Context): string {
	const url = new URL(c.req.url);
	const redmine = url.searchParams.get("redmine");
	url.searchParams.delete("redmine");
	const pathname =
		redmine === "disabled"
			? "/imprint"
			: `/services/${encodeURIComponent(c.req.param("id") ?? "")}/imprint`;

	return pathname + url.search;
}

export interface AppOptions {
	logger: Logger;
	redmine: RedmineClient;
}

export function createApp({ logger, redmine }: AppOptions): Hono<LoggerEnv> {
	const app = new Hono<LoggerEnv>({ strict: false });
	const serviceImprintConfigs = createServiceImprintConfigs({ logger, redmine });

	app.use(cors(), requestId(), requestLogger(logger));

	/**
	 * Liveness and readiness probe, used by cluster. Does not check dependencies, so the pod is
	 * neither restarted nor taken out of service when redmine is down.
	 */
	app
		.get("/health/live", (c) => {
			return c.json({ status: "ok" } satisfies HealthResponse, 200, healthHeaders);
		})
		.all(methodNotAllowed);

	/** Checks that the redmine api is reachable. For monitoring, not for cluster probes. */
	app
		.get("/health/dependencies", async (c) => {
			try {
				await redmine.ping();
			} catch (error) {
				/** Thrown rather than returned, so the logger middleware logs the cause. */
				throw new HTTPException(503, {
					cause: error,
					message: "Redmine api unavailable",
					res: c.json(
						{ status: "error", checks: { redmine: "unavailable" } } satisfies HealthResponse,
						503,
						healthHeaders,
					),
				});
			}

			return c.json(
				{ status: "ok", checks: { redmine: "ok" } } satisfies HealthResponse,
				200,
				healthHeaders,
			);
		})
		.all(methodNotAllowed);

	/**
	 * Legacy healthcheck, kept for existing callers until they have moved to `/health/dependencies`.
	 *
	 * @deprecated Use `/health/live` or `/health/dependencies` instead.
	 */
	app
		.get(
			"/",
			deprecated(() => "/health/dependencies"),
			async (c) => {
				/** Failures respond with the common error format, e.g. `upstream_unavailable`. */
				await redmine.ping();

				return c.text("OK");
			},
		)
		.all(methodNotAllowed);

	/** Falls back to the last known config when redmine fails. */
	async function getServiceImprintConfig(
		c: Context<LoggerEnv>,
		id: number,
	): Promise<ImprintConfig> {
		const { value, refreshError } = await serviceImprintConfigs.get(id);

		if (refreshError != null) {
			c.var.logger.warn({ id, err: refreshError }, "Using outdated imprint config");
		}

		return value;
	}

	/** Default imprint text, without redmine lookup. */
	app
		.get("/imprint", validator("query", searchParamsSchema), (c) => {
			return sendImprint(c, renderImprint(defaultImprintConfig, c.req.valid("query")));
		})
		.all(methodNotAllowed);

	/** Imprint text for a redmine service, with custom text from the service's "ImprintParams". */
	app
		.get(
			"/services/:id/imprint",
			validator("param", pathParamsSchema),
			validator("query", searchParamsSchema),
			async (c) => {
				const config = await getServiceImprintConfig(c, c.req.valid("param").id);

				return sendImprint(c, renderImprint(config, c.req.valid("query")));
			},
		)
		.all(methodNotAllowed);

	/**
	 * Legacy imprint route, kept for existing callers.
	 *
	 * @deprecated Use `/services/:id/imprint`, or `/imprint` instead of `?redmine=disabled`.
	 */
	app
		.get(
			"/:id",
			deprecated(getLegacyImprintSuccessor),
			validator("param", pathParamsSchema),
			validator("query", legacySearchParamsSchema),
			async (c) => {
				const { redmine: lookup, ...params } = c.req.valid("query");

				const config =
					lookup !== "disabled"
						? await getServiceImprintConfig(c, c.req.valid("param").id)
						: defaultImprintConfig;

				return sendImprint(c, renderImprint(config, params));
			},
		)
		.all(methodNotAllowed);

	app.notFound((c) => {
		return c.json(notFoundError, 404);
	});

	/** Errors are logged by the logger middleware. */
	app.onError((error, c) => {
		const { status, body } = getApiErrorResponse(error);

		/**
		 * Handlers can attach a custom response to an `HTTPException`, e.g. the dependencies
		 * healthcheck.
		 */
		if (error instanceof HTTPException && error.res != null) {
			return error.getResponse();
		}

		return c.json(body, status);
	});

	return app;
}
