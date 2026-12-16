import type { Server } from 'node:http';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.ts';
import { sendRequest, startTestServer, stopTestServer } from '../test-utils.ts';

describe('GET /languages', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    ({ server, baseUrl } = await startTestServer());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await stopTestServer(server);
  });

  it('returns the languages and pairs from Apertium', async () => {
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

      return Promise.resolve(new Response(JSON.stringify({ eng: 'English', spa: 'Spanish' })));
    });
    const response = await sendRequest(`${baseUrl}/languages?translator=apertium`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([
      { code: 'eng', name: 'English', targets: ['spa'] },
      { code: 'spa', name: 'Spanish', targets: ['eng'] }
    ]);
    expect(String(fetchMock.mock.calls[0][0])).toContain('http://apertium.test/listPairs');
  });

  it('returns the languages from LibreTranslate', async () => {
    const languages = [
      { code: 'en', name: 'English', targets: ['es'] },
      { code: 'es', name: 'Spanish', targets: ['en'] }
    ];
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(languages))
    );
    const response = await sendRequest(`${baseUrl}/languages?translator=libretranslate`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(languages);
    expect(String(fetchMock.mock.calls[0][0])).toBe('http://libretranslate.test/languages');
  });

  it('returns 400 with a helpful message when translator is unknown', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const response = await sendRequest(`${baseUrl}/languages?translator=deepl`);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'translator must be one of: apertium, libretranslate' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns 400 when translator is missing', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const response = await sendRequest(`${baseUrl}/languages`);

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns 502 with a generic message when the backend fails, without leaking internals', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('unavailable', { status: 503 }));
    const log = vi.spyOn(logger, 'error').mockImplementation(() => logger);
    const response = await sendRequest(`${baseUrl}/languages?translator=libretranslate`);

    expect(response.status).toBe(502);
    const body = await response.json();
    expect(body).toEqual({ error: 'LibreTranslate unavailable' });
    expect(JSON.stringify(body)).not.toContain('libretranslate.test');
    expect(log).toHaveBeenCalled();
  });

  it('returns 504 when the backend times out', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new DOMException('The operation timed out', 'TimeoutError'));
    const log = vi.spyOn(logger, 'error').mockImplementation(() => logger);
    const response = await sendRequest(`${baseUrl}/languages?translator=apertium`);

    expect(response.status).toBe(504);
    expect(await response.json()).toEqual({ error: 'Apertium timed out' });
    expect(log).toHaveBeenCalled();
  });
});
