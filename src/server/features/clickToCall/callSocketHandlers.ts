import crypto from 'crypto';
import type { Server as SocketIOServer, Socket } from 'socket.io';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData,
  CallNumberPayload,
  VerificationCodePayload,
} from '../../../shared/socketTypes.js';
import { sessionService } from '../../services/sessionService.js';

export function registerCallSocketHandlers(
  _io: SocketIOServer<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>,
  socket: Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>,
): void {
  /**
   * Beam a phone number from one device (e.g. laptop) to the other (e.g. phone)
   */
  socket.on('call:beam_number', ({ sessionId, phoneNumber, contactName }, callback) => {
    const session = sessionService.getSessionById(sessionId);
    if (!session) {
      callback?.({ success: false, error: 'SESSION_NOT_FOUND' });
      return;
    }

    const trimmed = phoneNumber.trim();
    if (!trimmed) {
      callback?.({ success: false, error: 'EMPTY_PHONE_NUMBER' });
      return;
    }

    const room = `session:${sessionId}`;
    const payload: CallNumberPayload = {
      callId: crypto.randomUUID(),
      sessionId,
      phoneNumber: trimmed,
      contactName: contactName?.trim() || undefined,
      senderDeviceId: socket.id,
      senderName: socket.data.deviceName || 'Connected Device',
      timestamp: Date.now(),
    };

    console.log(`[ClickToCall] Beaming number ${trimmed} from ${payload.senderName} to room ${room}`);
    // Broadcast to other devices in room
    socket.to(room).emit('call:incoming_number', payload);
    callback?.({ success: true });
  });

  /**
   * Beam an SMS verification / OTP code from phone to computer
   */
  socket.on('call:beam_code', ({ sessionId, code }, callback) => {
    const session = sessionService.getSessionById(sessionId);
    if (!session) {
      callback?.({ success: false, error: 'SESSION_NOT_FOUND' });
      return;
    }

    const trimmed = code.trim();
    if (!trimmed) {
      callback?.({ success: false, error: 'EMPTY_CODE' });
      return;
    }

    const room = `session:${sessionId}`;
    const payload: VerificationCodePayload = {
      codeId: crypto.randomUUID(),
      sessionId,
      code: trimmed,
      senderDeviceId: socket.id,
      senderName: socket.data.deviceName || 'Phone',
      timestamp: Date.now(),
    };

    console.log(`[ClickToCall] Beaming verification code from ${payload.senderName} to room ${room}`);
    socket.to(room).emit('call:incoming_code', payload);
    callback?.({ success: true });
  });
}
