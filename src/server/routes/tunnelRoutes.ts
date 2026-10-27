import { Router, type Request, type Response } from 'express';
import { tunnelService } from '../services/tunnelService.js';
import { getSocketServer } from '../sockets/socketServer.js';
import { env } from '../config/env.js';
import type { TunnelStatusResponse, ApiErrorResponse } from '../../shared/apiTypes.js';

export const tunnelRouter = Router();

// Automatically broadcast socket event whenever tunnel state changes (manual start/stop or idle timeout)
tunnelService.onStateChange((state) => {
  const io = getSocketServer();
  io?.emit('session:tunnel_changed', {
    active: state.active,
    publicUrl: state.publicUrl,
  });
});

/**
 * GET /api/tunnel/status
 * Get the current Cloudflare Tunnel state
 */
tunnelRouter.get('/tunnel/status', (_req: Request, res: Response<TunnelStatusResponse>) => {
  const status = tunnelService.getStatus();
  res.json(status);
});

/**
 * POST /api/tunnel/start
 * Launch a Cloudflare Quick Tunnel for remote/internet sharing
 */
tunnelRouter.post(
  '/tunnel/start',
  async (_req: Request, res: Response<{ success: boolean; publicUrl?: string } | ApiErrorResponse>) => {
    const result = await tunnelService.startTunnel(env.PORT);

    if (!result.success || !result.publicUrl) {
      return res.status(503).json({
        error: result.error || 'Failed to establish Cloudflare Tunnel',
        code: 'TUNNEL_ERROR',
      });
    }

    const io = getSocketServer();
    io?.emit('session:tunnel_changed', {
      active: true,
      publicUrl: result.publicUrl,
    });

    res.json({
      success: true,
      publicUrl: result.publicUrl,
    });
  },
);

/**
 * POST /api/tunnel/stop
 * Stop the Cloudflare Quick Tunnel and return to Local-Only mode
 */
tunnelRouter.post('/tunnel/stop', async (_req: Request, res: Response<{ success: boolean }>) => {
  await tunnelService.stopTunnel();

  const io = getSocketServer();
  io?.emit('session:tunnel_changed', {
    active: false,
    publicUrl: null,
  });

  res.json({ success: true });
});
