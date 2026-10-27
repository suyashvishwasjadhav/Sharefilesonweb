import type { Server, Socket } from 'socket.io';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData,
  TextSnippet,
} from '../../../shared/socketTypes.js';
import { sessionService } from '../../services/sessionService.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

/**
 * Register Live Text & Shared Clipboard Socket.IO event handlers
 */
export function registerLiveTextSocketHandlers(io: AppServer, socket: AppSocket): void {
  /**
   * Live Scratchpad: Character-by-character real-time text sync
   */
  socket.on('text:scratchpad:update', ({ sessionId, content, senderDeviceId, senderName }, callback) => {
    const room = `session:${sessionId}`;
    const updated = sessionService.updateScratchpad(sessionId, content, senderName);
    if (!updated) {
      callback?.({ success: false });
      return;
    }

    // Broadcast to all other peers in the room
    socket.to(room).emit('text:scratchpad:updated', {
      content,
      senderDeviceId: senderDeviceId || socket.id,
      senderName: senderName || socket.data.deviceName || 'Peer',
      updatedAt: updated.updatedAt,
    });
    callback?.({ success: true });
  });

  socket.on('text:scratchpad:clear', ({ sessionId, senderDeviceId }, callback) => {
    const room = `session:${sessionId}`;
    sessionService.clearScratchpad(sessionId);
    io.to(room).emit('text:scratchpad:cleared', {
      senderDeviceId: senderDeviceId || socket.id,
    });
    callback?.({ success: true });
  });

  /**
   * Snippets & Clipboard Feed: Push discrete text or links
   */
  socket.on('text:snippet:send', ({ sessionId, content, senderDeviceId, senderName }, callback) => {
    const room = `session:${sessionId}`;
    const trimmed = content.trim();
    if (!trimmed) {
      callback?.({ success: false });
      return;
    }

    const isUrl = /^https?:\/\/[^\s]+$/i.test(trimmed);
    const isPhone = !isUrl && /^\+?[0-9\s\-()]{7,}$/.test(trimmed);
    const isCode =
      !isUrl &&
      !isPhone &&
      (trimmed.includes('\n') ||
        trimmed.includes('const ') ||
        trimmed.includes('function ') ||
        trimmed.includes('import ') ||
        trimmed.includes('class ') ||
        (trimmed.includes('{') && trimmed.includes('}')));
    const type = isUrl ? 'url' : isPhone ? 'phone' : isCode ? 'code' : 'text';

    const snippet: TextSnippet = {
      id: crypto.randomUUID(),
      sessionId,
      senderDeviceId: senderDeviceId || socket.id,
      senderName: senderName || socket.data.deviceName || 'Peer',
      content: trimmed,
      type,
      timestamp: Date.now(),
    };

    const added = sessionService.addSnippet(sessionId, snippet);
    if (!added) {
      callback?.({ success: false });
      return;
    }

    // Broadcast new snippet to everyone in room including sender
    io.to(room).emit('text:snippet:new', added);
    callback?.({ success: true, snippet: added });
  });

  socket.on('text:snippet:delete', ({ sessionId, snippetId }, callback) => {
    const room = `session:${sessionId}`;
    sessionService.deleteSnippet(sessionId, snippetId);
    io.to(room).emit('text:snippet:deleted', { snippetId });
    callback?.({ success: true });
  });

  socket.on('text:snippet:clear_all', ({ sessionId }, callback) => {
    const room = `session:${sessionId}`;
    sessionService.clearSnippets(sessionId);
    io.to(room).emit('text:snippets:cleared');
    callback?.({ success: true });
  });
}
