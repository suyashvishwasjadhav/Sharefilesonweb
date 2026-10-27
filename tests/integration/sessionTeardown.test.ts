import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'http';
import type { AddressInfo } from 'net';
import fs from 'fs/promises';
import path from 'path';
import { io as ClientSocket, type Socket as ClientSocketType } from 'socket.io-client';
import request from 'supertest';
import { createApp } from '../../src/server/app.js';
import { createSocketServer } from '../../src/server/sockets/socketServer.js';
import { sessionService } from '../../src/server/services/sessionService.js';
import { transferService } from '../../src/server/services/transferService.js';
import { fileStorageService } from '../../src/server/services/fileStorageService.js';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from '../../src/shared/socketTypes.js';

describe('Phase 20: Host Session Teardown & Clean Client Eviction', () => {
  let server: http.Server;
  let serverUrl: string;
  let hostSocket: ClientSocketType<ServerToClientEvents, ClientToServerEvents>;
  let guestSocket: ClientSocketType<ServerToClientEvents, ClientToServerEvents>;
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
    if (hostSocket?.connected) hostSocket.disconnect();
    if (guestSocket?.connected) guestSocket.disconnect();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('host revoking via socket emits session:terminated to guest and evicts cleanly', async () => {
    const session = sessionService.createSession('Mac Host');

    // 1. Host joins
    hostSocket = ClientSocket(serverUrl, { transports: ['websocket'] });
    await new Promise<void>((resolve, reject) => {
      hostSocket.on('connect', () => {
        hostSocket.emit(
          'session:join',
          { sessionId: session.sessionId, token: session.token, role: 'sender' },
          (res) => (res.success ? resolve() : reject(new Error(res.error))),
        );
      });
    });

    // 2. Guest joins
    guestSocket = ClientSocket(serverUrl, { transports: ['websocket'] });
    await new Promise<void>((resolve, reject) => {
      guestSocket.on('connect', () => {
        guestSocket.emit(
          'session:join',
          {
            sessionId: session.sessionId,
            token: session.token,
            role: 'receiver',
            deviceName: 'Pixel Phone',
          },
          (res) => (res.success ? resolve() : reject(new Error(res.error))),
        );
      });
    });

    // 3. Listen for session:terminated on guest
    const terminatedPromise = new Promise<{ sessionId: string; reason?: string }>((resolve) => {
      guestSocket.on('session:terminated', (payload) => {
        resolve(payload);
      });
    });

    // 4. Host ends the room
    const ack = await new Promise<{ success: boolean }>((resolve) => {
      hostSocket.emit('session:revoke', { sessionId: session.sessionId }, (res) => {
        resolve(res);
      });
    });

    expect(ack.success).toBe(true);

    const termPayload = await terminatedPromise;
    expect(termPayload.sessionId).toBe(session.sessionId);
    expect(termPayload.reason).toContain('host ended the sharing session');

    // Verify session status in service
    const fetched = sessionService.getSessionById(session.sessionId);
    expect(fetched?.status).toBe('revoked');
  });

  it('session teardown purges staged transfer directory from disk', async () => {
    const session = sessionService.createSession('Mac Host');
    const transfer = transferService.createTransferOffer({
      sessionId: session.sessionId,
      fileName: 'secret_test_doc.pdf',
      fileSize: 1024,
      fileType: 'application/pdf',
    });

    // Create the transfer staging directory on disk manually to simulate staged file
    const transferDir = fileStorageService.getTransferDir(transfer.transferId);
    await fs.mkdir(transferDir, { recursive: true });
    await fs.writeFile(path.join(transferDir, 'secret_test_doc.pdf'), 'staging binary content');

    // Verify file exists
    const fileStatBefore = await fs.stat(path.join(transferDir, 'secret_test_doc.pdf'));
    expect(fileStatBefore.isFile()).toBe(true);

    // Revoke session via HTTP POST /api/sessions/:id/revoke
    const res = await request(app).post(`/api/sessions/${session.sessionId}/revoke`).expect(200);
    expect(res.body.success).toBe(true);

    // Verify directory was purged
    let dirExists = true;
    try {
      await fs.stat(transferDir);
    } catch {
      dirExists = false;
    }
    expect(dirExists).toBe(false);

    // Verify transfer record was removed
    const foundTransfer = transferService.getTransfer(transfer.transferId);
    expect(foundTransfer).toBeNull();
  });
});
