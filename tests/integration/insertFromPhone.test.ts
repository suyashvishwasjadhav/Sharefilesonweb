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
  CaptureRequest,
} from '../../src/shared/socketTypes.js';

describe('Feature: Insert from Phone (Photo/Doc Capture) Integration Tests', () => {
  let server: http.Server;
  let serverUrl: string;
  let hostSocket: ClientSocketType<ServerToClientEvents, ClientToServerEvents>;
  let phoneSocket1: ClientSocketType<ServerToClientEvents, ClientToServerEvents>;
  let phoneSocket2: ClientSocketType<ServerToClientEvents, ClientToServerEvents>;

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
    if (phoneSocket1?.connected) phoneSocket1.disconnect();
    if (phoneSocket2?.connected) phoneSocket2.disconnect();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('routes targeted capture request to specific mobile device', async () => {
    const session = sessionService.createSession('Mac Host');

    // 1. Host joins
    hostSocket = ClientSocket(serverUrl, { transports: ['websocket'] });
    await new Promise<void>((resolve, reject) => {
      hostSocket.on('connect', () => {
        hostSocket.emit(
          'session:join',
          { sessionId: session.sessionId, token: session.token, role: 'sender' },
          (res) => {
            if (res.success) resolve();
            else reject(new Error(res.error));
          },
        );
      });
    });

    // 2. Phone 1 joins
    phoneSocket1 = ClientSocket(serverUrl, { transports: ['websocket'] });
    await new Promise<void>((resolve, reject) => {
      phoneSocket1.on('connect', () => {
        phoneSocket1.emit(
          'session:join',
          {
            sessionId: session.sessionId,
            token: session.token,
            role: 'receiver',
            deviceName: 'iPhone 15 Pro',
            deviceType: 'ios',
          },
          (res) => {
            if (res.success) resolve();
            else reject(new Error(res.error));
          },
        );
      });
    });

    // 3. Phone 2 joins
    phoneSocket2 = ClientSocket(serverUrl, { transports: ['websocket'] });
    await new Promise<void>((resolve, reject) => {
      phoneSocket2.on('connect', () => {
        phoneSocket2.emit(
          'session:join',
          {
            sessionId: session.sessionId,
            token: session.token,
            role: 'receiver',
            deviceName: 'Pixel 8',
            deviceType: 'android',
          },
          (res) => {
            if (res.success) resolve();
            else reject(new Error(res.error));
          },
        );
      });
    });

    // 4. Host sends targeted capture request ONLY to Phone 1
    const captureReq: CaptureRequest = {
      requestId: 'req_test_123',
      sessionId: session.sessionId,
      requesterDeviceId: hostSocket.id!,
      requesterName: 'Mac Host',
      targetDeviceId: phoneSocket1.id,
      mode: 'photo',
      instructions: 'Please snap the invoice on your desk',
      timestamp: Date.now(),
    };

    let phone2Received = false;
    phoneSocket2.on('capture:requested', () => {
      phone2Received = true;
    });

    const receivedPromise = new Promise<CaptureRequest>((resolve) => {
      phoneSocket1.on('capture:requested', (req) => {
        resolve(req);
      });
    });

    hostSocket.emit('capture:request', captureReq);
    const received = await receivedPromise;

    expect(received.requestId).toBe('req_test_123');
    expect(received.mode).toBe('photo');
    expect(received.instructions).toBe('Please snap the invoice on your desk');
    expect(phone2Received).toBe(false); // Phone 2 was NOT targeted
  });

  it('broadcasts capture request to all room peers when targetDeviceId is not set', async () => {
    const session = sessionService.createSession('Mac Host 2');

    const captureReq: CaptureRequest = {
      requestId: 'req_broadcast_456',
      sessionId: session.sessionId,
      requesterDeviceId: hostSocket.id!,
      requesterName: 'Mac Host',
      mode: 'document',
      timestamp: Date.now(),
    };

    // Switch host to new session
    await new Promise<void>((resolve) => {
      hostSocket.emit(
        'session:join',
        { sessionId: session.sessionId, token: session.token, role: 'sender' },
        () => resolve(),
      );
    });

    // Switch Phone 1 & 2 to new session
    await new Promise<void>((resolve) => {
      phoneSocket1.emit(
        'session:join',
        { sessionId: session.sessionId, token: session.token, role: 'receiver', deviceName: 'iPhone' },
        () => resolve(),
      );
    });
    await new Promise<void>((resolve) => {
      phoneSocket2.emit(
        'session:join',
        { sessionId: session.sessionId, token: session.token, role: 'receiver', deviceName: 'Pixel' },
        () => resolve(),
      );
    });

    const p1Received = new Promise<CaptureRequest>((resolve) => {
      phoneSocket1.once('capture:requested', resolve);
    });
    const p2Received = new Promise<CaptureRequest>((resolve) => {
      phoneSocket2.once('capture:requested', resolve);
    });

    hostSocket.emit('capture:request', captureReq);

    const [r1, r2] = await Promise.all([p1Received, p2Received]);
    expect(r1.requestId).toBe('req_broadcast_456');
    expect(r2.requestId).toBe('req_broadcast_456');
  });

  it('relays capture:declined and capture:cancel events', async () => {
    const session = sessionService.createSession('Mac Host 3');
    await new Promise<void>((resolve) => {
      hostSocket.emit(
        'session:join',
        { sessionId: session.sessionId, token: session.token, role: 'sender' },
        () => resolve(),
      );
    });
    await new Promise<void>((resolve) => {
      phoneSocket1.emit(
        'session:join',
        { sessionId: session.sessionId, token: session.token, role: 'receiver', deviceName: 'iPhone' },
        () => resolve(),
      );
    });

    // 1. Phone declines capture
    const declinedPromise = new Promise<{ requestId: string; reason?: string }>((resolve) => {
      hostSocket.once('capture:declined', resolve);
    });

    phoneSocket1.emit('capture:declined', {
      requestId: 'req_declined_789',
      sessionId: session.sessionId,
      reason: 'Camera busy',
    });

    const declined = await declinedPromise;
    expect(declined.requestId).toBe('req_declined_789');
    expect(declined.reason).toBe('Camera busy');

    // 2. Host cancels capture
    const cancelPromise = new Promise<{ requestId: string }>((resolve) => {
      phoneSocket1.once('capture:canceled', resolve);
    });

    hostSocket.emit('capture:cancel', {
      requestId: 'req_cancel_999',
      sessionId: session.sessionId,
    });

    const canceled = await cancelPromise;
    expect(canceled.requestId).toBe('req_cancel_999');
  });

  it('supports vice-versa: mobile guest requesting video or audio from host', async () => {
    const session = sessionService.createSession('Mac Host 4');
    await new Promise<void>((resolve) => {
      hostSocket.emit(
        'session:join',
        { sessionId: session.sessionId, token: session.token, role: 'sender' },
        () => resolve(),
      );
    });
    await new Promise<void>((resolve) => {
      phoneSocket1.emit(
        'session:join',
        { sessionId: session.sessionId, token: session.token, role: 'receiver', deviceName: 'iPhone' },
        () => resolve(),
      );
    });

    const hostReceivedPromise = new Promise<CaptureRequest>((resolve) => {
      hostSocket.once('capture:requested', resolve);
    });

    // iPhone requests audio / voice note from Mac
    phoneSocket1.emit('capture:request', {
      requestId: 'req_audio_101',
      sessionId: session.sessionId,
      requesterDeviceId: phoneSocket1.id!,
      requesterName: 'iPhone',
      targetDeviceId: hostSocket.id,
      mode: 'audio',
      instructions: 'Record voice note',
      timestamp: Date.now(),
    });

    const hostReceived = await hostReceivedPromise;
    expect(hostReceived.requestId).toBe('req_audio_101');
    expect(hostReceived.mode).toBe('audio');
    expect(hostReceived.requesterName).toBe('iPhone');

    // Host declines mobile's request
    const phoneDeclinedPromise = new Promise<{ requestId: string; deviceName?: string; reason?: string }>((resolve) => {
      phoneSocket1.once('capture:declined', resolve);
    });

    hostSocket.emit('capture:declined', {
      requestId: 'req_audio_101',
      sessionId: session.sessionId,
      reason: 'Mac microphone busy',
    });

    const phoneDeclined = await phoneDeclinedPromise;
    expect(phoneDeclined.requestId).toBe('req_audio_101');
    expect(phoneDeclined.reason).toBe('Mac microphone busy');
    expect(phoneDeclined.deviceName).toBe('Mac Host 4');
  });

  it('enforces concurrency barrier: rejects simultaneous capture request with BUSY when capture is already active', async () => {
    const session = sessionService.createSession('Mac Host 5');
    await new Promise<void>((resolve) => {
      hostSocket.emit(
        'session:join',
        { sessionId: session.sessionId, token: session.token, role: 'sender' },
        () => resolve(),
      );
    });
    await new Promise<void>((resolve) => {
      phoneSocket1.emit(
        'session:join',
        { sessionId: session.sessionId, token: session.token, role: 'receiver', deviceName: 'iPhone 15' },
        () => resolve(),
      );
    });

    // 1. Host requests capture from iPhone 15
    const hostReqPromise = new Promise<void>((resolve) => {
      hostSocket.emit(
        'capture:request',
        {
          requestId: 'req_lock_001',
          sessionId: session.sessionId,
          requesterDeviceId: hostSocket.id!,
          requesterName: 'Mac Host 5',
          mode: 'photo',
          timestamp: Date.now(),
        },
        (res) => {
          expect(res.success).toBe(true);
          resolve();
        },
      );
    });
    await hostReqPromise;

    // 2. While Host's capture is in progress, iPhone 15 simultaneously tries to request capture from Mac
    const busyPromise = new Promise<{ success: boolean; error?: string; busyDeviceName?: string }>((resolve) => {
      phoneSocket1.emit(
        'capture:request',
        {
          requestId: 'req_simultaneous_002',
          sessionId: session.sessionId,
          requesterDeviceId: phoneSocket1.id!,
          requesterName: 'iPhone 15',
          mode: 'video',
          timestamp: Date.now(),
        },
        (res) => {
          resolve(res);
        },
      );
    });

    const busyRes = await busyPromise;
    expect(busyRes.success).toBe(false);
    expect(busyRes.error).toBe('BUSY');
    expect(busyRes.busyDeviceName).toBe('Mac Host 5');

    // 3. Cancel active capture request -> releases lock
    await new Promise<void>((resolve) => {
      hostSocket.emit('capture:cancel', { requestId: 'req_lock_001', sessionId: session.sessionId }, () => resolve());
    });

    // 4. Now iPhone 15 can request successfully!
    const allowedPromise = new Promise<{ success: boolean }>((resolve) => {
      phoneSocket1.emit(
        'capture:request',
        {
          requestId: 'req_after_release_003',
          sessionId: session.sessionId,
          requesterDeviceId: phoneSocket1.id!,
          requesterName: 'iPhone 15',
          mode: 'video',
          timestamp: Date.now(),
        },
        (res) => {
          resolve(res);
        },
      );
    });

    const allowedRes = await allowedPromise;
    expect(allowedRes.success).toBe(true);
  });
});
