import type { Server as SocketIOServer, Socket } from 'socket.io';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData,
  BroadcastPermissionRequest,
} from '../../shared/socketTypes.js';
import { sessionService } from '../services/sessionService.js';
import { transferService } from '../services/transferService.js';
import { registerLiveTextSocketHandlers } from '../features/liveText/index.js';
import { registerCaptureSocketHandlers, releaseCaptureLock } from '../features/remoteCapture/index.js';
import { registerStreamSocketHandlers, handleStreamDisconnect } from '../features/liveStream/streamSocketHandlers.js';
import { registerCallSocketHandlers } from '../features/clickToCall/index.js';
import { registerMediaSocketHandlers, getRoomMediaState, triggerRoomBarrierSync } from '../features/nowPlaying/index.js';
import { registerPhoneControlSocketHandlers } from '../features/phoneControl/index.js';

interface PendingPermission {
  request: BroadcastPermissionRequest;
  requestingSocketId: string;
  hostSocketId: string;
  timer: NodeJS.Timeout;
}

const pendingPermissions = new Map<string, PendingPermission>();

export function registerSocketEvents(
  io: SocketIOServer<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>,
): void {
  io.on(
    'connection',
    (
      socket: Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>,
    ) => {
      console.log(`[Socket] Client connected: ${socket.id}`);

      /**
       * Handle device joining a session room
       */
      socket.on('session:join', (payload, callback) => {
        const { sessionId, token, role, deviceName, deviceType } = payload;

        if (role === 'sender') {
          const session = sessionService.getSessionById(sessionId);
          if (!session) {
            callback?.({ success: false, error: 'SESSION_NOT_FOUND' });
            return;
          }

          socket.data.sessionId = sessionId;
          socket.data.role = 'sender';
          socket.data.deviceName = deviceName || session.senderDeviceName;

          const room = `session:${sessionId}`;
          socket.join(room);
          sessionService.registerSenderSocket(sessionId, socket.id);

          // Notify already-paired peer devices in the room that the host has reconnected
          socket.to(room).emit('session:host_reconnected', {
            hostName: socket.data.deviceName,
            connectedDevices: sessionService.getConnectedDevices(sessionId),
          });

          // Send list of already connected peer devices to sender on reconnect
          const peersInRoom = sessionService.getConnectedDevices(sessionId);
          if (peersInRoom.length > 0) {
            socket.emit('session:devices', { connectedDevices: peersInRoom });
          }

          // Send current live scratchpad & snippets state to sender
          const scratchpad = sessionService.getScratchpad(sessionId);
          socket.emit('text:init', {
            scratchpad: scratchpad.content,
            scratchpadUpdatedAt: scratchpad.updatedAt,
            lastAuthor: scratchpad.author,
            snippets: sessionService.getSnippets(sessionId),
          });

          // Send current live media track state to sender if active
          const existingSenderMedia = getRoomMediaState(sessionId);
          if (existingSenderMedia) {
            socket.emit('media:state_changed', existingSenderMedia);
            if (existingSenderMedia.isPlaying) {
              triggerRoomBarrierSync(io, sessionId, existingSenderMedia.currentTime);
            }
          }

          console.log(`[Socket] Sender registered on room ${room} (device: ${socket.data.deviceName})`);
          callback?.({ success: true });
          return;
        }

        if (role === 'receiver') {
          const pairedSession = sessionService.pairSession(token, {
            socketId: socket.id,
            deviceName: deviceName || 'Mobile Device',
            deviceType,
          });

          if (!pairedSession) {
            callback?.({ success: false, error: 'INVALID_OR_EXPIRED_TOKEN' });
            return;
          }

          socket.data.sessionId = pairedSession.sessionId;
          socket.data.role = 'receiver';
          socket.data.deviceName = deviceName || pairedSession.receiverDeviceName;
          socket.data.token = token;

          const room = `session:${pairedSession.sessionId}`;
          socket.join(room);

          console.log(
            `[Socket] Receiver paired on room ${room} (device: ${socket.data.deviceName})`,
          );

          // Send current live scratchpad & snippets state to receiver
          const scratchpad = sessionService.getScratchpad(pairedSession.sessionId);
          socket.emit('text:init', {
            scratchpad: scratchpad.content,
            scratchpadUpdatedAt: scratchpad.updatedAt,
            lastAuthor: scratchpad.author,
            snippets: sessionService.getSnippets(pairedSession.sessionId),
          });

          // Send current live media track state to receiver if active
          const existingReceiverMedia = getRoomMediaState(pairedSession.sessionId);
          if (existingReceiverMedia) {
            socket.emit('media:state_changed', existingReceiverMedia);
            if (existingReceiverMedia.isPlaying) {
              triggerRoomBarrierSync(io, pairedSession.sessionId, existingReceiverMedia.currentTime);
            }
          }

          const allDevices = sessionService.getConnectedDevices(pairedSession.sessionId);
          const currentDevice = allDevices.find((d) => d.deviceId === socket.id) || {
            deviceId: socket.id,
            deviceName: socket.data.deviceName || 'Mobile Device',
            deviceType: deviceType || 'android',
          };

          // Notify the room that receiver is connected, with full connectedDevices list
          io.to(room).emit('device:connected', {
            device: currentDevice,
            sessionStatus: pairedSession.status,
            connectedDevices: allDevices,
            mode: pairedSession.mode,
          });

          io.to(room).emit('session:devices', { connectedDevices: allDevices, mode: pairedSession.mode });

          callback?.({ success: true });
          return;
        }

        callback?.({ success: false, error: 'INVALID_ROLE' });
      });

      /**
       * Propose a file transfer offer (either device in paired session)
       */
      socket.on('transfer:propose', (metadata, callback) => {
        const sessionId = socket.data.sessionId;
        if (!sessionId) {
          callback?.({ success: false, error: 'UNAUTHORIZED_SESSION' });
          return;
        }

        const room = `session:${sessionId}`;
        console.log(`[Socket] Transfer proposed in ${room}: "${metadata.fileName}" (${metadata.fileSize} bytes)`);

        // Release any active capture lock for this session since capture is complete
        releaseCaptureLock(sessionId, io);

        // Emit incoming offer to the other peer in the room
        socket.to(room).emit('transfer:incoming', metadata);
        callback?.({ success: true });
      });

      /**
       * Peer accepts a proposed transfer
       */
      socket.on('transfer:accept', ({ transferId }, callback) => {
        const sessionId = socket.data.sessionId;
        if (!sessionId) {
          callback?.({ success: false, error: 'UNAUTHORIZED_SESSION' });
          return;
        }

        const room = `session:${sessionId}`;
        console.log(`[Socket] Transfer ${transferId} accepted in ${room}`);

        const transfer = transferService.getTransfer(transferId);
        const uploadToken = transfer?.uploadToken || `auth_${transferId}_${Date.now()}`;

        // Notify sender that the transfer was accepted and provide upload details
        socket.to(room).emit('transfer:accepted', {
          transferId,
          uploadUrl: `/api/transfers/${transferId}/upload`,
          uploadToken,
          acceptedByDeviceId: socket.id,
        });

        callback?.({ success: true });
      });

      /**
       * Receiver declines a proposed transfer
       */
      socket.on('transfer:decline', ({ transferId, reason }, callback) => {
        const sessionId = socket.data.sessionId;
        const room = sessionId ? `session:${sessionId}` : null;

        if (room) {
          console.log(`[Socket] Transfer ${transferId} declined in ${room} (${reason || 'no reason'})`);
          socket.to(room).emit('transfer:declined', { transferId, reason });
        }

        callback?.({ success: true });
      });

      /**
       * Either party cancels an active transfer
       */
      socket.on('transfer:cancel', ({ transferId, reason }, callback) => {
        const sessionId = socket.data.sessionId;
        const room = sessionId ? `session:${sessionId}` : null;

        if (room) {
          console.log(`[Socket] Transfer ${transferId} canceled in ${room}`);
          io.to(room).emit('transfer:canceled', { transferId, reason });
        }

        callback?.({ success: true });
      });

      /**
       * Peer device reports download progress/completion/failure
       */
      socket.on('transfer:peer_status', (payload) => {
        const sessionId = socket.data.sessionId;
        const room = sessionId ? `session:${sessionId}` : null;
        if (room) {
          io.to(room).emit('transfer:peer_status', payload);
        }
      });

      /**
       * Sender revokes the pairing session
       */
      socket.on('session:revoke', ({ sessionId }, callback) => {
        if (socket.data.sessionId !== sessionId || socket.data.role !== 'sender') {
          callback?.({ success: false });
          return;
        }

        const room = `session:${sessionId}`;
        sessionService.revokeSession(sessionId);
        io.to(room).emit('session:revoked', { sessionId });
        io.to(room).emit('session:terminated', {
          sessionId,
          reason: 'The host ended the sharing session.',
        });

        // Purge staging files on disk
        transferService.purgeSessionTransfers(sessionId).catch((err) => {
          console.error(`[Socket] Failed to purge session transfers for ${sessionId}:`, err);
        });

        console.log(`[Socket] Session revoked and terminated by sender in ${room}`);
        callback?.({ success: true });
      });

      /**
       * Host sets room permission mode ('admin' | 'open')
       */
      socket.on('session:set_mode', ({ sessionId, mode }, callback) => {
        if (socket.data.sessionId !== sessionId || socket.data.role !== 'sender') {
          callback?.({ success: false, error: 'ONLY_HOST_CAN_CHANGE_MODE' });
          return;
        }

        const updated = sessionService.setSessionMode(sessionId, mode);
        if (!updated) {
          callback?.({ success: false, error: 'SESSION_NOT_FOUND' });
          return;
        }

        const room = `session:${sessionId}`;
        console.log(`[Socket] Host changed room mode to "${mode}" in ${room}`);
        io.to(room).emit('session:mode_changed', { mode });
        callback?.({ success: true, mode });
      });

      /**
       * Guest requests permission to broadcast to room (Phase 19)
       */
      socket.on('transfer:request_permission', (payload, callback) => {
        const sessionId = socket.data.sessionId || payload.sessionId;
        if (!sessionId) {
          callback?.({ success: false, status: 'denied', error: 'UNAUTHORIZED_SESSION' });
          return;
        }

        const session = sessionService.getSessionById(sessionId);
        if (!session || session.status === 'revoked' || session.status === 'expired') {
          callback?.({ success: false, status: 'denied', error: 'SESSION_INACTIVE' });
          return;
        }

        // Mode B: Open Room - instant approval without host prompt
        if (session.mode === 'open') {
          console.log(`[Socket] Open Room auto-approving broadcast for "${payload.fileName}"`);
          socket.emit('transfer:permission_granted', { requestId: payload.requestId });
          callback?.({ success: true, status: 'granted' });
          return;
        }

        // Mode A: Admin Room - host must approve
        const hostSocketId = session.senderSocketId;
        if (!hostSocketId) {
          callback?.({ success: false, status: 'denied', error: 'HOST_NOT_CONNECTED' });
          return;
        }

        const permissionRequest: BroadcastPermissionRequest = {
          requestId: payload.requestId,
          sessionId,
          deviceId: payload.deviceId || socket.id,
          deviceName: payload.deviceName || 'Guest Device',
          fileName: payload.fileName,
          fileSize: payload.fileSize,
          fileType: payload.fileType,
          peerCount: session.connectedDevices.size,
          requestedAt: Date.now(),
        };

        const timer = setTimeout(() => {
          console.log(`[Socket] Broadcast request ${payload.requestId} timed out after 30s`);
          pendingPermissions.delete(payload.requestId);
          io.to(socket.id).emit('transfer:permission_timeout', { requestId: payload.requestId });
          io.to(hostSocketId).emit('transfer:permission_timeout', { requestId: payload.requestId });
        }, 30000);

        pendingPermissions.set(payload.requestId, {
          request: permissionRequest,
          requestingSocketId: socket.id,
          hostSocketId,
          timer,
        });

        console.log(`[Socket] Relaying broadcast permission request ${payload.requestId} from "${permissionRequest.deviceName}" to host`);
        io.to(hostSocketId).emit('transfer:permission_requested', permissionRequest);
        callback?.({ success: true, status: 'pending' });
      });

      /**
       * Host responds to broadcast permission request (grant or decline)
       */
      socket.on('transfer:permission_response', ({ requestId, granted, reason }, callback) => {
        const pending = pendingPermissions.get(requestId);
        if (!pending) {
          callback?.({ success: false });
          return;
        }

        clearTimeout(pending.timer);
        pendingPermissions.delete(requestId);

        if (granted) {
          console.log(`[Socket] Host approved broadcast request ${requestId} for "${pending.request.fileName}"`);
          io.to(pending.requestingSocketId).emit('transfer:permission_granted', { requestId });
        } else {
          console.log(`[Socket] Host declined broadcast request ${requestId}: ${reason || 'Declined'}`);
          io.to(pending.requestingSocketId).emit('transfer:permission_denied', {
            requestId,
            reason: reason || 'Host declined your request to broadcast to the room.',
          });
        }

        callback?.({ success: true });
      });

      /**
       * Guest cancels a pending broadcast permission request
       */
      socket.on('transfer:cancel_permission_request', ({ requestId }, callback) => {
        const pending = pendingPermissions.get(requestId);
        if (pending) {
          clearTimeout(pending.timer);
          pendingPermissions.delete(requestId);
          io.to(pending.hostSocketId).emit('transfer:permission_timeout', { requestId });
        }
        callback?.({ success: true });
      });

      /**
       * WebRTC P2P Signaling (Phase 21)
       */
      socket.on('webrtc:offer', ({ targetDeviceId, sdp, transferId, fileMetadata }, callback) => {
        console.log(`[Socket] WebRTC offer forwarded from ${socket.id} to ${targetDeviceId}`);
        io.to(targetDeviceId).emit('webrtc:offer', {
          senderDeviceId: socket.id,
          sdp,
          transferId,
          fileMetadata,
        });
        callback?.({ success: true });
      });

      socket.on('webrtc:answer', ({ targetDeviceId, sdp, transferId }, callback) => {
        console.log(`[Socket] WebRTC answer forwarded from ${socket.id} to ${targetDeviceId}`);
        io.to(targetDeviceId).emit('webrtc:answer', {
          senderDeviceId: socket.id,
          sdp,
          transferId,
        });
        callback?.({ success: true });
      });

      socket.on('webrtc:ice_candidate', ({ targetDeviceId, candidate, transferId }) => {
        io.to(targetDeviceId).emit('webrtc:ice_candidate', {
          senderDeviceId: socket.id,
          candidate,
          transferId,
        });
      });

      /**
       * Feature: Live Text & Clipboard Sync
       */
      registerLiveTextSocketHandlers(io, socket);

      /**
       * Feature: Remote Capture ("Insert from Phone")
       */
      registerCaptureSocketHandlers(io, socket);

      /**
       * Feature: Live Stream & Intercom (Walkie-Talkie & Video Monitor)
       */
      registerStreamSocketHandlers(io, socket);

      /**
       * Feature #11: Click to Call & Verification Codes
       */
      registerCallSocketHandlers(io, socket);

      /**
       * Feature #28: Now Playing Media Remote & Lock-Screen Controller
       */
      registerMediaSocketHandlers(io, socket);

      /**
       * Phone Remote Control Suite (Buzzer, Torch, Battery, Instant Clipboard)
       */
      registerPhoneControlSocketHandlers(io, socket);

      /**
       * Clean up on socket disconnection
       */
      socket.on('disconnect', (reason) => {
        handleStreamDisconnect(io, socket.id);

        // Clean up any pending permissions involving this socket
        for (const [reqId, pending] of pendingPermissions.entries()) {
          if (pending.requestingSocketId === socket.id) {
            clearTimeout(pending.timer);
            pendingPermissions.delete(reqId);
            io.to(pending.hostSocketId).emit('transfer:permission_timeout', { requestId: reqId });
          } else if (pending.hostSocketId === socket.id) {
            clearTimeout(pending.timer);
            pendingPermissions.delete(reqId);
            io.to(pending.requestingSocketId).emit('transfer:permission_denied', {
              requestId: reqId,
              reason: 'Host disconnected before reviewing your request.',
            });
          }
        }

        const disconnectInfo = sessionService.handleDeviceDisconnect(socket.id);
        if (disconnectInfo) {
          const room = `session:${disconnectInfo.sessionId}`;
          console.log(`[Socket] ${disconnectInfo.role} disconnected from ${room} (reason: ${reason})`);

          socket.to(room).emit('device:disconnected', {
            deviceId: socket.id,
            role: disconnectInfo.role,
            reason: `Peer ${disconnectInfo.role} disconnected (${reason})`,
            connectedDevices: disconnectInfo.connectedDevices,
          });

          socket.to(room).emit('session:devices', {
            connectedDevices: disconnectInfo.connectedDevices,
          });
        }
      });
    },
  );
}
