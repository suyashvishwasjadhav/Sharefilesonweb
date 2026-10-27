import type { Server, Socket } from 'socket.io';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData,
} from '../../../shared/socketTypes.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

interface ActiveCaptureLock {
  requestId: string;
  sessionId: string;
  requesterDeviceId: string;
  requesterName: string;
  mode: 'photo' | 'video' | 'audio' | 'document';
  startTime: number;
}

// Map from sessionId to active capture lock
const activeCaptureLocks = new Map<string, ActiveCaptureLock>();
const CAPTURE_LOCK_TTL_MS = 60000; // 60s max before auto-release

/**
 * Release active capture lock for a session and notify waiting room peers
 */
export function releaseCaptureLock(sessionId: string, io?: AppServer): void {
  if (activeCaptureLocks.has(sessionId)) {
    activeCaptureLocks.delete(sessionId);
    if (io) {
      io.to(`session:${sessionId}`).emit('capture:lock_released', { sessionId });
    }
  }
}

/**
 * Register Remote Capture ("Insert from Phone") Socket.IO event handlers with Concurrency Barrier
 */
export function registerCaptureSocketHandlers(io: AppServer, socket: AppSocket): void {
  /**
   * Device requests photo, video, audio, or document capture from remote peer
   */
  socket.on('capture:request', (payload, callback) => {
    const { sessionId, targetDeviceId, requestId, requesterDeviceId, requesterName, mode } = payload;
    const room = `session:${sessionId}`;

    const existingLock = activeCaptureLocks.get(sessionId);
    const now = Date.now();

    // Check if another device currently holds an active capture lock on this session
    if (existingLock && now - existingLock.startTime < CAPTURE_LOCK_TTL_MS) {
      // If a different device is already requesting/capturing, reject to prevent collision
      if (existingLock.requesterDeviceId !== requesterDeviceId && existingLock.requestId !== requestId) {
        const busyDeviceName = existingLock.requesterName || 'Another device';
        const message = `${busyDeviceName} is currently capturing media. Please wait for it to complete.`;

        socket.emit('capture:busy', {
          busyDeviceName,
          mode: existingLock.mode,
          message,
        });

        callback?.({
          success: false,
          error: 'BUSY',
          busyDeviceName,
          message,
        });
        return;
      }
    }

    // Acquire lock for this session
    activeCaptureLocks.set(sessionId, {
      requestId,
      sessionId,
      requesterDeviceId,
      requesterName: requesterName || socket.data.deviceName || 'Device',
      mode,
      startTime: now,
    });

    if (targetDeviceId) {
      // Send directly to targeted mobile device
      io.to(targetDeviceId).emit('capture:requested', payload);
    } else {
      // Broadcast to all paired devices in the session room (excluding requester)
      socket.to(room).emit('capture:requested', payload);
    }

    callback?.({ success: true });
  });

  /**
   * Device cancels pending capture request -> release lock immediately
   */
  socket.on('capture:cancel', ({ requestId, sessionId }, callback) => {
    const sId = sessionId || socket.data.sessionId;
    if (sId) {
      const room = `session:${sId}`;
      const existing = activeCaptureLocks.get(sId);
      if (existing && existing.requestId === requestId) {
        releaseCaptureLock(sId, io);
      }
      socket.to(room).emit('capture:canceled', { requestId });
    }
    callback?.({ success: true });
  });

  /**
   * Device declines capture request -> release lock immediately
   */
  socket.on('capture:declined', ({ requestId, sessionId, reason }, callback) => {
    const sId = sessionId || socket.data.sessionId;
    if (sId) {
      const room = `session:${sId}`;
      const existing = activeCaptureLocks.get(sId);
      if (existing && existing.requestId === requestId) {
        releaseCaptureLock(sId, io);
      }
      socket.to(room).emit('capture:declined', {
        requestId,
        deviceName: socket.data.deviceName || 'Device',
        reason,
      });
    }
    callback?.({ success: true });
  });

  /**
   * Disconnect safety: if requesting socket drops, release lock so room isn't permanently locked
   */
  socket.on('disconnect', () => {
    const sId = socket.data.sessionId;
    if (sId) {
      const existing = activeCaptureLocks.get(sId);
      if (existing && existing.requesterDeviceId === socket.id) {
        releaseCaptureLock(sId, io);
      }
    }
  });
}
