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

describe('Phone Remote Control Suite Integration (Buzzer, Torch, Battery, Instant Clipboard)', () => {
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

  it('connects host and phone and sets up pairing session', async () => {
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
      deviceName: 'Pixel 8 Phone',
    });

    const devices = sessionService.getConnectedDevices(session.sessionId);
    expect(devices.length).toBeGreaterThanOrEqual(1);
  });

  it('triggers Find My Phone buzzer alarm from host and phone receives event', async () => {
    const buzzPromise = new Promise<{ targetDeviceId?: string; active: boolean; triggeredByName: string }>((resolve) => {
      phoneSocket.once('phone:find_buzzed', (payload) => {
        resolve(payload);
      });
    });

    hostSocket.emit('phone:find_buzz', {
      sessionId: currentSessionId,
      targetDeviceId: phoneSocket.id,
      active: true,
    });

    const buzz = await buzzPromise;
    expect(buzz.active).toBe(true);
    expect(buzz.targetDeviceId).toBe(phoneSocket.id);
    expect(buzz.triggeredByName).toBe('MacBook Pro Host');

    // Verify dismiss
    const dismissPromise = new Promise<{ targetDeviceId?: string; dismissedByName: string }>((resolve) => {
      hostSocket.once('phone:find_dismissed', (payload) => {
        resolve(payload);
      });
    });

    phoneSocket.emit('phone:find_dismiss', {
      sessionId: currentSessionId,
      targetDeviceId: phoneSocket.id,
    });

    const dismissed = await dismissPromise;
    expect(dismissed.targetDeviceId).toBe(phoneSocket.id);
  });

  it('toggles torch from host and phone reports torch status update', async () => {
    const torchSetPromise = new Promise<{ targetDeviceId?: string; enabled: boolean }>((resolve) => {
      phoneSocket.once('phone:torch_set', (payload) => {
        resolve(payload);
      });
    });

    hostSocket.emit('phone:torch_toggle', {
      sessionId: currentSessionId,
      targetDeviceId: phoneSocket.id,
      enabled: true,
    });

    const torchSet = await torchSetPromise;
    expect(torchSet.enabled).toBe(true);
    expect(torchSet.targetDeviceId).toBe(phoneSocket.id);

    // Phone acknowledges torch status back to room
    const statusPromise = new Promise<{ deviceId: string; enabled: boolean; supported: boolean }>((resolve) => {
      hostSocket.once('phone:torch_state_changed', (payload) => {
        resolve(payload);
      });
    });

    phoneSocket.emit('phone:torch_status', {
      sessionId: currentSessionId,
      enabled: true,
      supported: true,
    });

    const status = await statusPromise;
    expect(status.enabled).toBe(true);
    expect(status.supported).toBe(true);
  });

  it('emits battery updates and notifies host in real time', async () => {
    const batteryPromise = new Promise<{ deviceId: string; level: number; charging: boolean }>((resolve) => {
      hostSocket.once('device:battery_changed', (payload) => {
        resolve(payload);
      });
    });

    phoneSocket.emit('device:battery_update', {
      sessionId: currentSessionId,
      level: 0.88,
      charging: true,
    });

    const battery = await batteryPromise;
    expect(battery.level).toBe(0.88);
    expect(battery.charging).toBe(true);

    // Verify sessionService tracks battery in connectedDevices
    const devices = sessionService.getConnectedDevices(currentSessionId);
    const phoneDevice = devices.find((d) => d.deviceId === phoneSocket.id);
    expect(phoneDevice?.battery?.level).toBe(0.88);
    expect(phoneDevice?.battery?.charging).toBe(true);
  });

  it('pushes instant clipboard text from host to phone', async () => {
    const clipPromise = new Promise<{ text: string; senderName: string; timestamp: number }>((resolve) => {
      phoneSocket.once('clipboard:received', (payload) => {
        resolve(payload);
      });
    });

    hostSocket.emit('clipboard:push', {
      sessionId: currentSessionId,
      text: 'https://example.com/login?otp=849201',
      senderName: 'MacBook Pro Host',
    });

    const clip = await clipPromise;
    expect(clip.text).toBe('https://example.com/login?otp=849201');
    expect(clip.senderName).toBe('MacBook Pro Host');
    expect(clip.timestamp).toBeGreaterThan(0);
  });
});

