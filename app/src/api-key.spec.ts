import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sendRequest, startTestServer, stopTestServer } from './test-utils.ts';

describe('API key guard', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    // Two keys, to prove multi-key rotation works. startTestServer pins
    // API_KEYS to empty for every other spec file, so the guard stays
    // disabled there and the existing suite is unaffected.
    ({ server, baseUrl } = await startTestServer({ API_KEYS: 'test-key,second-key' }));
  });

  afterAll(async () => {
    await stopTestServer(server);
  });

  it('rejects requests without the header', async () => {
    const response = await sendRequest(`${baseUrl}/translators`);

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'Missing or invalid API key' });
  });

  it('rejects a wrong key with the same message as a missing one', async () => {
    const response = await sendRequest(`${baseUrl}/translators`, {
      headers: { 'X-API-Key': 'nope' }
    });

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'Missing or invalid API key' });
  });

  it('accepts a valid key', async () => {
    const response = await sendRequest(`${baseUrl}/translators`, {
      headers: { 'X-API-Key': 'test-key' }
    });

    expect(response.status).toBe(200);
    expect(Array.isArray(await response.json())).toBe(true);
  });

  it('accepts the second configured key (rotation)', async () => {
    const response = await sendRequest(`${baseUrl}/translators`, {
      headers: { 'X-API-Key': 'second-key' }
    });

    expect(response.status).toBe(200);
  });

  it('protects the root endpoint, matching the OpenAPI doc', async () => {
    const withoutKey = await sendRequest(`${baseUrl}/`);
    expect(withoutKey.status).toBe(401);

    const withKey = await sendRequest(`${baseUrl}/`, {
      headers: { 'X-API-Key': 'test-key' }
    });
    expect(withKey.status).toBe(200);
  });

  it('leaves /health open', async () => {
    const response = await sendRequest(`${baseUrl}/health`);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('ok');
  });

  it('leaves /api-docs open', async () => {
    const response = await sendRequest(`${baseUrl}/api-docs`);

    expect(response.status).toBe(200);
  });

  it('leaves /docs open', async () => {
    const response = await sendRequest(`${baseUrl}/docs`);

    expect(response.status).not.toBe(401);
  });

  it('leaves CORS preflights (OPTIONS) open', async () => {
    const response = await sendRequest(`${baseUrl}/translators`, { method: 'OPTIONS' });

    expect(response.status).not.toBe(401);
  });
});
