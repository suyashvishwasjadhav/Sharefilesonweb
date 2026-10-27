import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/server/app.js';
import { sessionService } from '../../src/server/services/sessionService.js';
import { fileStorageService } from '../../src/server/services/fileStorageService.js';

describe('Transfer Pipeline Integration Tests', () => {
  const app = createApp();
  let sessionId: string;
  let sessionToken: string;
  let testTransferId: string;
  let uploadToken: string;
  let downloadToken: string;

  const testContent = Buffer.from('Hello LocalSend Web! This is a real binary payload for testing offline transfer.');
  const testFileName = 'my_test_document.txt';

  beforeAll(async () => {
    // Create pairing session
    const session = sessionService.createSession('MacBook Test');
    sessionId = session.sessionId;
    sessionToken = session.token;
  });

  afterAll(async () => {
    if (testTransferId) {
      await fileStorageService.deleteTransferFiles(testTransferId);
    }
  });

  it('POST /api/transfers/offer registers an accepted transfer record', async () => {
    const res = await request(app)
      .post('/api/transfers/offer')
      .send({
        sessionId,
        token: sessionToken,
        fileName: testFileName,
        fileSize: testContent.length,
        fileType: 'text/plain',
      });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('transferId');
    expect(res.body).toHaveProperty('uploadToken');
    expect(res.body.status).toBe('accepted');

    testTransferId = res.body.transferId;
    uploadToken = res.body.uploadToken;
  });

  it('POST /api/transfers/:id/upload streams file directly to disk', async () => {
    const res = await request(app)
      .post(`/api/transfers/${testTransferId}/upload?token=${uploadToken}`)
      .set('Content-Type', 'application/octet-stream')
      .send(testContent);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ready');
    expect(res.body.bytesWritten).toBe(testContent.length);
    expect(res.body).toHaveProperty('downloadToken');

    downloadToken = res.body.downloadToken;
  });

  it('GET /api/transfers/:id/download streams complete file and verifies integrity', async () => {
    const res = await request(app)
      .get(`/api/transfers/${testTransferId}/download?token=${downloadToken}`)
      .responseType('blob');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/plain');
    expect(res.headers['content-disposition']).toContain(testFileName);
    expect(res.headers['content-length']).toBe(String(testContent.length));
    expect(Buffer.compare(Buffer.from(res.body), testContent)).toBe(0);
  });

  it('GET /api/transfers/:id/download supports HTTP Range requests (partial content)', async () => {
    // Request first 5 bytes: bytes=0-4
    const res = await request(app)
      .get(`/api/transfers/${testTransferId}/download?token=${downloadToken}`)
      .set('Range', 'bytes=0-4')
      .responseType('blob');

    expect(res.status).toBe(206); // Partial Content
    expect(res.headers['content-range']).toBe(`bytes 0-4/${testContent.length}`);
    expect(res.headers['content-length']).toBe('5');
    expect(Buffer.from(res.body).toString('utf-8')).toBe('Hello');
  });

  it('rejects unauthorized download token with 401', async () => {
    const res = await request(app).get(`/api/transfers/${testTransferId}/download?token=wrong_token`);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED_DOWNLOAD');
  });

  it('rejects unauthorized upload token with 401', async () => {
    const res = await request(app)
      .post(`/api/transfers/${testTransferId}/upload?token=wrong_token`)
      .send(Buffer.from('fake'));

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED_UPLOAD');
  });
});
