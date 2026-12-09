import { describe, expect, it } from "bun:test";

import app from ".";

const baseUrl = "http://localhost:3000";

function createUrl(params: { pathname: string; searchParams?: Record<string, string> }): URL {
	const url = new URL(params.pathname, baseUrl);
	if (params.searchParams != null) {
		url.search = String(new URLSearchParams(params.searchParams));
	}
	return url;
}

describe("liveness endpoint GET /health/live", () => {
	it("should respond with 200 OK", async () => {
		const res = await app.request(String(createUrl({ pathname: "/health/live" })));
		expect(res.status).toBe(200);
		expect(res.headers.get("Cache-Control")).toBe("no-store");
		expect(await res.json()).toEqual({ status: "ok" });
	});
});

describe("readiness endpoint GET /health/ready", () => {
	it("should respond with 200 OK", async () => {
		const res = await app.request(String(createUrl({ pathname: "/health/ready" })));
		expect(res.status).toBe(200);
		expect(res.headers.get("Cache-Control")).toBe("no-store");
		expect(await res.json()).toEqual({ status: "ok", checks: { redmine: "ok" } });
	});
});

describe("deprecated healthcheck endpoint GET /", () => {
	it("should respond with 200 OK and deprecation headers", async () => {
		const res = await app.request(String(createUrl({ pathname: "/" })));
		expect(res.status).toBe(200);
		expect(res.headers.get("Deprecation")).toBe("@1796688000");
		expect(res.headers.get("Link")).toBe('</health/ready>; rel="successor-version"');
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
		const res = await request("/services/999999999/imprint");
		expect(res.status).toBe(404);
	});

	it("should respond with 400 Bad Request and validation issues when service id is invalid", async () => {
		const res = await request("/services/abc/imprint", { format: "pdf" });
		expect(res.status).toBe(400);
		expect(await res.json()).toEqual({
			code: "validation_error",
			message: expect.any(String),
			issues: [
				{ in: "param", name: "id", message: expect.any(String) },
				{ in: "query", name: "format", message: expect.any(String) },
			],
		});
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
			"/health/ready",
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
