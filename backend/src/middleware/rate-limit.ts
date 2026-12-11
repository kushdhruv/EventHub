import type { NextFunction, Request, Response } from 'express';
import type { Clock } from '../shared/clock/clock';

interface RateBucket {
  count: number;
  resetAtMs: number;
}

export interface RateLimiterOptions {
  clock: Clock;
  windowMs: number;
  maxRequests: number;
  keyGenerator?: (req: Request) => string;
}

export function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, RateBucket>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const nowMs = options.clock.now().getTime();
    const key = options.keyGenerator
      ? options.keyGenerator(req)
      : req.ip || req.socket.remoteAddress || 'unknown';

    let bucket = buckets.get(key);
    if (!bucket || nowMs >= bucket.resetAtMs) {
      bucket = {
        count: 0,
        resetAtMs: nowMs + options.windowMs,
      };
      buckets.set(key, bucket);
    }

    bucket.count += 1;

    if (bucket.count > options.maxRequests) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((bucket.resetAtMs - nowMs) / 1000),
      );
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests, please try again later',
        },
        requestId: req.requestId,
      });
      return;
    }

    // Periodically prune expired buckets to keep memory bounded
    if (buckets.size > 10_000) {
      for (const [k, b] of buckets.entries()) {
        if (nowMs >= b.resetAtMs) {
          buckets.delete(k);
        }
      }
    }

    next();
  };
}
