import type { CacheValue, ICache } from '../interfaces/cache.ts';
import type { ITranslator } from '../interfaces/global-transation-interfaces.ts';
import { CachingTranslator } from './caching-translator.ts';
import { InMemoryCache } from './in-memory-cache.ts';

export { CachingTranslator } from './caching-translator.ts';
export type { ICacheResult } from './caching-translator.ts';
export { InMemoryCache } from './in-memory-cache.ts';

/**
 * Type guard for CachingTranslator. Duck-typed instead of instanceof because
 * route files are loaded by express-openapi via a dynamic import under vitest,
 * which produces a second copy of this module — instanceof fails across that
 * boundary, the same issue index.ts works around for the error classes.
 * @param translator The translator registry entry to check
 * @returns Whether the entry is cache-wrapped
 */
export function isCachingTranslator(translator: ITranslator): translator is CachingTranslator {
  return typeof (translator as Partial<CachingTranslator>).translateWithStatus === 'function';
}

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
