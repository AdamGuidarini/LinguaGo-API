import { UpstreamError } from '../../errors.ts';
import { logger } from '../../logger.ts';

export class HttpClient {
  protected readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly service: string;

  constructor(
    baseUrl: string,
    timeoutMs = 10_000,
    service = 'Upstream',
  ) {
    this.baseUrl = baseUrl;
    this.timeoutMs = timeoutMs;
    this.service = service;
  }

  protected async get<T>(path: string, params?: Record<string, string>): Promise<T> {
    const query = params ? `?${new URLSearchParams(params)}` : '';

    return this.request<T>(`${path}${query}`);
  }

  protected async post<T>(path: string, body: unknown, timeoutMs?: number): Promise<T> {
    return this.request<T>(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }, timeoutMs);
  }

  private async request<T>(path: string, init: RequestInit = {}, timeoutMs = this.timeoutMs): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const start = performance.now();
    let r: Response;

    try {
      r = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      logger.warn({
        service: this.service,
        method: init.method ?? 'GET',
        url,
        durationMs: Math.round(performance.now() - start),
      }, 'Upstream request failed');
      if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
        throw new UpstreamError(`Request to ${url} timed out after ${timeoutMs}ms`, {
          service: this.service,
          timeout: true,
          cause: error
        });
      }

      throw new UpstreamError(error instanceof Error ? error.message : String(error), {
        service: this.service,
        cause: error
      });
    }

    if (!r.ok) {
      logger.warn({
        service: this.service,
        method: init.method ?? 'GET',
        url,
        status: r.status,
        durationMs: Math.round(performance.now() - start),
      }, 'Upstream responded with error status');

      throw new UpstreamError(`${init.method ?? 'GET'} ${url} responded ${r.status}`, {
        service: this.service,
        upstreamStatus: r.status
      });
    }

    logger.debug({
      service: this.service,
      method: init.method ?? 'GET',
      url,
      status: r.status,
      durationMs: Math.round(performance.now() - start),
    }, 'Upstream request completed');

    try {
      return (await r.json()) as T;
    } catch (error) {
      throw new UpstreamError(`Invalid JSON in response from ${url}`, {
        service: this.service,
        cause: error
      });
    }
  }
}
