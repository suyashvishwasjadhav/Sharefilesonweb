import type { Server as SocketIOServer, Socket } from 'socket.io';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData,
  MediaTrackInfo,
  MediaCommandPayload,
} from '../../../shared/socketTypes.js';
import { sessionService } from '../../services/sessionService.js';

// Active media playback state per session
const roomMediaStates = new Map<string, MediaTrackInfo>();

interface SyncBarrier {
  triggerId: string;
  sessionId: string;
  targetMediaTime: number;
  expectedClientIds: Set<string>;
  readyClientIds: Set<string>;
  fallbackTimer: NodeJS.Timeout;
}

const activeBarriers = new Map<string, SyncBarrier>();

export function getRoomMediaState(sessionId: string): MediaTrackInfo | undefined {
  return roomMediaStates.get(sessionId);
}

export function clearRoomMediaState(sessionId: string): void {
  roomMediaStates.delete(sessionId);
  const barrier = activeBarriers.get(sessionId);
  if (barrier) {
    clearTimeout(barrier.fallbackTimer);
    activeBarriers.delete(sessionId);
  }
}

/**
 * Initiates a Two-Phase Ready Barrier synchronization across all devices in a room
 * (Used on Play, Seek, Force Sync, and when a newcomer joins an already-playing room)
 */
export function triggerRoomBarrierSync(
  io: SocketIOServer<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>,
  sessionId: string,
  targetMediaTime?: number,
): void {
  const currentTrack = roomMediaStates.get(sessionId);
  if (!currentTrack) return;

  const room = `session:${sessionId}`;
  const roomSockets = io.sockets.adapter.rooms.get(room);
  const expectedClientIds = new Set<string>(roomSockets || []);

  const time = targetMediaTime !== undefined ? targetMediaTime : currentTrack.currentTime;
  const triggerId = `sync_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

  // Clear existing barrier if any
  const existing = activeBarriers.get(sessionId);
  if (existing) {
    clearTimeout(existing.fallbackTimer);
    activeBarriers.delete(sessionId);
  }

  const releaseBarrier = () => {
    const b = activeBarriers.get(sessionId);
    if (!b) return;
    clearTimeout(b.fallbackTimer);
    activeBarriers.delete(sessionId);

    const startAtServerTime = Date.now() + 250;
    io.to(room).emit('media:start_play', {
      sessionId,
      triggerId: b.triggerId,
      startAtServerTime,
      startMediaTime: b.targetMediaTime,
    });

    if (currentTrack) {
      currentTrack.isPlaying = true;
      currentTrack.currentTime = b.targetMediaTime;
      currentTrack.updatedAt = Date.now();
      io.to(room).emit('media:state_changed', currentTrack);
    }
  };

  if (expectedClientIds.size <= 1) {
    // Single client in room: schedule start directly
    const startAtServerTime = Date.now() + 100;
    currentTrack.isPlaying = true;
    currentTrack.currentTime = time;
    currentTrack.updatedAt = Date.now();

    io.to(room).emit('media:start_play', {
      sessionId,
      triggerId,
      startAtServerTime,
      startMediaTime: time,
    });
    io.to(room).emit('media:state_changed', currentTrack);
    return;
  }

  // Set fallback timeout (1200ms max wait)
  const fallbackTimer = setTimeout(() => {
    releaseBarrier();
  }, 1200);

  activeBarriers.set(sessionId, {
    triggerId,
    sessionId,
    targetMediaTime: time,
    expectedClientIds,
    readyClientIds: new Set<string>(),
    fallbackTimer,
  });

  // Notify all devices in the room to pause, pre-buffer, and report ready
  io.to(room).emit('media:prepare_play', {
    sessionId,
    triggerId,
    targetMediaTime: time,
  });
}

export function registerMediaSocketHandlers(
  io: SocketIOServer<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>,
  socket: Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>,
): void {
  /**
   * Clock synchronization ping for RTT & monotonic clock offset calculation
   */
  socket.on('media:ping_clock', ({ clientSendTime }, callback) => {
    callback({
      clientSendTime,
      serverTime: Date.now(),
    });
  });

  /**
   * Sync full media track state from host or active player to the room
   */
  socket.on('media:sync_state', ({ sessionId, track }, callback) => {
    const session = sessionService.getSessionById(sessionId);
    if (!session) {
      callback?.({ success: false });
      return;
    }

    const updatedTrack: MediaTrackInfo = {
      ...track,
      updatedAt: Date.now(),
      updatedBy: socket.data.deviceName || 'Device',
    };

    roomMediaStates.set(sessionId, updatedTrack);

    // Broadcast updated state to all peers in the session (excluding sender)
    socket.to(`session:${sessionId}`).emit('media:state_changed', updatedTrack);
    callback?.({ success: true });
  });

  /**
   * Client reports that its media element has buffered and is ready to play
   */
  socket.on('media:client_ready', ({ sessionId, triggerId }) => {
    const barrier = activeBarriers.get(sessionId);
    if (!barrier || barrier.triggerId !== triggerId) return;

    barrier.readyClientIds.add(socket.id);

    // Check if all expected clients in the room are ready
    let allReady = true;
    for (const id of barrier.expectedClientIds) {
      if (!barrier.readyClientIds.has(id)) {
        allReady = false;
        break;
      }
    }

    if (allReady) {
      clearTimeout(barrier.fallbackTimer);
      activeBarriers.delete(sessionId);

      // Release barrier: schedule synchronized start 250ms in the future
      const startAtServerTime = Date.now() + 250;
      const room = `session:${sessionId}`;

      io.to(room).emit('media:start_play', {
        sessionId,
        triggerId: barrier.triggerId,
        startAtServerTime,
        startMediaTime: barrier.targetMediaTime,
      });

      const currentTrack = roomMediaStates.get(sessionId);
      if (currentTrack) {
        currentTrack.isPlaying = true;
        currentTrack.currentTime = barrier.targetMediaTime;
        currentTrack.updatedAt = Date.now();
        io.to(room).emit('media:state_changed', currentTrack);
      }
    }
  });

  /**
   * Handle remote playback commands (play, pause, seek, volume, load)
   */
  socket.on('media:command', ({ sessionId, action, value, senderName }: MediaCommandPayload, callback) => {
    const session = sessionService.getSessionById(sessionId);
    if (!session) {
      callback?.({ success: false });
      return;
    }

    let currentTrack = roomMediaStates.get(sessionId);

    if (!currentTrack && action === 'load' && value && typeof value === 'object') {
      currentTrack = value as MediaTrackInfo;
    }

    if (!currentTrack) {
      currentTrack = {
        id: 'default',
        title: 'Room Audio',
        artist: 'LocalSend Web',
        duration: 0,
        currentTime: 0,
        isPlaying: false,
        volume: 1.0,
        updatedAt: Date.now(),
        updatedBy: senderName || socket.data.deviceName || 'Remote Device',
      };
    }

    const room = `session:${sessionId}`;
    const sender = senderName || socket.data.deviceName || 'Remote Device';

    // Broadcast all incoming commands to peer listeners
    socket.to(room).emit('media:command_received', {
      action,
      value,
      senderName: sender,
    });

    // Clear existing barrier if action is pause
    if (action === 'pause') {
      const existing = activeBarriers.get(sessionId);
      if (existing) {
        clearTimeout(existing.fallbackTimer);
        activeBarriers.delete(sessionId);
      }
      currentTrack.isPlaying = false;
      if (typeof value === 'number') {
        currentTrack.currentTime = value;
      }
      currentTrack.updatedAt = Date.now();
      currentTrack.updatedBy = sender;
      roomMediaStates.set(sessionId, currentTrack);

      io.to(room).emit('media:state_changed', currentTrack);
      callback?.({ success: true, state: currentTrack });
      return;
    }

    // Apply command mutations
    switch (action) {
      case 'volume':
        if (typeof value === 'number') {
          currentTrack.volume = Math.max(0, Math.min(1, value));
        }
        break;
      case 'load':
        if (value && typeof value === 'object') {
          const val = value as MediaTrackInfo;
          currentTrack = {
            ...val,
            target: val.target || 'both',
            kind: val.kind || 'audio',
            routing: val.routing || {
              laptopVideo: val.kind === 'video',
              laptopAudio: true,
              phoneVideo: val.kind === 'video',
              phoneAudio: true,
            },
            updatedAt: Date.now(),
          };
        }
        break;
      case 'target':
        if (value === 'laptop' || value === 'phone' || value === 'both') {
          currentTrack.target = value;
          currentTrack.routing = {
            laptopVideo: value === 'laptop' || value === 'both',
            laptopAudio: value === 'laptop' || value === 'both',
            phoneVideo: value === 'phone' || value === 'both',
            phoneAudio: value === 'phone' || value === 'both',
          };
        }
        break;
      case 'routing':
        if (value && typeof value === 'object') {
          currentTrack.routing = value as typeof currentTrack.routing;
        }
        break;
      case 'play':
        if (typeof value === 'number') {
          currentTrack.currentTime = Math.max(0, value);
        }
        currentTrack.isPlaying = true;
        break;
      case 'seek':
        if (typeof value === 'number') {
          currentTrack.currentTime = Math.max(0, value);
        }
        break;
      case 'force_sync':
        if (typeof value === 'number') {
          currentTrack.currentTime = Math.max(0, value);
        }
        break;
    }

    currentTrack.updatedAt = Date.now();
    currentTrack.updatedBy = sender;
    roomMediaStates.set(sessionId, currentTrack);

    // Non-barrier actions: broadcast state update and return
    if (action !== 'play' && action !== 'force_sync' && !(action === 'seek' && currentTrack.isPlaying)) {
      io.to(room).emit('media:state_changed', currentTrack);
      callback?.({ success: true, state: currentTrack });
      return;
    }

    // Trigger barrier sync for play, force_sync, or active playing seek
    const targetTime = typeof value === 'number' ? value : currentTrack.currentTime;
    triggerRoomBarrierSync(io, sessionId, targetTime);
    callback?.({ success: true, state: currentTrack });
  });

  /**
   * Periodic lightweight time sync pulse across devices
   */
  socket.on('media:sync_time', ({ sessionId, currentTime, isPlaying }) => {
    const currentTrack = roomMediaStates.get(sessionId);
    if (currentTrack) {
      currentTrack.currentTime = currentTime;
      currentTrack.isPlaying = isPlaying;
      currentTrack.updatedAt = Date.now();
    }

    // Broadcast sync pulse to other devices in room
    socket.to(`session:${sessionId}`).emit('media:time_sync', {
      currentTime,
      isPlaying,
      timestamp: Date.now(),
    });
  });
}
