export const DEFAULT_PORT = 4173;
export const DEFAULT_HOST = '0.0.0.0';

/**
 * Session constants
 */
export const DEFAULT_SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const TOKEN_BYTE_LENGTH = 24;

/**
 * File transfer constants
 */
export const DEFAULT_MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024 * 1024; // 20 GB
export const PUBLIC_MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB (Internet Mode cap)
export const CHUNK_STREAM_HIGH_WATER_MARK = 64 * 1024; // 64 KB

/**
 * Security & Anti-abuse constants
 */
export const LOCKOUT_MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes
export const DEFAULT_TUNNEL_IDLE_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes

/**
 * Retention and cleanup policies (in milliseconds)
 */
export const DEFAULT_CLEANUP_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
export const COMPLETED_RETENTION_MS = 15 * 60 * 1000; // 15 minutes
export const READY_FILE_RETENTION_MS = 30 * 60 * 1000; // 30 minutes
export const STALE_TEMP_FILE_RETENTION_MS = 10 * 60 * 1000; // 10 minutes

/**
 * Session state enum
 */
export const SessionState = {
  WAITING: 'waiting',
  PAIRED: 'paired',
  REVOKED: 'revoked',
  EXPIRED: 'expired',
} as const;

export type SessionStateType = (typeof SessionState)[keyof typeof SessionState];

/**
 * Transfer state enum
 */
export const TransferState = {
  OFFERED: 'offered',
  ACCEPTED: 'accepted',
  REJECTED: 'rejected',
  UPLOADING: 'uploading',
  READY: 'ready',
  DOWNLOADING: 'downloading',
  COMPLETED: 'completed',
  CANCELED: 'canceled',
  EXPIRED: 'expired',
  FAILED: 'failed',
} as const;

export type TransferStateType = (typeof TransferState)[keyof typeof TransferState];
