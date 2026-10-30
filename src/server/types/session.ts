import type { SessionStateType } from '../../shared/constants.js';
import type { TextSnippet } from '../../shared/socketTypes.js';

export interface ConnectedPeerDevice {
  socketId: string;
  deviceId: string;
  deviceName: string;
  deviceType: 'mac' | 'android' | 'ios' | 'windows' | 'linux' | 'browser';
  connectedAt: Date;
  battery?: {
    level: number;
    charging: boolean;
  };
  torchSupported?: boolean;
  torchActive?: boolean;
  isPinging?: boolean;
}

export type RoomMode = 'admin' | 'open';

export interface PairingSession {
  sessionId: string;
  token: string;
  roomCode: string;
  mode: RoomMode;
  status: SessionStateType;
  createdAt: Date;
  expiresAt: Date;
  senderDeviceName: string;
  receiverDeviceName?: string;
  senderSocketId?: string;
  receiverSocketId?: string;
  connectedDevices: Map<string, ConnectedPeerDevice>;
  scratchpadContent?: string;
  scratchpadUpdatedAt?: number;
  scratchpadAuthor?: string;
  snippets?: TextSnippet[];
}

export interface SessionVerificationResult {
  valid: boolean;
  session?: PairingSession;
  error?: 'NOT_FOUND' | 'EXPIRED' | 'REVOKED' | 'ALREADY_PAIRED';
}
