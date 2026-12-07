import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * Loads a fresh copy of the translators registry with the given CACHE_ENABLED
 * value. vi.resetModules() is required because config.ts and translators.ts
 * read env vars once at module load.
 */
async function loadTranslators(cacheEnabled: string) {
  vi.resetModules();
  vi.stubEnv('APY_URL', 'http://apertium.test');
  vi.stubEnv('LT_URL', 'http://libretranslate.test');
  vi.stubEnv('CACHE_ENABLED', cacheEnabled);

  return import('./translators.ts');
}

describe('translators registry', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('wraps each backend in a CachingTranslator when CACHE_ENABLED=true', async () => {
    const { translators } = await loadTranslators('true');
    // dynamic import so the class identity matches the fresh module registry
    const { CachingTranslator } = await import('./cache/index.ts');

    expect(translators.apertium).toBeInstanceOf(CachingTranslator);
    expect(translators.libretranslate).toBeInstanceOf(CachingTranslator);
  });

  it('leaves backends unwrapped when CACHE_ENABLED is not true (default off)', async () => {
    const { translators } = await loadTranslators('');
    const { ApertiumClient } = await import('./TranslationClients/ApertiumClient/ApertiumClient.ts');
    const { LibreTranslateClient } = await import('./TranslationClients/LibreTranslateClient/LibreTranslateClient.ts');

    expect(translators.apertium).toBeInstanceOf(ApertiumClient);
    expect(translators.libretranslate).toBeInstanceOf(LibreTranslateClient);
  });
});
