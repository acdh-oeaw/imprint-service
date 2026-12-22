import type { ContentfulStatusCode } from "hono/utils/http-status";

import { ImprintConfigParseError } from "./imprint-config";
import {
	ServiceNotFoundError,
	UpstreamError,
	UpstreamTimeoutError,
	UpstreamUnavailableError,
} from "./upstream-errors";

/** An invalid path or query parameter. */
export interface ValidationIssue {
	in: "param" | "query";
	/** Name of the parameter, e.g. "format". */
	name: string;
	message: string;
}

/**
 * Body of every error response. Clients should switch on `code`, which is stable; `message` is
 * meant for humans and may change.
 */
export type ApiError =
	| { code: "validation_error"; message: string; issues: Array<ValidationIssue> }
	| { code: "not_found"; message: string }
	| { code: "method_not_allowed"; message: string }
	| { code: "service_not_found"; message: string }
	| { code: "invalid_service_config"; message: string }
	| { code: "upstream_error"; message: string }
	| { code: "upstream_unavailable"; message: string }
	| { code: "upstream_timeout"; message: string }
	| { code: "internal_error"; message: string };

export type ApiErrorCode = ApiError["code"];

export const notFoundError = { code: "not_found", message: "Not found" } satisfies ApiError;

export const methodNotAllowedError = {
	code: "method_not_allowed",
	message: "Method not allowed",
} satisfies ApiError;

export interface ApiErrorResponse {
	status: ContentfulStatusCode;
	body: ApiError;
}

/** Invalid path or query parameters. */
export class ValidationError extends Error {
	override readonly name = "ValidationError";
	readonly issues: Array<ValidationIssue>;

	constructor(issues: Array<ValidationIssue>) {
		super("Invalid request parameters");
		this.issues = issues;
	}
}

/**
 * Maps a thrown error to an error response. Details of upstream failures are not exposed, they are
 * logged by the logger middleware.
 */
export function getApiErrorResponse(error: unknown): ApiErrorResponse {
	if (error instanceof ValidationError) {
		return {
			status: 400,
			body: { code: "validation_error", message: error.message, issues: error.issues },
		};
	}

	/** The config is authored in redmine, so this is an upstream problem, not a client error. */
	if (error instanceof ImprintConfigParseError) {
		return {
			status: 502,
			body: {
				code: "invalid_service_config",
				message: `Invalid imprint config in redmine service issue: ${error.message}`,
			},
		};
	}

	if (error instanceof ServiceNotFoundError) {
		return { status: 404, body: { code: "service_not_found", message: "Service not found" } };
	}

	/** Includes rejected credentials, which is a server misconfiguration, not a client error. */
	if (error instanceof UpstreamError) {
		return { status: 502, body: { code: "upstream_error", message: "Redmine api error" } };
	}

	if (error instanceof UpstreamUnavailableError) {
		return {
			status: 502,
			body: { code: "upstream_unavailable", message: "Redmine api unreachable" },
		};
	}

	if (error instanceof UpstreamTimeoutError) {
		return { status: 504, body: { code: "upstream_timeout", message: "Redmine api timed out" } };
	}

	return { status: 500, body: { code: "internal_error", message: "Internal server error" } };
}
