import { describe, it, expect } from 'vitest';
import {
  DEFAULT_PORT,
  DEFAULT_SESSION_TTL_MS,
  DEFAULT_MAX_FILE_SIZE_BYTES,
  SessionState,
  TransferState,
} from '../../src/shared/constants.js';

describe('Shared Constants', () => {
  it('has expected default networking and storage limits', () => {
    expect(DEFAULT_PORT).toBe(4173);
    expect(DEFAULT_SESSION_TTL_MS).toBe(24 * 60 * 60 * 1000);
    expect(DEFAULT_MAX_FILE_SIZE_BYTES).toBe(20 * 1024 * 1024 * 1024);
  });

  it('defines valid session states', () => {
    expect(SessionState.WAITING).toBe('waiting');
    expect(SessionState.PAIRED).toBe('paired');
    expect(SessionState.EXPIRED).toBe('expired');
    expect(SessionState.REVOKED).toBe('revoked');
  });

  it('defines valid transfer states', () => {
    expect(TransferState.OFFERED).toBe('offered');
    expect(TransferState.ACCEPTED).toBe('accepted');
    expect(TransferState.READY).toBe('ready');
    expect(TransferState.COMPLETED).toBe('completed');
  });
});
