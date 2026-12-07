import type { Server } from 'node:http';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { postJson, sendRequest, startTestServer, stopTestServer } from '../test-utils.ts';

/**
 * Route-level tests with the response cache enabled. The cache lives in the
 * server module registry, so entries persist across tests in this file — the
 * tests below rely on that (and on fresh fetch mocks per test) and are
 * ordered accordingly.
 */
describe('cache-enabled routes (CACHE_ENABLED=true)', () => {
  let server: Server;
  let baseUrl: string;

  const postTranslate = (body: unknown) => postJson(baseUrl, '/translate', body);

  beforeAll(async () => {
    vi.stubEnv('CACHE_ENABLED', 'true');
    ({ server, baseUrl } = await startTestServer());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await stopTestServer(server);
  });

  function mockApertiumUpstream() {
    return vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes('listPairs')) {
        return Promise.resolve(new Response(JSON.stringify({
          responseData: [
            { sourceLanguage: 'eng', targetLanguage: 'spa' },
            { sourceLanguage: 'spa', targetLanguage: 'eng' }
          ]
        })));
      }

      if (url.includes('listLanguageNames')) {
        return Promise.resolve(new Response(JSON.stringify({ eng: 'English', spa: 'Spanish' })));
      }

      return Promise.resolve(new Response(JSON.stringify({ responseData: { translatedText: 'hola' } })));
    });
  }

  function mockLibreTranslateUpstream() {
    return vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes('/languages')) {
        return Promise.resolve(new Response(JSON.stringify([
          { code: 'en', name: 'English', targets: ['es'] },
          { code: 'es', name: 'Spanish', targets: ['en'] }
        ])));
      }

      return Promise.resolve(new Response(JSON.stringify({ translatedText: 'hola' })));
    });
  }

  const countCalls = (fetchMock: ReturnType<typeof vi.spyOn>, fragment: string) =>
    fetchMock.mock.calls.filter(([url]) => String(url).includes(fragment)).length;

  it('GET /languages serves the second request from the cache', async () => {
    const fetchMock = mockApertiumUpstream();

    const first = await sendRequest(`${baseUrl}/languages?translator=apertium`);
    const second = await sendRequest(`${baseUrl}/languages?translator=apertium`);

    expect(first.status).toBe(200);
    expect(first.headers.get('X-Cache')).toBe('MISS');
    expect(second.status).toBe(200);
    expect(second.headers.get('X-Cache')).toBe('HIT');
    expect(await second.json()).toEqual(await first.json());
    // listPairs + listLanguageNames fetched exactly once across both requests
    expect(countCalls(fetchMock, 'listPairs')).toBe(1);
    expect(countCalls(fetchMock, 'listLanguageNames')).toBe(1);
  });

  it('POST /translate caches the translation and reuses the cached language list', async () => {
    const fetchMock = mockLibreTranslateUpstream();
    const body = { translator: 'libretranslate', source: 'en', target: 'es', text: 'hello' };

    const first = await postTranslate(body);
    expect(first.status).toBe(200);
    expect(first.headers.get('X-Cache')).toBe('MISS');

    const second = await postTranslate(body);
    expect(second.status).toBe(200);
    expect(second.headers.get('X-Cache')).toBe('HIT');
    expect(await second.json()).toEqual(await first.json());

    // upstream /translate hit once; the validator's /languages call was cached too
    expect(countCalls(fetchMock, 'libretranslate.test/translate')).toBe(1);
    expect(countCalls(fetchMock, '/languages')).toBe(1);
  });

  it('POST /translate treats different text as a miss but keeps the language cache warm', async () => {
    const fetchMock = mockLibreTranslateUpstream();
    const body = { translator: 'libretranslate', source: 'en', target: 'es', text: 'hello' };

    // cached by the previous test — no upstream call at all
    const cached = await postTranslate(body);
    expect(cached.headers.get('X-Cache')).toBe('HIT');

    const other = await postTranslate({ ...body, text: 'goodbye' });
    expect(other.headers.get('X-Cache')).toBe('MISS');

    expect(countCalls(fetchMock, 'libretranslate.test/translate')).toBe(1);
    expect(countCalls(fetchMock, '/languages')).toBe(0);
  });
});
