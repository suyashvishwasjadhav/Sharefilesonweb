import { z } from 'zod';
import type { SessionStateType, TransferStateType } from './constants.js';

/**
 * Health check response
 */
export interface HealthResponse {
  status: 'ok' | 'degraded';
  timestamp: string;
  uptimeSeconds: number;
  lanAddresses: string[];
  port: number;
  storageAvailableBytes?: number;
}

/**
 * Session creation
 */
export const CreateSessionRequestSchema = z.object({
  deviceName: z.string().min(1).max(50).optional(),
});
export type CreateSessionRequest = z.infer<typeof CreateSessionRequestSchema>;

export interface CreateSessionResponse {
  sessionId: string;
  token: string;
  roomCode: string;
  mode?: 'admin' | 'open';
  networkMode?: 'local' | 'internet';
  publicUrl?: string;
  joinUrl: string;
  expiresAt: string;
  lanAddress: string;
}

/**
 * Session verification
 */
export interface VerifySessionResponse {
  sessionId: string;
  roomCode?: string;
  mode?: 'admin' | 'open';
  networkMode?: 'local' | 'internet';
  publicUrl?: string;
  status: SessionStateType;
  expiresAt: string;
  senderDeviceName: string;
}

/**
 * Tunnel Status and Control Responses
 */
export interface TunnelStatusResponse {
  active: boolean;
  publicUrl: string | null;
  isStarting: boolean;
  error?: string;
  cloudflaredAvailable: boolean;
}

/**
 * Transfer Offer schema
 */
export const TransferOfferRequestSchema = z.object({
  sessionId: stringNotEmpty(),
  token: stringNotEmpty(),
  fileName: z.string().min(1).max(255),
  fileSize: z.number().positive().max(20 * 1024 * 1024 * 1024), // 20 GB
  fileType: z.string().max(100).default('application/octet-stream'),
});

function stringNotEmpty() {
  return z.string().min(1);
}

export type TransferOfferRequest = z.infer<typeof TransferOfferRequestSchema>;

export interface TransferOfferResponse {
  transferId: string;
  status: TransferStateType;
  uploadToken: string;
}

/**
 * Transfer Status response
 */
export interface TransferStatusResponse {
  transferId: string;
  sessionId: string;
  fileName: string;
  fileSize: number;
  fileType: string;
  status: TransferStateType;
  bytesTransferred: number;
  createdAt: string;
  error?: string;
}

/**
 * Generic API Error response
 */
export interface ApiErrorResponse {
  error: string;
  code: string;
  details?: unknown;
  retryAfterSec?: number;
}
