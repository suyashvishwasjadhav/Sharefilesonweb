import { Router, type Request, type Response } from 'express';
import { sessionService } from '../services/sessionService.js';
import { transferService } from '../services/transferService.js';
import { getLanAddresses } from '../network/lanAddresses.js';
import { buildPairingUrl } from '../network/pairingUrl.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import { env } from '../config/env.js';
import {
  CreateSessionRequestSchema,
  type CreateSessionResponse,
  type VerifySessionResponse,
  type ApiErrorResponse,
} from '../../shared/apiTypes.js';
import { SessionState } from '../../shared/constants.js';

export const sessionRouter = Router();

const sessionCreationLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 50,
  message: 'Session creation rate limit exceeded. Please wait a minute before creating a new session.',
});

const tokenVerifyLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 100,
  message: 'Too many verification attempts. Please wait a moment.',
});

function resolvePairingUrl(req: Request, token: string): { joinUrl: string; lanAddress: string } {
  const forwardedHost = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  const forwardedProto = (req.headers['x-forwarded-proto'] as string) || (req.secure ? 'https' : 'http');

  // If request is made through a cloud/public domain (e.g. *.onrender.com, *.railway.app, or custom domain):
  if (forwardedHost && !forwardedHost.startsWith('localhost') && !forwardedHost.startsWith('127.0.0.1')) {
    const isPrivateIp = /^192\.168\.|^10\.|^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(forwardedHost);
    if (!isPrivateIp) {
      return {
        joinUrl: `${forwardedProto}://${forwardedHost}/join?token=${encodeURIComponent(token)}`,
        lanAddress: forwardedHost,
      };
    }
  }

  // Local Wi-Fi fallback (Mac running locally)
  const lanResult = getLanAddresses(undefined, env.LAN_IP_OVERRIDE);
  const lanIp = lanResult.primaryAddress || '127.0.0.1';
  const isHttps = Boolean(req.secure || req.app.get('isHttps'));
  return {
    joinUrl: buildPairingUrl(lanIp, env.PORT, token, isHttps),
    lanAddress: lanIp,
  };
}

/**
 * POST /api/sessions
 * Create a new pairing session
 */
sessionRouter.post(
  '/sessions',
  sessionCreationLimiter,
  (req: Request, res: Response<CreateSessionResponse | ApiErrorResponse>) => {
  const parseResult = CreateSessionRequestSchema.safeParse(req.body);
  const deviceName = parseResult.success ? parseResult.data.deviceName : 'MacBook';

  const session = sessionService.createSession(deviceName);
  const { joinUrl, lanAddress } = resolvePairingUrl(req, session.token);

  res.status(201).json({
    sessionId: session.sessionId,
    token: session.token,
    roomCode: session.roomCode,
    mode: session.mode,
    joinUrl,
    expiresAt: session.expiresAt.toISOString(),
    lanAddress,
  });
});

/**
 * POST /api/sessions/resume
 * Validates and resumes an existing session when laptop reloads or restarts
 */
sessionRouter.post(
  '/sessions/resume',
  (req: Request, res: Response<CreateSessionResponse | ApiErrorResponse>) => {
    const { sessionId, token } = req.body || {};
    if (!sessionId || !token) {
      return res.status(400).json({
        error: 'sessionId and token are required to resume a session',
        code: 'MISSING_CREDENTIALS',
      });
    }

    const session = sessionService.getSessionById(sessionId);
    if (!session || session.token !== token) {
      return res.status(404).json({
        error: 'Session not found or invalid token',
        code: 'SESSION_NOT_FOUND',
      });
    }

    if (session.status === SessionState.REVOKED) {
      return res.status(410).json({
        error: 'This session has been revoked',
        code: 'SESSION_REVOKED',
      });
    }

    if (new Date() > session.expiresAt) {
      return res.status(410).json({
        error: 'This session has expired',
        code: 'SESSION_EXPIRED',
      });
    }

    // Refresh and extend TTL on successful resume
    sessionService.extendSession(session.sessionId);

    const { joinUrl, lanAddress } = resolvePairingUrl(req, session.token);

    res.json({
      sessionId: session.sessionId,
      token: session.token,
      roomCode: session.roomCode,
      mode: session.mode,
      joinUrl,
      expiresAt: session.expiresAt.toISOString(),
      lanAddress,
    });
  }
);

/**
 * GET /api/sessions/:token/verify
 * Validate a pairing token when a receiver visits /join?token=...
 */
sessionRouter.get(
  '/sessions/:token/verify',
  tokenVerifyLimiter,
  (req: Request, res: Response<VerifySessionResponse | ApiErrorResponse>) => {
  const { token } = req.params;
  const result = sessionService.verifyToken(token);

  if (!result.valid) {
    switch (result.error) {
      case 'EXPIRED':
        return res.status(410).json({
          error: 'This pairing session has expired. Please ask the sender to generate a new QR code.',
          code: 'SESSION_EXPIRED',
        });
      case 'REVOKED':
        return res.status(410).json({
          error: 'This pairing session has been revoked by the sender.',
          code: 'SESSION_REVOKED',
        });
      case 'ALREADY_PAIRED':
        return res.status(409).json({
          error: 'This pairing session is already paired with another device.',
          code: 'ALREADY_PAIRED',
        });
      default:
        return res.status(404).json({
          error: 'Invalid pairing token. Please scan the QR code again.',
          code: 'SESSION_NOT_FOUND',
        });
    }
  }

  const session = result.session!;
  res.json({
    sessionId: session.sessionId,
    roomCode: session.roomCode,
    mode: session.mode,
    status: session.status,
    expiresAt: session.expiresAt.toISOString(),
    senderDeviceName: session.senderDeviceName,
  });
});

import {
  bruteForceLockoutMiddleware,
  bruteForceLockoutManager,
  getClientIp,
} from '../middleware/bruteForceLockout.js';

const codeVerifyLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000, // 5 minutes
  maxRequests: 20, // Max 20 attempts per 5 minutes to prevent room code brute-forcing
  message: 'Too many room code attempts. Please wait 5 minutes before trying again.',
});

/**
 * GET /api/sessions/code/:code
 * Validate a 6-character room code entered by a user on phone or PC
 */
sessionRouter.get(
  '/sessions/code/:code',
  bruteForceLockoutMiddleware,
  codeVerifyLimiter,
  (req: Request, res: Response<VerifySessionResponse & { token: string } | ApiErrorResponse>) => {
    const { code } = req.params;
    const ip = getClientIp(req);
    const result = sessionService.verifyRoomCode(code);

    if (!result.valid) {
      const lockout = bruteForceLockoutManager.recordFailure(ip);
      if (lockout.locked) {
        const retrySec = Math.ceil(((lockout.lockedUntil || Date.now()) - Date.now()) / 1000) || 900;
        res.setHeader('Retry-After', retrySec.toString());
        return res.status(429).json({
          error: 'Too many failed room code attempts. IP locked out for 15 minutes.',
          code: 'LOCKOUT_ACTIVE',
          retryAfterSec: retrySec,
        });
      }

      switch (result.error) {
        case 'EXPIRED':
          return res.status(410).json({
            error: 'This room code has expired. Please ask the host for a new code.',
            code: 'SESSION_EXPIRED',
          });
        case 'REVOKED':
          return res.status(410).json({
            error: 'This room has been closed by the host.',
            code: 'SESSION_REVOKED',
          });
        default:
          return res.status(404).json({
            error: `Room code not found. Please check the code and try again. (${lockout.attemptsLeft} attempts remaining before lockout)`,
            code: 'SESSION_NOT_FOUND',
          });
      }
    }

    // Reset failed counter upon successful room code verification
    bruteForceLockoutManager.recordSuccess(ip);

    const session = result.session!;
    res.json({
      sessionId: session.sessionId,
      token: session.token,
      roomCode: session.roomCode,
      mode: session.mode,
      status: session.status,
      expiresAt: session.expiresAt.toISOString(),
      senderDeviceName: session.senderDeviceName,
    });
  }
);

/**
 * POST /api/sessions/:id/revoke
 * Immediately revoke an active session and purge staging files
 */
sessionRouter.post('/sessions/:id/revoke', async (req: Request, res: Response<{ success: boolean } | ApiErrorResponse>) => {
  const { id } = req.params;
  const revoked = sessionService.revokeSession(id);

  if (!revoked) {
    return res.status(404).json({
      error: 'Session not found',
      code: 'SESSION_NOT_FOUND',
    });
  }

  await transferService.purgeSessionTransfers(id).catch((err) => {
    console.error(`[SessionRoutes] Failed to purge transfers for ${id}:`, err);
  });

  res.json({ success: true });
});

/**
 * POST /api/sessions/:id/refresh
 * Refresh session token and extend TTL
 */
sessionRouter.post('/sessions/:id/refresh', (req: Request, res: Response<CreateSessionResponse | ApiErrorResponse>) => {
  const { id } = req.params;
  const session = sessionService.refreshToken(id);

  if (!session) {
    return res.status(404).json({
      error: 'Session not found or cannot be refreshed',
      code: 'SESSION_NOT_FOUND',
    });
  }

  const { joinUrl, lanAddress } = resolvePairingUrl(req, session.token);

  res.json({
    sessionId: session.sessionId,
    token: session.token,
    roomCode: session.roomCode,
    mode: session.mode,
    joinUrl,
    expiresAt: session.expiresAt.toISOString(),
    lanAddress,
  });
});

/**
 * PATCH /api/sessions/:id/mode
 * Change room mode ('admin' | 'open')
 */
sessionRouter.patch('/sessions/:id/mode', (req: Request, res: Response<{ success: boolean; mode?: 'admin' | 'open' } | ApiErrorResponse>) => {
  const { id } = req.params;
  const { mode } = req.body || {};

  if (mode !== 'admin' && mode !== 'open') {
    return res.status(400).json({
      error: 'Invalid mode. Mode must be "admin" or "open".',
      code: 'INVALID_MODE',
    });
  }

  const updated = sessionService.setSessionMode(id, mode);
  if (!updated) {
    return res.status(404).json({
      error: 'Session not found or revoked',
      code: 'SESSION_NOT_FOUND',
    });
  }

  res.json({ success: true, mode });
});
