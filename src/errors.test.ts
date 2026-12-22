import { describe, expect, it } from "bun:test";

import { HTTPException } from "hono/http-exception";

import { getApiErrorResponse, ValidationError } from "./errors";
import { ImprintConfigParseError } from "./imprint-config";
import {
	ServiceNotFoundError,
	UpstreamError,
	UpstreamTimeoutError,
	UpstreamUnavailableError,
} from "./upstream-errors";

describe("getApiErrorResponse", () => {
	it("should map validation failures to validation_error with issues", () => {
		const error = new ValidationError([
			{ in: "param", name: "id", message: "Invalid number" },
			{ in: "query", name: "format", message: "Invalid type" },
		]);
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

	it("should map http exceptions to internal_error", () => {
		const { status, body } = getApiErrorResponse(new HTTPException(400, { message: "Bad" }));
		expect(status).toBe(500);
		expect(body.code).toBe("internal_error");
	});

	it("should map invalid imprint config to invalid_service_config", () => {
		const { status, body } = getApiErrorResponse(new ImprintConfigParseError("bad yaml"));
		expect(status).toBe(502);
		expect(body.code).toBe("invalid_service_config");
	});

	it("should map missing services to service_not_found", () => {
		const { status, body } = getApiErrorResponse(new ServiceNotFoundError());
		expect(status).toBe(404);
		expect(body.code).toBe("service_not_found");
	});

	it("should map upstream errors to upstream_error, without exposing details", () => {
		const { status, body } = getApiErrorResponse(new UpstreamError("Responded with 401"));
		expect(status).toBe(502);
		expect(body).toEqual({ code: "upstream_error", message: "Redmine api error" });
	});

	it("should map unreachable upstream to upstream_unavailable", () => {
		const { status, body } = getApiErrorResponse(new UpstreamUnavailableError());
		expect(status).toBe(502);
		expect(body.code).toBe("upstream_unavailable");
	});

	it("should map upstream timeouts to upstream_timeout", () => {
		const { status, body } = getApiErrorResponse(new UpstreamTimeoutError());
		expect(status).toBe(504);
		expect(body.code).toBe("upstream_timeout");
	});

	it("should map unknown errors to internal_error", () => {
		const { status, body } = getApiErrorResponse(new Error("boom"));
		expect(status).toBe(500);
		expect(body).toEqual({ code: "internal_error", message: "Internal server error" });
	});
});
