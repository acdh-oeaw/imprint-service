import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import * as v from "valibot";

import { ImprintConfigParseError } from "./imprint-config";
import { RedmineHttpError, RedmineUnreachableError } from "./redmine";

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

/** Standard Schema issues per request target, as thrown by `defineHandler()` in `cause`. */
const validationFailureSchema = v.object({
	issues: v.array(
		v.object({
			slot: v.picklist(["param", "query"]),
			issues: v.array(
				v.object({
					message: v.string(),
					path: v.optional(
						v.array(v.union([v.object({ key: v.unknown() }), v.string(), v.number(), v.symbol()])),
					),
				}),
			),
		}),
	),
});

/** `defineHandler()` throws a 400 `HTTPException` with the schema issues as `cause`. */
function getValidationIssues(error: HTTPException): Array<ValidationIssue> | null {
	if (error.status !== 400) {
		return null;
	}

	const result = v.safeParse(validationFailureSchema, error.cause);
	if (!result.success) {
		return null;
	}

	return result.output.issues.flatMap(({ slot, issues }) => {
		return issues.map(({ message, path }) => {
			const name = (path ?? [])
				.map((segment) => String(typeof segment === "object" ? segment.key : segment))
				.join(".");
			return { in: slot, name, message };
		});
	});
}

/**
 * Maps a thrown error to an error response. Details of upstream failures are not exposed, they are
 * logged by the logger middleware.
 */
export function getApiErrorResponse(error: unknown): ApiErrorResponse {
	if (error instanceof HTTPException) {
		const issues = getValidationIssues(error);
		if (issues != null) {
			return {
				status: 400,
				body: { code: "validation_error", message: "Invalid request parameters", issues },
			};
		}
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

	if (error instanceof RedmineHttpError) {
		if (error.response.status === 404) {
			return { status: 404, body: { code: "service_not_found", message: "Service not found" } };
		}

		/** Includes rejected credentials, which is a server misconfiguration, not a client error. */
		return { status: 502, body: { code: "upstream_error", message: "Redmine api error" } };
	}

	if (error instanceof RedmineUnreachableError) {
		return error.timedOut
			? { status: 504, body: { code: "upstream_timeout", message: "Redmine api timed out" } }
			: {
					status: 502,
					body: { code: "upstream_unavailable", message: "Redmine api unreachable" },
				};
	}

	return { status: 500, body: { code: "internal_error", message: "Internal server error" } };
}
