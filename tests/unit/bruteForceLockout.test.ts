import { describe, it, expect, beforeEach } from 'vitest';
import {
  BruteForceLockoutManager,
  getClientIp,
} from '../../src/server/middleware/bruteForceLockout.js';
import type { Request } from 'express';

describe('BruteForceLockoutManager (Phase 23)', () => {
  let manager: BruteForceLockoutManager;

  beforeEach(() => {
    manager = new BruteForceLockoutManager(5, 15 * 60 * 1000, 15 * 60 * 1000);
  });

  it('allows access initially for any new IP address', () => {
    const status = manager.isLockedOut('192.168.1.100');
    expect(status.locked).toBe(false);
    expect(status.retryAfterSec).toBeUndefined();
  });

  it('decrements attemptsLeft on each failed attempt and locks out at 5 failures', () => {
    const ip = '203.0.113.195';

    // 1st failure
    const f1 = manager.recordFailure(ip);
    expect(f1.locked).toBe(false);
    expect(f1.attemptsLeft).toBe(4);

    // 2nd failure
    const f2 = manager.recordFailure(ip);
    expect(f2.locked).toBe(false);
    expect(f2.attemptsLeft).toBe(3);

    // 3rd failure
    const f3 = manager.recordFailure(ip);
    expect(f3.locked).toBe(false);
    expect(f3.attemptsLeft).toBe(2);

    // 4th failure
    const f4 = manager.recordFailure(ip);
    expect(f4.locked).toBe(false);
    expect(f4.attemptsLeft).toBe(1);

    // 5th failure -> triggers lockout
    const f5 = manager.recordFailure(ip);
    expect(f5.locked).toBe(true);
    expect(f5.attemptsLeft).toBe(0);
    expect(f5.lockedUntil).toBeDefined();

    // Subsequent check confirms lockout
    const status = manager.isLockedOut(ip);
    expect(status.locked).toBe(true);
    expect(status.retryAfterSec).toBeGreaterThan(800);
  });

  it('resets failed attempts upon recording a successful entry', () => {
    const ip = '198.51.100.42';

    manager.recordFailure(ip);
    manager.recordFailure(ip);
    manager.recordFailure(ip);

    // Successful entry clears history
    manager.recordSuccess(ip);

    const fNew = manager.recordFailure(ip);
    expect(fNew.attemptsLeft).toBe(4);
  });

  it('extracts client IP from Cloudflare and proxy headers correctly', () => {
    const reqWithCf = {
      headers: { 'cf-connecting-ip': '1.2.3.4' },
      socket: { remoteAddress: '127.0.0.1' },
    } as unknown as Request;
    expect(getClientIp(reqWithCf)).toBe('1.2.3.4');

    const reqWithXff = {
      headers: { 'x-forwarded-for': '5.6.7.8, 10.0.0.1' },
      socket: { remoteAddress: '127.0.0.1' },
    } as unknown as Request;
    expect(getClientIp(reqWithXff)).toBe('5.6.7.8');

    const reqDirect = {
      headers: {},
      ip: '9.10.11.12',
      socket: { remoteAddress: '9.10.11.12' },
    } as unknown as Request;
    expect(getClientIp(reqDirect)).toBe('9.10.11.12');
  });
});
