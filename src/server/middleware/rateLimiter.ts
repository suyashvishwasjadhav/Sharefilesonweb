import type { Request, Response, NextFunction } from 'express';

interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  message?: string;
  keyGenerator?: (req: Request) => string;
}

interface RequestRecord {
  timestamps: number[];
}

export function createRateLimiter(options: RateLimitOptions) {
  const {
    windowMs,
    maxRequests,
    message = 'Too many requests. Please wait a moment before trying again.',
    keyGenerator = (req: Request) => req.ip || req.socket.remoteAddress || 'unknown_client',
  } = options;

  const hits = new Map<string, RequestRecord>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const key = keyGenerator(req);
    const now = Date.now();
    const record = hits.get(key) || { timestamps: [] };

    // Prune timestamps older than windowMs
    record.timestamps = record.timestamps.filter((t) => now - t < windowMs);

    if (record.timestamps.length >= maxRequests) {
      res.status(429).json({
        error: message,
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfterSec: Math.ceil((record.timestamps[0] + windowMs - now) / 1000),
      });
      return;
    }

    record.timestamps.push(now);
    hits.set(key, record);
    next();
  };
}
