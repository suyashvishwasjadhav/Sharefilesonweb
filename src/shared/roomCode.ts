/**
 * High-entropy, unambiguous character set for human-entered codes.
 * Excludes easily confusable characters:
 * - 0 and O
 * - 1, I, and L
 * Total: 31 characters -> 31^6 = 887,503,681 combinations.
 */
export const ROOM_CODE_CHARSET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 6;

/**
 * Formats a 6-character code with a center dash for readability: e.g. "X7K-9P2".
 */
export function formatRoomCode(code: string): string {
  const normalized = normalizeRoomCode(code);
  if (normalized.length !== ROOM_CODE_LENGTH) {
    return code.trim().toUpperCase();
  }
  return `${normalized.slice(0, 3)}-${normalized.slice(3)}`;
}

/**
 * Normalizes user-entered room codes:
 * - Removes hyphens, spaces, and punctuation
 * - Converts to uppercase
 */
export function normalizeRoomCode(input: string): string {
  if (!input) return '';
  return input.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

/**
 * Validates whether a given string is a valid normalized room code.
 */
export function isValidRoomCodeFormat(input: string): boolean {
  const normalized = normalizeRoomCode(input);
  if (normalized.length !== ROOM_CODE_LENGTH) {
    return false;
  }
  for (const char of normalized) {
    if (!ROOM_CODE_CHARSET.includes(char)) {
      return false;
    }
  }
  return true;
}
