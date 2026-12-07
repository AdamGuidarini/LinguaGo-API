import type { ILanguage, ITranslation } from './global-transation-interfaces.ts';

/**
 * A key-value cache with per-entry TTL. A missing or expired key is a miss:
 * get resolves to undefined. Only successful upstream results are ever
 * stored — errors are never cached.
 */
export interface ICache<T> {
  /**
   * Looks up a key. Resolves to the stored value on a hit, or to undefined
   * on a miss (missing or expired key).
   * @param key Cache key
   * @returns The stored value, or undefined on a miss
   */
  get: (key: string) => Promise<T | undefined>;
  /**
   * Stores a value under a key, expiring after ttlMs. Re-setting an existing
   * key overwrites its value and TTL.
   * @param key Cache key
   * @param value Value to store
   * @param ttlMs Time-to-live in milliseconds
   */
  set: (key: string, value: T, ttlMs: number) => Promise<void>;
}

/** The value shapes stored in the cache by CachingTranslator. */
export type CacheValue = ITranslation | ILanguage[];
