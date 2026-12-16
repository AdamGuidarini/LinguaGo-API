import rateLimit from 'express-rate-limit';
import type { RateLimitExceededEventHandler } from 'express-rate-limit';
import { config } from './config.ts';
import { logger } from './logger.ts';

/**
 * Handler for rejected (rate-limited) requests: emits a warn-level audit
 * event naming the limiter that tripped, then sends the standard 429
 * response. Rejections are exactly what an audit log needs to capture, and
 * the limiter's default handler logs nothing.
 * @param limiter Name of the limiter, recorded in the log event
 * @returns An express-rate-limit handler for that limiter
 */
export function rateLimitExceededHandler(limiter: string): RateLimitExceededEventHandler {
  return (req, res, _next, options) => {
    logger.warn(
      { limiter, method: req.method, path: req.path, ip: req.ip },
      'Rate limit exceeded'
    );
    res.status(options.statusCode).json(options.message);
  };
}

/**
 * Rate limiter for translation endpoints, shared by index.ts and the
 * route files under src/paths/ so every translation route gets the same
 * limit from a single definition.
 */
export const translateLimiter = rateLimit({
  windowMs: config.translationLimitWindow,
  limit: config.translationRateLimit,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many translation requests, please wait and try again.' },
  handler: rateLimitExceededHandler('translation')
});
