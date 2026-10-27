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
  FileMetadata,
} from '../../src/shared/socketTypes.js';

describe('Socket.IO Real-Time Signaling Layer', () => {
  let server: http.Server;
  let serverUrl: string;
  let senderSocket: ClientSocketType<ServerToClientEvents, ClientToServerEvents>;
  let receiverSocket: ClientSocketType<ServerToClientEvents, ClientToServerEvents>;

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
    if (senderSocket?.connected) senderSocket.disconnect();
    if (receiverSocket?.connected) receiverSocket.disconnect();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('connects sender and receiver into session room and notifies sender', async () => {
    const session = sessionService.createSession('MacBook Pro');

    // 1. Sender connects
    senderSocket = ClientSocket(serverUrl, { transports: ['websocket'] });

    await new Promise<void>((resolve, reject) => {
      senderSocket.on('connect', () => {
        senderSocket.emit(
          'session:join',
          { sessionId: session.sessionId, token: session.token, role: 'sender' },
          (res) => {
            if (res.success) resolve();
            else reject(new Error(res.error));
          },
        );
      });
    });

    // 2. Set up listener on sender for device:connected
    const receiverConnectedPromise = new Promise<{ deviceName: string }>((resolve) => {
      senderSocket.on('device:connected', (payload) => {
        resolve({ deviceName: payload.device.deviceName });
      });
    });

    // 3. Receiver connects and joins with pairing token
    receiverSocket = ClientSocket(serverUrl, { transports: ['websocket'] });

    await new Promise<void>((resolve, reject) => {
      receiverSocket.on('connect', () => {
        receiverSocket.emit(
          'session:join',
          {
            sessionId: session.sessionId,
            token: session.token,
            role: 'receiver',
            deviceName: 'Pixel 8 Phone',
          },
          (res) => {
            if (res.success) resolve();
            else reject(new Error(res.error));
          },
        );
      });
    });

    // 4. Verify sender was notified of receiver connection
    const connectedDevice = await receiverConnectedPromise;
    expect(connectedDevice.deviceName).toBe('Pixel 8 Phone');
  });

  it('orchestrates file transfer proposal, acceptance, and signaling', async () => {
    const testFile: FileMetadata = {
      transferId: 'transfer-test-1',
      sessionId: 'any',
      fileName: 'document.pdf',
      fileSize: 1024 * 1024 * 5, // 5 MB
      fileType: 'application/pdf',
    };

    // Receiver waits for transfer:incoming
    const incomingPromise = new Promise<FileMetadata>((resolve) => {
      receiverSocket.on('transfer:incoming', (payload) => {
        resolve(payload);
      });
    });

    // Sender proposes transfer
    await new Promise<void>((resolve) => {
      senderSocket.emit('transfer:propose', testFile, () => resolve());
    });

    const receivedOffer = await incomingPromise;
    expect(receivedOffer.fileName).toBe('document.pdf');
    expect(receivedOffer.fileSize).toBe(5242880);

    // Sender waits for transfer:accepted
    const acceptedPromise = new Promise<{ transferId: string; uploadUrl: string }>((resolve) => {
      senderSocket.on('transfer:accepted', (payload) => {
        resolve(payload);
      });
    });

    // Receiver accepts transfer
    await new Promise<void>((resolve) => {
      receiverSocket.emit('transfer:accept', { transferId: 'transfer-test-1' }, () => resolve());
    });

    const acceptPayload = await acceptedPromise;
    expect(acceptPayload.transferId).toBe('transfer-test-1');
    expect(acceptPayload.uploadUrl).toBe('/api/transfers/transfer-test-1/upload');
  });

  it('notifies sender when receiver disconnects', async () => {
    const disconnectPromise = new Promise<void>((resolve) => {
      senderSocket.on('device:disconnected', () => {
        resolve();
      });
    });

    receiverSocket.disconnect();
    await disconnectPromise;
  });
});
