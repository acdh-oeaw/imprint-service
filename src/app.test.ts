import { afterEach, beforeEach, describe, expect, it, mock, setSystemTime } from "bun:test";

import { createApp } from "./app";
import { createLogger } from "./logger";
import type { RedmineIssue } from "./redmine";
import { ServiceNotFoundError, UpstreamError, UpstreamTimeoutError } from "./upstream-errors";

const baseUrl = "http://localhost:3000";

function createUrl(params: { pathname: string; searchParams?: Record<string, string> }): URL {
	const url = new URL(params.pathname, baseUrl);
	if (params.searchParams != null) {
		url.search = String(new URLSearchParams(params.searchParams));
	}
	return url;
}

function createIssue(imprintParams: string): RedmineIssue {
	return { custom_fields: [{ name: "ImprintParams", value: imprintParams }] };
}

function setup() {
	const redmine = {
		ping: mock(async () => Promise.resolve()),
		getIssueById: mock(async (_id: number) => Promise.resolve(createIssue("hasMatomo: true"))),
	};
	return { app: createApp({ logger: createLogger("silent"), redmine }), redmine };
}

let { app, redmine } = setup();

beforeEach(() => {
	({ app, redmine } = setup());
});

afterEach(() => {
	setSystemTime();
});

describe("liveness endpoint GET /health/live", () => {
	it("should respond with 200 OK", async () => {
		const res = await app.request(String(createUrl({ pathname: "/health/live" })));
		expect(res.status).toBe(200);
		expect(res.headers.get("Cache-Control")).toBe("no-store");
		expect(await res.json()).toEqual({ status: "ok" });
	});
});

describe("dependencies endpoint GET /health/dependencies", () => {
	it("should respond with 200 OK", async () => {
		const res = await app.request(String(createUrl({ pathname: "/health/dependencies" })));
		expect(res.status).toBe(200);
		expect(res.headers.get("Cache-Control")).toBe("no-store");
		expect(await res.json()).toEqual({ status: "ok", checks: { redmine: "ok" } });
	});

	it("should respond with 503 Service Unavailable when redmine fails", async () => {
		redmine.ping.mockRejectedValue(new UpstreamError());
		const res = await app.request(String(createUrl({ pathname: "/health/dependencies" })));
		expect(res.status).toBe(503);
		expect(await res.json()).toEqual({ status: "error", checks: { redmine: "unavailable" } });
	});
});

describe("deprecated healthcheck endpoint GET /", () => {
	it("should respond with 200 OK and deprecation headers", async () => {
		const res = await app.request(String(createUrl({ pathname: "/" })));
		expect(res.status).toBe(200);
		expect(res.headers.get("Deprecation")).toBe("@1796688000");
		expect(res.headers.get("Link")).toBe('</health/dependencies>; rel="successor-version"');
		expect(await res.text()).toBe("OK");
	});
});

async function request(
	pathname: string,
	searchParams?: Record<string, string>,
	init?: RequestInit,
): Promise<Response> {
	return app.request(String(createUrl({ pathname, searchParams })), init);
}

describe("default imprint endpoint GET /imprint", () => {
	it("should respond with html text", async () => {
		const res = await request("/imprint");
		expect(res.status).toBe(200);
		expect(res.headers.get("Content-Type")).toBe("text/html; charset=UTF-8");
		const text = await res.text();
		expect(text).toMatch(/<h2>Legal disclosure/i);
		expect(text).toMatch(/<br \/>/);
	});

	it("should work with trailing slash", async () => {
		const res = await request("/imprint/");
		expect(res.status).toBe(200);
		expect(await res.text()).toMatch(/<h2>Legal disclosure/i);
	});

	it("should respond with markdown when ?format=markdown query param is set", async () => {
		const res = await request("/imprint", { format: "markdown" });
		expect(res.status).toBe(200);
		expect(res.headers.get("Content-Type")).toBe("text/markdown; charset=UTF-8");
		expect(await res.text()).toMatch(/## Legal disclosure/i);
	});

	it("should respond with xhtml when ?format=xhtml query param is set", async () => {
		const res = await request("/imprint", { format: "xhtml" });
		expect(res.status).toBe(200);
		expect(res.headers.get("Content-Type")).toBe("application/xhtml+xml; charset=UTF-8");
		const text = await res.text();
		expect(text).toMatch(/<h2>Legal disclosure/i);
		expect(text).toMatch(/<br \/>/);
	});

	it("should respond with german text when ?locale=de query param is set", async () => {
		const res = await request("/imprint", { locale: "de" });
		expect(res.status).toBe(200);
		expect(await res.text()).toMatch(/<h2>Offenlegung/i);
	});

	it("should respond with german text when ?locale=de-AT query param is set", async () => {
		const res = await request("/imprint", { locale: "de-AT" });
		expect(res.status).toBe(200);
		expect(await res.text()).toMatch(/<h2>Offenlegung/i);
	});

	it("should respond with german markdown when ?locale=de&format=markdown query params are set", async () => {
		const res = await request("/imprint", { locale: "de", format: "markdown" });
		expect(res.status).toBe(200);
		expect(await res.text()).toMatch(/## Offenlegung/i);
	});

	it("should respond with 400 Bad Request and validation issues when query params are invalid", async () => {
		const res = await request("/imprint", { format: "pdf", locale: "fr" });
		expect(res.status).toBe(400);
		expect(await res.json()).toEqual({
			code: "validation_error",
			message: expect.any(String),
			issues: [
				{ in: "query", name: "format", message: expect.any(String) },
				{ in: "query", name: "locale", message: expect.any(String) },
			],
		});
	});

	it.each(["de_AT", "", "not valid"])(
		"should respond with 400 Bad Request when locale is the malformed language tag %p",
		async (locale) => {
			const res = await request("/imprint", { locale });
			expect(res.status).toBe(400);
			expect(await res.json()).toEqual({
				code: "validation_error",
				message: expect.any(String),
				issues: [{ in: "query", name: "locale", message: "Invalid language tag" }],
			});
		},
	);

	it("should respond to HEAD requests", async () => {
		const res = await request("/imprint", undefined, { method: "HEAD" });
		expect(res.status).toBe(200);
	});
});

describe("service imprint endpoint GET /services/:id/imprint", () => {
	const serviceId = 21966;

	it("should respond with html text when service id is valid", async () => {
		const res = await request(`/services/${String(serviceId)}/imprint`);
		expect(res.status).toBe(200);
		expect(res.headers.get("Content-Type")).toBe("text/html; charset=UTF-8");
		const text = await res.text();
		expect(text).toMatch(/<h2>Legal disclosure/i);
		expect(text).toMatch(/<br \/>/);
	});

	it("should work with trailing slash", async () => {
		const res = await request(`/services/${String(serviceId)}/imprint/`);
		expect(res.status).toBe(200);
		expect(await res.text()).toMatch(/<h2>Legal disclosure/i);
	});

	it("should respond with german markdown when ?locale=de&format=markdown query params are set", async () => {
		const res = await request(`/services/${String(serviceId)}/imprint`, {
			locale: "de",
			format: "markdown",
		});
		expect(res.status).toBe(200);
		expect(res.headers.get("Content-Type")).toBe("text/markdown; charset=UTF-8");
		expect(await res.text()).toMatch(/## Offenlegung/i);
	});

	it("should respond with 404 Not Found when service id does not exist", async () => {
		redmine.getIssueById.mockRejectedValue(new ServiceNotFoundError());
		const res = await request("/services/999999999/imprint");
		expect(res.status).toBe(404);
		expect(await res.json()).toMatchObject({ code: "service_not_found" });
	});

	it("should respond with 400 Bad Request and validation issues when service id is invalid", async () => {
		const res = await request("/services/abc/imprint");
		expect(res.status).toBe(400);
		expect(await res.json()).toEqual({
			code: "validation_error",
			message: expect.any(String),
			issues: [{ in: "param", name: "id", message: expect.any(String) }],
		});
	});
});

describe("redmine failures", () => {
	const pathname = "/services/21966/imprint";

	it("should use the cached config, and the outdated config when redmine fails", async () => {
		redmine.getIssueById.mockResolvedValue(createIssue("projectNature:\n  en: Cached text"));
		expect(await (await request(pathname)).text()).toMatch(/Cached text/);
		await request(pathname);
		expect(redmine.getIssueById).toHaveBeenCalledTimes(1);

		redmine.getIssueById.mockRejectedValue(new UpstreamError());
		setSystemTime(Date.now() + 5 * 60 * 1000);
		const res = await request(pathname);
		expect(redmine.getIssueById).toHaveBeenCalledTimes(2);
		expect(res.status).toBe(200);
		expect(await res.text()).toMatch(/Cached text/);
	});

	it("should not use the outdated config when the issue was deleted", async () => {
		expect((await request(pathname)).status).toBe(200);

		redmine.getIssueById.mockRejectedValue(new ServiceNotFoundError());
		setSystemTime(Date.now() + 5 * 60 * 1000);
		expect((await request(pathname)).status).toBe(404);
	});

	it.each(["", " \r\n"])(
		"should respond with the default text when the imprint config is %p",
		async (params) => {
			redmine.getIssueById.mockResolvedValue(createIssue(params));
			const res = await request(pathname);
			expect(res.status).toBe(200);
			expect(await res.text()).toBe(await (await request("/imprint")).text());
		},
	);

	it.each([
		["is invalid", createIssue("projectNature: [")],
		["field does not exist", { custom_fields: [] }],
	])(
		"should respond with 502 Bad Gateway when the imprint config %s",
		async (_description, issue) => {
			redmine.getIssueById.mockResolvedValue(issue);
			const res = await request(pathname);
			expect(res.status).toBe(502);
			expect(await res.json()).toMatchObject({ code: "invalid_service_config" });
		},
	);

	it("should respond with 504 Gateway Timeout when redmine does not respond in time", async () => {
		redmine.getIssueById.mockRejectedValue(new UpstreamTimeoutError());
		const res = await request(pathname);
		expect(res.status).toBe(504);
		expect(await res.json()).toMatchObject({ code: "upstream_timeout" });
	});
});

describe("deprecated imprint endpoint GET /:id", () => {
	const serviceId = 21966;

	it("should respond with html text and deprecation headers", async () => {
		const res = await request(`/${String(serviceId)}`, { locale: "de" });
		expect(res.status).toBe(200);
		expect(res.headers.get("Deprecation")).toBe("@1796688000");
		expect(res.headers.get("Link")).toBe(
			`</services/${String(serviceId)}/imprint?locale=de>; rel="successor-version"`,
		);
		expect(await res.text()).toMatch(/<h2>Offenlegung/i);
	});

	it("should respond with default text and point to /imprint when ?redmine=disabled", async () => {
		const res = await request(`/${String(serviceId)}/`, {
			redmine: "disabled",
			format: "markdown",
		});
		expect(res.status).toBe(200);
		expect(res.headers.get("Link")).toBe('</imprint?format=markdown>; rel="successor-version"');
		expect(await res.text()).toMatch(/## Legal disclosure/i);
	});

	it("should respond with 400 Bad Request and deprecation headers when service id is invalid", async () => {
		const res = await request("/abc");
		expect(res.status).toBe(400);
		expect(res.headers.get("Deprecation")).toBe("@1796688000");
		expect(await res.json()).toEqual({
			code: "validation_error",
			message: expect.any(String),
			issues: [{ in: "param", name: "id", message: expect.any(String) }],
		});
	});
});

describe("unsupported methods", () => {
	it("should respond with 405 Method Not Allowed", async () => {
		for (const pathname of [
			"/",
			"/health/live",
			"/health/dependencies",
			"/imprint",
			"/services/21966/imprint",
			"/21966",
			"/21966/",
		]) {
			const res = await request(pathname, undefined, { method: "POST" });
			expect(res.status).toBe(405);
			expect(res.headers.get("Allow")).toBe("GET,HEAD");
			expect(await res.json()).toEqual({
				code: "method_not_allowed",
				message: "Method not allowed",
			});
		}
	});
});

describe("unknown routes", () => {
	it("should respond with 404 Not Found", async () => {
		for (const pathname of ["/imprint/extra", "/services/21966", "/services/21966/other"]) {
			const res = await request(pathname);
			expect(res.status).toBe(404);
			expect(await res.json()).toEqual({ code: "not_found", message: "Not found" });
		}
	});
});
