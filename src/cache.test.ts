import { afterEach, beforeEach, describe, expect, it, mock, setSystemTime } from "bun:test";

import { createCache } from "./cache";

const start = new Date("2026-01-01T00:00:00Z").getTime();

class InvalidatingError extends Error {}

function setup() {
	const load = mock(async (key: string) => Promise.resolve(`${key}-1`));
	const cache = createCache({
		load,
		ttl: 1000,
		retryDelay: 100,
		isInvalidating: (error) => error instanceof InvalidatingError,
	});
	return { cache, load };
}

describe("createCache", () => {
	beforeEach(() => {
		setSystemTime(start);
	});

	afterEach(() => {
		setSystemTime();
	});

	it("should load once while the value is fresh, and again after the ttl", async () => {
		const { cache, load } = setup();
		await cache.get("a");
		setSystemTime(start + 999);
		expect(await cache.get("a")).toEqual({ value: "a-1" });
		expect(load).toHaveBeenCalledTimes(1);

		setSystemTime(start + 1000);
		load.mockResolvedValueOnce("a-2");
		expect(await cache.get("a")).toEqual({ value: "a-2" });
		expect(load).toHaveBeenCalledTimes(2);
	});

	it("should share one load between concurrent requests for the same key", async () => {
		const { cache, load } = setup();
		await Promise.all([cache.get("a"), cache.get("a"), cache.get("b")]);
		expect(load).toHaveBeenCalledTimes(2);
	});

	it("should return the expired value when refreshing fails, and retry after a delay", async () => {
		const { cache, load } = setup();
		await cache.get("a");

		const error = new Error("unavailable");
		load.mockRejectedValueOnce(error);
		setSystemTime(start + 1000);
		expect(await cache.get("a")).toEqual({ value: "a-1", refreshError: error });

		setSystemTime(start + 1099);
		expect(await cache.get("a")).toEqual({ value: "a-1" });
		expect(load).toHaveBeenCalledTimes(2);

		setSystemTime(start + 1100);
		load.mockResolvedValueOnce("a-2");
		expect(await cache.get("a")).toEqual({ value: "a-2" });
	});

	it("should drop the cached value on invalidating errors", async () => {
		const { cache, load } = setup();
		await cache.get("a");

		setSystemTime(start + 1000);
		load.mockRejectedValueOnce(new InvalidatingError("gone"));
		expect(await cache.get("a").catch(String)).toMatch(/gone/);

		load.mockRejectedValueOnce(new Error("unavailable"));
		expect(await cache.get("a").catch(String)).toMatch(/unavailable/);
	});

	it("should not cache failures", async () => {
		const { cache, load } = setup();
		load.mockRejectedValueOnce(new Error("unavailable"));
		expect(await cache.get("a").catch(String)).toMatch(/unavailable/);
		expect(await cache.get("a")).toEqual({ value: "a-1" });
	});
});
