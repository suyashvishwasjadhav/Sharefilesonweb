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
  StreamCallRequest,
} from '../../src/shared/socketTypes.js';

describe('Features #07 & #08: Walkie-Talkie (Intercom) & Video Monitor Signaling', () => {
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

  it('routes Walkie-Talkie call request from guest to host and handles acceptance', async () => {
    const session = sessionService.createSession('Mac Host');

    hostSocket = ClientSocket(serverUrl, { transports: ['websocket'] });
    guestSocket = ClientSocket(serverUrl, { transports: ['websocket'] });

    await connectAndJoin(hostSocket, {
      sessionId: session.sessionId,
      token: session.token,
      role: 'sender',
      deviceName: 'Mac Host',
    });

    await connectAndJoin(guestSocket, {
      sessionId: session.sessionId,
      token: session.token,
      role: 'receiver',
      deviceName: 'iPhone 15',
    });

    const callId = 'call_test_123';

    // Host listens for call request
    const requestPromise = new Promise<StreamCallRequest>((resolve) => {
      hostSocket.once('stream:call_requested', (req) => resolve(req));
    });

    // Guest initiates Walkie-Talkie request
    guestSocket.emit('stream:call_request', {
      callId,
      sessionId: session.sessionId,
      callerDeviceId: guestSocket.id || '',
      callerName: 'iPhone 15',
      targetDeviceId: hostSocket.id,
      mode: 'walkie_talkie',
      timestamp: Date.now(),
    });

    const receivedReq = await requestPromise;
    expect(receivedReq.callId).toBe(callId);
    expect(receivedReq.mode).toBe('walkie_talkie');
    expect(receivedReq.callerName).toBe('iPhone 15');

    // Host accepts call
    const acceptPromise = new Promise<{ callId: string; accepted: boolean }>((resolve) => {
      guestSocket.once('stream:call_response', (res) => resolve(res));
    });

    hostSocket.emit('stream:call_response', {
      callId,
      targetDeviceId: guestSocket.id || '',
      accepted: true,
    });

    const acceptRes = await acceptPromise;
    expect(acceptRes.callId).toBe(callId);
    expect(acceptRes.accepted).toBe(true);

    // Test Push-to-Talk (PTT) talk state relay
    const talkStatePromise = new Promise<{ isTalking: boolean }>((resolve) => {
      hostSocket.once('stream:talk_state', (payload) => resolve(payload));
    });

    guestSocket.emit('stream:talk_state', {
      callId,
      targetDeviceId: hostSocket.id || '',
      isTalking: true,
    });

    const talkState = await talkStatePromise;
    expect(talkState.isTalking).toBe(true);

    // Test WebRTC SDP offer and answer relay
    const offerPromise = new Promise<{ sdp: unknown; mode: string }>((resolve) => {
      hostSocket.once('stream:signal_offer', (payload) => resolve(payload));
    });

    guestSocket.emit('stream:signal_offer', {
      callId,
      targetDeviceId: hostSocket.id || '',
      sdp: { type: 'offer', sdp: 'fake_v_stream_sdp' },
      mode: 'walkie_talkie',
    });

    const offerPayload = await offerPromise;
    expect(offerPayload.mode).toBe('walkie_talkie');

    // Test call termination
    const endPromise = new Promise<{ callId: string }>((resolve) => {
      guestSocket.once('stream:call_ended', (payload) => resolve(payload));
    });

    hostSocket.emit('stream:call_end', {
      callId,
      targetDeviceId: guestSocket.id || '',
    });

    const endPayload = await endPromise;
    expect(endPayload.callId).toBe(callId);
  });

  it('notifies peer when a device in an active stream call abruptly disconnects', async () => {
    const session = sessionService.createSession('Mac Host 2');

    const s1: ClientSocketType<ServerToClientEvents, ClientToServerEvents> = ClientSocket(serverUrl, { transports: ['websocket'] });
    const s2: ClientSocketType<ServerToClientEvents, ClientToServerEvents> = ClientSocket(serverUrl, { transports: ['websocket'] });

    await connectAndJoin(s1, {
      sessionId: session.sessionId,
      token: session.token,
      role: 'sender',
    });

    await connectAndJoin(s2, {
      sessionId: session.sessionId,
      token: session.token,
      role: 'receiver',
      deviceName: 'Phone',
    });

    const callId = 'call_disconnect_test';

    // S2 calls S1 with ack confirmation
    await new Promise<void>((resolve) => {
      s2.emit(
        'stream:call_request',
        {
          callId,
          sessionId: session.sessionId,
          callerDeviceId: s2.id || '',
          callerName: 'Phone',
          targetDeviceId: s1.id,
          mode: 'video_monitor',
          timestamp: Date.now(),
        },
        () => resolve(),
      );
    });

    // S1 listens for abrupt disconnect of S2
    const disconnectEndPromise = new Promise<{ callId: string; reason?: string }>((resolve) => {
      s1.once('stream:call_ended', (payload) => resolve(payload));
    });

    // Abruptly disconnect S2
    s2.disconnect();

    const disconnectRes = await disconnectEndPromise;
    expect(disconnectRes.callId).toBe(callId);
    expect(disconnectRes.reason).toContain('Peer disconnected');

    s1.disconnect();
  });
});
