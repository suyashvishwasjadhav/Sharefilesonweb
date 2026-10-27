import type { Request, Response, NextFunction } from 'express';
import { env } from '../config/env.js';

export function errorHandler(
  err: Error & { status?: number; code?: string },
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const status = err.status || 500;
  const code = err.code || 'INTERNAL_SERVER_ERROR';
  const isDev = env.NODE_ENV === 'development';

  console.error('[ServerError]', err);

  res.status(status).json({
    error: err.message || 'An unexpected internal error occurred',
    code,
    ...(isDev && { stack: err.stack }),
  });
}
