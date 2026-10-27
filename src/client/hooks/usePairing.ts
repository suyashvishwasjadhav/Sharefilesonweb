import { useState, useEffect, useCallback, useRef } from 'react';
import { apiClient } from '../services/apiClient.js';
import { getSocket } from '../services/socketClient.js';
import type { CreateSessionResponse } from '../../shared/apiTypes.js';
import type { DeviceInfo } from '../../shared/socketTypes.js';
import { SessionState, type SessionStateType } from '../../shared/constants.js';

const SENDER_SESSION_STORAGE_KEY = 'localsend_sender_session';

export function usePairing({ autoStart = true }: { autoStart?: boolean } = {}) {
  const [session, setSession] = useState<CreateSessionResponse | null>(null);
  const [sessionStatus, setSessionStatus] = useState<SessionStateType | 'idle'>(
    autoStart ? SessionState.WAITING : 'idle'
  );
  const [isRoomStarted, setIsRoomStarted] = useState<boolean>(false);
  const [roomMode, setRoomMode] = useState<'admin' | 'open'>('admin');
  const [networkMode, setNetworkMode] = useState<'local' | 'internet'>('local');
  const [publicUrl, setPublicUrl] = useState<string | null>(null);
  const [isTunnelStarting, setIsTunnelStarting] = useState<boolean>(false);
  const [pairedDevice, setPairedDevice] = useState<DeviceInfo | null>(null);
  const [connectedDevices, setConnectedDevices] = useState<DeviceInfo[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(autoStart);
  const [error, setError] = useState<string | null>(null);

  const sessionRef = useRef<CreateSessionResponse | null>(null);
  sessionRef.current = session;

  const startRoom = useCallback(() => {
    setIsRoomStarted(true);
  }, []);

  const initSession = useCallback(async (forceNew = false) => {
    setIsLoading(true);
    setError(null);
    setIsRoomStarted(false);

    try {
      if (!forceNew) {
        // 1. Try to restore active session from localStorage (survives laptop refresh & tab reopening)
        try {
          const cachedRaw = localStorage.getItem(SENDER_SESSION_STORAGE_KEY);
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw) as CreateSessionResponse;
            if (cached?.sessionId && cached?.token) {
              const resumed = await apiClient.resumeSession(cached.sessionId, cached.token);
              setSession(resumed);
              sessionRef.current = resumed;
              localStorage.setItem(SENDER_SESSION_STORAGE_KEY, JSON.stringify(resumed));
              if (resumed.mode) {
                setRoomMode(resumed.mode);
              }
              setSessionStatus(SessionState.WAITING);

              const socket = getSocket();
              if (!socket.connected) {
                socket.connect();
              }
              socket.emit('session:join', {
                sessionId: resumed.sessionId,
                token: resumed.token,
                role: 'sender',
                deviceName: 'MacBook',
              });
              setIsLoading(false);
              return;
            }
          }
        } catch (resumeErr) {
          console.warn('[usePairing] Could not resume cached session, creating fresh:', resumeErr);
          localStorage.removeItem(SENDER_SESSION_STORAGE_KEY);
        }
      }

      // 2. Create fresh session
      const newSession = await apiClient.createSession('MacBook');
      setSession(newSession);
      sessionRef.current = newSession;
      localStorage.setItem(SENDER_SESSION_STORAGE_KEY, JSON.stringify(newSession));
      if (newSession.mode) {
        setRoomMode(newSession.mode);
      }
      setSessionStatus(SessionState.WAITING);
      setPairedDevice(null);
      setConnectedDevices([]);

      // Join socket room
      const socket = getSocket();
      if (!socket.connected) {
        socket.connect();
      }

      socket.emit('session:join', {
        sessionId: newSession.sessionId,
        token: newSession.token,
        role: 'sender',
        deviceName: 'MacBook',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initialize session');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const resetSession = useCallback(() => {
    localStorage.removeItem(SENDER_SESSION_STORAGE_KEY);
    setSession(null);
    sessionRef.current = null;
    setSessionStatus('idle');
    setIsRoomStarted(false);
    setPairedDevice(null);
    setConnectedDevices([]);
    setError(null);
  }, []);

  /**
   * Explicit Refresh QR Button:
   * Only generates a new QR code when user explicitly clicks the Refresh QR button
   */
  const refreshSession = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const oldSession = sessionRef.current;
      if (oldSession) {
        const socket = getSocket();
        socket.emit('session:revoke', { sessionId: oldSession.sessionId });
      }
      localStorage.removeItem(SENDER_SESSION_STORAGE_KEY);
      await initSession(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate new QR code');
    } finally {
      setIsLoading(false);
    }
  }, [initSession]);

  const changeRoomMode = useCallback((newMode: 'admin' | 'open') => {
    if (!sessionRef.current) return;
    setRoomMode(newMode);
    const socket = getSocket();
    socket.emit('session:set_mode', {
      sessionId: sessionRef.current.sessionId,
      mode: newMode,
    });
  }, []);

  const toggleNetworkMode = useCallback(async (mode: 'local' | 'internet') => {
    if (mode === 'internet') {
      setIsTunnelStarting(true);
      setError(null);
      try {
        const res = await apiClient.startTunnel();
        if (res.publicUrl) {
          setPublicUrl(res.publicUrl);
          setNetworkMode('internet');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to launch Cloudflare Tunnel');
        setNetworkMode('local');
        setPublicUrl(null);
      } finally {
        setIsTunnelStarting(false);
      }
    } else {
      setIsTunnelStarting(false);
      setNetworkMode('local');
      setPublicUrl(null);
      try {
        await apiClient.stopTunnel();
      } catch (err) {
        console.warn('Failed to stop tunnel:', err);
      }
    }
  }, []);

  const revokeSession = useCallback(async () => {
    const activeSession = sessionRef.current;
    if (!activeSession) return;
    try {
      await apiClient.revokeSession(activeSession.sessionId);
    } catch (err) {
      console.warn('Failed to revoke session on server:', err);
    } finally {
      localStorage.removeItem(SENDER_SESSION_STORAGE_KEY);
      setSessionStatus(SessionState.REVOKED);
      setSession(null);
      sessionRef.current = null;
      setPairedDevice(null);
      setConnectedDevices([]);

      const socket = getSocket();
      socket.emit('session:revoke', { sessionId: activeSession.sessionId });
    }
  }, []);

  useEffect(() => {
    if (autoStart) {
      initSession();
    }

    const socket = getSocket();

    const onDeviceConnected = (payload: {
      device: DeviceInfo;
      sessionStatus: SessionStateType;
      connectedDevices?: DeviceInfo[];
    }) => {
      setPairedDevice(payload.device);
      setSessionStatus(SessionState.PAIRED);
      if (payload.connectedDevices) {
        setConnectedDevices(payload.connectedDevices);
      } else {
        setConnectedDevices((prev) => {
          if (prev.some((d) => d.deviceId === payload.device.deviceId)) return prev;
          return [...prev, payload.device];
        });
      }
    };

    const onDeviceDisconnected = (payload?: {
      deviceId?: string;
      reason?: string;
      connectedDevices?: DeviceInfo[];
    }) => {
      if (payload?.connectedDevices) {
        setConnectedDevices(payload.connectedDevices);
        if (payload.connectedDevices.length === 0) {
          setPairedDevice(null);
          setSessionStatus(SessionState.WAITING);
        } else {
          setPairedDevice(payload.connectedDevices[payload.connectedDevices.length - 1]);
        }
      } else if (payload?.deviceId) {
        setConnectedDevices((prev) => {
          const updated = prev.filter((d) => d.deviceId !== payload.deviceId);
          if (updated.length === 0) {
            setPairedDevice(null);
            setSessionStatus(SessionState.WAITING);
          } else {
            setPairedDevice(updated[updated.length - 1]);
          }
          return updated;
        });
      } else {
        setConnectedDevices([]);
        setPairedDevice(null);
        setSessionStatus(SessionState.WAITING);
      }
    };

    const onSessionDevices = (payload: { connectedDevices: DeviceInfo[] }) => {
      setConnectedDevices(payload.connectedDevices);
      if (payload.connectedDevices.length > 0) {
        setPairedDevice(payload.connectedDevices[payload.connectedDevices.length - 1]);
        setSessionStatus(SessionState.PAIRED);
      } else {
        setPairedDevice(null);
        setSessionStatus(SessionState.WAITING);
      }
    };

    const onSessionExpired = () => {
      setSessionStatus(SessionState.EXPIRED);
      setSession(null);
      sessionRef.current = null;
      setPairedDevice(null);
      setConnectedDevices([]);
    };

    const onSessionRevoked = () => {
      setSessionStatus(SessionState.REVOKED);
      setSession(null);
      sessionRef.current = null;
      setPairedDevice(null);
      setConnectedDevices([]);
      setIsRoomStarted(false);
    };

    const onModeChanged = (payload: { mode: 'admin' | 'open' }) => {
      setRoomMode(payload.mode);
    };

    const onTunnelChanged = (payload: { active: boolean; publicUrl?: string | null }) => {
      if (payload.active && payload.publicUrl) {
        setNetworkMode('internet');
        setPublicUrl(payload.publicUrl);
      } else {
        setNetworkMode('local');
        setPublicUrl(null);
      }
    };

    const onSocketConnect = () => {
      const activeSession = sessionRef.current;
      if (activeSession) {
        socket.emit('session:join', {
          sessionId: activeSession.sessionId,
          token: activeSession.token,
          role: 'sender',
          deviceName: 'MacBook',
        });
      }
    };

    socket.on('connect', onSocketConnect);
    socket.on('device:connected', onDeviceConnected);
    socket.on('device:disconnected', onDeviceDisconnected);
    socket.on('session:devices', onSessionDevices);
    socket.on('session:mode_changed', onModeChanged);
    socket.on('session:tunnel_changed', onTunnelChanged);
    socket.on('session:expired', onSessionExpired);
    socket.on('session:revoked', onSessionRevoked);

    return () => {
      socket.off('connect', onSocketConnect);
      socket.off('device:connected', onDeviceConnected);
      socket.off('device:disconnected', onDeviceDisconnected);
      socket.off('session:devices', onSessionDevices);
      socket.off('session:mode_changed', onModeChanged);
      socket.off('session:tunnel_changed', onTunnelChanged);
      socket.off('session:expired', onSessionExpired);
      socket.off('session:revoked', onSessionRevoked);
    };
  }, [autoStart, initSession]);

  return {
    session,
    sessionStatus,
    isRoomStarted,
    startRoom,
    roomMode,
    networkMode,
    publicUrl,
    isTunnelStarting,
    pairedDevice,
    connectedDevices,
    isLoading,
    error,
    changeRoomMode,
    toggleNetworkMode,
    refreshSession,
    revokeSession,
    initSession,
    resetSession,
  };
}
