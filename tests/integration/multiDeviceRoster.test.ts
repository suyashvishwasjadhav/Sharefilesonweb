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
  DeviceInfo,
} from '../../src/shared/socketTypes.js';

describe('Phase 16 / Phase 24: Multi-Device Real-Time Roster & Presence State Machine', () => {
  let server: http.Server;
  let serverUrl: string;
  let hostSocket: ClientSocketType<ServerToClientEvents, ClientToServerEvents>;
  let phone1Socket: ClientSocketType<ServerToClientEvents, ClientToServerEvents>;
  let phone2Socket: ClientSocketType<ServerToClientEvents, ClientToServerEvents>;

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
    if (phone1Socket?.connected) phone1Socket.disconnect();
    if (phone2Socket?.connected) phone2Socket.disconnect();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('synchronizes real-time device roster when multiple peers enter and leave the room', async () => {
    const session = sessionService.createSession('Mac Host');

    // 1. Host connects
    hostSocket = ClientSocket(serverUrl, { transports: ['websocket'] });
    await new Promise<void>((resolve) => {
      hostSocket.on('connect', () => {
        hostSocket.emit(
          'session:join',
          { sessionId: session.sessionId, token: session.token, role: 'sender', deviceName: 'Mac Host' },
          () => resolve(),
        );
      });
    });

    // 2. Connect Guest 1 (Pixel 8) and listen on host for updated roster
    const rosterAfterPhone1Promise = new Promise<DeviceInfo[]>((resolve) => {
      hostSocket.on('session:devices', (payload) => {
        if (payload.connectedDevices?.some((d) => d.deviceName === 'Pixel 8')) {
          resolve(payload.connectedDevices);
        }
      });
    });

    phone1Socket = ClientSocket(serverUrl, { transports: ['websocket'] });
    await new Promise<void>((resolve) => {
      phone1Socket.on('connect', () => {
        phone1Socket.emit(
          'session:join',
          { sessionId: session.sessionId, token: session.token, role: 'receiver', deviceName: 'Pixel 8' },
          () => resolve(),
        );
      });
    });

    const devices1 = await rosterAfterPhone1Promise;
    expect(devices1.length).toBe(1);
    expect(devices1[0].deviceName).toBe('Pixel 8');

    // 3. Connect Guest 2 (iPad Air) and verify host receives updated roster with 2 devices
    const rosterAfterPhone2Promise = new Promise<DeviceInfo[]>((resolve) => {
      hostSocket.on('session:devices', (payload) => {
        if (payload.connectedDevices?.length === 2) {
          resolve(payload.connectedDevices);
        }
      });
    });

    phone2Socket = ClientSocket(serverUrl, { transports: ['websocket'] });
    await new Promise<void>((resolve) => {
      phone2Socket.on('connect', () => {
        phone2Socket.emit(
          'session:join',
          { sessionId: session.sessionId, token: session.token, role: 'receiver', deviceName: 'iPad Air' },
          () => resolve(),
        );
      });
    });

    const devices2 = await rosterAfterPhone2Promise;
    expect(devices2.length).toBe(2);
    const names = devices2.map((d) => d.deviceName);
    expect(names).toContain('Pixel 8');
    expect(names).toContain('iPad Air');

    // 4. Disconnect Phone 1 and verify host receives updated roster with only Phone 2 remaining
    const rosterAfterDisconnectPromise = new Promise<DeviceInfo[]>((resolve) => {
      hostSocket.on('session:devices', (payload) => {
        if (payload.connectedDevices?.length === 1 && payload.connectedDevices[0].deviceName === 'iPad Air') {
          resolve(payload.connectedDevices);
        }
      });
    });

    phone1Socket.disconnect();
    const remainingDevices = await rosterAfterDisconnectPromise;
    expect(remainingDevices.length).toBe(1);
    expect(remainingDevices[0].deviceName).toBe('iPad Air');
  });
});
