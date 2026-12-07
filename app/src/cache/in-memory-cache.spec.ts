import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryCache } from './in-memory-cache.ts';

describe('InMemoryCache', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns undefined for a missing key', async () => {
    const cache = new InMemoryCache<string>();

    expect(await cache.get('nope')).toBeUndefined();
  });

  it('stores and retrieves a value', async () => {
    const cache = new InMemoryCache<string>();

    await cache.set('k', 'v', 1000);

    expect(await cache.get('k')).toBe('v');
  });

  it('expires entries after their TTL', async () => {
    const cache = new InMemoryCache<string>();
    await cache.set('k', 'v', 1000);

    vi.advanceTimersByTime(999);
    expect(await cache.get('k')).toBe('v');

    vi.advanceTimersByTime(2);
    expect(await cache.get('k')).toBeUndefined();
  });

  it('applies the TTL per entry', async () => {
    const cache = new InMemoryCache<string>();
    await cache.set('short', 'v', 100);
    await cache.set('long', 'v', 10_000);

    vi.advanceTimersByTime(500);

    expect(await cache.get('short')).toBeUndefined();
    expect(await cache.get('long')).toBe('v');
  });

  it('evicts the least recently used entry when full', async () => {
    const cache = new InMemoryCache<string>(2);
    await cache.set('a', '1', 10_000);
    await cache.set('b', '2', 10_000);

    await cache.get('a'); // a is now the most recently used
    await cache.set('c', '3', 10_000); // evicts b

    expect(await cache.get('a')).toBe('1');
    expect(await cache.get('b')).toBeUndefined();
    expect(await cache.get('c')).toBe('3');
  });

  it('refreshes value and recency when an existing key is re-set', async () => {
    const cache = new InMemoryCache<string>(2);
    await cache.set('a', '1', 10_000);
    await cache.set('b', '2', 10_000);
    await cache.set('a', '1-updated', 10_000);

    await cache.set('c', '3', 10_000); // evicts b, not a

    expect(await cache.get('a')).toBe('1-updated');
    expect(await cache.get('b')).toBeUndefined();
  });

  it('evicts expired entries before LRU entries when full', async () => {
    const cache = new InMemoryCache<string>(2);
    await cache.set('old', '1', 100);

    vi.advanceTimersByTime(200); // old is expired but still stored
    await cache.set('a', '2', 10_000);
    await cache.set('b', '3', 10_000); // old is evicted as expired; a and b fit

    expect(await cache.get('a')).toBe('2');
    expect(await cache.get('b')).toBe('3');
  });

  it('stores nothing when maxEntries is below 1', async () => {
    const cache = new InMemoryCache<string>(0);

    await cache.set('k', 'v', 1000);

    expect(await cache.get('k')).toBeUndefined();
  });
});
