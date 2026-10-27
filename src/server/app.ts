import express, { type Express, type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { healthRouter } from './routes/healthRoutes.js';
import { sessionRouter } from './routes/sessionRoutes.js';
import { transferRouter } from './routes/transferRoutes.js';
import { tunnelRouter } from './routes/tunnelRoutes.js';
import { mediaRouter } from './routes/mediaRoutes.js';
import { securityHeaders } from './middleware/securityHeaders.js';
import { errorHandler } from './middleware/errorHandler.js';
import { env } from './config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp(): Express {
  const app = express();

  // Ensure runtime storage directory exists
  if (!fs.existsSync(env.STORAGE_DIR)) {
    fs.mkdirSync(env.STORAGE_DIR, { recursive: true });
  }

  // Security headers
  app.use(securityHeaders);

  // JSON parser for non-file REST endpoints
  app.use(express.json());

  // Mount API routers
  app.use('/api', healthRouter);
  app.use('/api', sessionRouter);
  app.use('/api', transferRouter);
  app.use('/api', tunnelRouter);
  app.use('/api', mediaRouter);

  // Catch unmatched API routes with structured JSON 404
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({
      error: 'Endpoint not found',
      code: 'NOT_FOUND',
    });
  });

  // Global error handler
  app.use(errorHandler);

  // Static serving for built client in production
  const clientDistPath = fs.existsSync(path.resolve(__dirname, '../client'))
    ? path.resolve(__dirname, '../client')
    : path.resolve(__dirname, '../../dist/client');

  if (fs.existsSync(clientDistPath)) {
    app.use(express.static(clientDistPath));

    // Client-side SPA routing fallback
    app.get('*', (req: Request, res: Response) => {
      if (!req.path.startsWith('/api') && !req.path.startsWith('/socket.io')) {
        res.sendFile(path.join(clientDistPath, 'index.html'));
      }
    });
  }

  return app;
}
