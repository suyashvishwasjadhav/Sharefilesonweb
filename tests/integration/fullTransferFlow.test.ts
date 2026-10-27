import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'http';
import crypto from 'crypto';
import type { AddressInfo } from 'net';
import request from 'supertest';
import { io as ClientSocket, type Socket as ClientSocketType } from 'socket.io-client';
import { createApp } from '../../src/server/app.js';
import { createSocketServer } from '../../src/server/sockets/socketServer.js';
import { fileStorageService } from '../../src/server/services/fileStorageService.js';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  FileMetadata,
} from '../../src/shared/socketTypes.js';

describe('Complete End-to-End Transfer Flow with SHA-256 Verification', () => {
  let server: http.Server;
  let serverUrl: string;
  let app: ReturnType<typeof createApp>;

  let senderSocket: ClientSocketType<ServerToClientEvents, ClientToServerEvents>;
  let receiverSocket: ClientSocketType<ServerToClientEvents, ClientToServerEvents>;

  let testTransferId: string;

  // 1 MB binary payload with cryptographically random bytes
  const originalBytes = crypto.randomBytes(1024 * 1024);
  const originalSha256 = crypto.createHash('sha256').update(originalBytes).digest('hex');
  const testFileName = 'financial_audit_2026.pdf';

  beforeAll(async () => {
    app = createApp();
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
    if (testTransferId) {
      await fileStorageService.deleteTransferFiles(testTransferId);
    }
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('executes full pairing, transfer consent, upload streaming, and SHA-256 exact download', async () => {
    // Step 1: Mac sender initiates pairing session via REST API
    const sessionRes = await request(app)
      .post('/api/sessions')
      .send({ deviceName: 'MacBook Pro M2' });

    expect(sessionRes.status).toBe(201);
    const { sessionId, token: sessionToken } = sessionRes.body;
    expect(sessionId).toBeDefined();
    expect(sessionToken).toBeDefined();

    // Step 2: Mac sender connects to Socket.IO and joins session room
    senderSocket = ClientSocket(serverUrl, { transports: ['websocket'] });
    await new Promise<void>((resolve, reject) => {
      senderSocket.on('connect', () => {
        senderSocket.emit(
          'session:join',
          { sessionId, token: sessionToken, role: 'sender', deviceName: 'MacBook Pro M2' },
          (ack) => {
            if (ack.success) resolve();
            else reject(new Error(ack.error));
          },
        );
      });
    });

    // Step 3: Android phone scans QR code, verifies token via REST API
    const verifyRes = await request(app).get(`/api/sessions/${sessionToken}/verify`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.sessionId).toBe(sessionId);
    expect(verifyRes.body.senderDeviceName).toBe('MacBook Pro M2');

    // Step 4: Phone joins Socket.IO room as receiver
    const phoneConnectedPromise = new Promise<{ deviceName: string }>((resolve) => {
      senderSocket.on('device:connected', (payload) => {
        resolve({ deviceName: payload.device.deviceName });
      });
    });

    receiverSocket = ClientSocket(serverUrl, { transports: ['websocket'] });
    await new Promise<void>((resolve, reject) => {
      receiverSocket.on('connect', () => {
        receiverSocket.emit(
          'session:join',
          { sessionId, token: sessionToken, role: 'receiver', deviceName: 'Pixel 8' },
          (ack) => {
            if (ack.success) resolve();
            else reject(new Error(ack.error));
          },
        );
      });
    });

    const connectedDevice = await phoneConnectedPromise;
    expect(connectedDevice.deviceName).toBe('Pixel 8');

    // Step 5: Mac creates transfer offer
    const offerRes = await request(app)
      .post('/api/transfers/offer')
      .send({
        sessionId,
        token: sessionToken,
        fileName: testFileName,
        fileSize: originalBytes.length,
        fileType: 'application/pdf',
      });

    expect(offerRes.status).toBe(201);
    testTransferId = offerRes.body.transferId;
    const initialUploadToken = offerRes.body.uploadToken;

    // Step 6: Mac proposes file over socket; Phone receives transfer:incoming
    const incomingOfferPromise = new Promise<FileMetadata>((resolve) => {
      receiverSocket.on('transfer:incoming', (payload) => {
        resolve(payload);
      });
    });

    senderSocket.emit('transfer:propose', {
      transferId: testTransferId,
      sessionId,
      fileName: testFileName,
      fileSize: originalBytes.length,
      fileType: 'application/pdf',
    });

    const receivedOffer = await incomingOfferPromise;
    expect(receivedOffer.fileName).toBe(testFileName);
    expect(receivedOffer.fileSize).toBe(1024 * 1024);

    // Step 7: Phone accepts transfer; Mac receives transfer:accepted
    const acceptedPromise = new Promise<{ uploadToken: string }>((resolve) => {
      senderSocket.on('transfer:accepted', (payload) => {
        resolve(payload);
      });
    });

    receiverSocket.emit('transfer:accept', { transferId: testTransferId });
    const acceptedPayload = await acceptedPromise;
    const uploadToken = acceptedPayload.uploadToken || initialUploadToken;

    // Step 8: Mac streams raw bytes to local server
    const uploadRes = await request(app)
      .post(`/api/transfers/${testTransferId}/upload?token=${uploadToken}`)
      .set('Content-Type', 'application/octet-stream')
      .send(originalBytes);

    expect(uploadRes.status).toBe(200);
    expect(uploadRes.body.status).toBe('ready');
    expect(uploadRes.body.bytesWritten).toBe(1024 * 1024);
    const downloadToken = uploadRes.body.downloadToken;

    // Step 9: Phone initiates download using the download token
    const downloadRes = await request(app)
      .get(`/api/transfers/${testTransferId}/download?token=${downloadToken}`)
      .responseType('blob');

    expect(downloadRes.status).toBe(200);
    expect(downloadRes.headers['content-type']).toContain('application/pdf');
    expect(downloadRes.headers['content-disposition']).toContain(testFileName);

    const receivedBytes = Buffer.from(downloadRes.body);
    expect(receivedBytes.length).toBe(originalBytes.length);

    // Step 10: Cryptographic Hash Verification
    const receivedSha256 = crypto.createHash('sha256').update(receivedBytes).digest('hex');
    expect(receivedSha256).toBe(originalSha256);
  });
});
