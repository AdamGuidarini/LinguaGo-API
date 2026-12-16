// Regression coverage for audit-logging: access logging of rejected requests,
// rate-limit rejection events, header redaction, and upstream URL redaction.
import type { Server } from 'node:http';
import pino from 'pino';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { logger } from './logger.ts';
import { postJson, sendRequest, startTestServer, stopTestServer } from './test-utils.ts';

const streamSym = pino.symbols.streamSym as symbol;

/** Swaps the logger's output stream for an in-memory one during fn, returns captured serialized lines. */
async function captureLogLines(fn: () => Promise<void>): Promise<string[]> {
  const lines: string[] = [];
  const target = logger as unknown as Record<symbol, unknown>;
  const original = target[streamSym];

  target[streamSym] = { write: (s: string) => {
    lines.push(s);

    return true;
  } };

  try {
    await fn();
    // pino-http logs on response 'finish', which can land after fetch resolves
    await new Promise((r) => setTimeout(r, 100));
  } finally {
    target[streamSym] = original;
  }

  return lines;
}

describe('audit logging smoke', () => {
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

  it('access log covers requests rejected by the body parser are still access-logged (pinoHttp is first)', async () => {
    const info = vi.spyOn(logger, 'info').mockImplementation(() => logger);
    const response = await postJson(baseUrl, '/translate', '{not json');

    expect(response.status).toBe(400);
    // pino-http logs on response 'finish', which can land after fetch resolves
    await new Promise((r) => setTimeout(r, 100));
    const accessLog = info.mock.calls.find(
      ([obj]) => typeof obj === 'object' && obj !== null &&
        (obj as { res?: { statusCode?: number } }).res?.statusCode === 400
    );

    expect(accessLog).toBeDefined();
    expect(accessLog?.[1]).toBe('request completed');
  });

  it('rate-limit rejections emit a warn event naming the limiter', async () => {
    const { rateLimitExceededHandler } = await import('./rate-limiters.ts');
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => logger);
    const handler = rateLimitExceededHandler('general');
    const req = { method: 'GET', path: '/translate', ip: '127.0.0.1' } as never;
    const res = {
      status(code: number) {
        expect(code).toBe(429);

        return this;
      },
      json(body: unknown) {expect(body).toEqual({ error: 'Too many requests, please try again later.' });}
    } as never;
    const options = { statusCode: 429, message: { error: 'Too many requests, please try again later.' } } as never;

    const next = vi.fn() as never;

    handler(req, res, next, options);

    expect(next).not.toHaveBeenCalled();

    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0][0]).toMatchObject({ limiter: 'general', path: '/translate', ip: '127.0.0.1' });
    expect(warn.mock.calls[0][1]).toBe('Rate limit exceeded');
  });

  it('authorization and cookie headers are redacted from the serialized access log', async () => {
    const lines = await captureLogLines(async () => {
      const response = await sendRequest(`${baseUrl}/translators`, {
        headers: { authorization: 'Bearer secret-token', cookie: 'session=abc123' }
      });

      expect(response.status).toBe(200);
    });
    const accessLines = lines.filter((l) => l.includes('request completed'));

    expect(accessLines.length).toBeGreaterThan(0);
    const joined = accessLines.join('\n');

    expect(joined).toContain('[Redacted]');
    expect(joined).not.toContain('secret-token');
    expect(joined).not.toContain('abc123');
  });

  it('HttpClient never logs or throws the `q` param', async () => {
    const { HttpClient } = await import('./TranslationClients/HttpClient/HttpClient.ts');

    class TestClient extends HttpClient {
      doGet<T>(path: string, params?: Record<string, string>) {
        return this.get<T>(path, params);
      }
    }

    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => logger);
    const debug = vi.spyOn(logger, 'debug').mockImplementation(() => logger);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    })));

    const err = await new TestClient('http://engine.test')
      .doGet('/translate', { langpair: 'eng|spa', q: 'super secret text' })
      .catch((e: Error) => e);

    expect(err.message).toContain('responded 500');
    expect(err.message).not.toContain('super secret text');
    const logged = JSON.stringify([...warn.mock.calls, ...debug.mock.calls]);

    expect(logged).not.toContain('super secret text');
    expect(logged).toContain('langpair'); // non-sensitive params are kept
    vi.unstubAllGlobals();
  });
});
