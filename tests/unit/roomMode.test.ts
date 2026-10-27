import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { SessionService } from '../../src/server/services/sessionService.js';
import { createApp } from '../../src/server/app.js';
import { sessionService } from '../../src/server/services/sessionService.js';

describe('Phase 18: Admin-Controlled Room vs Open Room Mode Engine', () => {
  describe('SessionService Room Mode Management', () => {
    let service: SessionService;

    beforeEach(() => {
      service = new SessionService(10000);
    });

    it('initializes new sessions with default "admin" mode', () => {
      const session = service.createSession('MacBook Pro');
      expect(session.mode).toBe('admin');

      const fetched = service.getSessionById(session.sessionId);
      expect(fetched?.mode).toBe('admin');
    });

    it('transitions room mode from "admin" to "open" and back', () => {
      const session = service.createSession('MacBook Pro');
      expect(session.mode).toBe('admin');

      // Switch to Open
      const switchedToOpen = service.setSessionMode(session.sessionId, 'open');
      expect(switchedToOpen).toBe(true);
      expect(service.getSessionById(session.sessionId)?.mode).toBe('open');

      // Switch back to Admin
      const switchedToAdmin = service.setSessionMode(session.sessionId, 'admin');
      expect(switchedToAdmin).toBe(true);
      expect(service.getSessionById(session.sessionId)?.mode).toBe('admin');
    });

    it('returns false when setting mode on non-existent or revoked session', () => {
      expect(service.setSessionMode('non-existent-session-id', 'open')).toBe(false);

      const session = service.createSession('MacBook Pro');
      service.revokeSession(session.sessionId);
      expect(service.setSessionMode(session.sessionId, 'open')).toBe(false);
    });

    it('preserves current room mode when session token is refreshed', () => {
      const session = service.createSession('MacBook Pro');
      service.setSessionMode(session.sessionId, 'open');

      const refreshed = service.refreshToken(session.sessionId);
      expect(refreshed?.mode).toBe('open');
    });
  });

  describe('REST API Room Mode Integration', () => {
    const app = createApp();

    beforeEach(() => {
      sessionService.clear();
    });

    it('POST /api/sessions returns initial mode "admin"', async () => {
      const res = await request(app)
        .post('/api/sessions')
        .send({ deviceName: 'MacBook Pro' });

      expect(res.status).toBe(201);
      expect(res.body.mode).toBe('admin');
    });

    it('GET /api/sessions/:token/verify returns the room mode', async () => {
      const createRes = await request(app)
        .post('/api/sessions')
        .send({ deviceName: 'MacBook Pro' });

      const { sessionId, token } = createRes.body;

      // Verify initial mode
      const verifyRes = await request(app).get(`/api/sessions/${token}/verify`);
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.mode).toBe('admin');

      // Change mode to open
      await request(app)
        .patch(`/api/sessions/${sessionId}/mode`)
        .send({ mode: 'open' });

      // Re-verify returns updated mode
      const reVerifyRes = await request(app).get(`/api/sessions/${token}/verify`);
      expect(reVerifyRes.status).toBe(200);
      expect(reVerifyRes.body.mode).toBe('open');
    });

    it('PATCH /api/sessions/:id/mode updates mode and rejects invalid modes', async () => {
      const createRes = await request(app)
        .post('/api/sessions')
        .send({ deviceName: 'MacBook Pro' });

      const { sessionId } = createRes.body;

      // Valid update to open
      const patchRes = await request(app)
        .patch(`/api/sessions/${sessionId}/mode`)
        .send({ mode: 'open' });

      expect(patchRes.status).toBe(200);
      expect(patchRes.body.success).toBe(true);
      expect(patchRes.body.mode).toBe('open');

      // Invalid mode
      const invalidRes = await request(app)
        .patch(`/api/sessions/${sessionId}/mode`)
        .send({ mode: 'invalid_mode' });

      expect(invalidRes.status).toBe(400);
      expect(invalidRes.body.code).toBe('INVALID_MODE');

      // Non-existent session
      const notFoundRes = await request(app)
        .patch('/api/sessions/unknown-session-id/mode')
        .send({ mode: 'admin' });

      expect(notFoundRes.status).toBe(404);
      expect(notFoundRes.body.code).toBe('SESSION_NOT_FOUND');
    });
  });
});
