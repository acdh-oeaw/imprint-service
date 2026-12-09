import { describe, expect, it } from "bun:test";

import { HTTPException } from "hono/http-exception";

import { getApiErrorResponse } from "./errors";
import { ImprintConfigParseError } from "./imprint-config";
import { RedmineHttpError, RedmineUnreachableError } from "./redmine";

describe("getApiErrorResponse", () => {
	it("should map validation failures to validation_error with issues", () => {
		const error = new HTTPException(400, {
			cause: {
				issues: [
					{ slot: "param", issues: [{ message: "Invalid number", path: [{ key: "id" }] }] },
					{ slot: "query", issues: [{ message: "Invalid type", path: ["format"] }] },
				],
			},
		});
		expect(getApiErrorResponse(error)).toEqual({
			status: 400,
			body: {
				code: "validation_error",
				message: expect.any(String),
				issues: [
					{ in: "param", name: "id", message: "Invalid number" },
					{ in: "query", name: "format", message: "Invalid type" },
				],
			},
		});
	});

	it("should map other http exceptions to internal_error", () => {
		const { status, body } = getApiErrorResponse(new HTTPException(400, { message: "Bad" }));
		expect(status).toBe(500);
		expect(body.code).toBe("internal_error");
	});

	it("should map invalid imprint config to invalid_service_config", () => {
		const { status, body } = getApiErrorResponse(new ImprintConfigParseError("bad yaml"));
		expect(status).toBe(400);
		expect(body.code).toBe("invalid_service_config");
	});

	it("should map missing redmine issue to service_not_found", () => {
		const { status, body } = getApiErrorResponse(
			new RedmineHttpError(new Response(null, { status: 404 })),
		);
		expect(status).toBe(404);
		expect(body.code).toBe("service_not_found");
	});

	it("should map rejected redmine credentials and other redmine errors to upstream_error", () => {
		for (const upstreamStatus of [401, 403, 500]) {
			const { status, body } = getApiErrorResponse(
				new RedmineHttpError(new Response(null, { status: upstreamStatus })),
			);
			expect(status).toBe(502);
			expect(body.code).toBe("upstream_error");
		}
	});

	it("should map unreachable redmine to upstream_unavailable", () => {
		const { status, body } = getApiErrorResponse(
			new RedmineUnreachableError(new TypeError("fetch failed")),
		);
		expect(status).toBe(502);
		expect(body.code).toBe("upstream_unavailable");
	});

	it("should map redmine timeouts to upstream_timeout", () => {
		const { status, body } = getApiErrorResponse(
			new RedmineUnreachableError(new DOMException("timed out", "TimeoutError")),
		);
		expect(status).toBe(504);
		expect(body.code).toBe("upstream_timeout");
	});

	it("should map unknown errors to internal_error", () => {
		const { status, body } = getApiErrorResponse(new Error("boom"));
		expect(status).toBe(500);
		expect(body).toEqual({ code: "internal_error", message: "Internal server error" });
	});
});
