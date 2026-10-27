import type { Request, Response, NextFunction } from 'express';
import { LOCKOUT_MAX_FAILED_ATTEMPTS, LOCKOUT_DURATION_MS } from '../../shared/constants.js';

/**
 * Extract caller IP respecting Cloudflare and reverse-proxy headers
 */
export function getClientIp(req: Request): string {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) return cfIp.trim();

  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }

  return req.ip || req.socket?.remoteAddress || '127.0.0.1';
}

interface LockoutRecord {
  failedTimestamps: number[];
  lockedUntil?: number;
}

export class BruteForceLockoutManager {
  private records = new Map<string, LockoutRecord>();
  private readonly maxFailed: number;
  private readonly lockoutDurationMs: number;
  private readonly failureWindowMs: number;

  constructor(
    maxFailed = LOCKOUT_MAX_FAILED_ATTEMPTS,
    lockoutDurationMs = LOCKOUT_DURATION_MS,
    failureWindowMs = LOCKOUT_DURATION_MS,
  ) {
    this.maxFailed = maxFailed;
    this.lockoutDurationMs = lockoutDurationMs;
    this.failureWindowMs = failureWindowMs;
  }

  /**
   * Check if an IP address is actively locked out
   */
  public isLockedOut(ip: string): { locked: boolean; retryAfterSec?: number } {
    const record = this.records.get(ip);
    if (!record || !record.lockedUntil) return { locked: false };

    const now = Date.now();
    if (now < record.lockedUntil) {
      return {
        locked: true,
        retryAfterSec: Math.ceil((record.lockedUntil - now) / 1000),
      };
    }

    // Lockout expired, clear active lock
    record.lockedUntil = undefined;
    record.failedTimestamps = [];
    return { locked: false };
  }

  /**
   * Record a failed verification attempt. If threshold is reached, triggers lockout.
   */
  public recordFailure(ip: string): { locked: boolean; attemptsLeft: number; lockedUntil?: number } {
    const now = Date.now();
    let record = this.records.get(ip);
    if (!record) {
      record = { failedTimestamps: [] };
      this.records.set(ip, record);
    }

    // Prune failures outside the window
    record.failedTimestamps = record.failedTimestamps.filter((t) => now - t < this.failureWindowMs);
    record.failedTimestamps.push(now);

    if (record.failedTimestamps.length >= this.maxFailed) {
      record.lockedUntil = now + this.lockoutDurationMs;
      console.warn(
        `[BruteForceLockout] IP ${ip} exceeded ${this.maxFailed} failed attempts. Locked out for ${Math.round(
          this.lockoutDurationMs / 60000,
        )} minutes.`,
      );
      return {
        locked: true,
        attemptsLeft: 0,
        lockedUntil: record.lockedUntil,
      };
    }

    return {
      locked: false,
      attemptsLeft: Math.max(0, this.maxFailed - record.failedTimestamps.length),
    };
  }

  /**
   * Record a successful verification, resetting the failed counter for this IP
   */
  public recordSuccess(ip: string): void {
    this.records.delete(ip);
  }

  /**
   * Reset all records (useful for test isolation)
   */
  public reset(): void {
    this.records.clear();
  }
}

export const bruteForceLockoutManager = new BruteForceLockoutManager();

/**
 * Express middleware to block locked-out IPs before processing room code queries
 */
export function bruteForceLockoutMiddleware(req: Request, res: Response, next: NextFunction): void {
  const ip = getClientIp(req);
  const status = bruteForceLockoutManager.isLockedOut(ip);

  if (status.locked) {
    const retrySec = status.retryAfterSec || 900;
    res.setHeader('Retry-After', retrySec.toString());
    res.status(429).json({
      error: 'Too many failed room code attempts. IP locked out for 15 minutes.',
      code: 'LOCKOUT_ACTIVE',
      retryAfterSec: retrySec,
    });
    return;
  }

  next();
}
