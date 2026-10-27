import crypto from 'node:crypto';
import {
  ROOM_CODE_CHARSET,
  ROOM_CODE_LENGTH,
  formatRoomCode,
  normalizeRoomCode,
  isValidRoomCodeFormat,
} from '../../shared/roomCode.js';

export {
  ROOM_CODE_CHARSET,
  ROOM_CODE_LENGTH,
  formatRoomCode,
  normalizeRoomCode,
  isValidRoomCodeFormat,
};

/**
 * Generates a cryptographically random, human-friendly 6-character room code.
 */
export function generateRoomCode(): string {
  const chars: string[] = [];
  const charsetLength = ROOM_CODE_CHARSET.length;

  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    const randomIndex = crypto.randomInt(0, charsetLength);
    chars.push(ROOM_CODE_CHARSET[randomIndex]!);
  }

  return chars.join('');
}
