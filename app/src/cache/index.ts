import type { CacheValue, ICache } from '../interfaces/cache.ts';
import { InMemoryCache } from './in-memory-cache.ts';

export { CachingTranslator } from './caching-translator.ts';
export type { ICacheResult } from './caching-translator.ts';
export { InMemoryCache } from './in-memory-cache.ts';

/**
 * Creates the cache shared by all caching translators. Variant A is the
 * process-local InMemoryCache; a Redis-backed ICache can replace this
 * factory later without touching the translators.
 * @param maxEntries Maximum number of entries held at once (LRU eviction beyond that)
 * @returns The cache instance to hand to every CachingTranslator
 */
export function createCache(maxEntries = 1000): ICache<CacheValue> {
  return new InMemoryCache<CacheValue>(maxEntries);
}
