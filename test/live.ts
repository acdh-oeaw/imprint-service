/** Smoke tests against the real redmine api. Not run by `bun test`, use `bun run test:live`. */

import { describe, expect, it } from "bun:test";

import app from "../src";

describe("live redmine api", () => {
	it("should be reachable", async () => {
		const res = await app.request("/health/dependencies");
		expect(res.status).toBe(200);
	});

	it("should provide the imprint config of a service", async () => {
		const res = await app.request("/services/21966/imprint");
		expect(res.status).toBe(200);
		expect(await res.text()).toMatch(/<h2>Legal disclosure/i);
	});
});
