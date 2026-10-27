import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/server/app.js';

describe('GET /api/health', () => {
  const app = createApp();

  it('returns HTTP 200 with health metadata', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('status');
    expect(['ok', 'degraded']).toContain(res.body.status);
    expect(res.body).toHaveProperty('uptimeSeconds');
    expect(typeof res.body.uptimeSeconds).toBe('number');
    expect(res.body).toHaveProperty('lanAddresses');
    expect(Array.isArray(res.body.lanAddresses)).toBe(true);
    expect(res.body).toHaveProperty('port');
  });

  it('returns 404 for unknown /api endpoint', async () => {
    const res = await request(app).get('/api/non-existent-route');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: 'Endpoint not found',
      code: 'NOT_FOUND',
    });
  });
});
