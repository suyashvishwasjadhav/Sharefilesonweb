import { describe, it, expect, beforeEach } from 'vitest';
import {
  generateRoomCode,
  formatRoomCode,
  normalizeRoomCode,
  isValidRoomCodeFormat,
  ROOM_CODE_CHARSET,
  ROOM_CODE_LENGTH,
} from '../../src/server/services/roomCodeService.js';
import { SessionService } from '../../src/server/services/sessionService.js';

describe('RoomCodeService (Phase 13)', () => {
  describe('generateRoomCode', () => {
    it('generates a 6-character room code', () => {
      const code = generateRoomCode();
      expect(code).toHaveLength(ROOM_CODE_LENGTH);
    });

    it('contains only characters from the unambiguous character set', () => {
      for (let i = 0; i < 50; i++) {
        const code = generateRoomCode();
        for (const char of code) {
          expect(ROOM_CODE_CHARSET).toContain(char);
        }
      }
    });

    it('never contains ambiguous characters (0, O, 1, I, L)', () => {
      const forbidden = ['0', 'O', '1', 'I', 'L'];
      for (let i = 0; i < 100; i++) {
        const code = generateRoomCode();
        for (const char of forbidden) {
          expect(code).not.toContain(char);
        }
      }
    });

    it('demonstrates high entropy across 500 consecutive generations with zero collisions', () => {
      const set = new Set<string>();
      for (let i = 0; i < 500; i++) {
        const code = generateRoomCode();
        expect(set.has(code)).toBe(false);
        set.add(code);
      }
      expect(set.size).toBe(500);
    });
  });

  describe('formatRoomCode', () => {
    it('formats a 6-character code with a center dash (XXX-XXX)', () => {
      expect(formatRoomCode('X7K9P2')).toBe('X7K-9P2');
    });

    it('normalizes lowercase characters to uppercase in formatted string', () => {
      expect(formatRoomCode('x7k9p2')).toBe('X7K-9P2');
    });

    it('handles already formatted codes cleanly', () => {
      expect(formatRoomCode('X7K-9P2')).toBe('X7K-9P2');
    });
  });

  describe('normalizeRoomCode', () => {
    it('removes dashes, spaces, and converts to uppercase', () => {
      expect(normalizeRoomCode('x7k-9p2')).toBe('X7K9P2');
      expect(normalizeRoomCode(' x7k 9p2 ')).toBe('X7K9P2');
      expect(normalizeRoomCode('X-7-K-9-P-2')).toBe('X7K9P2');
    });

    it('returns empty string for falsy input', () => {
      expect(normalizeRoomCode('')).toBe('');
    });
  });

  describe('isValidRoomCodeFormat', () => {
    it('returns true for valid 6-character room codes', () => {
      expect(isValidRoomCodeFormat('X7K9P2')).toBe(true);
      expect(isValidRoomCodeFormat('x7k-9p2')).toBe(true);
      expect(isValidRoomCodeFormat('234567')).toBe(true);
    });

    it('returns false for invalid lengths', () => {
      expect(isValidRoomCodeFormat('X7K9P')).toBe(false);
      expect(isValidRoomCodeFormat('X7K9P22')).toBe(false);
      expect(isValidRoomCodeFormat('')).toBe(false);
    });

    it('returns false when containing ambiguous or special characters', () => {
      expect(isValidRoomCodeFormat('07K9P2')).toBe(false); // contains 0
      expect(isValidRoomCodeFormat('O7K9P2')).toBe(false); // contains O
      expect(isValidRoomCodeFormat('17K9P2')).toBe(false); // contains 1
      expect(isValidRoomCodeFormat('I7K9P2')).toBe(false); // contains I
      expect(isValidRoomCodeFormat('L7K9P2')).toBe(false); // contains L
      expect(isValidRoomCodeFormat('X7K@P2')).toBe(false); // contains @
    });
  });

  describe('SessionService Room Code Integration', () => {
    let sessionService: SessionService;

    beforeEach(() => {
      sessionService = new SessionService(500); // 500ms TTL for testing
    });

    it('assigns a unique 6-character roomCode on session creation', () => {
      const session = sessionService.createSession('MacBook Pro');
      expect(session.roomCode).toBeDefined();
      expect(session.roomCode).toHaveLength(6);
      expect(isValidRoomCodeFormat(session.roomCode)).toBe(true);
    });

    it('looks up a session by room code case-insensitively and with dashes', () => {
      const session = sessionService.createSession('MacBook Pro');
      const rawCode = session.roomCode;
      const formattedWithDash = `${rawCode.slice(0, 3)}-${rawCode.slice(3)}`.toLowerCase();

      const result = sessionService.verifyRoomCode(formattedWithDash);
      expect(result.valid).toBe(true);
      expect(result.session?.sessionId).toBe(session.sessionId);
      expect(result.session?.roomCode).toBe(session.roomCode);
    });

    it('returns NOT_FOUND for unknown room codes', () => {
      const result = sessionService.verifyRoomCode('ZZZZZZ');
      expect(result.valid).toBe(false);
      expect(result.error).toBe('NOT_FOUND');
    });

    it('returns EXPIRED when session lifetime has elapsed', async () => {
      const session = sessionService.createSession('MacBook Pro');
      await new Promise((resolve) => setTimeout(resolve, 550));

      const result = sessionService.verifyRoomCode(session.roomCode);
      expect(result.valid).toBe(false);
      expect(result.error).toBe('EXPIRED');
    });

    it('revokes a session and prevents further lookup via room code', () => {
      const session = sessionService.createSession('MacBook Pro');
      sessionService.revokeSession(session.sessionId);

      const result = sessionService.verifyRoomCode(session.roomCode);
      expect(result.valid).toBe(false);
      expect(result.error).toBe('NOT_FOUND');

      const fetched = sessionService.getSessionById(session.sessionId);
      expect(fetched?.status).toBe('revoked');
    });

    it('updates roomCode mapping when session is refreshed', () => {
      const session = sessionService.createSession('MacBook Pro');
      const oldCode = session.roomCode;

      const refreshed = sessionService.refreshToken(session.sessionId);
      expect(refreshed).not.toBeNull();
      expect(refreshed!.roomCode).not.toBe(oldCode);

      // Old code is invalid
      expect(sessionService.verifyRoomCode(oldCode).valid).toBe(false);

      // New code resolves correctly
      expect(sessionService.verifyRoomCode(refreshed!.roomCode).valid).toBe(true);
    });
  });
});
