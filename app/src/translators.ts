import { CachingTranslator, createCache } from './cache/index.ts';
import { config } from './config.ts';
import type { ITranslator } from './interfaces/global-transation-interfaces.ts';
import { Transaltor } from './interfaces/translator.ts';
import { ApertiumClient } from './TranslationClients/ApertiumClient/ApertiumClient.ts';
import { LibreTranslateClient } from './TranslationClients/LibreTranslateClient/LibreTranslateClient.ts';

/**
 * Registry of available translation backends, keyed by Transaltor.
 *
 * Lives in its own module (not index.ts) so route files under src/paths/
 * can import it without importing index.ts, which starts the server.
 *
 * When CACHE_ENABLED=true every backend is wrapped in a CachingTranslator
 * sharing one process-local cache; otherwise backends are used directly.
 */
const cache = createCache(config.cacheMaxEntries);

/**
 * Wraps a backend in a CachingTranslator if caching is enabled, otherwise
 * returns it unwrapped.
 * @param translator The backend to wrap
 * @param name Backend name, used to namespace its cache keys
 * @returns The (possibly cached) translator to register
 */
function maybeCached(translator: ITranslator, name: Transaltor): ITranslator {
  if (!config.cacheEnabled) {
    return translator;
  }

  return new CachingTranslator(translator, cache, name, config.translationCacheTtl, config.languagesCacheTtl);
}

export const translators: Record<Transaltor, ITranslator> = {
  [Transaltor.APERTIUM]: maybeCached(new ApertiumClient(config.apyUrl), Transaltor.APERTIUM),
  [Transaltor.LIBRETRANSLATE]: maybeCached(new LibreTranslateClient(config.ltUrl, config.ltKey), Transaltor.LIBRETRANSLATE),
};
