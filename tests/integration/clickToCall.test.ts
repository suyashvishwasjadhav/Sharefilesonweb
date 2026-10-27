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
  CallNumberPayload,
  VerificationCodePayload,
} from '../../src/shared/socketTypes.js';

describe('Feature #11: Click to Call & Verification Codes Signaling', () => {
  let server: http.Server;
  let serverUrl: string;
  let hostSocket: ClientSocketType<ServerToClientEvents, ClientToServerEvents>;
  let guestSocket: ClientSocketType<ServerToClientEvents, ClientToServerEvents>;
  let currentSessionId = '';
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
      if ('closeAllConnections' in server && typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
      server.close(() => resolve());
    });
  });

  const connectAndJoin = async (
    socket: ClientSocketType<ServerToClientEvents, ClientToServerEvents>,
    payload: { sessionId: string; token: string; role: 'sender' | 'receiver'; deviceName?: string },
  ) => {
    if (!socket.connected) {
      await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
    }
    return new Promise<void>((resolve, reject) => {
      socket.emit('session:join', payload, (res) => {
        if (res?.success) resolve();
        else reject(new Error(res?.error || 'Join failed'));
      });
    });
  };

  it('beams phone number from host to guest and triggers incoming_number event', async () => {
    const session = sessionService.createSession('admin');
    currentSessionId = session.sessionId;

    hostSocket = ClientSocket(serverUrl, { transports: ['websocket'] });
    guestSocket = ClientSocket(serverUrl, { transports: ['websocket'] });

    await connectAndJoin(hostSocket, {
      sessionId: session.sessionId,
      token: session.token,
      role: 'sender',
      deviceName: 'MacBook Pro',
    });

    await connectAndJoin(guestSocket, {
      sessionId: session.sessionId,
      token: session.token,
      role: 'receiver',
      deviceName: 'iPhone 15',
    });

    // Guest listens for incoming phone number
    const guestCallPromise = new Promise<CallNumberPayload>((resolve) => {
      guestSocket.once('call:incoming_number', (payload) => resolve(payload));
    });

    // Host beams number
    const ackPromise = new Promise<{ success: boolean }>((resolve) => {
      hostSocket.emit(
        'call:beam_number',
        {
          sessionId: currentSessionId,
          phoneNumber: '+1 (555) 019-2834',
          contactName: 'Doctor Office',
        },
        (res) => resolve(res),
      );
    });

    const ack = await ackPromise;
    expect(ack.success).toBe(true);

    const callPayload = await guestCallPromise;
    expect(callPayload.phoneNumber).toBe('+1 (555) 019-2834');
    expect(callPayload.contactName).toBe('Doctor Office');
    expect(callPayload.senderName).toBe('MacBook Pro');
  });

  it('beams verification code from guest to host and triggers incoming_code event', async () => {
    const hostCodePromise = new Promise<VerificationCodePayload>((resolve) => {
      hostSocket.once('call:incoming_code', (payload) => resolve(payload));
    });

    const ackPromise = new Promise<{ success: boolean }>((resolve) => {
      guestSocket.emit(
        'call:beam_code',
        {
          sessionId: currentSessionId,
          code: '849201',
        },
        (res) => resolve(res),
      );
    });

    const ack = await ackPromise;
    expect(ack.success).toBe(true);

    const codePayload = await hostCodePromise;
    expect(codePayload.code).toBe('849201');
    expect(codePayload.senderName).toBe('iPhone 15');
  });
});
