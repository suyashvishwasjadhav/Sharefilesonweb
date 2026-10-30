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
} from '../../src/shared/socketTypes.js';

describe('Mac Remote Suite Integration (Lock Screen, Peek Screen, Wireless Trackpad)', () => {
  let server: http.Server;
  let serverUrl: string;
  let hostSocket: ClientSocketType<ServerToClientEvents, ClientToServerEvents>;
  let phoneSocket: ClientSocketType<ServerToClientEvents, ClientToServerEvents>;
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
    if (phoneSocket?.connected) phoneSocket.disconnect();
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

  it('pairs host and phone for native Mac control commands', async () => {
    const session = sessionService.createSession('admin');
    currentSessionId = session.sessionId;

    hostSocket = ClientSocket(serverUrl, { transports: ['websocket'] });
    phoneSocket = ClientSocket(serverUrl, { transports: ['websocket'] });

    await connectAndJoin(hostSocket, {
      sessionId: session.sessionId,
      token: session.token,
      role: 'sender',
      deviceName: 'MacBook Pro Host',
    });

    await connectAndJoin(phoneSocket, {
      sessionId: session.sessionId,
      token: session.token,
      role: 'receiver',
      deviceName: 'iPhone Client',
    });

    const devices = sessionService.getConnectedDevices(session.sessionId);
    expect(devices.length).toBeGreaterThanOrEqual(1);
  });

  it('receives mac:lock request from phone and notifies room', async () => {
    const lockNotified = new Promise<{ triggeredByName: string; timestamp: number }>((resolve) => {
      hostSocket.once('mac:locked', (payload) => {
        resolve(payload);
      });
    });

    const ack = await new Promise<{ success: boolean }>((resolve) => {
      phoneSocket.emit('mac:lock', { sessionId: currentSessionId }, (res) => {
        resolve(res);
      });
    });

    expect(ack.success).toBe(true);
    const locked = await lockNotified;
    expect(locked.triggeredByName).toBe('iPhone Client');
    expect(locked.timestamp).toBeGreaterThan(0);
  });

  it('handles screen:peek_request and relays captured frame to room', async () => {
    const frameReceived = new Promise<{ imageBase64: string; timestamp: number }>((resolve) => {
      phoneSocket.once('screen:peek_received', (payload) => {
        resolve(payload);
      });
    });

    // Host simulates sending peek frame
    hostSocket.emit('screen:peek_frame', {
      sessionId: currentSessionId,
      imageBase64: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD',
    });

    const received = await frameReceived;
    expect(received.imageBase64).toContain('data:image/jpeg');
    expect(received.timestamp).toBeGreaterThan(0);
  });

  it('processes trackpad move, click, scroll, and presentation key events without error', async () => {
    phoneSocket.emit('trackpad:move', {
      sessionId: currentSessionId,
      dx: 5,
      dy: -3,
    });

    phoneSocket.emit('trackpad:click', {
      sessionId: currentSessionId,
      button: 'left',
    });

    phoneSocket.emit('trackpad:scroll', {
      sessionId: currentSessionId,
      dy: 2,
    });

    phoneSocket.emit('trackpad:key', {
      sessionId: currentSessionId,
      key: 'right',
    });

    // Small delay to ensure events are processed cleanly through Node event loop
    await new Promise((r) => setTimeout(r, 100));
    expect(phoneSocket.connected).toBe(true);
  });
});

