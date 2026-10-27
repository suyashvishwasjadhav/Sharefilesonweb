import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'http';
import type { AddressInfo } from 'net';
import { io as ClientSocket, type Socket as ClientSocketType } from 'socket.io-client';
import { createApp } from '../../src/server/app.js';
import { createSocketServer } from '../../src/server/sockets/socketServer.js';
import { sessionService } from '../../src/server/services/sessionService.js';
import { WEBRTC_FALLBACK_TIMEOUT_MS, WebRTCManager } from '../../src/client/services/webrtcManager.js';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from '../../src/shared/socketTypes.js';

describe('Phase 21: Direct WebRTC DataChannel P2P Layer (Zero-Server-Disk Transfers)', () => {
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

  it('relays WebRTC offer, answer, and ice candidates between host and guest sockets', async () => {
    const session = sessionService.createSession('Mac Host');

    // 1. Host connects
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

    // 2. Guest connects
    guestSocket = ClientSocket(serverUrl, { transports: ['websocket'] });
    await new Promise<void>((resolve, reject) => {
      guestSocket.on('connect', () => {
        guestSocket.emit(
          'session:join',
          {
            sessionId: session.sessionId,
            token: session.token,
            role: 'receiver',
            deviceName: 'iPhone 15',
          },
          (res) => (res.success ? resolve() : reject(new Error(res.error))),
        );
      });
    });

    const hostSocketId = hostSocket.id!;
    const guestSocketId = guestSocket.id!;

    // 3. Host sends webrtc:offer to Guest
    const offerPromise = new Promise<{
      senderDeviceId: string;
      sdp: unknown;
      transferId?: string;
      fileMetadata?: Partial<FileMetadata>;
    }>((resolve) => {
      guestSocket.on('webrtc:offer', (payload) => {
        resolve(payload);
      });
    });

    const mockOfferSdp = { type: 'offer', sdp: 'v=0\r\no=- 12345 2 IN IP4 127.0.0.1\r\ns=-\r\n' };
    hostSocket.emit('webrtc:offer', {
      targetDeviceId: guestSocketId,
      sdp: mockOfferSdp,
      transferId: 'transfer-p2p-1',
      fileMetadata: {
        transferId: 'transfer-p2p-1',
        fileName: 'nature.jpg',
        fileSize: 2048,
        fileType: 'image/jpeg',
      },
    });

    const receivedOffer = await offerPromise;
    expect(receivedOffer.senderDeviceId).toBe(hostSocketId);
    expect(receivedOffer.transferId).toBe('transfer-p2p-1');
    expect(receivedOffer.fileMetadata?.fileName).toBe('nature.jpg');
    expect((receivedOffer.sdp as { type: string }).type).toBe('offer');

    // 4. Guest sends webrtc:answer to Host
    const answerPromise = new Promise<{ senderDeviceId: string; sdp: unknown; transferId?: string }>((resolve) => {
      hostSocket.on('webrtc:answer', (payload) => {
        resolve(payload);
      });
    });

    const mockAnswerSdp = { type: 'answer', sdp: 'v=0\r\no=- 54321 2 IN IP4 127.0.0.1\r\ns=-\r\n' };
    guestSocket.emit('webrtc:answer', {
      targetDeviceId: hostSocketId,
      sdp: mockAnswerSdp,
      transferId: 'transfer-p2p-1',
    });

    const receivedAnswer = await answerPromise;
    expect(receivedAnswer.senderDeviceId).toBe(guestSocketId);
    expect(receivedAnswer.transferId).toBe('transfer-p2p-1');
    expect((receivedAnswer.sdp as { type: string }).type).toBe('answer');

    // 5. Host sends webrtc:ice_candidate to Guest
    const candidatePromise = new Promise<{ senderDeviceId: string; candidate: unknown; transferId?: string }>((resolve) => {
      guestSocket.on('webrtc:ice_candidate', (payload) => {
        resolve(payload);
      });
    });

    const mockCandidate = { candidate: 'candidate:1 1 UDP 2130706431 192.168.1.50 50000 typ host', sdpMid: '0' };
    hostSocket.emit('webrtc:ice_candidate', {
      targetDeviceId: guestSocketId,
      candidate: mockCandidate,
      transferId: 'transfer-p2p-1',
    });

    const receivedCandidate = await candidatePromise;
    expect(receivedCandidate.senderDeviceId).toBe(hostSocketId);
    expect(receivedCandidate.transferId).toBe('transfer-p2p-1');
    expect(receivedCandidate.candidate.sdpMid).toBe('0');
  });

  it('triggers HTTP fallback if WebRTC is unsupported in environment', async () => {
    const manager = new WebRTCManager();
    // In node/vitest, window is undefined or RTCPeerConnection is not native, so isSupported() is false
    expect(manager.isSupported()).toBe(false);

    let fallbackCalled = false;
    let fallbackReason = '';

    const started = await manager.sendFileP2P({
      targetDeviceId: 'target-123',
      transferId: 't-123',
      file: new File(['hello'], 'hello.txt'),
      onFallback: (reason) => {
        fallbackCalled = true;
        fallbackReason = reason;
      },
    });

    expect(started).toBe(false);
    expect(fallbackCalled).toBe(true);
    expect(fallbackReason).toContain('WebRTC is not supported');
  });

  it('defines 3-second timeout constant matching Phase 21 specification', () => {
    expect(WEBRTC_FALLBACK_TIMEOUT_MS).toBe(3000);
  });
});
