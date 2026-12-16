import { createHash } from 'node:crypto';
import type { CacheValue, ICache } from '../interfaces/cache.ts';
import { logger } from '../logger.ts';
import type { ILanguage, ITranslation, ITranslator } from '../interfaces/global-transation-interfaces.ts';
import type { Transaltor } from '../interfaces/translator.ts';

/** A looked-up value plus whether it came from the cache (hit) or upstream (miss). */
export interface ICacheResult<T> {
  /** The looked-up value. */
  value: T;
  /** True if the value came from the cache, false if it was fetched upstream. */
  hit: boolean;
}

/**
 * Decorator that caches an ITranslator's results in an ICache.
 *
 * Translation results are keyed by translator + source + target + text, and
 * language lists by translator alone — so the getLanguages() call that
 * TranslationValidator makes on every /translate request stops hitting
 * upstream once warm. Only successful results are cached: if the wrapped
 * translator throws, the error propagates and nothing is stored.
 *
 * Keys are SHA-256 hashes so large texts (request bodies can be up to 10kb)
 * never become oversized Map keys. Text is trimmed but not lowercased —
 * case changes the translation.
 */
export class CachingTranslator implements ITranslator {
  private readonly translator: ITranslator;
  private readonly cache: ICache<CacheValue>;
  private readonly name: Transaltor;
  private readonly translationTtlMs: number;
  private readonly languagesTtlMs: number;

  /**
   * @param translator The wrapped backend whose results are cached
   * @param cache The store shared by all caching translators
   * @param name Backend name, used to namespace cache keys per translator
   * @param translationTtlMs TTL for cached translation results, in milliseconds
   * @param languagesTtlMs TTL for cached language lists, in milliseconds
   */
  constructor(
    translator: ITranslator,
    cache: ICache<CacheValue>,
    name: Transaltor,
    translationTtlMs: number,
    languagesTtlMs: number
  ) {
    this.translator = translator;
    this.cache = cache;
    this.name = name;
    this.translationTtlMs = translationTtlMs;
    this.languagesTtlMs = languagesTtlMs;
  }

  /**
   * ITranslator implementation: returns the cached language list if present,
   * otherwise fetches it from the wrapped translator and caches it.
   * @returns All languages and target pairs of the wrapped backend
   */
  async getLanguages(): Promise<ILanguage[]> {
    return (await this.getLanguagesWithStatus()).value;
  }

  /**
   * Like getLanguages, but also reports whether the result came from the
   * cache (hit) or the wrapped translator (miss) — for X-Cache headers.
   * @returns The language list and its cache hit status
   */
  async getLanguagesWithStatus(): Promise<ICacheResult<ILanguage[]>> {
    const key = `languages:${this.name}`;
    const cached = await this.cache.get(key);

    // Keys are namespaced, so the stored shape is known per key.
    if (cached !== undefined) {
      logger.debug({ key, translator: this.name }, 'Cache hit (languages)');

      return { value: cached as ILanguage[], hit: true };
    }

    logger.debug({ key, translator: this.name }, 'Cache miss (languages)');
    const languages = await this.translator.getLanguages();
    await this.cache.set(key, languages, this.languagesTtlMs);

    return { value: languages, hit: false };
  }

  /**
   * ITranslator implementation: returns the cached translation if present,
   * otherwise translates via the wrapped backend and caches the result.
   * @param source Text's original language
   * @param target Text's target language
   * @param text Text to translate
   * @returns ITranslation for the provided arguments
   */
  async translate(source: string, target: string, text: string): Promise<ITranslation> {
    return (await this.translateWithStatus(source, target, text)).value;
  }

  /**
   * Like translate, but also reports whether the result came from the cache
   * (hit) or the wrapped translator (miss) — for X-Cache headers. Errors
   * from the wrapped translator propagate and are never cached.
   * @param source Text's original language
   * @param target Text's target language
   * @param text Text to translate
   * @returns The translation and its cache hit status
   */
  async translateWithStatus(source: string, target: string, text: string): Promise<ICacheResult<ITranslation>> {
    const key = `translate:${hashKey(this.name, source, target, text.trim())}`;
    const cached = await this.cache.get(key);

    if (cached !== undefined) {
      logger.debug({ key, translator: this.name, source, target }, 'Cache hit (translate)');

      return { value: cached as ITranslation, hit: true };
    }

    logger.debug({ key, translator: this.name, source, target }, 'Cache miss (translate)');
    const translation = await this.translator.translate(source, target, text);
    await this.cache.set(key, translation, this.translationTtlMs);

    return { value: translation, hit: false };
  }
}

/**
 * Hashes cache-key parts into a fixed-length hex key, so large texts never
 * become oversized Map keys. Parts are joined with a newline separator that
 * cannot appear inside a single part's value ambiguously in practice.
 * @param parts Key parts (e.g. translator, source, target, text)
 * @returns SHA-256 hex digest of the joined parts
 */
function hashKey(...parts: string[]): string {
  return createHash('sha256').update(parts.join('\n')).digest('hex');
}
