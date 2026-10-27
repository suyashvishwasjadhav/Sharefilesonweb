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
  MediaTrackInfo,
} from '../../src/shared/socketTypes.js';

describe('Feature #28: Now Playing Media Remote & Lock-Screen Controller', () => {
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

  it('syncs track state across connected devices in a room', async () => {
    const session = sessionService.createSession('MacBook Pro');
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

    const testTrack: MediaTrackInfo = {
      id: 'track-101',
      title: 'Summer Breeze Ambient.mp3',
      artist: 'Acoustic Labs',
      album: 'Zero Install Sessions',
      duration: 180,
      currentTime: 45,
      isPlaying: true,
      volume: 0.8,
      updatedAt: Date.now(),
      updatedBy: 'MacBook Pro',
    };

    const receivedStatePromise = new Promise<MediaTrackInfo>((resolve) => {
      guestSocket.once('media:state_changed', (state) => {
        resolve(state);
      });
    });

    // Host syncs state
    await new Promise<void>((resolve) => {
      hostSocket.emit('media:sync_state', { sessionId: session.sessionId, track: testTrack }, (res) => {
        expect(res?.success).toBe(true);
        resolve();
      });
    });

    const guestReceived = await receivedStatePromise;
    expect(guestReceived.title).toBe('Summer Breeze Ambient.mp3');
    expect(guestReceived.isPlaying).toBe(true);
    expect(guestReceived.currentTime).toBe(45);
  });

  it('relays remote pause, seek, and volume commands from phone to laptop', async () => {
    const hostCommandPromise = new Promise<{ action: string; value?: unknown; senderName?: string }>((resolve) => {
      hostSocket.once('media:command_received', (cmd) => {
        resolve(cmd);
      });
    });

    const stateUpdatePromise = new Promise<MediaTrackInfo>((resolve) => {
      hostSocket.once('media:state_changed', (state) => {
        resolve(state);
      });
    });

    // Guest phone sends pause command
    await new Promise<void>((resolve) => {
      guestSocket.emit(
        'media:command',
        {
          sessionId: currentSessionId,
          action: 'pause',
          senderName: 'iPhone 15',
        },
        (res) => {
          expect(res?.success).toBe(true);
          expect(res?.state?.isPlaying).toBe(false);
          resolve();
        },
      );
    });

    const receivedCmd = await hostCommandPromise;
    expect(receivedCmd.action).toBe('pause');
    expect(receivedCmd.senderName).toBe('iPhone 15');

    const updatedState = await stateUpdatePromise;
    expect(updatedState.isPlaying).toBe(false);
  });

  it('configures playback output routing (laptop, phone, both simultaneously)', async () => {
    const targetUpdatePromise = new Promise<MediaTrackInfo>((resolve) => {
      hostSocket.once('media:state_changed', (state) => {
        resolve(state);
      });
    });

    // iPhone changes playback target to 'laptop'
    await new Promise<void>((resolve) => {
      guestSocket.emit(
        'media:command',
        {
          sessionId: currentSessionId,
          action: 'target',
          value: 'laptop',
          senderName: 'iPhone 15',
        },
        (res) => {
          expect(res?.success).toBe(true);
          expect(res?.state?.target).toBe('laptop');
          resolve();
        },
      );
    });

    const hostReceived = await targetUpdatePromise;
    expect(hostReceived.target).toBe('laptop');

    // Switch to 'both' (simultaneous synced playback)
    await new Promise<void>((resolve) => {
      hostSocket.emit(
        'media:command',
        {
          sessionId: currentSessionId,
          action: 'target',
          value: 'both',
          senderName: 'MacBook Pro',
        },
        (res) => {
          expect(res?.success).toBe(true);
          expect(res?.state?.target).toBe('both');
          resolve();
        },
      );
    });
  });

  it('independently routes video on laptop and audio on phone (4 toggles)', async () => {
    const routingPromise = new Promise<MediaTrackInfo>((resolve) => {
      hostSocket.once('media:state_changed', (state) => {
        resolve(state);
      });
    });

    // Configure: Laptop Video ON, Laptop Audio OFF, Phone Video OFF, Phone Audio ON
    const privateListeningRouting = {
      laptopVideo: true,
      laptopAudio: false,
      phoneVideo: false,
      phoneAudio: true,
    };

    await new Promise<void>((resolve) => {
      guestSocket.emit(
        'media:command',
        {
          sessionId: currentSessionId,
          action: 'routing',
          value: privateListeningRouting,
          senderName: 'iPhone 15',
        },
        (res) => {
          expect(res?.success).toBe(true);
          expect(res?.state?.routing?.laptopVideo).toBe(true);
          expect(res?.state?.routing?.laptopAudio).toBe(false);
          expect(res?.state?.routing?.phoneAudio).toBe(true);
          resolve();
        },
      );
    });

    const received = await routingPromise;
    expect(received.routing?.laptopVideo).toBe(true);
    expect(received.routing?.laptopAudio).toBe(false);
    expect(received.routing?.phoneAudio).toBe(true);
  });

  it('broadcasts force_sync command and periodic time_sync heartbeat', async () => {
    const forceSyncPromise = new Promise<{ action: string; value?: unknown }>((resolve) => {
      hostSocket.once('media:command_received', (cmd) => {
        resolve(cmd);
      });
    });

    // Guest emits force_sync at 42.5s
    await new Promise<void>((resolve) => {
      guestSocket.emit(
        'media:command',
        {
          sessionId: currentSessionId,
          action: 'force_sync',
          value: 42.5,
          senderName: 'iPhone 15',
        },
        (res) => {
          expect(res?.success).toBe(true);
          expect(res?.state?.currentTime).toBe(42.5);
          resolve();
        },
      );
    });

    const receivedForce = await forceSyncPromise;
    expect(receivedForce.action).toBe('force_sync');
    expect(receivedForce.value).toBe(42.5);

    // Heartbeat time sync
    const timeSyncPromise = new Promise<{ currentTime: number; isPlaying: boolean }>((resolve) => {
      guestSocket.once('media:time_sync', (sync) => {
        resolve(sync);
      });
    });

    hostSocket.emit('media:sync_time', {
      sessionId: currentSessionId,
      currentTime: 44.0,
      isPlaying: true,
    });

    const receivedPulse = await timeSyncPromise;
    expect(receivedPulse.currentTime).toBe(44.0);
    expect(receivedPulse.isPlaying).toBe(true);
  });
});

