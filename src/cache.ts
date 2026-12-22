interface CacheEntry<TValue> {
	value: TValue;
	expiresAt: number;
}

export interface CacheResult<TValue> {
	value: TValue;
	/** Set when an expired value is returned because it could not be refreshed. */
	refreshError?: unknown;
}

export interface CacheOptions<TKey, TValue> {
	load: (key: TKey) => Promise<TValue>;
	/** How long a value is fresh, in milliseconds. */
	ttl: number;
	/** How long to keep returning an expired value before trying to refresh again, in milliseconds. */
	retryDelay: number;
	/** Errors which invalidate the cached value, instead of falling back to it. */
	isInvalidating: (error: unknown) => boolean;
}

export interface Cache<TKey, TValue> {
	get: (key: TKey) => Promise<CacheResult<TValue>>;
}

/**
 * In-memory cache which falls back to the expired value when refreshing fails. Concurrent requests
 * for the same key share one load. Failures are never cached, and entries are not evicted by size,
 * so it is only suitable for a naturally limited number of loadable keys.
 */
export function createCache<TKey, TValue>(
	options: CacheOptions<TKey, TValue>,
): Cache<TKey, TValue> {
	const { load, ttl, retryDelay, isInvalidating } = options;

	const entries = new Map<TKey, CacheEntry<TValue>>();
	const pending = new Map<TKey, Promise<CacheResult<TValue>>>();

	async function refresh(key: TKey): Promise<CacheResult<TValue>> {
		try {
			const value = await load(key);
			entries.set(key, { value, expiresAt: Date.now() + ttl });
			return { value };
		} catch (error) {
			if (isInvalidating(error)) {
				entries.delete(key);
				throw error;
			}

			const entry = entries.get(key);
			if (entry == null) {
				throw error;
			}

			/** Avoids that every request waits for the upstream timeout during an outage. */
			entry.expiresAt = Date.now() + retryDelay;
			return { value: entry.value, refreshError: error };
		} finally {
			pending.delete(key);
		}
	}

	return {
		async get(key) {
			const entry = entries.get(key);
			if (entry != null && Date.now() < entry.expiresAt) {
				return { value: entry.value };
			}

			let promise = pending.get(key);
			if (promise == null) {
				promise = refresh(key);
				pending.set(key, promise);
			}
			return promise;
		},
	};
}
