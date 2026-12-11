import type { Server } from 'node:http';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.ts';
import { postJson, startTestServer, stopTestServer } from '../test-utils.ts';

describe('POST /translate', () => {
  let server: Server;
  let baseUrl: string;

  const postUnified = (body: unknown) => postJson(baseUrl, '/translate', body);

  beforeAll(async () => {
    ({ server, baseUrl } = await startTestServer());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await stopTestServer(server);
  });

  it('routes to Apertium when translator is "apertium"', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);

      // the pair validator fetches the supported languages before translating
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
    const response = await postUnified({ translator: 'apertium', source: 'eng', target: 'spa', text: 'hello' });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      source: 'eng',
      target: 'spa',
      original: 'hello',
      result: 'hola',
      translator: 'apertium'
    });
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('http://apertium.test/translate'))).toBe(true);
  });

  it('routes to LibreTranslate when translator is "libretranslate"', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);

      // the pair validator fetches the supported languages before translating
      if (url.includes('/languages')) {
        return Promise.resolve(new Response(JSON.stringify([
          { code: 'en', name: 'English', targets: ['es'] },
          { code: 'es', name: 'Spanish', targets: ['en'] }
        ])));
      }

      return Promise.resolve(new Response(JSON.stringify({ translatedText: 'hola' })));
    });
    const response = await postUnified({ translator: 'libretranslate', source: 'en', target: 'es', text: 'hello' });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      source: 'en',
      target: 'es',
      original: 'hello',
      result: 'hola',
      confidence: undefined,
      alternatives: undefined,
      translator: 'libretranslate'
    });
    expect(fetchMock.mock.calls.some(([url]) => String(url) === 'http://libretranslate.test/translate')).toBe(true);
  });

  it.each([
    {},
    { source: 'en', target: 'es', text: 'hello' },
    { translator: 'deepl', source: 'en', target: 'es', text: 'hello' },
    { translator: 42, source: 'en', target: 'es', text: 'hello' },
    { translator: 'apertium', source: 'en', target: 'es' },
    { translator: 'apertium', source: ' ', target: 'es', text: 'hello' }
  ])('rejects invalid requests: %j', async (body) => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const response = await postUnified(body);

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns 400 with a helpful message when translator is unknown', async () => {
    const response = await postUnified({ translator: 'deepl', source: 'en', target: 'es', text: 'hello' });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'translator must be one of: apertium, libretranslate' });
  });

  it('rejects text longer than 5000 characters', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const response = await postUnified({ translator: 'apertium', source: 'eng', target: 'spa', text: 'x'.repeat(5001) });

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects unknown extra fields', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const response = await postUnified({ translator: 'apertium', source: 'eng', target: 'spa', text: 'hello', unexpected: true });

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('normalizes language codes before validating and translating', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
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
    const response = await postUnified({ translator: 'apertium', source: ' ENG ', target: 'Spa', text: 'hello' });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      source: 'eng',
      target: 'spa',
      original: 'hello',
      result: 'hola',
      translator: 'apertium'
    });
    // the upstream translate call received the normalized pair
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('langpair=eng%7Cspa'))).toBe(true);
  });

  it('returns 502 when the chosen backend fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('unavailable', { status: 503 }));
    const log = vi.spyOn(logger, 'error').mockImplementation(() => logger);
    const response = await postUnified({ translator: 'libretranslate', source: 'en', target: 'es', text: 'hello' });

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'LibreTranslate unavailable' });
    expect(log).toHaveBeenCalled();
  });
});
