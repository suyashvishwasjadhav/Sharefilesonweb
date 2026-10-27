import { Router, type Request, type Response } from 'express';
import fs from 'fs';
import { getLanAddresses } from '../network/lanAddresses.js';
import { env } from '../config/env.js';
import type { HealthResponse } from '../../shared/apiTypes.js';

export const healthRouter = Router();

healthRouter.get('/health', async (_req: Request, res: Response<HealthResponse>) => {
  const lanResult = getLanAddresses(undefined, env.LAN_IP_OVERRIDE);

  let storageAvailableBytes: number | undefined;
  try {
    const stats = await fs.promises.statfs(env.STORAGE_DIR);
    storageAvailableBytes = stats.bavail * stats.bsize;
  } catch {
    // If storage directory doesn't exist yet or statfs fails, continue gracefully
  }

  const response: HealthResponse = {
    status: lanResult.primaryAddress ? 'ok' : 'degraded',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    lanAddresses: lanResult.candidateAddresses,
    port: env.PORT,
    storageAvailableBytes,
  };

  res.json(response);
});
