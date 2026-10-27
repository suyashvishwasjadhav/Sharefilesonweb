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
  TextSnippet,
} from '../../src/shared/socketTypes.js';

describe('Phase 24: Hybrid Live Text & Clipboard Sharing Integration Tests', () => {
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

  it('synchronizes real-time scratchpad edits and discrete snippets between paired devices', async () => {
    const session = sessionService.createSession('MacBook Pro');

    // 1. Sender joins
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

    // 2. Receiver joins and receives text:init
    receiverSocket = ClientSocket(serverUrl, { transports: ['websocket'] });
    const initReceivedPromise = new Promise<{ scratchpad: string; snippets: TextSnippet[] }>((resolve) => {
      receiverSocket.on('text:init', (payload) => {
        resolve(payload);
      });
    });

    await new Promise<void>((resolve, reject) => {
      receiverSocket.on('connect', () => {
        receiverSocket.emit(
          'session:join',
          {
            sessionId: session.sessionId,
            token: session.token,
            role: 'receiver',
            deviceName: 'iPhone 15 Pro',
            deviceType: 'mobile',
          },
          (res) => {
            if (res.success) resolve();
            else reject(new Error(res.error));
          },
        );
      });
    });

    const initData = await initReceivedPromise;
    expect(initData.scratchpad).toBe('');
    expect(initData.snippets).toEqual([]);

    // 3. Sender writes live text into the shared scratchpad
    const scratchpadUpdatedPromise = new Promise<{ content: string; senderName?: string }>((resolve) => {
      receiverSocket.on('text:scratchpad:updated', (payload) => {
        resolve(payload);
      });
    });

    senderSocket.emit('text:scratchpad:update', {
      sessionId: session.sessionId,
      content: 'Wi-Fi password is: SuperSecret123!',
      senderName: 'MacBook Pro',
    });

    const updateEvent = await scratchpadUpdatedPromise;
    expect(updateEvent.content).toBe('Wi-Fi password is: SuperSecret123!');
    expect(updateEvent.senderName).toBe('MacBook Pro');

    // Verify session state on server
    const currentPad = sessionService.getScratchpad(session.sessionId);
    expect(currentPad?.content).toBe('Wi-Fi password is: SuperSecret123!');

    // 4. Receiver sends a discrete URL snippet
    const newSnippetPromise = new Promise<TextSnippet>((resolve) => {
      senderSocket.on('text:snippet:new', (snippet) => {
        resolve(snippet);
      });
    });

    receiverSocket.emit('text:snippet:send', {
      sessionId: session.sessionId,
      content: 'https://github.com/localsend/localsend',
      senderDeviceId: 'phone-socket-1',
      senderName: 'iPhone 15 Pro',
    });

    const snippet = await newSnippetPromise;
    expect(snippet.content).toBe('https://github.com/localsend/localsend');
    expect(snippet.type).toBe('url');
    expect(snippet.senderName).toBe('iPhone 15 Pro');

    // 5. Receiver sends a phone number snippet
    const phoneSnippetPromise = new Promise<TextSnippet>((resolve) => {
      senderSocket.on('text:snippet:new', (snippet) => {
        resolve(snippet);
      });
    });

    receiverSocket.emit('text:snippet:send', {
      sessionId: session.sessionId,
      content: '+1 (555) 234-5678',
      senderDeviceId: 'phone-socket-1',
      senderName: 'iPhone 15 Pro',
    });

    const phoneSnippet = await phoneSnippetPromise;
    expect(phoneSnippet.type).toBe('phone');

    // 6. Sender deletes the URL snippet
    const deletedSnippetPromise = new Promise<{ snippetId: string }>((resolve) => {
      receiverSocket.on('text:snippet:deleted', (payload) => {
        resolve(payload);
      });
    });

    senderSocket.emit('text:snippet:delete', {
      sessionId: session.sessionId,
      snippetId: snippet.id,
    });

    const deletedPayload = await deletedSnippetPromise;
    expect(deletedPayload.snippetId).toBe(snippet.id);

    // Verify server session snippets
    const remainingSnippets = sessionService.getSnippets(session.sessionId);
    expect(remainingSnippets.length).toBe(1);
    expect(remainingSnippets[0].id).toBe(phoneSnippet.id);

    // 7. Sender clears scratchpad
    const padClearedPromise = new Promise<{ senderDeviceId: string }>((resolve) => {
      receiverSocket.on('text:scratchpad:cleared', (payload) => {
        resolve(payload);
      });
    });

    senderSocket.emit('text:scratchpad:clear', {
      sessionId: session.sessionId,
      senderDeviceId: 'sender-device-id',
    });

    const clearedPayload = await padClearedPromise;
    expect(clearedPayload.senderDeviceId).toBe('sender-device-id');
    expect(sessionService.getScratchpad(session.sessionId)?.content).toBe('');
  });
});
