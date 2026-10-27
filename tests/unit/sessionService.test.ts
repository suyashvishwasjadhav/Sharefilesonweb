import { describe, it, expect, beforeEach } from 'vitest';
import { SessionService, redactToken } from '../../src/server/services/sessionService.js';
import { SessionState } from '../../src/shared/constants.js';

describe('SessionService', () => {
  let service: SessionService;

  beforeEach(() => {
    service = new SessionService(500); // 500ms TTL for testing expiry
  });

  it('creates a session with a unique UUID and URL-safe token', () => {
    const session1 = service.createSession('MacBook Pro');
    const session2 = service.createSession('MacBook Pro');

    expect(session1.sessionId).toBeDefined();
    expect(session2.sessionId).toBeDefined();
    expect(session1.sessionId).not.toBe(session2.sessionId);
    expect(session1.token).not.toBe(session2.token);
    expect(session1.status).toBe(SessionState.WAITING);
    expect(session1.senderDeviceName).toBe('MacBook Pro');
  });

  it('verifies a valid token successfully', () => {
    const session = service.createSession('My Mac');
    const result = service.verifyToken(session.token);

    expect(result.valid).toBe(true);
    expect(result.session?.sessionId).toBe(session.sessionId);
  });

  it('returns NOT_FOUND for unknown tokens', () => {
    const result = service.verifyToken('non-existent-token-xyz');
    expect(result.valid).toBe(false);
    expect(result.error).toBe('NOT_FOUND');
  });

  it('detects and marks expired sessions', async () => {
    const session = service.createSession('My Mac');
    // Wait for TTL (500ms) to pass
    await new Promise((r) => setTimeout(r, 550));

    const result = service.verifyToken(session.token);
    expect(result.valid).toBe(false);
    expect(result.error).toBe('EXPIRED');
    expect(result.session?.status).toBe(SessionState.EXPIRED);
  });

  it('revokes a session and prevents further pairing', () => {
    const session = service.createSession('My Mac');
    const revoked = service.revokeSession(session.sessionId);
    expect(revoked).toBe(true);

    const result = service.verifyToken(session.token);
    expect(result.valid).toBe(false);
    expect(result.error).toBe('NOT_FOUND'); // Deleted token mapping

    const fetched = service.getSessionById(session.sessionId);
    expect(fetched?.status).toBe(SessionState.REVOKED);
  });

  it('pairs a session with a receiver device', () => {
    const session = service.createSession('My Mac');
    const paired = service.pairSession(session.token, {
      deviceName: 'Pixel 8',
      socketId: 'sock-123',
    });

    expect(paired).not.toBeNull();
    expect(paired?.status).toBe(SessionState.PAIRED);
    expect(paired?.receiverDeviceName).toBe('Pixel 8');
    expect(paired?.receiverSocketId).toBe('sock-123');
  });

  it('refreshes a session with a new token and renewed TTL', () => {
    const session = service.createSession('My Mac');
    const oldToken = session.token;

    const refreshed = service.refreshToken(session.sessionId);
    expect(refreshed).not.toBeNull();
    expect(refreshed?.token).not.toBe(oldToken);

    // Old token must no longer be valid
    expect(service.verifyToken(oldToken).valid).toBe(false);
    // New token must be valid
    expect(service.verifyToken(refreshed!.token).valid).toBe(true);
  });

  it('safely redacts tokens for logging', () => {
    expect(redactToken('1234567890abcdef')).toBe('1234...cdef');
    expect(redactToken('short')).toBe('***');
    expect(redactToken('')).toBe('***');
  });
});
