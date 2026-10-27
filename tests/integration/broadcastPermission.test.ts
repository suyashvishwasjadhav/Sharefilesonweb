import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'http';
import type { AddressInfo } from 'net';
import { io as ClientSocket, type Socket as ClientSocketType } from 'socket.io-client';
import { createApp } from '../../src/server/app.js';
import { createSocketServer } from '../../src/server/sockets/socketServer.js';
import { sessionService } from '../../src/server/services/sessionService.js';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  BroadcastPermissionRequest,
} from '../../src/shared/socketTypes.js';

describe('Phase 19: "Request to Send" Interactive Approval Pipeline', () => {
  let server: http.Server;
  let serverUrl: string;
  let hostSocket: ClientSocketType<ServerToClientEvents, ClientToServerEvents>;
  let guestSocket: ClientSocketType<ServerToClientEvents, ClientToServerEvents>;

  beforeAll(async () => {
    const app = createApp();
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

  it('admin mode: guest requests permission, host receives request, and approving grants permission', async () => {
    const session = sessionService.createSession('Host Mac');
    sessionService.setSessionMode(session.sessionId, 'admin');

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
            deviceName: 'Galaxy S24',
            deviceType: 'android',
          },
          (res) => (res.success ? resolve() : reject(new Error(res.error))),
        );
      });
    });

    // 3. Guest emits request_permission
    const requestId = 'req_test_123';
    const permissionRequestedPromise = new Promise<BroadcastPermissionRequest>((resolve) => {
      hostSocket.on('transfer:permission_requested', (req) => {
        resolve(req);
      });
    });

    const ack = await new Promise<{ success: boolean; status: string }>((resolve) => {
      guestSocket.emit(
        'transfer:request_permission',
        {
          requestId,
          sessionId: session.sessionId,
          deviceId: guestSocket.id || 'guest',
          deviceName: 'Galaxy S24',
          fileName: 'presentation.pdf',
          fileSize: 5242880,
          fileType: 'application/pdf',
        },
        (res) => resolve(res as { success: boolean; status: 'granted' | 'pending' | 'denied'; error?: string }),
      );
    });

    expect(ack.success).toBe(true);
    expect(ack.status).toBe('pending');

    const receivedRequest = await permissionRequestedPromise;
    expect(receivedRequest.requestId).toBe(requestId);
    expect(receivedRequest.fileName).toBe('presentation.pdf');
    expect(receivedRequest.fileSize).toBe(5242880);
    expect(receivedRequest.deviceName).toBe('Galaxy S24');

    // 4. Host approves request
    const permissionGrantedPromise = new Promise<{ requestId: string }>((resolve) => {
      guestSocket.on('transfer:permission_granted', (payload) => {
        resolve(payload);
      });
    });

    hostSocket.emit('transfer:permission_response', { requestId, granted: true });

    const grantedPayload = await permissionGrantedPromise;
    expect(grantedPayload.requestId).toBe(requestId);

    hostSocket.disconnect();
    guestSocket.disconnect();
  });

  it('admin mode: guest requests permission and host declining notifies guest', async () => {
    const session = sessionService.createSession('Host Mac');
    sessionService.setSessionMode(session.sessionId, 'admin');

    // 1. Host & Guest join
    hostSocket = ClientSocket(serverUrl, { transports: ['websocket'] });
    await new Promise<void>((resolve) => {
      hostSocket.on('connect', () => {
        hostSocket.emit(
          'session:join',
          { sessionId: session.sessionId, token: session.token, role: 'sender' },
          () => resolve(),
        );
      });
    });

    guestSocket = ClientSocket(serverUrl, { transports: ['websocket'] });
    await new Promise<void>((resolve) => {
      guestSocket.on('connect', () => {
        guestSocket.emit(
          'session:join',
          {
            sessionId: session.sessionId,
            token: session.token,
            role: 'receiver',
            deviceName: 'iPhone 15',
            deviceType: 'ios',
          },
          () => resolve(),
        );
      });
    });

    const requestId = 'req_decline_456';
    hostSocket.on('transfer:permission_requested', (req) => {
      // Host declines
      hostSocket.emit('transfer:permission_response', {
        requestId: req.requestId,
        granted: false,
        reason: 'Meeting in progress, please wait',
      });
    });

    const permissionDeniedPromise = new Promise<{ requestId: string; reason?: string }>((resolve) => {
      guestSocket.on('transfer:permission_denied', (payload) => {
        resolve(payload);
      });
    });

    guestSocket.emit('transfer:request_permission', {
      requestId,
      sessionId: session.sessionId,
      deviceId: guestSocket.id || 'guest',
      deviceName: 'iPhone 15',
      fileName: 'notes.txt',
      fileSize: 1024,
      fileType: 'text/plain',
    });

    const denied = await permissionDeniedPromise;
    expect(denied.requestId).toBe(requestId);
    expect(denied.reason).toBe('Meeting in progress, please wait');

    hostSocket.disconnect();
    guestSocket.disconnect();
  });

  it('open mode: auto-approves guest broadcast request immediately without host prompt', async () => {
    const session = sessionService.createSession('Host Mac');
    sessionService.setSessionMode(session.sessionId, 'open');

    // Guest joins open session
    guestSocket = ClientSocket(serverUrl, { transports: ['websocket'] });
    await new Promise<void>((resolve) => {
      guestSocket.on('connect', () => {
        guestSocket.emit(
          'session:join',
          {
            sessionId: session.sessionId,
            token: session.token,
            role: 'receiver',
            deviceName: 'Pixel 8',
            deviceType: 'android',
          },
          () => resolve(),
        );
      });
    });

    const requestId = 'req_open_789';
    const permissionGrantedPromise = new Promise<{ requestId: string }>((resolve) => {
      guestSocket.on('transfer:permission_granted', (payload) => {
        resolve(payload);
      });
    });

    const ack = await new Promise<{ success: boolean; status: string }>((resolve) => {
      guestSocket.emit(
        'transfer:request_permission',
        {
          requestId,
          sessionId: session.sessionId,
          deviceId: guestSocket.id || 'guest',
          deviceName: 'Pixel 8',
          fileName: 'open_photo.jpg',
          fileSize: 204800,
          fileType: 'image/jpeg',
        },
        (res) => resolve(res as { success: boolean; status: 'granted' | 'pending' | 'denied'; error?: string }),
      );
    });

    expect(ack.success).toBe(true);
    expect(ack.status).toBe('granted');

    const granted = await permissionGrantedPromise;
    expect(granted.requestId).toBe(requestId);

    guestSocket.disconnect();
  });
});
