import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'http';
import type { AddressInfo } from 'net';
import { io as ClientSocket, type Socket as ClientSocketType } from 'socket.io-client';
import request from 'supertest';
import { createApp } from '../../src/server/app.js';
import { createSocketServer } from '../../src/server/sockets/socketServer.js';
import { sessionService } from '../../src/server/services/sessionService.js';
import { tunnelService } from '../../src/server/services/tunnelService.js';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from '../../src/shared/socketTypes.js';

describe('Phase 22: Internet Sharing Architecture & Cloudflare Tunnel Adapter', () => {
  let server: http.Server;
  let serverUrl: string;
  let clientSocket: ClientSocketType<ServerToClientEvents, ClientToServerEvents>;
  const app = createApp();

  beforeAll(async () => {
    server = http.createServer(app);
    createSocketServer(server);

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const address = server.address() as AddressInfo;
        serverUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await tunnelService.stopTunnel();
    if (clientSocket?.connected) clientSocket.disconnect();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('detects cloudflared binary on the host system', () => {
    expect(tunnelService.isAvailable()).toBe(true);
    const binary = tunnelService.detectCloudflaredPath();
    expect(binary).toBeTruthy();
  });

  it('GET /api/tunnel/status returns current tunnel state', async () => {
    const res = await request(app).get('/api/tunnel/status').expect(200);
    expect(res.body).toHaveProperty('active');
    expect(res.body).toHaveProperty('cloudflaredAvailable');
    expect(res.body.cloudflaredAvailable).toBe(true);
  });

  it('broadcasts session:tunnel_changed to connected sockets when tunnel status changes', async () => {
    const session = sessionService.createSession('Mac Host');

    clientSocket = ClientSocket(serverUrl, { transports: ['websocket'] });
    await new Promise<void>((resolve, reject) => {
      clientSocket.on('connect', () => {
        clientSocket.emit(
          'session:join',
          { sessionId: session.sessionId, token: session.token, role: 'receiver' },
          (res) => (res.success ? resolve() : reject(new Error(res.error))),
        );
      });
    });

    const tunnelChangedPromise = new Promise<{ active: boolean; publicUrl?: string | null }>((resolve) => {
      clientSocket.on('session:tunnel_changed', (payload) => {
        resolve(payload);
      });
    });

    // Call POST /api/tunnel/stop to trigger broadcast
    const res = await request(app).post('/api/tunnel/stop').expect(200);
    expect(res.body.success).toBe(true);

    const broadcast = await tunnelChangedPromise;
    expect(broadcast.active).toBe(false);
    expect(broadcast.publicUrl).toBeNull();
  });

  it('spins up a live Cloudflare Quick Tunnel and tears it down cleanly', async () => {
    // Only test live spawn if cloudflared is present
    if (!tunnelService.isAvailable()) return;

    const address = server.address() as AddressInfo;
    const result = await tunnelService.startTunnel(address.port);

    expect(result.success).toBe(true);
    expect(result.publicUrl).toMatch(/^https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com$/);

    const statusAfterStart = tunnelService.getStatus();
    expect(statusAfterStart.active).toBe(true);
    expect(statusAfterStart.publicUrl).toBe(result.publicUrl);

    // Stop tunnel and verify teardown
    await tunnelService.stopTunnel();
    const statusAfterStop = tunnelService.getStatus();
    expect(statusAfterStop.active).toBe(false);
    expect(statusAfterStop.publicUrl).toBeNull();
  }, 20000); // 20s timeout for live cloudflare tunnel DNS negotiation
});
