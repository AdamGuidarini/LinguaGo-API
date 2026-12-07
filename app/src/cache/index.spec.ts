import { describe, expect, it } from 'vitest';
import type { CacheValue } from '../interfaces/cache.ts';
import { Transaltor } from '../interfaces/translator.ts';
import { createCache, InMemoryCache } from './index.ts';

const entry: CacheValue = {
  source: 'eng',
  target: 'spa',
  result: 'hola',
  original: 'hello',
  translator: Transaltor.APERTIUM
};

describe('createCache', () => {
  it('returns an InMemoryCache (variant A: process-local store)', () => {
    expect(createCache()).toBeInstanceOf(InMemoryCache);
  });

  it('passes maxEntries through to the store', async () => {
    const cache = createCache(1);

    await cache.set('a', entry, 10_000);
    await cache.set('b', entry, 10_000);

    expect(await cache.get('a')).toBeUndefined();
    expect(await cache.get('b')).toEqual(entry);
  });
});
