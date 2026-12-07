import type { ICache } from '../interfaces/cache.ts';

interface ICacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * Process-local ICache backed by a Map. Entries expire after their TTL, and
 * once maxEntries is exceeded the least-recently-used entry is evicted, so
 * memory stays bounded without a separate cleanup timer. Variant A of the
 * cache store; a Redis-backed ICache can replace this later.
 */
export class InMemoryCache<T> implements ICache<T> {
  private readonly entries = new Map<string, ICacheEntry<T>>();
  private readonly maxEntries: number;

  /**
   * @param maxEntries Maximum number of entries held at once; the least
   * recently used entry is evicted beyond that. Values below 1 disable
   * storage entirely.
   */
  constructor(maxEntries = 1000) {
    this.maxEntries = maxEntries;
  }

  /**
   * Resolves to the stored value on a hit, or to undefined if the key is
   * missing or expired. A hit also marks the entry as most recently used.
   * @param key Cache key
   * @returns The stored value, or undefined on a miss
   */
  async get(key: string): Promise<T | undefined> {
    const entry = this.entries.get(key);

    if (!entry) {
      return undefined;
    }

    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(key);

      return undefined;
    }

    this.entries.delete(key);
    this.entries.set(key, entry);

    return entry.value;
  }

  /**
   * Stores a value under a key. Expired entries are evicted first, then the
   * least recently used entries if the cache is still at capacity.
   * @param key Cache key
   * @param value Value to store
   * @param ttlMs Time-to-live in milliseconds
   */
  async set(key: string, value: T, ttlMs: number): Promise<void> {
    if (this.maxEntries < 1) {
      return;
    }

    this.entries.delete(key);
    this.evictExpired();

    while (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next();

      if (oldest.done) {
        break;
      }

      this.entries.delete(oldest.value);
    }

    this.entries.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  /** Deletes every entry whose TTL has elapsed. Called before inserting. */
  private evictExpired(): void {
    const now = Date.now();

    this.entries.forEach((entry, key) => {
      if (entry.expiresAt <= now) {
        this.entries.delete(key);
      }
    });
  }
}
