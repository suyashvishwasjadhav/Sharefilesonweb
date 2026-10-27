import type { Server, Socket } from 'socket.io';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData,
  StreamCallRequest,
  StreamMode,
} from '../../../shared/socketTypes.js';
import { sessionService } from '../../services/sessionService.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

interface ActiveStreamSession {
  callId: string;
  sessionId: string;
  callerDeviceId: string;
  callerName: string;
  targetDeviceId: string;
  mode: StreamMode;
  startTime: number;
}

// Active calls keyed by callId
const activeStreamCalls = new Map<string, ActiveStreamSession>();

/**
 * Clean up any active stream calls if a device disconnects
 */
export function handleStreamDisconnect(io: AppServer, socketId: string): void {
  for (const [callId, call] of activeStreamCalls.entries()) {
    if (call.callerDeviceId === socketId || call.targetDeviceId === socketId) {
      const peerSocketId = call.callerDeviceId === socketId ? call.targetDeviceId : call.callerDeviceId;
      activeStreamCalls.delete(callId);
      io.to(peerSocketId).emit('stream:call_ended', {
        callId,
        reason: 'Peer disconnected.',
      });
      console.log(`[Stream] Ended call ${callId} due to disconnect of ${socketId}`);
    }
  }
}

/**
 * Register Live Stream & Intercom (Walkie-Talkie & Video Monitor) Socket.IO handlers
 */
export function registerStreamSocketHandlers(io: AppServer, socket: AppSocket): void {
  /**
   * Device initiates Walkie-Talkie or Video Monitor call
   */
  socket.on('stream:call_request', (payload: StreamCallRequest, callback) => {
    const { callId, sessionId, targetDeviceId } = payload;
    const room = `session:${sessionId}`;
    const session = sessionService.getSessionById(sessionId);

    // Automatically resolve target socket ID if not explicitly specified
    let targetSocketId = targetDeviceId;
    if (!targetSocketId && session) {
      if (socket.data.role === 'receiver') {
        targetSocketId = session.senderSocketId;
      } else if (session.connectedDevices.size > 0) {
        targetSocketId = Array.from(session.connectedDevices.keys())[0];
      }
    }

    if (targetSocketId) {
      activeStreamCalls.set(callId, {
        callId,
        sessionId,
        callerDeviceId: socket.id,
        callerName: payload.callerName,
        targetDeviceId: targetSocketId,
        mode: payload.mode,
        startTime: Date.now(),
      });

      io.to(targetSocketId).emit('stream:call_requested', {
        ...payload,
        callerDeviceId: socket.id,
        targetDeviceId: targetSocketId,
      });
    } else {
      // Broadcast to room excluding caller
      socket.to(room).emit('stream:call_requested', {
        ...payload,
        callerDeviceId: socket.id,
      });
    }

    console.log(`[Stream] Call request ${callId} (${payload.mode}) from ${socket.id} to ${targetSocketId || 'room'}`);
    callback?.({ success: true });
  });

  /**
   * Target device accepts or declines stream call
   */
  socket.on('stream:call_response', ({ callId, targetDeviceId, accepted, reason }, callback) => {
    let resolvedTarget = targetDeviceId;
    const existingCall = activeStreamCalls.get(callId);
    if (!resolvedTarget && existingCall) {
      resolvedTarget = existingCall.callerDeviceId === socket.id ? existingCall.targetDeviceId : existingCall.callerDeviceId;
    }

    if (accepted) {
      console.log(`[Stream] Call ${callId} accepted by ${socket.id}`);
    } else {
      console.log(`[Stream] Call ${callId} declined by ${socket.id}: ${reason || 'Declined'}`);
      activeStreamCalls.delete(callId);
    }

    if (resolvedTarget) {
      io.to(resolvedTarget).emit('stream:call_response', {
        callId,
        responderDeviceId: socket.id,
        accepted,
        reason,
      });
    }

    callback?.({ success: true });
  });

  /**
   * Either party ends the call
   */
  socket.on('stream:call_end', ({ callId, targetDeviceId }, callback) => {
    let resolvedTarget = targetDeviceId;
    const existingCall = activeStreamCalls.get(callId);
    if (!resolvedTarget && existingCall) {
      resolvedTarget = existingCall.callerDeviceId === socket.id ? existingCall.targetDeviceId : existingCall.callerDeviceId;
    }

    activeStreamCalls.delete(callId);
    console.log(`[Stream] Call ${callId} ended by ${socket.id}`);

    if (resolvedTarget) {
      io.to(resolvedTarget).emit('stream:call_ended', {
        callId,
        reason: 'Call ended by peer.',
      });
    }

    callback?.({ success: true });
  });

  /**
   * WebRTC Signaling: SDP Offer
   */
  socket.on('stream:signal_offer', ({ callId, targetDeviceId, sdp, mode }, callback) => {
    let resolvedTarget = targetDeviceId;
    const existingCall = activeStreamCalls.get(callId);
    if (!resolvedTarget && existingCall) {
      resolvedTarget = existingCall.callerDeviceId === socket.id ? existingCall.targetDeviceId : existingCall.callerDeviceId;
    }

    if (resolvedTarget) {
      io.to(resolvedTarget).emit('stream:signal_offer', {
        callId,
        senderDeviceId: socket.id,
        sdp,
        mode,
      });
    }
    callback?.({ success: true });
  });

  /**
   * WebRTC Signaling: SDP Answer
   */
  socket.on('stream:signal_answer', ({ callId, targetDeviceId, sdp, mode }, callback) => {
    let resolvedTarget = targetDeviceId;
    const existingCall = activeStreamCalls.get(callId);
    if (!resolvedTarget && existingCall) {
      resolvedTarget = existingCall.callerDeviceId === socket.id ? existingCall.targetDeviceId : existingCall.callerDeviceId;
    }

    if (resolvedTarget) {
      io.to(resolvedTarget).emit('stream:signal_answer', {
        callId,
        senderDeviceId: socket.id,
        sdp,
        mode,
      });
    }
    callback?.({ success: true });
  });

  /**
   * WebRTC Signaling: ICE Candidate
   */
  socket.on('stream:signal_candidate', ({ callId, targetDeviceId, candidate }) => {
    let resolvedTarget = targetDeviceId;
    const existingCall = activeStreamCalls.get(callId);
    if (!resolvedTarget && existingCall) {
      resolvedTarget = existingCall.callerDeviceId === socket.id ? existingCall.targetDeviceId : existingCall.callerDeviceId;
    }

    if (resolvedTarget) {
      io.to(resolvedTarget).emit('stream:signal_candidate', {
        callId,
        senderDeviceId: socket.id,
        candidate,
      });
    }
  });

  /**
   * Walkie-Talkie Push-to-Talk (PTT) speaking state
   */
  socket.on('stream:talk_state', ({ callId, targetDeviceId, isTalking }) => {
    let resolvedTarget = targetDeviceId;
    const existingCall = activeStreamCalls.get(callId);
    if (!resolvedTarget && existingCall) {
      resolvedTarget = existingCall.callerDeviceId === socket.id ? existingCall.targetDeviceId : existingCall.callerDeviceId;
    }

    if (resolvedTarget) {
      io.to(resolvedTarget).emit('stream:talk_state', {
        callId,
        senderDeviceId: socket.id,
        isTalking,
      });
    }
  });
}
