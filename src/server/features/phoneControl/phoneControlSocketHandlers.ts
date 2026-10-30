import type { Server as SocketIOServer, Socket } from 'socket.io';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData,
} from '../../../shared/socketTypes.js';
import { sessionService } from '../../services/sessionService.js';
import { nativeMacService } from './nativeMacService.js';

export function registerPhoneControlSocketHandlers(
  io: SocketIOServer<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>,
  socket: Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>,
): void {
  const sessionId = socket.data.sessionId;

  /**
   * Phone Find / Buzzer: Start or stop alarm on phone
   */
  socket.on('phone:find_buzz', (payload, callback) => {
    const sId = payload.sessionId || sessionId;
    if (!sId) {
      callback?.({ success: false });
      return;
    }

    const room = `session:${sId}`;
    const callerName = socket.data.deviceName || 'MacBook Host';

    if (payload.targetDeviceId) {
      sessionService.updateDevicePinging(sId, payload.targetDeviceId, payload.active);
    }

    // Broadcast buzzer event to room (or specific target phone)
    io.to(room).emit('phone:find_buzzed', {
      targetDeviceId: payload.targetDeviceId,
      active: payload.active,
      triggeredByName: callerName,
    });

    // Also broadcast refreshed device roster so Mac host sees ping status
    const devices = sessionService.getConnectedDevices(sId);
    io.to(room).emit('session:devices', { connectedDevices: devices });

    callback?.({ success: true });
  });

  /**
   * Phone Find / Buzzer: Dismissed by user on phone or Mac
   */
  socket.on('phone:find_dismiss', (payload, callback) => {
    const sId = payload.sessionId || sessionId;
    if (!sId) {
      callback?.({ success: false });
      return;
    }

    const room = `session:${sId}`;
    const dismisserName = socket.data.deviceName || 'Phone';

    if (payload.targetDeviceId) {
      sessionService.updateDevicePinging(sId, payload.targetDeviceId, false);
    }

    io.to(room).emit('phone:find_dismissed', {
      targetDeviceId: payload.targetDeviceId,
      dismissedByName: dismisserName,
    });

    const devices = sessionService.getConnectedDevices(sId);
    io.to(room).emit('session:devices', { connectedDevices: devices });

    callback?.({ success: true });
  });

  /**
   * Phone Torch: Mac host toggles phone torch
   */
  socket.on('phone:torch_toggle', (payload, callback) => {
    const sId = payload.sessionId || sessionId;
    if (!sId) {
      callback?.({ success: false });
      return;
    }

    const room = `session:${sId}`;
    io.to(room).emit('phone:torch_set', {
      targetDeviceId: payload.targetDeviceId,
      enabled: payload.enabled,
    });

    callback?.({ success: true });
  });

  /**
   * Phone Torch: Phone reports current torch state & hardware capability
   */
  socket.on('phone:torch_status', (payload) => {
    const sId = payload.sessionId || sessionId;
    if (!sId) return;

    sessionService.updateDeviceTorch(sId, socket.id, {
      enabled: payload.enabled,
      supported: payload.supported,
    });

    const room = `session:${sId}`;
    io.to(room).emit('phone:torch_state_changed', {
      deviceId: socket.id,
      enabled: payload.enabled,
      supported: payload.supported,
    });

    const devices = sessionService.getConnectedDevices(sId);
    io.to(room).emit('session:devices', { connectedDevices: devices });
  });

  /**
   * Battery Monitor: Phone emits battery percentage & charging status
   */
  socket.on('device:battery_update', (payload) => {
    const sId = payload.sessionId || sessionId;
    if (!sId) return;

    sessionService.updateDeviceBattery(sId, socket.id, {
      level: payload.level,
      charging: payload.charging,
    });

    const room = `session:${sId}`;
    io.to(room).emit('device:battery_changed', {
      deviceId: socket.id,
      level: payload.level,
      charging: payload.charging,
    });

    const devices = sessionService.getConnectedDevices(sId);
    io.to(room).emit('session:devices', { connectedDevices: devices });
  });

  /**
   * Instant Clipboard Push: Send clipboard text directly to phone or room
   */
  socket.on('clipboard:push', (payload, callback) => {
    const sId = payload.sessionId || sessionId;
    if (!sId) {
      callback?.({ success: false });
      return;
    }

    const room = `session:${sId}`;
    const senderName = payload.senderName || socket.data.deviceName || 'Device';

    io.to(room).emit('clipboard:received', {
      text: payload.text,
      senderName,
      timestamp: Date.now(),
    });

    callback?.({ success: true });
  });

  /**
   * Mac Native Screen Lock
   */
  socket.on('mac:lock', async (payload, callback) => {
    const sId = payload.sessionId || sessionId;
    if (!sId) {
      callback?.({ success: false, error: 'NO_SESSION' });
      return;
    }

    const res = await nativeMacService.lockScreen();
    const callerName = socket.data.deviceName || 'Phone';
    const room = `session:${sId}`;

    if (res.success) {
      io.to(room).emit('mac:locked', {
        triggeredByName: callerName,
        timestamp: Date.now(),
      });
    }

    callback?.(res);
  });

  /**
   * Peek Screen: Mobile phone requests a snapshot of Mac screen
   */
  socket.on('screen:peek_request', async (payload, callback) => {
    const sId = payload.sessionId || sessionId;
    if (!sId) {
      callback?.({ success: false, error: 'NO_SESSION' });
      return;
    }

    // 1. Try native screenshot first (100% silent & zero modals)
    const nativeSnapshot = await nativeMacService.captureScreen();
    if (nativeSnapshot) {
      const now = Date.now();
      callback?.({ success: true, imageBase64: nativeSnapshot, timestamp: now });
      const room = `session:${sId}`;
      io.to(room).emit('screen:peek_received', {
        imageBase64: nativeSnapshot,
        timestamp: now,
      });
      return;
    }

    // 2. Request host browser (SenderPage) to capture display frame
    const room = `session:${sId}`;
    io.to(room).emit('screen:peek_requested', {
      requesterSocketId: socket.id,
    });

    callback?.({ success: true });
  });

  /**
   * Host browser sends captured peek screen frame
   */
  socket.on('screen:peek_frame', (payload) => {
    const sId = payload.sessionId || sessionId;
    if (!sId) return;

    const room = `session:${sId}`;
    io.to(room).emit('screen:peek_received', {
      imageBase64: payload.imageBase64,
      timestamp: Date.now(),
    });
  });

  /**
   * Wireless Trackpad: Relative movement
   */
  socket.on('trackpad:move', (payload) => {
    nativeMacService.moveMouse(payload.dx, payload.dy);
  });

  /**
   * Wireless Trackpad: Click
   */
  socket.on('trackpad:click', (payload) => {
    nativeMacService.clickMouse(payload.button);
  });

  /**
   * Wireless Trackpad: Scroll
   */
  socket.on('trackpad:scroll', (payload) => {
    nativeMacService.scrollMouse(payload.dy);
  });

  /**
   * Wireless Trackpad: Key navigation
   */
  socket.on('trackpad:key', (payload) => {
    nativeMacService.sendKey(payload.key);
  });

  /**
   * Wireless Trackpad: Prompt macOS Accessibility Settings
   */
  socket.on('trackpad:prompt_ax', () => {
    nativeMacService.promptAccessibility();
  });
}

