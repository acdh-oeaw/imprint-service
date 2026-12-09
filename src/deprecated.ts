import type { Context, MiddlewareHandler } from "hono";
import { routePath } from "hono/route";

import type { LoggerEnv } from "./logger";

/** Date the legacy routes were deprecated, as RFC 9651 date (unix seconds). */
const deprecationDate = "@1796688000";

/**
 * Client IP as forwarded by the ingress. The first entry of `X-Forwarded-For` is the original
 * client, but it is set by the client itself, so only use it to identify callers, not to trust
 * them.
 */
function getClientIp(c: Context): string | undefined {
	const forwardedFor = c.req.header("X-Forwarded-For")?.split(",")[0]?.trim();

	return forwardedFor || c.req.header("X-Real-IP");
}

/**
 * Marks a route as deprecated: sets RFC 9745 `Deprecation` and `Link` headers pointing to the
 * successor route, and logs every request with whatever identifies the caller, so remaining callers
 * can be found before removal. Headers are set before the handler runs, so error responses carry
 * them too.
 */
export function deprecated(
	getSuccessor: (c: Context<LoggerEnv>) => string,
): MiddlewareHandler<LoggerEnv> {
	return async (c, next) => {
		const successor = getSuccessor(c);
		c.header("Deprecation", deprecationDate);
		c.header("Link", `<${successor}>; rel="successor-version"`);

		const url = new URL(c.req.url);
		c.var.logger.warn(
			{
				route: routePath(c),
				path: url.pathname + url.search,
				successor,
				client: {
					ip: getClientIp(c),
					origin: c.req.header("Origin"),
					referer: c.req.header("Referer"),
					userAgent: c.req.header("User-Agent"),
				},
			},
			"Deprecated route called",
		);

		await next();
	};
}
