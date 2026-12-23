import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from './config.ts';
import { HttpError } from './errors.ts';

/**
 * Shared-secret guard: requests must carry a valid `X-API-Key` header.
 * Not user authentication — one key is shared by all clients and any key
 * shipped in a browser extension can be extracted. It raises the bar against
 * drive-by scraping; the rate limiters do the rest.
 *
 * Rejections go to the central error handler as HttpError(401), which already
 * audit-logs method/path/ip and shapes the JSON response — so this middleware
 * never builds a response itself and never logs the key value.
 */
export function apiKeyGuard(req: Request, _res: Response, next: NextFunction): void {
  // Health probes, CORS preflights, and the docs UI carry no credentials.
  // (Preflights are usually already answered by the cors middleware upstream.)
  if (req.path === '/health' || req.method === 'OPTIONS' ||
      req.path === '/api-docs' || req.path.startsWith('/docs')) {
    next();

    return;
  }

  if (config.apiKeys.length === 0) { // guard disabled; see config.ts note
    next();

    return;
  }

  const candidate = req.get('X-API-Key'); // header lookup is case-insensitive

  // Same message for missing and wrong keys — don't reveal which failed.
  if (!candidate || !isValidKey(candidate)) {
    next(new HttpError(401, 'Missing or invalid API key'));

    return;
  }

  next();
}

// Digests precomputed once at module load. Hashing first + timingSafeEqual
// avoids two leaks of plain `===`: it short-circuits on the first differing
// byte (timing side channel), and timingSafeEqual throws on unequal-length
// inputs — digests are always the same length. The network noise makes the
// timing signal weak, but this is cheap to get right.
const keyDigests = config.apiKeys.map((key) => createHash('sha256').update(key).digest());

function isValidKey(candidate: string): boolean {
  const candidateDigest = createHash('sha256').update(candidate).digest();

  return keyDigests.some((digest) => timingSafeEqual(digest, candidateDigest));
}