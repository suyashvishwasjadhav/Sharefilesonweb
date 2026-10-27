import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/server/app.js';
import { sessionService } from '../../src/server/services/sessionService.js';
import { tunnelService } from '../../src/server/services/tunnelService.js';
import { bruteForceLockoutManager } from '../../src/server/middleware/bruteForceLockout.js';
import type { Express } from 'express';

describe('Phase 23: Internet Mode Security, IP Throttling & Anti-Abuse Protection', () => {
  let app: Express;

  beforeEach(() => {
    app = createApp();
    bruteForceLockoutManager.reset();
  });

  afterEach(async () => {
    await tunnelService.stopTunnel();
    tunnelService.setIdleTimeout(15 * 60 * 1000);
    bruteForceLockoutManager.reset();
  });

  describe('Room Code Brute-Force Lockout Defense', () => {
    it('locks out an IP for 15 minutes after 5 consecutive failed room code entries', async () => {
      const attackingIp = '198.51.100.99';

      // 4 failed attempts should return HTTP 404 with remaining attempts message
      for (let i = 1; i <= 4; i++) {
        const res = await request(app)
          .get('/api/sessions/code/INVALID')
          .set('x-forwarded-for', attackingIp);

        expect(res.status).toBe(404);
        expect(res.body.code).toBe('SESSION_NOT_FOUND');
        expect(res.body.error).toContain(`${5 - i} attempts remaining before lockout`);
      }

      // 5th failed attempt triggers HTTP 429 and LOCKOUT_ACTIVE
      const res5 = await request(app)
        .get('/api/sessions/code/INVALID')
        .set('x-forwarded-for', attackingIp);

      expect(res5.status).toBe(429);
      expect(res5.body.code).toBe('LOCKOUT_ACTIVE');
      expect(res5.header['retry-after']).toBeDefined();
      expect(res5.body.error).toContain('IP locked out for 15 minutes');

      // 6th attempt is blocked immediately by middleware before route handler
      const res6 = await request(app)
        .get('/api/sessions/code/SOMEOTHERCODE')
        .set('x-forwarded-for', attackingIp);

      expect(res6.status).toBe(429);
      expect(res6.body.code).toBe('LOCKOUT_ACTIVE');

      // A different IP is unaffected and can still query
      const innocentRes = await request(app)
        .get('/api/sessions/code/INVALID')
        .set('x-forwarded-for', '203.0.113.1');

      expect(innocentRes.status).toBe(404);
      expect(innocentRes.body.error).toContain('4 attempts remaining before lockout');
    });

    it('clears failed counter upon a successful room code verification', async () => {
      const userIp = '192.0.2.77';
      const session = sessionService.createSession('Host Mac');

      // 2 failed attempts
      await request(app).get('/api/sessions/code/WRONG1').set('x-forwarded-for', userIp);
      await request(app).get('/api/sessions/code/WRONG2').set('x-forwarded-for', userIp);

      // 1 successful attempt
      const successRes = await request(app)
        .get(`/api/sessions/code/${session.roomCode}`)
        .set('x-forwarded-for', userIp);

      expect(successRes.status).toBe(200);
      expect(successRes.body.sessionId).toBe(session.sessionId);

      // Now failed attempts are reset back to 5
      const postSuccessRes = await request(app)
        .get('/api/sessions/code/WRONG3')
        .set('x-forwarded-for', userIp);

      expect(postSuccessRes.status).toBe(404);
      expect(postSuccessRes.body.error).toContain('4 attempts remaining before lockout');
    });
  });

  describe('Public Bandwidth Safeguards (2 GB Cap in Internet Mode)', () => {
    it('rejects file transfers exceeding 2 GB with HTTP 413 when Internet Mode is active', async () => {
      const session = sessionService.createSession('Host Mac');

      // Manually set tunnel service to active to simulate Internet Mode
      const mockTunnel = tunnelService as unknown as Record<string, unknown>;
      mockTunnel.publicUrl = 'https://mocked-tunnel.trycloudflare.com';
      mockTunnel.process = { kill: () => {} };

      expect(tunnelService.getStatus().active).toBe(true);

      // Attempt transfer of 3 GB file in Internet Mode
      const threeGbBytes = 3 * 1024 * 1024 * 1024;
      const res = await request(app)
        .post('/api/transfers/offer')
        .send({
          sessionId: session.sessionId,
          token: session.token,
          fileName: 'large_backup.iso',
          fileSize: threeGbBytes,
          fileType: 'application/octet-stream',
        });

      expect(res.status).toBe(413);
      expect(res.body.code).toBe('FILE_TOO_LARGE_FOR_INTERNET');
      expect(res.body.error).toContain('2 GB maximum limit for Internet Mode');

      // A file under 2 GB (e.g. 50 MB) succeeds in Internet Mode
      const fiftyMbBytes = 50 * 1024 * 1024;
      const validRes = await request(app)
        .post('/api/transfers/offer')
        .send({
          sessionId: session.sessionId,
          token: session.token,
          fileName: 'presentation.pdf',
          fileSize: fiftyMbBytes,
          fileType: 'application/pdf',
        });

      expect(validRes.status).toBe(201);
      expect(validRes.body.transferId).toBeDefined();
    });

    it('allows 3 GB files when in Local Wi-Fi mode', async () => {
      const session = sessionService.createSession('Host Mac');
      await tunnelService.stopTunnel();
      expect(tunnelService.getStatus().active).toBe(false);

      const threeGbBytes = 3 * 1024 * 1024 * 1024;
      const res = await request(app)
        .post('/api/transfers/offer')
        .send({
          sessionId: session.sessionId,
          token: session.token,
          fileName: '4k_video.mp4',
          fileSize: threeGbBytes,
          fileType: 'video/mp4',
        });

      expect(res.status).toBe(201);
      expect(res.body.transferId).toBeDefined();
    });
  });

  describe('Idle Auto-Termination', () => {
    it('collapses tunnel after configured idle timeout elapses with no activity', async () => {
      // Configure short idle timeout of 500ms
      tunnelService.setIdleTimeout(500);

      let wasNotified = false;
      const unsubscribe = tunnelService.onStateChange((state) => {
        if (!state.active) {
          wasNotified = true;
        }
      });

      // Simulate tunnel running
      const mockTunnel = tunnelService as unknown as Record<string, unknown>;
      mockTunnel.publicUrl = 'https://idle-test.trycloudflare.com';
      mockTunnel.process = { kill: () => {} };
      mockTunnel.lastActivityTime = Date.now();
      (mockTunnel.startIdleWatchdog as () => void).call(tunnelService);

      expect(tunnelService.getStatus().active).toBe(true);

      // Wait for watchdog to trip after 500ms idle
      await new Promise((resolve) => setTimeout(resolve, 2500));

      expect(tunnelService.getStatus().active).toBe(false);
      expect(wasNotified).toBe(true);

      unsubscribe();
    });
  });
});
