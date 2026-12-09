import { type Context, type Handler, Hono } from "hono";
import { cors } from "hono/cors";
import { defineHandler } from "hono/handler";
import { HTTPException } from "hono/http-exception";
import { requestId } from "hono/request-id";
import * as v from "valibot";

import { deprecated } from "./deprecated";
import { getApiErrorResponse, methodNotAllowedError, notFoundError } from "./errors";
import { type ImprintConfig, ImprintConfigParseError, parseImprintConfig } from "./imprint-config";
import { locales } from "./locales";
import { logger, type LoggerEnv } from "./logger";
import { getCustomFieldValue, getRedmineIssueById, pingRedmine } from "./redmine";
import { defaultImprintConfig, formats, renderImprint, type RenderedImprint } from "./render";

const app = new Hono<LoggerEnv>({ strict: false });

app.use(cors(), requestId(), logger());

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

/**
 * Liveness probe, used by cluster. Does not check dependencies, so the pod is not restarted when
 * redmine is down.
 */
app
	.get("/health/live", (c) => {
		return c.json({ status: "ok" } satisfies HealthResponse, 200, healthHeaders);
	})
	.all(methodNotAllowed);

/** Readiness probe, used by cluster. Checks that the redmine api is reachable. */
app
	.get("/health/ready", async (c) => {
		try {
			await pingRedmine();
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
 * Legacy healthcheck, kept for existing callers until they have moved to `/health/ready`.
 *
 * @deprecated Use `/health/live` or `/health/ready` instead.
 */
app
	.get(
		"/",
		deprecated(() => "/health/ready"),
		async (c) => {
			/** Failures respond with the common error format, e.g. `upstream_unavailable`. */
			await pingRedmine();

			return c.text("OK");
		},
	)
	.all(methodNotAllowed);

const pathParamsSchema = v.object({
	id: v.pipe(v.string(), v.toNumber(), v.integer(), v.minValue(1)),
});

const searchParamsSchema = v.object({
	format: v.optional(v.picklist(formats), "html"),
	locale: v.optional(
		v.pipe(
			v.string(),
			v.transform((input) => new Intl.Locale(input).language),
			v.picklist(locales),
		),
		"en",
	),
});

/** Imprint config from the "ImprintParams" custom field of a redmine service issue. */
async function getServiceImprintConfig(id: number): Promise<ImprintConfig> {
	const params = getCustomFieldValue(await getRedmineIssueById(id), "ImprintParams");

	/** Redmine returns an empty string for unset custom fields. */
	if (typeof params !== "string" || params.trim() === "") {
		throw new ImprintConfigParseError('Missing "ImprintParams" custom field');
	}

	return parseImprintConfig(params);
}

function sendImprint(c: Context, { body, contentType }: RenderedImprint): Response {
	return c.text(body, 200, { "Content-Type": contentType });
}

/*
 * The imprint routes validate with `defineHandler()`, which is experimental in hono v5. Its
 * validation failures are turned into the common error format in `onError`.
 */

/** Default imprint text, without redmine lookup. */
app
	.get(
		"/imprint",
		defineHandler({ query: searchParamsSchema })((c, { query }) => {
			return sendImprint(c, renderImprint(defaultImprintConfig, query));
		}),
	)
	.all(methodNotAllowed);

/** Imprint text for a redmine service, with custom text from the service's "ImprintParams". */
app
	.get(
		"/services/:id/imprint",
		defineHandler({ param: pathParamsSchema, query: searchParamsSchema })(
			async (c, { param, query }) => {
				const config = await getServiceImprintConfig(param.id);

				return sendImprint(c, renderImprint(config, query));
			},
		),
	)
	.all(methodNotAllowed);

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

/**
 * Legacy imprint route, kept for existing callers.
 *
 * @deprecated Use `/services/:id/imprint`, or `/imprint` instead of `?redmine=disabled`.
 */
app
	.get(
		"/:id",
		defineHandler({ param: pathParamsSchema, query: legacySearchParamsSchema })(
			deprecated(getLegacyImprintSuccessor),
			async (c, { param, query }) => {
				const { redmine, ...params } = query;

				const config =
					redmine !== "disabled" ? await getServiceImprintConfig(param.id) : defaultImprintConfig;

				return sendImprint(c, renderImprint(config, params));
			},
		),
	)
	.all(methodNotAllowed);

app.notFound((c) => {
	return c.json(notFoundError, 404);
});

/** Errors are logged by the logger middleware. */
app.onError((error, c) => {
	const { status, body } = getApiErrorResponse(error);

	/** Handlers can attach a custom response to an `HTTPException`, e.g. the readiness probe. */
	if (error instanceof HTTPException && error.res != null && body.code !== "validation_error") {
		return error.getResponse();
	}

	return c.json(body, status);
});

export default app;
