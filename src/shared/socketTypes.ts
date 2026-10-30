import type { SessionStateType, TransferStateType } from './constants.js';

export interface DeviceInfo {
  deviceId: string;
  deviceName: string;
  deviceType: 'mac' | 'android' | 'ios' | 'windows' | 'linux' | 'browser';
  userAgent?: string;
  battery?: {
    level: number; // 0 to 1
    charging: boolean;
  };
  torchSupported?: boolean;
  torchActive?: boolean;
  isPinging?: boolean;
}

export interface FileMetadata {
  transferId: string;
  sessionId: string;
  fileName: string;
  fileSize: number;
  fileType: string;
}

export interface TransferProgressPayload {
  transferId: string;
  bytesTransferred: number;
  totalBytes: number;
  speedBytesPerSec: number;
  estimatedRemainingSec: number;
}

export interface DeviceTransferStatus {
  deviceId: string;
  deviceName: string;
  deviceType?: DeviceInfo['deviceType'];
  transferId: string;
  progress: number; // 0 to 100
  bytesTransferred?: number;
  totalBytes?: number;
  speedBytesPerSec: number;
  status: 'waiting' | 'downloading' | 'completed' | 'failed';
  error?: string;
  updatedAt: number;
}

export interface BroadcastPermissionRequest {
  requestId: string;
  sessionId: string;
  deviceId: string;
  deviceName: string;
  fileName: string;
  fileSize: number;
  fileType: string;
  peerCount: number;
  requestedAt: number;
}

export interface TextSnippet {
  id: string;
  sessionId: string;
  senderDeviceId: string;
  senderName: string;
  content: string;
  type: 'text' | 'url' | 'code' | 'phone';
  timestamp: number;
}

export interface CaptureRequest {
  requestId: string;
  sessionId: string;
  requesterDeviceId: string;
  requesterName: string;
  targetDeviceId?: string;
  mode: 'photo' | 'video' | 'audio' | 'document';
  instructions?: string;
  timestamp: number;
}

export interface CallNumberPayload {
  callId: string;
  sessionId: string;
  phoneNumber: string;
  contactName?: string;
  senderDeviceId: string;
  senderName: string;
  timestamp: number;
}

export interface VerificationCodePayload {
  codeId: string;
  sessionId: string;
  code: string;
  senderDeviceId: string;
  senderName: string;
  timestamp: number;
}

export type StreamMode = 'walkie_talkie' | 'video_monitor';

export interface StreamCallRequest {
  callId: string;
  sessionId: string;
  callerDeviceId: string;
  callerName: string;
  targetDeviceId?: string;
  mode: StreamMode;
  cameraFacing?: 'user' | 'environment';
  timestamp: number;
}

export type MediaPlaybackTarget = 'laptop' | 'phone' | 'both';
export type MediaKind = 'audio' | 'video';

export interface MediaRoutingConfig {
  laptopVideo: boolean;
  laptopAudio: boolean;
  phoneVideo: boolean;
  phoneAudio: boolean;
}

export interface MediaTrackInfo {
  id: string;
  title: string;
  artist?: string;
  album?: string;
  artworkUrl?: string;
  mediaUrl?: string;
  kind?: MediaKind;
  target?: MediaPlaybackTarget;
  routing?: MediaRoutingConfig;
  duration: number; // in seconds
  currentTime: number; // in seconds
  isPlaying: boolean;
  volume: number; // 0.0 to 1.0
  updatedAt: number;
  updatedBy: string;
}

export type MediaCommandAction = 'play' | 'pause' | 'seek' | 'volume' | 'load' | 'target' | 'routing' | 'force_sync';

export interface MediaCommandPayload {
  sessionId: string;
  action: MediaCommandAction;
  value?: number | string | MediaRoutingConfig | MediaTrackInfo;
  senderName?: string;
}

/**
 * Events sent from Client to Server
 */
export interface ClientToServerEvents {
  'session:join': (
    payload: {
      sessionId: string;
      token: string;
      role: 'sender' | 'receiver';
      deviceName?: string;
      deviceType?: 'mac' | 'android' | 'ios' | 'windows' | 'linux' | 'browser';
    },
    callback?: (response: { success: boolean; error?: string }) => void,
  ) => void;
  'transfer:propose': (
    payload: FileMetadata,
    callback?: (response: { success: boolean; error?: string }) => void,
  ) => void;
  'transfer:accept': (
    payload: { transferId: string },
    callback?: (response: { success: boolean; error?: string }) => void,
  ) => void;
  'transfer:decline': (
    payload: { transferId: string; reason?: string },
    callback?: (response: { success: boolean }) => void,
  ) => void;
  'transfer:cancel': (
    payload: { transferId: string; reason?: string },
    callback?: (response: { success: boolean }) => void,
  ) => void;
  'session:revoke': (
    payload: { sessionId: string },
    callback?: (response: { success: boolean }) => void,
  ) => void;
  'session:set_mode': (
    payload: { sessionId: string; mode: 'admin' | 'open' },
    callback?: (response: { success: boolean; mode?: 'admin' | 'open'; error?: string }) => void,
  ) => void;
  'transfer:request_permission': (
    payload: {
      requestId: string;
      sessionId: string;
      deviceId: string;
      deviceName: string;
      fileName: string;
      fileSize: number;
      fileType: string;
    },
    callback?: (response: { success: boolean; status: 'granted' | 'pending' | 'denied'; error?: string }) => void,
  ) => void;
  'transfer:permission_response': (
    payload: { requestId: string; granted: boolean; reason?: string },
    callback?: (response: { success: boolean }) => void,
  ) => void;
  'transfer:cancel_permission_request': (
    payload: { requestId: string },
    callback?: (response: { success: boolean }) => void,
  ) => void;
  'transfer:peer_status': (payload: DeviceTransferStatus) => void;
  'webrtc:offer': (
    payload: { targetDeviceId: string; sdp: unknown; transferId?: string; fileMetadata?: Partial<FileMetadata> },
    callback?: (res: { success: boolean; error?: string }) => void,
  ) => void;
  'webrtc:answer': (
    payload: { targetDeviceId: string; sdp: unknown; transferId?: string },
    callback?: (res: { success: boolean; error?: string }) => void,
  ) => void;
  'webrtc:ice_candidate': (
    payload: { targetDeviceId: string; candidate: unknown; transferId?: string },
  ) => void;

  /* Live Text & Clipboard Sync Events */
  'text:scratchpad:update': (
    payload: { sessionId: string; content: string; senderDeviceId: string; senderName?: string },
    callback?: (res: { success: boolean }) => void,
  ) => void;
  'text:scratchpad:clear': (
    payload: { sessionId: string; senderDeviceId: string },
    callback?: (res: { success: boolean }) => void,
  ) => void;
  'text:snippet:send': (
    payload: { sessionId: string; content: string; senderDeviceId: string; senderName: string },
    callback?: (res: { success: boolean; snippet?: TextSnippet }) => void,
  ) => void;
  'text:snippet:delete': (
    payload: { sessionId: string; snippetId: string },
    callback?: (res: { success: boolean }) => void,
  ) => void;
  'text:snippet:clear_all': (
    payload: { sessionId: string },
    callback?: (res: { success: boolean }) => void,
  ) => void;

  /* Insert from Phone / Remote Capture Events */
  'capture:request': (
    payload: CaptureRequest,
    callback?: (res: { success: boolean; error?: string; busyDeviceName?: string; message?: string }) => void,
  ) => void;
  'capture:cancel': (
    payload: { requestId: string; sessionId: string },
    callback?: (res: { success: boolean }) => void,
  ) => void;
  'capture:declined': (
    payload: { requestId: string; sessionId: string; reason?: string },
    callback?: (res: { success: boolean }) => void,
  ) => void;

  /* Live Stream & Intercom (Walkie-Talkie & Video Monitor) Client Events */
  'stream:call_request': (
    payload: StreamCallRequest,
    callback?: (res: { success: boolean; error?: string }) => void,
  ) => void;
  'stream:call_response': (
    payload: { callId: string; targetDeviceId: string; accepted: boolean; reason?: string },
    callback?: (res: { success: boolean }) => void,
  ) => void;
  'stream:call_end': (
    payload: { callId: string; targetDeviceId: string },
    callback?: (res: { success: boolean }) => void,
  ) => void;
  'stream:signal_offer': (
    payload: { callId: string; targetDeviceId: string; sdp: unknown; mode: StreamMode },
    callback?: (res: { success: boolean }) => void,
  ) => void;
  'stream:signal_answer': (
    payload: { callId: string; targetDeviceId: string; sdp: unknown; mode: StreamMode },
    callback?: (res: { success: boolean }) => void,
  ) => void;
  'stream:signal_candidate': (
    payload: { callId: string; targetDeviceId: string; candidate: unknown },
  ) => void;
  'stream:talk_state': (
    payload: { callId: string; targetDeviceId: string; isTalking: boolean },
  ) => void;

  /* Click to Call & Verification Codes Events */
  'call:beam_number': (
    payload: { sessionId: string; phoneNumber: string; contactName?: string },
    callback?: (res: { success: boolean; error?: string }) => void,
  ) => void;
  'call:beam_code': (
    payload: { sessionId: string; code: string },
    callback?: (res: { success: boolean; error?: string }) => void,
  ) => void;

  /* Now Playing Media Remote Client Events */
  'media:sync_state': (
    payload: { sessionId: string; track: MediaTrackInfo },
    callback?: (res: { success: boolean }) => void,
  ) => void;
  'media:command': (
    payload: MediaCommandPayload,
    callback?: (res: { success: boolean; state?: MediaTrackInfo }) => void,
  ) => void;
  'media:sync_time': (
    payload: { sessionId: string; currentTime: number; isPlaying: boolean },
  ) => void;
  'media:ping_clock': (
    payload: { clientSendTime: number },
    callback: (res: { clientSendTime: number; serverTime: number }) => void,
  ) => void;
  'media:client_ready': (
    payload: { sessionId: string; triggerId: string },
  ) => void;

  /* Phone Remote Control Suite Client Events */
  'phone:find_buzz': (
    payload: { sessionId: string; targetDeviceId?: string; active: boolean },
    callback?: (res: { success: boolean }) => void,
  ) => void;
  'phone:find_dismiss': (
    payload: { sessionId: string; targetDeviceId?: string },
    callback?: (res: { success: boolean }) => void,
  ) => void;
  'phone:torch_toggle': (
    payload: { sessionId: string; targetDeviceId?: string; enabled: boolean },
    callback?: (res: { success: boolean; supported?: boolean }) => void,
  ) => void;
  'phone:torch_status': (
    payload: { sessionId: string; enabled: boolean; supported: boolean },
  ) => void;
  'device:battery_update': (
    payload: { sessionId: string; level: number; charging: boolean },
  ) => void;
  'clipboard:push': (
    payload: { sessionId: string; text: string; senderName?: string; targetDeviceId?: string },
    callback?: (res: { success: boolean }) => void,
  ) => void;

  /* Mac Remote Suite Client Events */
  'mac:lock': (
    payload: { sessionId: string },
    callback?: (res: { success: boolean; error?: string }) => void,
  ) => void;
  'screen:peek_request': (
    payload: { sessionId: string },
    callback?: (res: { success: boolean; imageBase64?: string; timestamp?: number; error?: string }) => void,
  ) => void;
  'screen:peek_frame': (
    payload: { sessionId: string; imageBase64: string },
  ) => void;
  'trackpad:move': (
    payload: { sessionId: string; dx: number; dy: number },
  ) => void;
  'trackpad:click': (
    payload: { sessionId: string; button: 'left' | 'right' | 'double' },
  ) => void;
  'trackpad:scroll': (
    payload: { sessionId: string; dy: number },
  ) => void;
  'trackpad:key': (
    payload: { sessionId: string; key: 'left' | 'right' | 'space' | 'esc' },
  ) => void;
  'trackpad:prompt_ax': (
    payload: { sessionId: string },
  ) => void;
}

/**
 * Events sent from Server to Client
 */
export interface ServerToClientEvents {
  'device:connected': (payload: {
    device: DeviceInfo;
    sessionStatus: SessionStateType;
    connectedDevices?: DeviceInfo[];
    mode?: 'admin' | 'open';
  }) => void;
  'device:disconnected': (payload: {
    deviceId: string;
    role?: 'sender' | 'receiver';
    reason: string;
    connectedDevices?: DeviceInfo[];
  }) => void;
  'session:devices': (payload: { connectedDevices: DeviceInfo[]; mode?: 'admin' | 'open' }) => void;
  'session:host_reconnected': (payload: { hostName?: string; connectedDevices?: DeviceInfo[] }) => void;
  'session:mode_changed': (payload: { mode: 'admin' | 'open' }) => void;
  'session:tunnel_changed': (payload: { active: boolean; publicUrl?: string | null }) => void;
  'session:expired': (payload: { sessionId: string }) => void;
  'session:revoked': (payload: { sessionId: string }) => void;
  'session:terminated': (payload: { sessionId: string; reason: string }) => void;
  'transfer:permission_requested': (request: BroadcastPermissionRequest) => void;
  'transfer:permission_granted': (payload: { requestId: string }) => void;
  'transfer:permission_denied': (payload: { requestId: string; reason?: string }) => void;
  'transfer:permission_timeout': (payload: { requestId: string }) => void;
  'transfer:incoming': (payload: FileMetadata) => void;
  'transfer:accepted': (payload: {
    transferId: string;
    uploadUrl: string;
    uploadToken: string;
    acceptedByDeviceId?: string;
  }) => void;
  'transfer:declined': (payload: { transferId: string; reason?: string }) => void;
  'transfer:progress': (payload: TransferProgressPayload) => void;
  'transfer:peer_status': (payload: DeviceTransferStatus) => void;
  'transfer:ready': (payload: { transferId: string; downloadUrl: string; downloadToken: string; fileMetadata: FileMetadata }) => void;
  'transfer:completed': (payload: { transferId: string }) => void;
  'transfer:failed': (payload: { transferId: string; error: string; status: TransferStateType }) => void;
  'transfer:canceled': (payload: { transferId: string; reason?: string }) => void;
  'webrtc:offer': (payload: { senderDeviceId: string; sdp: unknown; transferId?: string; fileMetadata?: Partial<FileMetadata> }) => void;
  'webrtc:answer': (payload: { senderDeviceId: string; sdp: unknown; transferId?: string }) => void;
  'webrtc:ice_candidate': (payload: { senderDeviceId: string; candidate: unknown; transferId?: string }) => void;

  /* Live Text & Clipboard Sync Server Events */
  'text:init': (payload: {
    scratchpad: string;
    scratchpadUpdatedAt?: number;
    lastAuthor?: string;
    snippets: TextSnippet[];
  }) => void;
  'text:scratchpad:updated': (payload: {
    content: string;
    senderDeviceId: string;
    senderName?: string;
    updatedAt: number;
  }) => void;
  'text:scratchpad:cleared': (payload: { senderDeviceId: string }) => void;
  'text:snippet:new': (snippet: TextSnippet) => void;
  'text:snippet:deleted': (payload: { snippetId: string }) => void;
  'text:snippets:cleared': () => void;

  /* Insert from Phone / Remote Capture Server Events */
  'capture:requested': (request: CaptureRequest) => void;
  'capture:canceled': (payload: { requestId: string }) => void;
  'capture:declined': (payload: { requestId: string; deviceName?: string; reason?: string }) => void;
  'capture:busy': (payload: { busyDeviceName: string; mode?: string; message: string }) => void;
  'capture:lock_released': (payload: { sessionId: string }) => void;

  /* Live Stream & Intercom (Walkie-Talkie & Video Monitor) Server Events */
  'stream:call_requested': (request: StreamCallRequest) => void;
  'stream:call_response': (payload: {
    callId: string;
    responderDeviceId: string;
    accepted: boolean;
    reason?: string;
  }) => void;
  'stream:call_ended': (payload: { callId: string; reason?: string }) => void;
  'stream:signal_offer': (payload: {
    callId: string;
    senderDeviceId: string;
    sdp: unknown;
    mode: StreamMode;
  }) => void;
  'stream:signal_answer': (payload: {
    callId: string;
    senderDeviceId: string;
    sdp: unknown;
    mode: StreamMode;
  }) => void;
  'stream:signal_candidate': (payload: {
    callId: string;
    senderDeviceId: string;
    candidate: unknown;
  }) => void;
  'stream:talk_state': (payload: {
    callId: string;
    senderDeviceId: string;
    isTalking: boolean;
  }) => void;

  /* Click to Call & Verification Codes Server Events */
  'call:incoming_number': (payload: CallNumberPayload) => void;
  'call:incoming_code': (payload: VerificationCodePayload) => void;

  /* Now Playing Media Remote Server Events */
  'media:state_changed': (payload: MediaTrackInfo) => void;
  'media:command_received': (payload: { action: MediaCommandAction; value?: number | string | MediaRoutingConfig | MediaTrackInfo; senderName?: string }) => void;
  'media:time_sync': (payload: { currentTime: number; isPlaying: boolean; timestamp: number }) => void;
  'media:prepare_play': (payload: { sessionId: string; triggerId: string; targetMediaTime: number }) => void;
  'media:start_play': (payload: { sessionId: string; triggerId: string; startAtServerTime: number; startMediaTime: number }) => void;

  /* Phone Remote Control Suite Server Events */
  'phone:find_buzzed': (payload: { targetDeviceId?: string; active: boolean; triggeredByName: string }) => void;
  'phone:find_dismissed': (payload: { targetDeviceId?: string; dismissedByName: string }) => void;
  'phone:torch_set': (payload: { targetDeviceId?: string; enabled: boolean }) => void;
  'phone:torch_state_changed': (payload: { deviceId: string; enabled: boolean; supported: boolean }) => void;
  'device:battery_changed': (payload: { deviceId: string; level: number; charging: boolean }) => void;
  'clipboard:received': (payload: { text: string; senderName: string; timestamp: number }) => void;

  /* Mac Remote Suite Server Events */
  'mac:locked': (payload: { triggeredByName: string; timestamp: number }) => void;
  'screen:peek_requested': (payload: { requesterSocketId: string }) => void;
  'screen:peek_received': (payload: { imageBase64: string; timestamp: number }) => void;
}

/**
 * Inter-server events (if any)
 */
export type InterServerEvents = Record<string, never>;

/**
 * Socket data
 */
export interface SocketData {
  sessionId?: string;
  role?: 'sender' | 'receiver';
  deviceName?: string;
  token?: string;
}
