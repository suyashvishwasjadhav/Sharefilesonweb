import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/server/app.js';
import { sessionService } from '../../src/server/services/sessionService.js';

describe('Session REST API', () => {
  const app = createApp();

  beforeEach(() => {
    sessionService.clear();
  });

  it('POST /api/sessions creates a session with pairing URL', async () => {
    const res = await request(app)
      .post('/api/sessions')
      .send({ deviceName: 'MacBook Air' });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('sessionId');
    expect(res.body).toHaveProperty('token');
    expect(res.body).toHaveProperty('joinUrl');
    expect(res.body).toHaveProperty('expiresAt');
    expect(res.body).toHaveProperty('lanAddress');
    expect(res.body.joinUrl).toContain(`/join?token=${res.body.token}`);
  });

  it('GET /api/sessions/:token/verify verifies an active token', async () => {
    const createRes = await request(app)
      .post('/api/sessions')
      .send({ deviceName: 'MacBook Air' });

    const token = createRes.body.token;

    const verifyRes = await request(app).get(`/api/sessions/${token}/verify`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.sessionId).toBe(createRes.body.sessionId);
    expect(verifyRes.body.status).toBe('waiting');
    expect(verifyRes.body.senderDeviceName).toBe('MacBook Air');
  });

  it('GET /api/sessions/:token/verify returns 404 for invalid token', async () => {
    const res = await request(app).get('/api/sessions/invalid-token-12345/verify');
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('SESSION_NOT_FOUND');
  });

  it('POST /api/sessions/:id/revoke immediately invalidates the session', async () => {
    const createRes = await request(app)
      .post('/api/sessions')
      .send({ deviceName: 'MacBook Air' });

    const { sessionId, token } = createRes.body;

    const revokeRes = await request(app).post(`/api/sessions/${sessionId}/revoke`);
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.success).toBe(true);

    // Verify token should now fail
    const verifyRes = await request(app).get(`/api/sessions/${token}/verify`);
    expect(verifyRes.status).toBe(404);
  });

  it('POST /api/sessions/:id/refresh issues a new token', async () => {
    const createRes = await request(app)
      .post('/api/sessions')
      .send({ deviceName: 'MacBook Air' });

    const { sessionId, token: oldToken } = createRes.body;

    const refreshRes = await request(app).post(`/api/sessions/${sessionId}/refresh`);
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.token).not.toBe(oldToken);
    expect(refreshRes.body.joinUrl).toContain(refreshRes.body.token);

    // Old token should fail
    const oldVerify = await request(app).get(`/api/sessions/${oldToken}/verify`);
    expect(oldVerify.status).toBe(404);

    // New token should succeed
    const newVerify = await request(app).get(`/api/sessions/${refreshRes.body.token}/verify`);
    expect(newVerify.status).toBe(200);
  });

  it('GET /api/sessions/code/:code verifies an active session by human-friendly room code', async () => {
    const createRes = await request(app)
      .post('/api/sessions')
      .send({ deviceName: 'MacBook Pro' });

    expect(createRes.status).toBe(201);
    expect(createRes.body).toHaveProperty('roomCode');
    const roomCode = createRes.body.roomCode;
    expect(roomCode).toHaveLength(6);

    // Verify with formatted room code (lowercase + dash)
    const formatted = `${roomCode.slice(0, 3)}-${roomCode.slice(3)}`.toLowerCase();
    const codeRes = await request(app).get(`/api/sessions/code/${formatted}`);

    expect(codeRes.status).toBe(200);
    expect(codeRes.body.sessionId).toBe(createRes.body.sessionId);
    expect(codeRes.body.token).toBe(createRes.body.token);
    expect(codeRes.body.roomCode).toBe(roomCode);
    expect(codeRes.body.status).toBe('waiting');
  });

  it('GET /api/sessions/code/:code returns 404 for unknown room codes', async () => {
    const res = await request(app).get('/api/sessions/code/ZZZ-999');
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('SESSION_NOT_FOUND');
  });
});
