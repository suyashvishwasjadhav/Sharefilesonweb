import { describe, it, expect } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createApp } from '../../src/server/app.js';
import { createRateLimiter } from '../../src/server/middleware/rateLimiter.js';
import { errorHandler } from '../../src/server/middleware/errorHandler.js';

describe('Security Headers & Rate Limiting', () => {
  const app = createApp();

  it('sets required security headers on all responses', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
  });

  it('rate limiter triggers HTTP 429 when max requests exceeded', async () => {
    const testApp = express();
    const limiter = createRateLimiter({
      windowMs: 1000,
      maxRequests: 3,
      message: 'Rate limit hit',
    });

    testApp.get('/test-rate', limiter, (_req, res) => {
      res.json({ ok: true });
    });

    // 3 allowed requests
    const res1 = await request(testApp).get('/test-rate');
    const res2 = await request(testApp).get('/test-rate');
    const res3 = await request(testApp).get('/test-rate');
    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
    expect(res3.status).toBe(200);

    // 4th request must be blocked
    const res4 = await request(testApp).get('/test-rate');
    expect(res4.status).toBe(429);
    expect(res4.body.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(res4.body.error).toBe('Rate limit hit');
  });

  it('errorHandler intercepts uncaught exceptions and formats JSON', async () => {
    const testApp = express();
    testApp.get('/error-test', () => {
      throw new Error('Explosive test failure');
    });
    testApp.use(errorHandler);

    const res = await request(testApp).get('/error-test');
    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Explosive test failure');
    expect(res.body.code).toBe('INTERNAL_SERVER_ERROR');
  });
});
