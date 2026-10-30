import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { TOKEN_BYTE_LENGTH, SessionState } from '../../shared/constants.js';
import { env } from '../config/env.js';
import type { PairingSession, SessionVerificationResult, ConnectedPeerDevice } from '../types/session.js';
import type { DeviceInfo, TextSnippet } from '../../shared/socketTypes.js';
import { generateRoomCode, normalizeRoomCode, formatRoomCode } from './roomCodeService.js';

export function redactToken(token: string): string {
  if (!token || token.length <= 8) return '***';
  return `${token.slice(0, 4)}...${token.slice(-4)}`;
}

export class SessionService {
  private sessionsById = new Map<string, PairingSession>();
  private sessionsByToken = new Map<string, string>(); // token -> sessionId
  private sessionsByRoomCode = new Map<string, string>(); // roomCode -> sessionId
  private defaultTtlMs: number;
  private storageFilePath: string = path.join(env.STORAGE_DIR, 'sessions.json');

  constructor(defaultTtlMs: number = env.SESSION_TTL_MS) {
    this.defaultTtlMs = defaultTtlMs;
    this.loadFromDisk();
  }

  /**
   * Persists active sessions to disk so rooms survive npm start and server reboots
   */
  private saveToDisk(): void {
    try {
      if (!fs.existsSync(env.STORAGE_DIR)) {
        fs.mkdirSync(env.STORAGE_DIR, { recursive: true });
      }
      const data = Array.from(this.sessionsById.values()).map((s) => ({
        sessionId: s.sessionId,
        token: s.token,
        roomCode: s.roomCode,
        mode: s.mode,
        status: s.status,
        createdAt: s.createdAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        senderDeviceName: s.senderDeviceName,
        receiverDeviceName: s.receiverDeviceName,
        scratchpadContent: s.scratchpadContent,
        scratchpadUpdatedAt: s.scratchpadUpdatedAt,
        scratchpadAuthor: s.scratchpadAuthor,
        snippets: s.snippets,
      }));
      const tempPath = `${this.storageFilePath}.tmp.${Date.now()}`;
      fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf-8');
      fs.renameSync(tempPath, this.storageFilePath);
    } catch (err) {
      console.warn('[SessionService] Failed to persist sessions to disk:', err);
    }
  }

  /**
   * Loads valid unexpired sessions from disk on startup
   */
  private loadFromDisk(): void {
    try {
      if (!fs.existsSync(this.storageFilePath)) return;
      const raw = fs.readFileSync(this.storageFilePath, 'utf-8');
      const items = JSON.parse(raw);
      if (!Array.isArray(items)) return;

      const now = new Date();
      let loaded = 0;
      for (const item of items) {
        const expiresAt = new Date(item.expiresAt);
        // Only restore unrevoked sessions with remaining validity
        if (item.status !== SessionState.REVOKED && expiresAt > now) {
          const session: PairingSession = {
            sessionId: item.sessionId,
            token: item.token,
            roomCode: item.roomCode,
            mode: item.mode || 'admin',
            status: item.status || SessionState.WAITING,
            createdAt: new Date(item.createdAt),
            expiresAt,
            senderDeviceName: item.senderDeviceName || 'MacBook',
            receiverDeviceName: item.receiverDeviceName,
            connectedDevices: new Map(),
            scratchpadContent: item.scratchpadContent,
            scratchpadUpdatedAt: item.scratchpadUpdatedAt,
            scratchpadAuthor: item.scratchpadAuthor,
            snippets: item.snippets || [],
          };
          this.sessionsById.set(session.sessionId, session);
          this.sessionsByToken.set(session.token, session.sessionId);
          this.sessionsByRoomCode.set(session.roomCode, session.sessionId);
          loaded++;
        }
      }
      if (loaded > 0) {
        console.log(`[SessionService] Loaded ${loaded} active session(s) from disk persistence`);
      }
    } catch (err) {
      console.warn('[SessionService] Could not load persisted sessions from disk:', err);
    }
  }

  /**
   * Extends session expiry on activity/resume
   */
  public extendSession(sessionId: string, additionalMs: number = this.defaultTtlMs): boolean {
    const session = this.sessionsById.get(sessionId);
    if (!session || session.status === SessionState.REVOKED) return false;
    session.expiresAt = new Date(Date.now() + additionalMs);
    if (session.status === SessionState.EXPIRED) {
      session.status = SessionState.WAITING;
    }
    this.saveToDisk();
    return true;
  }

  /**
   * Generates a cryptographically secure URL-safe pairing token
   */
  private generateToken(): string {
    return crypto.randomBytes(TOKEN_BYTE_LENGTH).toString('base64url');
  }

  /**
   * Generates a collision-free 6-character room code
   */
  private generateUniqueRoomCode(): string {
    let attempts = 0;
    while (attempts < 50) {
      const code = generateRoomCode();
      if (!this.sessionsByRoomCode.has(code)) {
        return code;
      }
      attempts++;
    }
    // Extremely improbable fallback (31^6 space)
    return `${generateRoomCode()}${Date.now().toString().slice(-2)}`;
  }

  /**
   * Create a new pairing session for the sender
   */
  public createSession(senderDeviceName: string = 'MacBook'): PairingSession {
    const sessionId = crypto.randomUUID();
    const token = this.generateToken();
    const roomCode = this.generateUniqueRoomCode();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.defaultTtlMs);

    const session: PairingSession = {
      sessionId,
      token,
      roomCode,
      mode: 'admin',
      status: SessionState.WAITING,
      createdAt: now,
      expiresAt,
      senderDeviceName,
      connectedDevices: new Map(),
    };

    this.sessionsById.set(sessionId, session);
    this.sessionsByToken.set(token, sessionId);
    this.sessionsByRoomCode.set(roomCode, sessionId);
    this.saveToDisk();

    console.log(`[SessionService] Created session ${sessionId} with token ${redactToken(token)} and roomCode ${formatRoomCode(roomCode)} (expires in ${this.defaultTtlMs / 1000}s)`);
    return session;
  }

  /**
   * Set room mode ('admin' | 'open')
   */
  public setSessionMode(sessionId: string, mode: 'admin' | 'open'): boolean {
    const session = this.getSessionById(sessionId);
    if (!session || session.status === SessionState.REVOKED) return false;
    session.mode = mode;
    this.saveToDisk();
    console.log(`[SessionService] Session ${sessionId} mode set to "${mode}"`);
    return true;
  }

  /**
   * Look up a session by ID and update expired state if needed
   */
  public getSessionById(sessionId: string): PairingSession | null {
    const session = this.sessionsById.get(sessionId);
    if (!session) return null;

    if (session.status !== SessionState.REVOKED && new Date() > session.expiresAt) {
      session.status = SessionState.EXPIRED;
    }

    return session;
  }

  /**
   * Verify and look up a session by token
   */
  public verifyToken(token: string): SessionVerificationResult {
    const sessionId = this.sessionsByToken.get(token);
    if (!sessionId) {
      return { valid: false, error: 'NOT_FOUND' };
    }

    const session = this.getSessionById(sessionId);
    if (!session) {
      return { valid: false, error: 'NOT_FOUND' };
    }

    if (session.status === SessionState.REVOKED) {
      return { valid: false, session, error: 'REVOKED' };
    }

    if (new Date() > session.expiresAt) {
      session.status = SessionState.EXPIRED;
      return { valid: false, session, error: 'EXPIRED' };
    }

    return { valid: true, session };
  }

  /**
   * Look up and verify a session by its 6-character room code (case-insensitive, dash-tolerant)
   */
  public verifyRoomCode(rawCode: string): SessionVerificationResult {
    const normalized = normalizeRoomCode(rawCode);
    if (!normalized || normalized.length !== 6) {
      return { valid: false, error: 'NOT_FOUND' };
    }

    const sessionId = this.sessionsByRoomCode.get(normalized);
    if (!sessionId) {
      return { valid: false, error: 'NOT_FOUND' };
    }

    const session = this.getSessionById(sessionId);
    if (!session) {
      return { valid: false, error: 'NOT_FOUND' };
    }

    if (session.status === SessionState.REVOKED) {
      return { valid: false, session, error: 'REVOKED' };
    }

    if (new Date() > session.expiresAt) {
      session.status = SessionState.EXPIRED;
      return { valid: false, session, error: 'EXPIRED' };
    }

    return { valid: true, session };
  }

  /**
   * Verify whether a session is currently active for transfers (paired or waiting, unexpired, unrevoked)
   */
  public isSessionActive(sessionId: string, token: string): boolean {
    const session = this.getSessionById(sessionId);
    if (!session) return false;
    if (session.token !== token) return false;
    if (session.status === SessionState.REVOKED) return false;
    if (new Date() > session.expiresAt) return false;
    return true;
  }

  /**
   * Register sender socket
   */
  public registerSenderSocket(sessionId: string, socketId: string): boolean {
    const session = this.getSessionById(sessionId);
    if (!session) return false;
    session.senderSocketId = socketId;
    return true;
  }

  /**
   * Mark session as paired with receiver and track device in connectedDevices
   */
  public pairSession(
    token: string,
    receiverInfo: {
      socketId?: string;
      deviceName: string;
      deviceType?: ConnectedPeerDevice['deviceType'];
    },
  ): PairingSession | null {
    const verification = this.verifyToken(token);
    if (!verification.valid || !verification.session) {
      return null;
    }

    const session = verification.session;
    session.status = SessionState.PAIRED;
    session.receiverDeviceName = receiverInfo.deviceName;
    session.receiverSocketId = receiverInfo.socketId;

    if (receiverInfo.socketId) {
      const detectedType =
        receiverInfo.deviceType ||
        (receiverInfo.deviceName.toLowerCase().includes('iphone') || receiverInfo.deviceName.toLowerCase().includes('ipad')
          ? 'ios'
          : receiverInfo.deviceName.toLowerCase().includes('phone') || receiverInfo.deviceName.toLowerCase().includes('android')
            ? 'android'
            : receiverInfo.deviceName.toLowerCase().includes('mac')
              ? 'mac'
              : receiverInfo.deviceName.toLowerCase().includes('windows')
                ? 'windows'
                : 'browser');

      session.connectedDevices.set(receiverInfo.socketId, {
        socketId: receiverInfo.socketId,
        deviceId: receiverInfo.socketId,
        deviceName: receiverInfo.deviceName,
        deviceType: detectedType,
        connectedAt: new Date(),
      });
    }

    console.log(
      `[SessionService] Session ${session.sessionId} paired with "${receiverInfo.deviceName}" (Total devices: ${session.connectedDevices.size})`,
    );
    this.saveToDisk();
    return session;
  }

  /**
   * Remove a disconnected peer device from the session
   */
  public removePeerDevice(
    sessionId: string,
    socketId: string,
  ): { remainingCount: number; deviceName?: string } {
    const session = this.getSessionById(sessionId);
    if (!session) return { remainingCount: 0 };

    const peer = session.connectedDevices.get(socketId);
    session.connectedDevices.delete(socketId);

    if (session.connectedDevices.size === 0) {
      session.status = SessionState.WAITING;
      session.receiverDeviceName = undefined;
      session.receiverSocketId = undefined;
    } else {
      const lastPeer = Array.from(session.connectedDevices.values()).pop();
      if (lastPeer) {
        session.receiverDeviceName = lastPeer.deviceName;
        session.receiverSocketId = lastPeer.socketId;
      }
    }

    this.saveToDisk();

    return {
      remainingCount: session.connectedDevices.size,
      deviceName: peer?.deviceName,
    };
  }

  /**
   * Get list of all currently connected peer devices in a session
   */
  public getConnectedDevices(sessionId: string): DeviceInfo[] {
    const session = this.getSessionById(sessionId);
    if (!session) return [];

    return Array.from(session.connectedDevices.values()).map((d) => ({
      deviceId: d.deviceId,
      deviceName: d.deviceName,
      deviceType: d.deviceType,
      battery: d.battery,
      torchSupported: d.torchSupported,
      torchActive: d.torchActive,
      isPinging: d.isPinging,
    }));
  }

  /**
   * Update battery status for a connected device
   */
  public updateDeviceBattery(
    sessionId: string,
    deviceId: string,
    battery: { level: number; charging: boolean },
  ): boolean {
    const session = this.getSessionById(sessionId);
    if (!session) return false;
    const device = session.connectedDevices.get(deviceId);
    if (!device) return false;
    device.battery = battery;
    return true;
  }

  /**
   * Update torch status for a connected device
   */
  public updateDeviceTorch(
    sessionId: string,
    deviceId: string,
    torch: { enabled: boolean; supported: boolean },
  ): boolean {
    const session = this.getSessionById(sessionId);
    if (!session) return false;
    const device = session.connectedDevices.get(deviceId);
    if (!device) return false;
    device.torchActive = torch.enabled;
    device.torchSupported = torch.supported;
    return true;
  }

  /**
   * Update ping / find phone state for a connected device
   */
  public updateDevicePinging(
    sessionId: string,
    deviceId: string,
    isPinging: boolean,
  ): boolean {
    const session = this.getSessionById(sessionId);
    if (!session) return false;
    const device = session.connectedDevices.get(deviceId);
    if (!device) return false;
    device.isPinging = isPinging;
    return true;
  }

  /**
   * Revoke session immediately
   */
  public revokeSession(sessionId: string): boolean {
    const session = this.sessionsById.get(sessionId);
    if (!session) return false;

    session.status = SessionState.REVOKED;
    this.sessionsByToken.delete(session.token);
    this.sessionsByRoomCode.delete(session.roomCode);
    this.saveToDisk();
    console.log(`[SessionService] Session ${sessionId} revoked.`);
    return true;
  }

  /**
   * Refresh session token and extend expiry
   */
  public refreshToken(sessionId: string): PairingSession | null {
    const session = this.sessionsById.get(sessionId);
    if (!session || session.status === SessionState.REVOKED) return null;

    // Remove old token and room code mapping
    this.sessionsByToken.delete(session.token);
    this.sessionsByRoomCode.delete(session.roomCode);

    // Generate new token and room code, renew expiration
    const newToken = this.generateToken();
    const newRoomCode = this.generateUniqueRoomCode();
    const now = new Date();
    session.token = newToken;
    session.roomCode = newRoomCode;
    session.expiresAt = new Date(now.getTime() + this.defaultTtlMs);
    session.status = SessionState.WAITING;
    session.receiverDeviceName = undefined;
    session.receiverSocketId = undefined;

    this.sessionsByToken.set(newToken, sessionId);
    this.sessionsByRoomCode.set(newRoomCode, sessionId);
    this.saveToDisk();
    console.log(`[SessionService] Session ${sessionId} refreshed with new token ${redactToken(newToken)} and roomCode ${formatRoomCode(newRoomCode)}`);
    return session;
  }

  /**
   * Disconnect a device from session
   */
  public handleDeviceDisconnect(socketId: string): {
    sessionId: string;
    role: 'sender' | 'receiver';
    connectedDevices: DeviceInfo[];
  } | null {
    for (const session of this.sessionsById.values()) {
      if (session.senderSocketId === socketId) {
        session.senderSocketId = undefined;
        return {
          sessionId: session.sessionId,
          role: 'sender',
          connectedDevices: this.getConnectedDevices(session.sessionId),
        };
      }
      if (session.connectedDevices.has(socketId) || session.receiverSocketId === socketId) {
        this.removePeerDevice(session.sessionId, socketId);
        return {
          sessionId: session.sessionId,
          role: 'receiver',
          connectedDevices: this.getConnectedDevices(session.sessionId),
        };
      }
    }
    return null;
  }

  /**
   * Cleanup expired and revoked sessions
   */
  public purgeExpiredSessions(): number {
    const now = new Date();
    let purged = 0;

    for (const [id, session] of this.sessionsById.entries()) {
      const isStale = session.status === SessionState.REVOKED || now.getTime() - session.expiresAt.getTime() > 30 * 60 * 1000;
      if (isStale) {
        this.sessionsByToken.delete(session.token);
        this.sessionsByRoomCode.delete(session.roomCode);
        this.sessionsById.delete(id);
        purged++;
      }
    }

    return purged;
  }

  /**
   * Update live scratchpad content
   */
  public updateScratchpad(
    sessionId: string,
    content: string,
    senderName?: string,
  ): { updatedAt: number } | null {
    const session = this.sessionsById.get(sessionId);
    if (!session || session.status === SessionState.REVOKED) return null;

    const updatedAt = Date.now();
    session.scratchpadContent = content;
    session.scratchpadUpdatedAt = updatedAt;
    if (senderName) {
      session.scratchpadAuthor = senderName;
    }
    return { updatedAt };
  }

  /**
   * Clear live scratchpad
   */
  public clearScratchpad(sessionId: string): boolean {
    const session = this.sessionsById.get(sessionId);
    if (!session) return false;
    session.scratchpadContent = '';
    session.scratchpadUpdatedAt = Date.now();
    session.scratchpadAuthor = undefined;
    return true;
  }

  /**
   * Add a text/link snippet
   */
  public addSnippet(sessionId: string, snippet: TextSnippet): TextSnippet | null {
    const session = this.sessionsById.get(sessionId);
    if (!session || session.status === SessionState.REVOKED) return null;

    if (!session.snippets) {
      session.snippets = [];
    }
    // Cap at 100 ephemeral snippets to prevent memory unbounded growth
    if (session.snippets.length >= 100) {
      session.snippets.shift();
    }
    session.snippets.push(snippet);
    return snippet;
  }

  /**
   * Delete a snippet by id
   */
  public deleteSnippet(sessionId: string, snippetId: string): boolean {
    const session = this.sessionsById.get(sessionId);
    if (!session || !session.snippets) return false;
    const initialLen = session.snippets.length;
    session.snippets = session.snippets.filter((s) => s.id !== snippetId);
    return session.snippets.length < initialLen;
  }

  /**
   * Clear all snippets
   */
  public clearSnippets(sessionId: string): boolean {
    const session = this.sessionsById.get(sessionId);
    if (!session) return false;
    session.snippets = [];
    return true;
  }

  /**
   * Get current scratchpad state
   */
  public getScratchpad(sessionId: string): { content: string; updatedAt?: number; author?: string } {
    const session = this.sessionsById.get(sessionId);
    return {
      content: session?.scratchpadContent || '',
      updatedAt: session?.scratchpadUpdatedAt,
      author: session?.scratchpadAuthor,
    };
  }

  /**
   * Get current snippets list
   */
  public getSnippets(sessionId: string): TextSnippet[] {
    const session = this.sessionsById.get(sessionId);
    return session?.snippets ? [...session.snippets] : [];
  }

  /**
   * Clear all sessions (primarily for testing)
   */
  public clear(): void {
    this.sessionsById.clear();
    this.sessionsByToken.clear();
  }
}

export const sessionService = new SessionService();
