import type { Request, Response, NextFunction } from 'express';

/**
 * Security headers middleware tailored for an offline local network utility
 */
export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  // Prevent MIME-sniffing
  res.setHeader('X-Content-Type-Options', 'nosniff');

  // Prevent framing / clickjacking
  res.setHeader('X-Frame-Options', 'DENY');

  // Protect referrer leakage
  res.setHeader('Referrer-Policy', 'no-referrer');

  // Cross-origin isolation
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');

  // Content Security Policy allowing local assets, media, data URLs for QR codes, and WebSockets
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob: data: https:; connect-src 'self' ws: wss: http: https:; font-src 'self'; object-src 'none'; frame-ancestors 'none';",
  );

  next();
}
