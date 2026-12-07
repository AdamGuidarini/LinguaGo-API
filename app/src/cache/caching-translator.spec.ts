import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CacheValue } from '../interfaces/cache.ts';
import type { ITranslation, ITranslator } from '../interfaces/global-transation-interfaces.ts';
import { Transaltor } from '../interfaces/translator.ts';
import { CachingTranslator } from './caching-translator.ts';
import { InMemoryCache } from './in-memory-cache.ts';

function makeTranslation(text: string): ITranslation {
  return {
    source: 'eng',
    target: 'spa',
    result: `translated:${text}`,
    original: text,
    translator: Transaltor.APERTIUM
  };
}

describe('CachingTranslator', () => {
  let inner: ITranslator;
  let cache: InMemoryCache<CacheValue>;
  let translator: CachingTranslator;

  beforeEach(() => {
    inner = {
      getLanguages: vi.fn().mockResolvedValue([{ code: 'eng', name: 'English', targets: ['spa'] }]),
      translate: vi.fn().mockImplementation((_source: string, _target: string, text: string) =>
        Promise.resolve(makeTranslation(text)))
    };
    cache = new InMemoryCache<CacheValue>();
    translator = new CachingTranslator(inner, cache, Transaltor.APERTIUM, 60_000, 3_600_000);
  });

  describe('translate', () => {
    it('calls the wrapped translator on a miss and reports hit=false', async () => {
      const result = await translator.translateWithStatus('eng', 'spa', 'hello');

      expect(result.hit).toBe(false);
      expect(result.value.result).toBe('translated:hello');
      expect(inner.translate).toHaveBeenCalledTimes(1);
    });

    it('serves a repeated translation from the cache without calling upstream', async () => {
      await translator.translate('eng', 'spa', 'hello');
      const second = await translator.translateWithStatus('eng', 'spa', 'hello');

      expect(second.hit).toBe(true);
      expect(second.value.result).toBe('translated:hello');
      expect(inner.translate).toHaveBeenCalledTimes(1);
    });

    it('treats different text, source, or target as different entries', async () => {
      await translator.translate('eng', 'spa', 'hello');
      await translator.translate('eng', 'spa', 'goodbye');
      await translator.translate('spa', 'eng', 'hello');

      expect(inner.translate).toHaveBeenCalledTimes(3);
    });

    it('trims surrounding whitespace in the cache key but keeps case significant', async () => {
      await translator.translate('eng', 'spa', '  hello  ');
      const trimmed = await translator.translateWithStatus('eng', 'spa', 'hello');

      expect(trimmed.hit).toBe(true);
      expect(inner.translate).toHaveBeenCalledTimes(1);

      await translator.translate('eng', 'spa', 'Hello');
      expect(inner.translate).toHaveBeenCalledTimes(2);
    });

    it('does not cache errors', async () => {
      vi.mocked(inner.translate).mockRejectedValueOnce(new Error('upstream down'));

      await expect(translator.translate('eng', 'spa', 'hello')).rejects.toThrow('upstream down');

      const second = await translator.translateWithStatus('eng', 'spa', 'hello');
      expect(second.hit).toBe(false);
      expect(second.value.result).toBe('translated:hello');
      expect(inner.translate).toHaveBeenCalledTimes(2);
    });
  });

  describe('getLanguages', () => {
    it('caches the language list', async () => {
      const first = await translator.getLanguagesWithStatus();
      const second = await translator.getLanguagesWithStatus();

      expect(first.hit).toBe(false);
      expect(second.hit).toBe(true);
      expect(second.value).toEqual([{ code: 'eng', name: 'English', targets: ['spa'] }]);
      expect(inner.getLanguages).toHaveBeenCalledTimes(1);
    });

    it('does not share language entries between translator names', async () => {
      const other = new CachingTranslator(inner, cache, Transaltor.LIBRETRANSLATE, 60_000, 3_600_000);

      await translator.getLanguages();
      await other.getLanguages();

      expect(inner.getLanguages).toHaveBeenCalledTimes(2);
    });

    it('does not confuse language entries with translation entries', async () => {
      await translator.getLanguages();
      const result = await translator.translateWithStatus('eng', 'spa', 'hello');

      expect(result.hit).toBe(false);
      expect(inner.translate).toHaveBeenCalledTimes(1);
    });
  });
});
