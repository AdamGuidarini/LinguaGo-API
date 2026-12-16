import pino from 'pino';

/**
 * Centralized logger. Pretty-prints in development, emits JSON in production
 * so logs are queryable by aggregation tools. Level is controlled by LOG_LEVEL.
 *
 * Reads process.env directly (not via config.ts) so importing this module never
 * triggers env-var validation — test files that don't set APY_URL/LT_URL
 * can still import anything that transitively imports the logger.
 */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  transport: process.env.NODE_ENV !== 'production'
    ? { target: 'pino-pretty', options: { colorize: true, translateTime: 'SYS:HH:MM:ss' } }
    : undefined,
});
