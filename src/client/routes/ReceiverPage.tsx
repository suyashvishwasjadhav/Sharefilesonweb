import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { apiClient } from '../services/apiClient.js';
import { getSocket } from '../services/socketClient.js';
import { webrtcManager, MAX_WEBRTC_FILE_SIZE } from '../services/webrtcManager.js';
import { formatBytes } from '../utils/formatBytes.js';
import { formatFilename } from '../utils/formatFilename.js';
import { formatSpeed } from '../utils/formatSpeed.js';
import { IncomingTransferDialog } from '../features/fileTransfer/index.js';
import { RoomTopBar } from '../components/RoomTopBar.js';
import { JoinModal } from '../components/JoinModal.js';
import { detectDevice } from '../utils/deviceDetector.js';
import {
  Smartphone,
  Laptop,
  Download,
  AlertCircle,
  ShieldCheck,
  RefreshCw,
  FolderDown,
  FileUp,
  Trash2,
  CheckCircle2,
  Upload,
  Camera,
  Video,
  Mic,
  Square,
  ChevronDown,
  Shield,
  Share2,
  Clock,
  Loader2,
  X,
  Power,
  ArrowRight,
  FileText,
  Radio,
} from 'lucide-react';
import { LiveTextHub, useLiveText } from '../features/liveText/index.js';
import { MobileCapturePrompt } from '../features/remoteCapture/index.js';
import { LiveStreamHub } from '../features/liveStream/index.js';
import {
  useClickToCall,
  ClickToCallModal,
  VerificationCodeToast,
} from '../features/clickToCall/index.js';
import { useWakeLock } from '../hooks/useWakeLock.js';
import { useNowPlaying, NowPlayingWidget } from '../features/nowPlaying/index.js';
import {
  usePhoneControl,
  useBatteryMonitor,
  FindPhoneAlarmModal,
  ScreenFlashlightOverlay,
  ClipboardSyncToast,
  PeekScreenModal,
  RemoteTrackpadModal,
} from '../features/phoneControl/index.js';
import { Disc, SunMedium, Flashlight, Zap, BatteryMedium, BatteryLow, Lock, Eye, Compass, Check } from 'lucide-react';
import { PUBLIC_MAX_FILE_SIZE_BYTES } from '../../shared/constants.js';
import type { FileMetadata, CaptureRequest, DeviceInfo } from '../../shared/socketTypes.js';

interface ReadyDownloadItem {
  transferId: string;
  fileName: string;
  fileSize: number;
  downloadUrl: string;
  downloadStarted: boolean;
}

export const ReceiverPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token');

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [senderDeviceName, setSenderDeviceName] = useState<string>('MacBook');
  const [isJoined, setIsJoined] = useState<boolean>(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [roomCode, setRoomCode] = useState<string>('');
  const [isRoomStarted, setIsRoomStarted] = useState<boolean>(false);
  const [roomMode, setRoomMode] = useState<'admin' | 'open'>('admin');
  const [networkMode, setNetworkMode] = useState<'local' | 'internet'>('local');
  const [showJoinModal, setShowJoinModal] = useState<boolean>(!token);
  const [isTerminatedByHost, setIsTerminatedByHost] = useState<boolean>(false);
  const [terminationReason, setTerminationReason] = useState<string | null>(null);
  const [isHostReconnecting, setIsHostReconnecting] = useState<boolean>(false);

  const RECEIVER_SESSION_KEY = 'localsend_receiver_session';
  const isJoinedRef = useRef<boolean>(false);
  isJoinedRef.current = isJoined;
  const sessionIdRef = useRef<string | null>(null);
  sessionIdRef.current = sessionId;
  const tokenRef = useRef<string | null>(token || null);

  // Active mode: 'receive' (default), 'send' (phone -> Mac), 'text' (Live Text & Clipboard), 'stream' (Walkie-Talkie & Cam), or 'media' (Now Playing)
  const [activeTab, setActiveTab] = useState<'receive' | 'send' | 'text' | 'stream' | 'media'>('receive');

  const liveText = useLiveText({
    sessionId: sessionId || undefined,
    deviceName: 'Mobile Device',
    isHubActive: activeTab === 'text',
  });

  const clickToCall = useClickToCall({
    sessionId: sessionId || undefined,
    myDeviceName: 'Mobile Device',
  });

  // Feature #28: Now Playing Media Remote & Lock-Screen Controller
  const nowPlaying = useNowPlaying({
    sessionId: sessionId || undefined,
    myDeviceName: 'Mobile Device',
    isHost: false,
    deviceRole: 'phone',
  });

  // Automatically switch to media tab when a track is loaded or played
  useEffect(() => {
    if (nowPlaying.track && (nowPlaying.track.isPlaying || nowPlaying.track.kind === 'video')) {
      setActiveTab('media');
    }
  }, [
    nowPlaying.track?.id,
    nowPlaying.track?.isPlaying,
    nowPlaying.track?.kind,
  ]);

  // Receive flow state
  const [pendingOffer, setPendingOffer] = useState<FileMetadata | null>(null);
  const [receivingTransfer, setReceivingTransfer] = useState<{
    transferId: string;
    fileName: string;
    fileSize: number;
  } | null>(null);
  const [readyDownloads, setReadyDownloads] = useState<ReadyDownloadItem[]>([]);

  // Send to Mac flow state
  const [selectedSendFiles, setSelectedSendFiles] = useState<File[]>([]);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [isRequestingApproval, setIsRequestingApproval] = useState<boolean>(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadSpeedBytesPerSec, setUploadSpeedBytesPerSec] = useState<number>(0);
  const [currentUploadName, setCurrentUploadName] = useState<string>('');
  const [sendSuccessMessage, setSendSuccessMessage] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [transferTransport, setTransferTransport] = useState<'p2p' | 'http'>('p2p');

  // Feature #16: No Sleeping Mid-Transfer & Persistent Screen Wake Lock
  const isTransferring = isUploading || receivingTransfer !== null || readyDownloads.some(d => !d.downloadStarted);
  const { isWakeLockActive, isAlwaysAwake, toggleAlwaysAwake } = useWakeLock(isTransferring);
  const battery = useBatteryMonitor(sessionId || undefined);
  const phoneControl = usePhoneControl(sessionId || undefined);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraCaptureInputRef = useRef<HTMLInputElement | null>(null);
  const videoCaptureInputRef = useRef<HTMLInputElement | null>(null);
  const audioCaptureInputRef = useRef<HTMLInputElement | null>(null);

  // Live Voice Note Recording State
  const [isRecordingAudio, setIsRecordingAudio] = useState<boolean>(false);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);

  // Outbound Media Request State (Phone -> Mac)
  const [isRequestingCapture, setIsRequestingCapture] = useState<boolean>(false);
  const [captureRequestMode, setCaptureRequestMode] = useState<'photo' | 'video' | 'audio' | 'document' | null>(null);
  const [captureDeclinedMessage, setCaptureDeclinedMessage] = useState<string | null>(null);
  const [captureBusyMessage, setCaptureBusyMessage] = useState<string | null>(null);
  const [activeOutboundRequestId, setActiveOutboundRequestId] = useState<string | null>(null);
  const activeOutboundRequestIdRef = useRef<string | null>(null);
  activeOutboundRequestIdRef.current = activeOutboundRequestId;
  const [isRequestMenuOpen, setIsRequestMenuOpen] = useState<boolean>(false);

  const myUploadTransferIdsRef = useRef<Set<string>>(new Set());
  const activeApprovalRequestIdRef = useRef<string | null>(null);
  const executeStreamingUploadRef = useRef<((customFiles?: File[]) => Promise<void>) | null>(null);
  const lastProgressEmitRef = useRef<number>(0);
  const lastPercentRef = useRef<number>(-1);
  const uploadSpeedTrackerRef = useRef<{ lastBytes: number; lastTime: number; speed: number }>({
    lastBytes: 0,
    lastTime: 0,
    speed: 0,
  });
  const [activeCaptureRequest, setActiveCaptureRequest] = useState<CaptureRequest | null>(null);
  const activeCaptureRequestRef = useRef<CaptureRequest | null>(null);
  activeCaptureRequestRef.current = activeCaptureRequest;

  const handleDownload = useCallback((item: ReadyDownloadItem) => {
    const link = document.createElement('a');
    link.href = item.downloadUrl;
    link.download = item.fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setReadyDownloads((prev) =>
      prev.map((d) => (d.transferId === item.transferId ? { ...d, downloadStarted: true } : d)),
    );
  }, []);

  const handleJoinByCodeSuccess = useCallback((sessionInfo: { sessionId: string; token: string; roomCode?: string; senderDeviceName?: string; mode?: 'admin' | 'open' }) => {
    setSenderDeviceName(sessionInfo.senderDeviceName || 'MacBook');
    setSessionId(sessionInfo.sessionId);
    sessionIdRef.current = sessionInfo.sessionId;
    tokenRef.current = sessionInfo.token;
    setIsRoomStarted(true);
    if (sessionInfo.roomCode) {
      setRoomCode(sessionInfo.roomCode);
    }
    if (sessionInfo.mode) {
      setRoomMode(sessionInfo.mode);
    }
    setError(null);
    setIsLoading(true);

    try {
      sessionStorage.setItem(
        RECEIVER_SESSION_KEY,
        JSON.stringify({
          sessionId: sessionInfo.sessionId,
          token: sessionInfo.token,
          roomCode: sessionInfo.roomCode,
          senderDeviceName: sessionInfo.senderDeviceName || 'MacBook',
        }),
      );
    } catch {}

    const socket = getSocket();
    if (!socket.connected) {
      socket.connect();
    }

    const currentDevice = detectDevice();

    socket.emit(
      'session:join',
      {
        sessionId: sessionInfo.sessionId,
        token: sessionInfo.token,
        role: 'receiver',
        deviceName: currentDevice.deviceName,
        deviceType: currentDevice.deviceType,
      },
      (ack) => {
        if (ack && ack.success) {
          setIsJoined(true);
          setIsHostReconnecting(false);
        } else {
          setError(ack?.error || 'Could not join pairing session');
        }
        setIsLoading(false);
      },
    );
  }, []);

  const connectAndVerify = useCallback(async () => {
    let effectiveToken = token;
    if (!effectiveToken) {
      try {
        const stored = sessionStorage.getItem(RECEIVER_SESSION_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed?.token) {
            effectiveToken = parsed.token;
          }
        }
      } catch {}
    }

    if (!effectiveToken) {
      setIsLoading(false);
      setShowJoinModal(true);
      return;
    }

    tokenRef.current = effectiveToken;
    setIsLoading(true);
    setError(null);

    try {
      const verifyRes = await apiClient.verifySessionToken(effectiveToken);
      setSenderDeviceName(verifyRes.senderDeviceName || 'MacBook');
      setSessionId(verifyRes.sessionId);
      sessionIdRef.current = verifyRes.sessionId;
      setIsRoomStarted(false);
      if (verifyRes.roomCode) {
        setRoomCode(verifyRes.roomCode);
      }
      if (verifyRes.mode) {
        setRoomMode(verifyRes.mode);
      }
      if (verifyRes.networkMode) {
        setNetworkMode(verifyRes.networkMode);
      }

      try {
        sessionStorage.setItem(
          RECEIVER_SESSION_KEY,
          JSON.stringify({
            sessionId: verifyRes.sessionId,
            token: effectiveToken,
            roomCode: verifyRes.roomCode,
            senderDeviceName: verifyRes.senderDeviceName || 'MacBook',
          }),
        );
      } catch {}

      const socket = getSocket();
      if (!socket.connected) {
        socket.connect();
      }

      const currentDevice = detectDevice();

      socket.emit(
        'session:join',
        {
          sessionId: verifyRes.sessionId,
          token: effectiveToken,
          role: 'receiver',
          deviceName: currentDevice.deviceName,
          deviceType: currentDevice.deviceType,
        },
        (ack) => {
          if (ack && ack.success) {
            setIsJoined(true);
            setIsHostReconnecting(false);
          } else {
            setError(ack?.error || 'Could not join pairing session');
          }
          setIsLoading(false);
        },
      );
    } catch (err) {
      try {
        sessionStorage.removeItem(RECEIVER_SESSION_KEY);
      } catch {}
      setError(err instanceof Error ? err.message : 'Invalid or expired pairing session');
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    connectAndVerify();

    const socket = getSocket();

    const onIncomingOffer = (metadata: FileMetadata) => {
      if (activeOutboundRequestIdRef.current) {
        setIsRequestingCapture(false);
        setActiveOutboundRequestId(null);
        setCaptureRequestMode(null);
        // Automatically accept incoming capture response from Mac
        const socket = getSocket();
        socket.emit('transfer:accept', { transferId: metadata.transferId });
        setReceivingTransfer({
          transferId: metadata.transferId,
          fileName: metadata.fileName,
          fileSize: metadata.fileSize,
        });
        setActiveTab('receive');
        return;
      }
      setPendingOffer(metadata);
      setActiveTab('receive');
    };

    const onTransferReady = (payload: {
      transferId: string;
      downloadUrl: string;
      fileMetadata: FileMetadata;
    }) => {
      // If this file was uploaded by this phone, do NOT trigger download on the phone!
      if (myUploadTransferIdsRef.current.has(payload.transferId)) {
        return;
      }

      setReceivingTransfer(null);
      const newItem: ReadyDownloadItem = {
        transferId: payload.transferId,
        fileName: payload.fileMetadata?.fileName || 'downloaded_file',
        fileSize: payload.fileMetadata?.fileSize || 0,
        downloadUrl: payload.downloadUrl,
        downloadStarted: true,
      };
      setReadyDownloads((prev) => [newItem, ...prev]);

      // Automatically trigger browser download on Android
      try {
        const link = document.createElement('a');
        link.href = newItem.downloadUrl;
        link.download = newItem.fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        const currentDev = detectDevice();
        socket.emit('transfer:peer_status', {
          deviceId: socket.id || 'peer',
          deviceName: currentDev.deviceName,
          deviceType: currentDev.deviceType,
          transferId: payload.transferId,
          progress: 100,
          speedBytesPerSec: 0,
          status: 'completed',
          updatedAt: Date.now(),
        });
      } catch (e) {
        console.warn('Auto download prompt deferred', e);
        const currentDev = detectDevice();
        socket.emit('transfer:peer_status', {
          deviceId: socket.id || 'peer',
          deviceName: currentDev.deviceName,
          deviceType: currentDev.deviceType,
          transferId: payload.transferId,
          progress: 0,
          speedBytesPerSec: 0,
          status: 'failed',
          error: 'Browser download prompt restricted',
          updatedAt: Date.now(),
        });
      }
    };

    const onHostReconnected = (payload: { hostName?: string; connectedDevices?: DeviceInfo[] }) => {
      setIsHostReconnecting(false);
      if (payload.hostName) {
        setSenderDeviceName(payload.hostName);
      }
      setIsJoined(true);
      setError(null);
    };

    const onDeviceDisconnected = (payload: { deviceId: string; role?: 'sender' | 'receiver'; reason?: string }) => {
      if (payload.role === 'sender' || payload.reason?.includes('sender') || payload.reason?.includes('host')) {
        setIsHostReconnecting(true);
      }
    };

    const onSocketConnect = () => {
      const activeSessionId = sessionIdRef.current;
      const activeTok = tokenRef.current;
      if (isJoinedRef.current && activeSessionId && activeTok) {
        const currentDevice = detectDevice();
        socket.emit(
          'session:join',
          {
            sessionId: activeSessionId,
            token: activeTok,
            role: 'receiver',
            deviceName: currentDevice.deviceName,
            deviceType: currentDevice.deviceType,
          },
          (ack) => {
            if (ack && ack.success) {
              setIsJoined(true);
              setIsHostReconnecting(false);
            } else if (ack && !ack.success && ack.error === 'SESSION_NOT_FOUND') {
              try {
                sessionStorage.removeItem(RECEIVER_SESSION_KEY);
              } catch {}
              setIsTerminatedByHost(true);
              setTerminationReason('The host refreshed the QR code or closed the room. Please scan the new QR code.');
              setIsJoined(false);
              setIsHostReconnecting(false);
            }
          },
        );
      }
    };

    const onSessionRevoked = () => {
      try {
        sessionStorage.removeItem(RECEIVER_SESSION_KEY);
      } catch {}
      setIsTerminatedByHost(true);
      setTerminationReason('The host refreshed the QR code or ended the sharing session. Please scan the new QR code.');
      setIsJoined(false);
      setIsHostReconnecting(false);
      setError(null);
      setIsLoading(false);
      setPendingOffer(null);
      setReceivingTransfer(null);
      setIsRequestingApproval(false);
    };

    const onSessionTerminated = (payload: { sessionId: string; reason?: string }) => {
      try {
        sessionStorage.removeItem(RECEIVER_SESSION_KEY);
      } catch {}
      setIsTerminatedByHost(true);
      setTerminationReason(payload.reason || 'The host ended the sharing session.');
      setIsJoined(false);
      setIsHostReconnecting(false);
      setError(null);
      setIsLoading(false);
      setPendingOffer(null);
      setReceivingTransfer(null);
      setIsRequestingApproval(false);
    };

    const onModeChanged = (payload: { mode: 'admin' | 'open' }) => {
      setRoomMode(payload.mode);
    };

    const onPermissionGranted = (payload: { requestId: string }) => {
      if (payload.requestId === activeApprovalRequestIdRef.current) {
        setIsRequestingApproval(false);
        activeApprovalRequestIdRef.current = null;
        executeStreamingUploadRef.current?.();
      }
    };

    const onPermissionDenied = (payload: { requestId: string; reason?: string }) => {
      if (payload.requestId === activeApprovalRequestIdRef.current) {
        setIsRequestingApproval(false);
        activeApprovalRequestIdRef.current = null;
        setSendError(payload.reason || 'Host declined your request to broadcast to the room.');
      }
    };

    const onPermissionTimeout = (payload: { requestId: string }) => {
      if (payload.requestId === activeApprovalRequestIdRef.current) {
        setIsRequestingApproval(false);
        activeApprovalRequestIdRef.current = null;
        setSendError('Host did not respond within 30 seconds. Request expired.');
      }
    };

    const onWebRtcOffer = async (payload: {
      senderDeviceId: string;
      sdp: unknown;
      transferId?: string;
      fileMetadata?: Partial<FileMetadata>;
    }) => {
      await webrtcManager.handleIncomingOffer({
        senderDeviceId: payload.senderDeviceId,
        sdp: payload.sdp as RTCSessionDescriptionInit,
        transferId: payload.transferId,
        onFileReceived: (item) => {
          setReceivingTransfer(null);
          const newItem: ReadyDownloadItem = {
            transferId: item.transferId,
            fileName: item.fileName,
            fileSize: item.fileSize,
            downloadUrl: item.blobUrl,
            downloadStarted: true,
          };
          setReadyDownloads((prev) => [newItem, ...prev]);

          try {
            const link = document.createElement('a');
            link.href = item.blobUrl;
            link.download = item.fileName;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);

            const currentDev = detectDevice();
            socket.emit('transfer:peer_status', {
              deviceId: socket.id || 'peer',
              deviceName: currentDev.deviceName,
              deviceType: currentDev.deviceType,
              transferId: item.transferId,
              progress: 100,
              speedBytesPerSec: 0,
              status: 'completed',
              updatedAt: Date.now(),
            });
          } catch (e) {
            console.warn('Auto download prompt deferred', e);
          }
        },
        onProgress: (loaded, total) => {
          const now = Date.now();
          if (loaded < total && now - lastProgressEmitRef.current < 250) {
            return;
          }
          lastProgressEmitRef.current = now;

          const currentDev = detectDevice();
          socket.emit('transfer:peer_status', {
            deviceId: socket.id || 'peer',
            deviceName: currentDev.deviceName,
            deviceType: currentDev.deviceType,
            transferId: payload.transferId || '',
            progress: Math.min(100, Math.round((loaded / total) * 100)),
            bytesTransferred: loaded,
            totalBytes: total,
            speedBytesPerSec: 0,
            status: loaded >= total ? 'completed' : 'downloading',
            updatedAt: now,
          });
        },
      });
    };

    const onWebRtcIceCandidate = (payload: { senderDeviceId: string; candidate: unknown; transferId?: string }) => {
      webrtcManager.handleIceCandidate(payload.senderDeviceId, payload.candidate as RTCIceCandidateInit);
    };

    const onTunnelChanged = (payload: { active: boolean; publicUrl?: string | null }) => {
      setNetworkMode(payload.active ? 'internet' : 'local');
    };

    const onCaptureRequested = (req: CaptureRequest) => {
      setActiveCaptureRequest(req);
    };

    const onCaptureCanceled = (payload: { requestId: string }) => {
      if (activeCaptureRequestRef.current?.requestId === payload.requestId) {
        setActiveCaptureRequest(null);
      }
    };

    const onCaptureDeclined = (payload: { requestId: string; deviceName?: string; reason?: string }) => {
      if (!activeOutboundRequestIdRef.current || activeOutboundRequestIdRef.current === payload.requestId) {
        setIsRequestingCapture(false);
        setActiveOutboundRequestId(null);
        setCaptureRequestMode(null);
        setSendSuccessMessage(null);
        setCaptureDeclinedMessage(
          `${payload.deviceName || senderDeviceName || 'Mac'} declined the capture request${payload.reason ? `: "${payload.reason}"` : '.'}`,
        );
      }
    };

    const onCaptureBusy = (payload: { busyDeviceName: string; mode?: string; message: string }) => {
      setIsRequestingCapture(false);
      setActiveOutboundRequestId(null);
      setCaptureRequestMode(null);
      setCaptureBusyMessage(
        payload.message || `${payload.busyDeviceName} is currently capturing media. Please wait for it to complete.`,
      );
    };

    const onCaptureLockReleased = () => {
      setCaptureBusyMessage(null);
    };

    socket.on('connect', onSocketConnect);
    socket.on('session:host_reconnected', onHostReconnected);
    socket.on('device:disconnected', onDeviceDisconnected);
    socket.on('transfer:incoming', onIncomingOffer);
    socket.on('transfer:ready', onTransferReady);
    socket.on('session:mode_changed', onModeChanged);
    socket.on('session:tunnel_changed', onTunnelChanged);
    socket.on('session:revoked', onSessionRevoked);
    socket.on('session:terminated', onSessionTerminated);
    socket.on('transfer:permission_granted', onPermissionGranted);
    socket.on('transfer:permission_denied', onPermissionDenied);
    socket.on('transfer:permission_timeout', onPermissionTimeout);
    socket.on('webrtc:offer', onWebRtcOffer);
    socket.on('webrtc:ice_candidate', onWebRtcIceCandidate);
    socket.on('capture:requested', onCaptureRequested);
    socket.on('capture:canceled', onCaptureCanceled);
    socket.on('capture:declined', onCaptureDeclined);
    socket.on('capture:busy', onCaptureBusy);
    socket.on('capture:lock_released', onCaptureLockReleased);

    return () => {
      socket.off('connect', onSocketConnect);
      socket.off('session:host_reconnected', onHostReconnected);
      socket.off('device:disconnected', onDeviceDisconnected);
      socket.off('transfer:incoming', onIncomingOffer);
      socket.off('transfer:ready', onTransferReady);
      socket.off('session:mode_changed', onModeChanged);
      socket.off('session:tunnel_changed', onTunnelChanged);
      socket.off('session:revoked', onSessionRevoked);
      socket.off('session:terminated', onSessionTerminated);
      socket.off('transfer:permission_granted', onPermissionGranted);
      socket.off('transfer:permission_denied', onPermissionDenied);
      socket.off('transfer:permission_timeout', onPermissionTimeout);
      socket.off('webrtc:offer', onWebRtcOffer);
      socket.off('webrtc:ice_candidate', onWebRtcIceCandidate);
      socket.off('capture:requested', onCaptureRequested);
      socket.off('capture:canceled', onCaptureCanceled);
      socket.off('capture:declined', onCaptureDeclined);
      socket.off('capture:busy', onCaptureBusy);
      socket.off('capture:lock_released', onCaptureLockReleased);
    };
  }, [connectAndVerify]);

  const handleAcceptOffer = (transferId: string) => {
    if (!pendingOffer || pendingOffer.transferId !== transferId) return;

    setReceivingTransfer({
      transferId: pendingOffer.transferId,
      fileName: pendingOffer.fileName,
      fileSize: pendingOffer.fileSize,
    });

    const socket = getSocket();
    const currentDev = detectDevice();
    socket.emit('transfer:peer_status', {
      deviceId: socket.id || 'peer',
      deviceName: currentDev.deviceName,
      transferId,
      progress: 5,
      bytesTransferred: 0,
      totalBytes: pendingOffer.fileSize,
      speedBytesPerSec: 0,
      status: 'downloading',
      updatedAt: Date.now(),
    });

    socket.emit('transfer:accept', { transferId });
    setPendingOffer(null);
  };

  const handleDeclineOffer = (transferId: string) => {
    if (!pendingOffer || pendingOffer.transferId !== transferId) return;

    const socket = getSocket();
    const currentDev = detectDevice();
    socket.emit('transfer:peer_status', {
      deviceId: socket.id || 'peer',
      deviceName: currentDev.deviceName,
      transferId,
      progress: 0,
      bytesTransferred: 0,
      totalBytes: pendingOffer.fileSize,
      speedBytesPerSec: 0,
      status: 'failed',
      error: 'Declined by recipient',
      updatedAt: Date.now(),
    });

    socket.emit('transfer:decline', {
      transferId,
      reason: 'Declined by phone user',
    });
    setPendingOffer(null);
  };

  // Phone to Mac File Picking
  const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const filesArray = Array.from(e.target.files);

    if (networkMode === 'internet') {
      const oversized = filesArray.filter((f) => f.size > PUBLIC_MAX_FILE_SIZE_BYTES);
      if (oversized.length > 0) {
        setSendError('File exceeds the 2 GB maximum limit for Internet Mode sharing.');
        const allowed = filesArray.filter((f) => f.size <= PUBLIC_MAX_FILE_SIZE_BYTES);
        if (allowed.length > 0) {
          setSelectedSendFiles((prev) => [...prev, ...allowed]);
        }
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
        return;
      }
    }

    setSelectedSendFiles((prev) => [...prev, ...filesArray]);
    setSendSuccessMessage(null);
    setSendError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemoveSendFile = (index: number) => {
    setSelectedSendFiles((prev) => prev.filter((_, i) => i !== index));
  };

  // Streaming Upload implementation
  const executeStreamingUpload = useCallback(async (customFiles?: File[]) => {
    const filesToUpload = customFiles && customFiles.length > 0 ? customFiles : selectedSendFiles;
    if (!sessionId || !token || filesToUpload.length === 0) return;

    setIsUploading(true);
    setSendError(null);
    setSendSuccessMessage(null);

    const socket = getSocket();

    try {
      for (let i = 0; i < filesToUpload.length; i++) {
        const file = filesToUpload[i];
        setCurrentUploadName(file.name);
        setUploadProgress(0);

        // 1. Create transfer offer record on server
        const offer = await apiClient.createTransferOffer({
          sessionId,
          token,
          fileName: file.name,
          fileSize: file.size,
          fileType: file.type || 'application/octet-stream',
        });

        myUploadTransferIdsRef.current.add(offer.transferId);

        // 2. Propose transfer to Mac via Socket.IO
        socket.emit('transfer:propose', {
          transferId: offer.transferId,
          sessionId,
          fileName: file.name,
          fileSize: file.size,
          fileType: file.type || 'application/octet-stream',
        });

        // 3. Wait for Mac to accept or decline
        await new Promise<void>((resolve, reject) => {
          const timeout = setTimeout(() => {
            socket.off('transfer:accepted', onAccepted);
            socket.off('transfer:declined', onDeclined);
            reject(new Error('Mac did not respond to transfer offer in time.'));
          }, 60000);

          const onAccepted = async (payload: {
            transferId: string;
            uploadToken: string;
            acceptedByDeviceId?: string;
          }) => {
            if (payload.transferId === offer.transferId) {
              clearTimeout(timeout);
              socket.off('transfer:accepted', onAccepted);
              socket.off('transfer:declined', onDeclined);

              uploadSpeedTrackerRef.current = {
                lastBytes: 0,
                lastTime: Date.now(),
                speed: 0,
              };
              lastPercentRef.current = -1;

              const updateProgressAndSpeed = (loaded: number, total: number) => {
                const now = Date.now();
                const tracker = uploadSpeedTrackerRef.current;
                const timeDiff = (now - tracker.lastTime) / 1000;
                if (timeDiff >= 0.3) {
                  const byteDiff = loaded - tracker.lastBytes;
                  const speed = byteDiff / timeDiff;
                  tracker.lastBytes = loaded;
                  tracker.lastTime = now;
                  tracker.speed = speed;
                  setUploadSpeedBytesPerSec(speed);
                }

                const percent = Math.min(100, Math.round((loaded / total) * 100));
                if (percent !== lastPercentRef.current) {
                  lastPercentRef.current = percent;
                  setUploadProgress(percent);
                }
              };

              let p2pSuccess = false;
              setTransferTransport('p2p');
              // If target Mac device ID is known, WebRTC is supported, and file is <= MAX_WEBRTC_FILE_SIZE, use ultra-fast direct P2P
              if (
                payload.acceptedByDeviceId &&
                webrtcManager.isSupported() &&
                file.size <= MAX_WEBRTC_FILE_SIZE
              ) {
                p2pSuccess = await new Promise<boolean>((resP2P) => {
                  webrtcManager
                    .sendFileP2P({
                      targetDeviceId: payload.acceptedByDeviceId!,
                      transferId: offer.transferId,
                      file,
                      timeoutMs: 12000,
                      onProgress: (loaded) => {
                        updateProgressAndSpeed(loaded, file.size);
                        if (loaded >= file.size) {
                          resP2P(true);
                        }
                      },
                      onFallback: (reason) => {
                        console.log(`[WebRTC] Fallback to HTTP upload: ${reason}`);
                        setTransferTransport('http');
                        resP2P(false);
                      },
                    })
                    .then((started) => {
                      if (!started) {
                        setTransferTransport('http');
                        resP2P(false);
                      }
                    })
                    .catch(() => {
                      setTransferTransport('http');
                      resP2P(false);
                    });
                });
              } else {
                setTransferTransport('http');
              }

              if (p2pSuccess) {
                resolve();
                return;
              }

              // 4. Stream upload file directly to Mac server
              apiClient
                .uploadFileStream(offer.transferId, payload.uploadToken, file, updateProgressAndSpeed)
                .then(() => resolve())
                .catch(reject);
            }
          };

          const onDeclined = (payload: { transferId: string }) => {
            if (payload.transferId === offer.transferId) {
              clearTimeout(timeout);
              socket.off('transfer:accepted', onAccepted);
              socket.off('transfer:declined', onDeclined);
              reject(new Error('Transfer was declined by the Mac.'));
            }
          };

          socket.on('transfer:accepted', onAccepted);
          socket.on('transfer:declined', onDeclined);
        });
      }

      setSendSuccessMessage(
        `Successfully sent ${filesToUpload.length} file${filesToUpload.length > 1 ? 's' : ''} to Mac!`,
      );
      if (!customFiles) {
        setSelectedSendFiles([]);
      }
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Transfer failed');
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
      setCurrentUploadName('');
    }
  }, [sessionId, token, selectedSendFiles]);

  const handleCapturedFile = useCallback(async (file: File) => {
    setActiveCaptureRequest(null);
    await executeStreamingUpload([file]);
  }, [executeStreamingUpload]);

  const handleDeclineCapture = useCallback((reason?: string) => {
    if (!activeCaptureRequest) return;
    const socket = getSocket();
    socket.emit('capture:declined', {
      requestId: activeCaptureRequest.requestId,
      sessionId: sessionId || activeCaptureRequest.sessionId,
      reason,
    });
    setActiveCaptureRequest(null);
  }, [activeCaptureRequest, sessionId]);

  executeStreamingUploadRef.current = executeStreamingUpload;

  const formatRecordTime = (totalSeconds: number) => {
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const startRecordingAudio = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        if (audioChunksRef.current.length > 0) {
          const finalMime = recorder.mimeType || 'audio/webm';
          const ext = finalMime.includes('mp4') ? 'm4a' : 'webm';
          const blob = new Blob(audioChunksRef.current, { type: finalMime });
          const file = new File([blob], `voice-note-${Date.now()}.${ext}`, { type: finalMime });
          executeStreamingUpload([file]);
        }
      };

      recorder.start(250);
      setIsRecordingAudio(true);
      setRecordingSeconds(0);
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      audioCaptureInputRef.current?.click();
    }
  };

  const stopRecordingAudio = () => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecordingAudio(false);
  };

  const cancelRecordingAudio = () => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      audioChunksRef.current = [];
      mediaRecorderRef.current.stop();
    }
    setIsRecordingAudio(false);
    setRecordingSeconds(0);
  };

  const handleRequestCaptureFromMac = (mode: 'photo' | 'video' | 'audio' | 'document') => {
    const socket = getSocket();
    const requestId = 'req_' + Math.random().toString(36).substring(2, 9) + Date.now().toString(36);
    activeOutboundRequestIdRef.current = requestId;
    setActiveOutboundRequestId(requestId);
    setIsRequestingCapture(true);
    setCaptureRequestMode(mode);
    setCaptureDeclinedMessage(null);
    setSendSuccessMessage(null);
    setIsRequestMenuOpen(false);

    const dev = detectDevice();
    socket.emit(
      'capture:request',
      {
        requestId,
        sessionId: sessionId || '',
        requesterDeviceId: socket.id || 'phone',
        requesterName: dev.deviceName || 'Phone',
        mode,
        timestamp: Date.now(),
      },
      (res) => {
        if (res && !res.success && res.error === 'BUSY') {
          setIsRequestingCapture(false);
          setActiveOutboundRequestId(null);
          setCaptureRequestMode(null);
          setCaptureBusyMessage(
            res.message || `${res.busyDeviceName || senderDeviceName || 'Mac'} is currently capturing media. Please wait for it to complete.`,
          );
        }
      },
    );
  };

  const handleCancelOutboundCapture = () => {
    if (activeOutboundRequestIdRef.current && sessionId) {
      const socket = getSocket();
      socket.emit('capture:cancel', { requestId: activeOutboundRequestIdRef.current, sessionId });
    }
    setIsRequestingCapture(false);
    setActiveOutboundRequestId(null);
    setCaptureRequestMode(null);
  };

  // Phone to Mac Upload & Send (with Admin Mode consent check)
  const handleSendToMac = async () => {
    if (!sessionId || !token || selectedSendFiles.length === 0) return;

    // Mode A: Admin Room requires host approval first
    if (roomMode === 'admin') {
      setIsRequestingApproval(true);
      setSendError(null);
      setSendSuccessMessage(null);

      const requestId = 'req_' + Math.random().toString(36).substring(2, 9) + Date.now().toString(36);
      activeApprovalRequestIdRef.current = requestId;

      const socket = getSocket();
      const currentDev = detectDevice();

      const fileName =
        selectedSendFiles.length === 1
          ? selectedSendFiles[0].name
          : `${selectedSendFiles[0].name} (+${selectedSendFiles.length - 1} more)`;

      socket.emit(
        'transfer:request_permission',
        {
          requestId,
          sessionId,
          deviceId: socket.id || 'peer',
          deviceName: currentDev.deviceName,
          fileName,
          fileSize: totalSendBytes,
          fileType: selectedSendFiles[0]?.type || 'application/octet-stream',
        },
        (ack) => {
          if (ack && ack.status === 'granted') {
            setIsRequestingApproval(false);
            activeApprovalRequestIdRef.current = null;
            executeStreamingUpload();
          } else if (ack && !ack.success) {
            setIsRequestingApproval(false);
            activeApprovalRequestIdRef.current = null;
            setSendError(ack.error || 'Failed to request broadcast permission');
          }
        },
      );
      return;
    }

    // Mode B: Open Room - broadcast immediately
    executeStreamingUpload();
  };

  const handleCancelPermissionRequest = () => {
    if (activeApprovalRequestIdRef.current) {
      const socket = getSocket();
      socket.emit('transfer:cancel_permission_request', {
        requestId: activeApprovalRequestIdRef.current,
      });
      activeApprovalRequestIdRef.current = null;
    }
    setIsRequestingApproval(false);
  };

  const totalSendBytes = selectedSendFiles.reduce((acc, f) => acc + f.size, 0);

  return (
    <div className="min-h-[100dvh] bg-gradient-to-b from-slate-100/80 via-slate-50 to-slate-100/60 text-slate-900 flex flex-col justify-between max-w-lg mx-auto w-full antialiased">
      {/* Top Navigation Bar with Masked Room Code */}
      <RoomTopBar
        roomCode={isRoomStarted ? roomCode : undefined}
        isRoomStarted={isRoomStarted}
        role="guest"
        status={isJoined ? 'paired' : isLoading ? 'connecting' : error ? 'disconnected' : 'waiting'}
        roomMode={roomMode}
        networkMode={networkMode}
        onLeaveOrEnd={() => {
          const socket = getSocket();
          socket.disconnect();
          setIsJoined(false);
          navigate('/');
        }}
      />

      {/* Main Body */}
      <main className="flex-1 px-3.5 py-3 sm:px-5 sm:py-4 space-y-3.5 w-full">
        {/* Session Terminated by Host State */}
        {isTerminatedByHost && (
          <div className="py-12 text-center space-y-5 animate-in fade-in">
            <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto shadow-xs border border-rose-100">
              <Power className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-semibold text-slate-900">Session Ended by Host</h3>
              <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                {terminationReason || 'The host has ended this room session and disconnected all devices.'}
              </p>
            </div>
            <div className="p-3 bg-slate-100/70 rounded-xl text-[11px] text-slate-500 max-w-xs mx-auto flex items-center gap-2 justify-center">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>All in-flight transfers and staging files were cleaned up</span>
            </div>
            <div>
              <button
                onClick={() => {
                  try {
                    sessionStorage.removeItem(RECEIVER_SESSION_KEY);
                  } catch {}
                  setIsTerminatedByHost(false);
                  setTerminationReason(null);
                  setShowJoinModal(true);
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
              >
                <span>Join Another Room</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Loading State */}
        {!isTerminatedByHost && isLoading && (
          <div className="py-16 text-center space-y-3">
            <div className="w-10 h-10 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto" />
            <h3 className="text-sm font-semibold text-slate-800">Connecting to {senderDeviceName}...</h3>
            <p className="text-xs text-slate-500">Joining local Wi-Fi pairing session</p>
          </div>
        )}

        {/* Error State */}
        {!isTerminatedByHost && error && (
          <div className="py-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center mx-auto shadow-xs border border-rose-100">
              <AlertCircle className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-1">Connection Error</h3>
              <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">{error}</p>
            </div>
            <button
              onClick={connectAndVerify}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-xl shadow-xs transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Try Again</span>
            </button>
          </div>
        )}

        {/* Unpaired State: Prompt to Enter Room Code */}
        {!isTerminatedByHost && !isLoading && !error && !isJoined && (
          <div className="py-12 text-center space-y-4 animate-in fade-in">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto shadow-xs border border-emerald-100">
              <Smartphone className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-1">Enter Room Code</h3>
              <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                Connect to the host on local Wi-Fi by entering the 6-character room code.
              </p>
            </div>
            <button
              onClick={() => setShowJoinModal(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <span>Enter 6-Letter Code</span>
            </button>
          </div>
        )}

        {/* Paired Device View */}
        {!isTerminatedByHost && !isLoading && !error && isJoined && (
          <div className="space-y-3.5 animate-in fade-in">
            {/* Connected Card */}
            <div className="p-4 sm:p-5 rounded-3xl bg-white border border-slate-200/90 shadow-xs space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-2xs ${
                      isHostReconnecting ? 'bg-amber-100/80 text-amber-700' : 'bg-emerald-100/80 text-emerald-700'
                    }`}
                  >
                    <Laptop className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900 truncate">
                        {senderDeviceName}
                      </h3>
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isHostReconnecting ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500 ring-4 ring-emerald-100'
                        }`}
                      ></span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5 font-medium">
                      {isHostReconnecting ? 'Reconnecting to Mac...' : 'Connected • Direct Local Wi-Fi'}
                    </p>
                  </div>
                </div>

                {/* Battery Status Pill */}
                {battery.isSupported && (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0 shadow-2xs ${
                      battery.charging
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : battery.level > 0.5
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : battery.level > 0.2
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-rose-50 text-rose-800 border-rose-200'
                    }`}
                  >
                    {battery.charging ? (
                      <Zap className="w-3 h-3 text-amber-600 fill-amber-600" />
                    ) : battery.level > 0.2 ? (
                      <BatteryMedium className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <BatteryLow className="w-3 h-3 text-rose-600" />
                    )}
                    <span>{Math.round(battery.level * 100)}%</span>
                  </span>
                )}
              </div>

              {/* Hardware Quick Toggles: Always Awake & Flashlight */}
              <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                <button
                  type="button"
                  onClick={toggleAlwaysAwake}
                  className={`flex-1 min-h-[40px] py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer border active:scale-97 ${
                    isAlwaysAwake
                      ? 'bg-amber-500 text-white border-amber-600 shadow-xs'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200/90'
                  }`}
                >
                  <SunMedium className={`w-4 h-4 ${isAlwaysAwake ? 'text-white' : 'text-amber-500'}`} />
                  <span>{isAlwaysAwake ? 'Awake: ON' : 'Awake: Auto'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => phoneControl.toggleTorch()}
                  className={`flex-1 min-h-[40px] py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer border active:scale-97 ${
                    phoneControl.isTorchActive
                      ? 'bg-amber-500 text-white border-amber-600 shadow-xs'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200/90'
                  }`}
                >
                  <Flashlight className={`w-4 h-4 ${phoneControl.isTorchActive ? 'text-white' : 'text-amber-500'}`} />
                  <span>{phoneControl.isTorchActive ? 'Torch: ON' : 'Flashlight'}</span>
                </button>
              </div>

              {/* Mac Remote Controls: Lock Mac, Sneak Peek, Trackpad */}
              <div className="space-y-1.5 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10px] font-bold tracking-wider uppercase text-slate-400">
                    Mac Remote Control
                  </span>
                  <span className="text-[10px] text-slate-400 font-medium">Silent • 0ms</span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {/* Lock Mac Button */}
                  <button
                    type="button"
                    onClick={() => phoneControl.lockMac()}
                    className={`min-h-[46px] py-2.5 px-2 rounded-2xl text-xs font-bold flex flex-col items-center justify-center gap-1 transition-all cursor-pointer border active:scale-95 shadow-xs ${
                      phoneControl.isMacLockedFeedback
                        ? 'bg-emerald-600 text-white border-emerald-700'
                        : 'bg-slate-900 hover:bg-black text-white border-slate-950'
                    }`}
                    title="Instantly put Mac display to sleep and lock with password"
                  >
                    {phoneControl.isMacLockedFeedback ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-200" />
                        <span className="text-[11px] leading-none">Locked!</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-4 h-4 text-rose-400" />
                        <span className="text-[11px] leading-none">Lock Mac</span>
                      </>
                    )}
                  </button>

                  {/* Sneak Peek Button */}
                  <button
                    type="button"
                    onClick={() => phoneControl.openPeekScreen()}
                    className="min-h-[46px] py-2.5 px-2 rounded-2xl text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 flex flex-col items-center justify-center gap-1 transition-all cursor-pointer active:scale-95 shadow-xs"
                    title="Take silent snapshot of Mac screen and view on phone"
                  >
                    <Eye className="w-4 h-4 text-indigo-600" />
                    <span className="text-[11px] leading-none">Sneak Peek</span>
                  </button>

                  {/* Wireless Trackpad Button */}
                  <button
                    type="button"
                    onClick={() => phoneControl.openTrackpad()}
                    className="min-h-[46px] py-2.5 px-2 rounded-2xl text-xs font-bold bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 flex flex-col items-center justify-center gap-1 transition-all cursor-pointer active:scale-95 shadow-xs"
                    title="Control Mac mouse and presentation slides from phone"
                  >
                    <Compass className="w-4 h-4 text-teal-600" />
                    <span className="text-[11px] leading-none">Trackpad</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Host Reconnecting Banner */}
            {isHostReconnecting && (
              <div className="flex items-center gap-2 p-3 rounded-2xl bg-amber-50 border border-amber-200/80 text-xs font-semibold text-amber-900 animate-in fade-in">
                <div className="w-3.5 h-3.5 border-2 border-amber-600 border-t-transparent rounded-full animate-spin shrink-0" />
                <span>{senderDeviceName} is reloading or reconnecting... Auto-resuming connection.</span>
              </div>
            )}

            {/* Awake Guard Status Banner */}
            {isWakeLockActive && (
              <div className="flex items-center gap-2 p-3 rounded-2xl bg-amber-50 border border-amber-200/80 text-xs font-semibold text-amber-900 animate-in fade-in">
                <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
                <span>Awake Guard Active • Screen won't sleep {isAlwaysAwake ? '(Always Awake)' : 'mid-transfer'}</span>
              </div>
            )}

            {/* Modern Segmented Navigation Bar (Fits All Phones with 0 Clipping) */}
            <div className="grid grid-cols-5 p-1 bg-slate-200/80 backdrop-blur-xs rounded-2xl gap-1 shadow-2xs">
              <button
                type="button"
                onClick={() => setActiveTab('receive')}
                className={`py-2 px-1 rounded-xl text-center flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                  activeTab === 'receive'
                    ? 'bg-white text-slate-900 font-bold shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 font-medium'
                }`}
              >
                <FolderDown className={`w-4 h-4 ${activeTab === 'receive' ? 'text-emerald-600' : 'text-slate-400'}`} />
                <span className="text-[10px] leading-none">Receive</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('send')}
                className={`py-2 px-1 rounded-xl text-center flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                  activeTab === 'send'
                    ? 'bg-white text-slate-900 font-bold shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 font-medium'
                }`}
              >
                <FileUp className={`w-4 h-4 ${activeTab === 'send' ? 'text-emerald-600' : 'text-slate-400'}`} />
                <span className="text-[10px] leading-none">Send</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('text')}
                className={`py-2 px-1 rounded-xl text-center flex flex-col items-center justify-center gap-1 transition-all relative cursor-pointer ${
                  activeTab === 'text'
                    ? 'bg-white text-slate-900 font-bold shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 font-medium'
                }`}
              >
                <FileText className={`w-4 h-4 ${activeTab === 'text' ? 'text-indigo-600' : 'text-slate-400'}`} />
                <span className="text-[10px] leading-none">Live Text</span>
                {liveText.unreadCount > 0 && (
                  <span className="absolute top-1 right-1 px-1.5 py-0.2 rounded-full bg-indigo-600 text-[9px] font-bold text-white shadow-xs">
                    {liveText.unreadCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('media')}
                className={`py-2 px-1 rounded-xl text-center flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                  activeTab === 'media'
                    ? 'bg-white text-slate-900 font-bold shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 font-medium'
                }`}
              >
                <Disc className={`w-4 h-4 ${activeTab === 'media' ? 'text-purple-600' : 'text-slate-400'}`} />
                <span className="text-[10px] leading-none">Media</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('stream')}
                className={`py-2 px-1 rounded-xl text-center flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                  activeTab === 'stream'
                    ? 'bg-white text-slate-900 font-bold shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 font-medium'
                }`}
              >
                <Radio className={`w-4 h-4 ${activeTab === 'stream' ? 'text-teal-600' : 'text-slate-400'}`} />
                <span className="text-[10px] leading-none">Intercom</span>
              </button>
            </div>

            {/* TAB 1: RECEIVE MODE */}
            {activeTab === 'receive' && (
              <div className="space-y-4">
                {/* Receiving file placeholder / spinner */}
                {receivingTransfer && (
                  <div className="p-5 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 text-center space-y-3">
                    <div className="w-8 h-8 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto" />
                    <h4 className="text-sm font-semibold text-slate-900">
                      Transferring "{formatFilename(receivingTransfer.fileName, 24)}"
                    </h4>
                    <p className="text-xs text-emerald-800">
                      Streaming {formatBytes(receivingTransfer.fileSize)} directly from Mac...
                    </p>
                  </div>
                )}

                {/* Files Ready for Download */}
                {readyDownloads.length > 0 && (
                  <div className="space-y-3 pt-2">
                    <h3 className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                      <FolderDown className="w-4 h-4 text-emerald-600" /> Files Ready to Save
                    </h3>

                    <div className="space-y-2.5">
                      {readyDownloads.map((item) => (
                        <div
                          key={item.transferId}
                          className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-xs space-y-3"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h4 className="text-sm font-semibold text-slate-900 truncate" title={item.fileName}>
                                {formatFilename(item.fileName, 28)}
                              </h4>
                              <p className="text-xs text-slate-500 mt-0.5">{formatBytes(item.fileSize)}</p>
                            </div>

                            {item.downloadStarted && (
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-medium shrink-0">
                                Download started
                              </span>
                            )}
                          </div>

                          <button
                            onClick={() => handleDownload(item)}
                            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-medium text-xs shadow-xs transition-colors"
                          >
                            <Download className="w-4 h-4" />
                            <span>{item.downloadStarted ? 'Download Again' : 'Save File to Phone'}</span>
                          </button>

                          {item.downloadStarted && (
                            <p className="text-[11px] text-slate-400 text-center">
                              Check your phone's browser notifications or Downloads folder.
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Waiting for sender state */}
                {!receivingTransfer && readyDownloads.length === 0 && (
                  <div className="py-12 px-6 text-center rounded-3xl bg-white border border-slate-200/90 shadow-xs space-y-3">
                    <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto shadow-2xs">
                      <FolderDown className="w-7 h-7" />
                    </div>
                    <div className="space-y-1">
                      <h4 className="text-sm font-bold text-slate-800">Ready to Receive</h4>
                      <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                        Select files on your Mac to transfer them here, or tap <span className="font-semibold text-emerald-600">"Send"</span> above to share from your phone.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: SEND TO MAC MODE */}
            {activeTab === 'send' && (
              <div className="space-y-3.5">
                <input
                  type="file"
                  multiple
                  ref={fileInputRef}
                  onChange={handleFilesSelected}
                  className="hidden"
                />
                <input
                  type="file"
                  ref={cameraCaptureInputRef}
                  accept="image/*"
                  capture="environment"
                  onChange={handleFilesSelected}
                  className="hidden"
                />
                <input
                  type="file"
                  ref={videoCaptureInputRef}
                  accept="video/*"
                  capture="environment"
                  onChange={handleFilesSelected}
                  className="hidden"
                />
                <input
                  type="file"
                  ref={audioCaptureInputRef}
                  accept="audio/*"
                  capture={true}
                  onChange={handleFilesSelected}
                  className="hidden"
                />

                {/* Live Voice Note Recording Active Bar */}
                {isRecordingAudio && (
                  <div className="p-4 rounded-3xl bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-md space-y-3 animate-in fade-in zoom-in-95">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-rose-400 animate-ping" />
                        <span className="text-xs font-semibold uppercase tracking-wider">Recording Voice Note</span>
                      </div>
                      <span className="font-mono text-sm font-bold bg-white/20 px-2.5 py-0.5 rounded-md">
                        {formatRecordTime(recordingSeconds)}
                      </span>
                    </div>
                    <p className="text-[11px] text-white/80">Speak into your microphone. Tap stop to send onto {senderDeviceName || 'Mac'}.</p>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={cancelRecordingAudio}
                        className="flex-1 py-2 px-3 rounded-xl bg-white/10 hover:bg-white/20 active:scale-98 text-white text-xs font-medium transition-all cursor-pointer text-center"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={stopRecordingAudio}
                        className="flex-1 py-2 px-3 rounded-xl bg-white text-indigo-700 hover:bg-indigo-50 active:scale-98 text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" />
                        <span>Stop & Send</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Declined Alert Toast */}
                {captureDeclinedMessage && (
                  <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200/90 text-amber-900 flex items-center justify-between gap-2 shadow-xs animate-in fade-in">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span className="text-xs font-medium">{captureDeclinedMessage}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCaptureDeclinedMessage(null)}
                      className="p-1 text-amber-600 hover:text-amber-800 rounded-lg hover:bg-amber-100 transition-colors shrink-0 cursor-pointer"
                      title="Dismiss"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Concurrency Barrier: Device Busy Toast */}
                {captureBusyMessage && (
                  <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200/90 text-blue-900 flex items-center justify-between gap-2 shadow-xs animate-in fade-in">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Clock className="w-4 h-4 text-blue-600 shrink-0" />
                      <div className="text-xs">
                        <span className="font-semibold">Device is Busy</span>
                        <p className="text-[11px] text-blue-700">{captureBusyMessage}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCaptureBusyMessage(null)}
                      className="p-1 text-blue-600 hover:text-blue-800 rounded-lg hover:bg-blue-100 transition-colors shrink-0 cursor-pointer"
                      title="Dismiss"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Outbound Media Request Waiting Banner */}
                {isRequestingCapture && (
                  <div className="p-3.5 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-900 flex items-center justify-between gap-3 shadow-2xs animate-in fade-in">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Loader2 className="w-4 h-4 text-indigo-600 animate-spin shrink-0" />
                      <div className="text-xs">
                        <span className="font-semibold">
                          Waiting for {senderDeviceName || 'Mac'} to capture {captureRequestMode}...
                        </span>
                        <p className="text-[11px] text-indigo-600/80">Check your Mac screen to capture or respond.</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCancelOutboundCapture}
                      className="px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900 bg-white hover:bg-indigo-100 rounded-lg border border-indigo-200 transition-colors shrink-0 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {/* Modern Tactile Media Cards */}
                <div className="grid grid-cols-2 gap-3">
                  {/* Take Photo Card */}
                  <button
                    type="button"
                    onClick={() => cameraCaptureInputRef.current?.click()}
                    className="p-4 rounded-3xl bg-gradient-to-br from-emerald-500/10 via-emerald-500/5 to-white border border-emerald-200/90 hover:border-emerald-300 text-center flex flex-col items-center justify-center gap-2 cursor-pointer transition-all active:scale-95 shadow-xs"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                      <Camera className="w-6 h-6" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-900">Take Photo</h4>
                      <p className="text-[10px] text-slate-500 mt-0.5">Snap photo onto Mac</p>
                    </div>
                  </button>

                  {/* Record Video Card */}
                  <button
                    type="button"
                    onClick={() => videoCaptureInputRef.current?.click()}
                    className="p-4 rounded-3xl bg-gradient-to-br from-rose-500/10 via-rose-500/5 to-white border border-rose-200/90 hover:border-rose-300 text-center flex flex-col items-center justify-center gap-2 cursor-pointer transition-all active:scale-95 shadow-xs"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-rose-600 text-white flex items-center justify-center shadow-xs">
                      <Video className="w-6 h-6" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-900">Record Video</h4>
                      <p className="text-[10px] text-slate-500 mt-0.5">Record clip onto Mac</p>
                    </div>
                  </button>

                  {/* Record Voice Note Card */}
                  <button
                    type="button"
                    onClick={startRecordingAudio}
                    className="p-4 rounded-3xl bg-gradient-to-br from-indigo-500/10 via-indigo-500/5 to-white border border-indigo-200/90 hover:border-indigo-300 text-center flex flex-col items-center justify-center gap-2 cursor-pointer transition-all active:scale-95 shadow-xs"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                      <Mic className="w-6 h-6" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-900">Voice Note</h4>
                      <p className="text-[10px] text-slate-500 mt-0.5">Live audio onto Mac</p>
                    </div>
                  </button>

                  {/* Choose Files Card */}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="p-4 rounded-3xl bg-gradient-to-br from-slate-500/10 via-slate-400/5 to-white border border-slate-200/90 hover:border-slate-300 text-center flex flex-col items-center justify-center gap-2 cursor-pointer transition-all active:scale-95 shadow-xs"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-slate-800 text-white flex items-center justify-center shadow-xs">
                      <Upload className="w-6 h-6" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-900">Choose Files</h4>
                      <p className="text-[10px] text-slate-500 mt-0.5">Docs, files, archives</p>
                    </div>
                  </button>
                </div>

                {/* Request Media from Mac (Vice-versa) */}
                <div className="relative pt-1">
                  <button
                    type="button"
                    disabled={!!activeCaptureRequest}
                    onClick={() => {
                      if (activeCaptureRequest) return;
                      setIsRequestMenuOpen((prev) => !prev);
                    }}
                    className={`w-full py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all border shadow-2xs ${
                      activeCaptureRequest
                        ? 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed opacity-70'
                        : 'bg-slate-100 hover:bg-slate-200/80 active:scale-98 text-slate-700 cursor-pointer border-slate-200'
                    }`}
                  >
                    <Laptop className="w-3.5 h-3.5 text-indigo-600" />
                    <span>
                      {activeCaptureRequest
                        ? `${senderDeviceName} requested media (respond to prompt)`
                        : `Request Media from ${senderDeviceName}`}
                    </span>
                    {!activeCaptureRequest && (
                      <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isRequestMenuOpen ? 'rotate-180' : ''}`} />
                    )}
                  </button>

                  {/* Dropdown Options */}
                  {isRequestMenuOpen && (
                    <div className="mt-2 p-2 bg-white rounded-2xl border border-slate-200 shadow-lg space-y-1 animate-in fade-in zoom-in-95">
                      <button
                        type="button"
                        onClick={() => handleRequestCaptureFromMac('photo')}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 rounded-xl transition-colors text-left cursor-pointer"
                      >
                        <Camera className="w-4 h-4 text-emerald-600 shrink-0" />
                        <div>
                          <div className="font-semibold text-slate-900">Request Photo</div>
                          <div className="text-[10px] text-slate-400">Ask {senderDeviceName} to take a photo</div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRequestCaptureFromMac('video')}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 rounded-xl transition-colors text-left cursor-pointer"
                      >
                        <Video className="w-4 h-4 text-rose-600 shrink-0" />
                        <div>
                          <div className="font-semibold text-slate-900">Request Video Clip</div>
                          <div className="text-[10px] text-slate-400">Ask {senderDeviceName} to record video</div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRequestCaptureFromMac('audio')}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 rounded-xl transition-colors text-left cursor-pointer"
                      >
                        <Mic className="w-4 h-4 text-indigo-600 shrink-0" />
                        <div>
                          <div className="font-semibold text-slate-900">Request Voice Note</div>
                          <div className="text-[10px] text-slate-400">Ask {senderDeviceName} for voice memo</div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRequestCaptureFromMac('document')}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 rounded-xl transition-colors text-left cursor-pointer"
                      >
                        <FileText className="w-4 h-4 text-slate-600 shrink-0" />
                        <div>
                          <div className="font-semibold text-slate-900">Request Document / File</div>
                          <div className="text-[10px] text-slate-400">Ask {senderDeviceName} to pick a document</div>
                        </div>
                      </button>
                    </div>
                  )}
                </div>

                {/* Success Banner */}
                {sendSuccessMessage && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{sendSuccessMessage}</span>
                  </div>
                )}

                {/* Error Banner */}
                {sendError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{sendError}</span>
                  </div>
                )}

                {/* Upload in progress state */}
                {isUploading && (
                  <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-2.5">
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-semibold text-slate-800 truncate max-w-[180px]">
                        Uploading "{currentUploadName}"
                      </span>
                      <div className="flex items-center gap-2">
                        {uploadSpeedBytesPerSec > 0 && (
                          <span className="font-mono text-slate-500 font-medium text-[11px]">
                            {formatSpeed(uploadSpeedBytesPerSec).combinedText}
                          </span>
                        )}
                        <span className="font-mono text-emerald-600 font-bold">{uploadProgress}%</span>
                      </div>
                    </div>
                    <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-emerald-500 h-full transition-all duration-150"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between pt-0.5">
                      {transferTransport === 'p2p' ? (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          ⚡ Direct Local Wi-Fi (P2P)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                          ☁️ Cloud Relay (Fallback)
                        </span>
                      )}
                      <p className="text-[11px] text-slate-500 truncate max-w-[170px]">
                        {transferTransport === 'p2p' ? `Direct to ${senderDeviceName}` : 'Routing via server'}
                      </p>
                    </div>
                  </div>
                )}

                {/* Selected Files List */}
                {selectedSendFiles.length > 0 && !isUploading && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-700 px-1">
                      <span>Selected ({selectedSendFiles.length})</span>
                      <span className="text-slate-500">{formatBytes(totalSendBytes)}</span>
                    </div>

                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {selectedSendFiles.map((file, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-xl bg-white border border-slate-200/90 flex items-center justify-between gap-2 shadow-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-slate-900 truncate">{file.name}</p>
                            <p className="text-[10px] text-slate-400">{formatBytes(file.size)}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveSendFile(idx)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    {/* Room Mode Guidance Banner */}
                    <div
                      className={`p-3 rounded-xl border text-xs flex items-center gap-2.5 ${
                        roomMode === 'admin'
                          ? 'bg-indigo-50 border-indigo-200/80 text-indigo-800'
                          : 'bg-teal-50 border-teal-200/80 text-teal-800'
                      }`}
                    >
                      {roomMode === 'admin' ? (
                        <>
                          <Shield className="w-4 h-4 text-indigo-600 shrink-0" />
                          <span>Admin Room: Sending will request host approval before broadcasting.</span>
                        </>
                      ) : (
                        <>
                          <Share2 className="w-4 h-4 text-teal-600 shrink-0" />
                          <span>Open Room: Direct instant sharing across all devices in the room.</span>
                        </>
                      )}
                    </div>

                    {/* Waiting for Host Approval Card */}
                    {isRequestingApproval && (
                      <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200/90 text-indigo-950 space-y-3 animate-fade-in shadow-xs">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-xl bg-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
                            <Loader2 className="w-4 h-4 animate-spin" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <h4 className="text-xs font-semibold text-indigo-900">Waiting for host approval...</h4>
                            <p className="text-[11px] text-indigo-700/80 mt-0.5">
                              Host has been prompted on their screen to allow your file broadcast.
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-indigo-200/60 text-xs">
                          <span className="flex items-center gap-1 text-[11px] text-indigo-600 font-medium">
                            <Clock className="w-3 h-3" />
                            <span>Auto-expires in 30s</span>
                          </span>
                          <button
                            type="button"
                            onClick={handleCancelPermissionRequest}
                            className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg transition-colors flex items-center gap-1"
                          >
                            <X className="w-3 h-3" />
                            <span>Cancel</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {!isRequestingApproval && (
                      <button
                        type="button"
                        onClick={handleSendToMac}
                        disabled={isUploading}
                        className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-semibold text-xs shadow-xs flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                      >
                        <FileUp className="w-4 h-4" />
                        <span>
                          {roomMode === 'admin' ? 'Request to Send to Room' : 'Broadcast to Room'} ({formatBytes(totalSendBytes)})
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: LIVE TEXT & CLIPBOARD */}
            {activeTab === 'text' && (
              <div className="pt-2">
                <LiveTextHub
                  scratchpad={liveText.scratchpad}
                  lastAuthor={liveText.lastAuthor}
                  lastUpdatedAt={liveText.lastUpdatedAt}
                  isSyncing={liveText.isSyncing}
                  snippets={liveText.snippets}
                  onUpdateScratchpad={liveText.updateScratchpad}
                  onClearScratchpad={liveText.clearScratchpad}
                  onSendSnippet={liveText.sendSnippet}
                  onPasteAndSend={liveText.pasteAndSendSnippet}
                  onDeleteSnippet={liveText.deleteSnippet}
                  onClearAllSnippets={liveText.clearAllSnippets}
                  clickToCall={clickToCall}
                  deviceRole="phone"
                />
              </div>
            )}

            {/* TAB 4: WALKIE-TALKIE & VIDEO MONITOR */}
            {activeTab === 'stream' && (
              <div className="pt-2">
                <LiveStreamHub
                  sessionId={sessionId || undefined}
                  myDeviceName="Mobile Device"
                  connectedDevices={[
                    {
                      deviceId: '',
                      deviceName: senderDeviceName || 'MacBook (Host)',
                      deviceType: 'mac',
                    },
                  ]}
                  isActiveTab={activeTab === 'stream'}
                />
              </div>
            )}

            {/* TAB 5: NOW PLAYING MEDIA REMOTE & LOCK-SCREEN CONTROLLER */}
            <div className="pt-2" style={{ display: activeTab === 'media' ? 'block' : 'none' }}>
              <NowPlayingWidget
                track={nowPlaying.track}
                deviceRole="phone"
                routing={nowPlaying.routing}
                wantsVideo={nowPlaying.wantsVideo}
                wantsAudio={nowPlaying.wantsAudio}
                onTogglePlay={nowPlaying.togglePlay}
                onSeekRelative={nowPlaying.seekRelative}
                onSeek={nowPlaying.seek}
                onForceSync={nowPlaying.forceSync}
                onSetVolume={nowPlaying.setVolume}
                onToggleLaptopVideo={nowPlaying.toggleLaptopVideo}
                onToggleLaptopAudio={nowPlaying.toggleLaptopAudio}
                onTogglePhoneVideo={nowPlaying.togglePhoneVideo}
                onTogglePhoneAudio={nowPlaying.togglePhoneAudio}
                onUploadMediaFile={nowPlaying.uploadMedia}
                isPending={nowPlaying.isRemoteActionPending}
                isUploading={nowPlaying.isUploading}
                isSynchronizing={nowPlaying.isSynchronizing}
                setVideoRef={nowPlaying.setVideoRef}
              />
            </div>

          </div>
        )}
      </main>

      {/* Join via 6-Character Code Modal */}
      <JoinModal
        isOpen={showJoinModal}
        onClose={() => setShowJoinModal(false)}
        onSuccess={handleJoinByCodeSuccess}
      />

      {/* Incoming Offer Modal (from Mac) */}
      <IncomingTransferDialog
        offer={pendingOffer}
        onAccept={handleAcceptOffer}
        onDecline={handleDeclineOffer}
      />

      {/* Continuity Remote Capture Prompt */}
      <MobileCapturePrompt
        request={activeCaptureRequest}
        onFileCaptured={handleCapturedFile}
        onDecline={handleDeclineCapture}
      />

      {/* Click to Call Mobile Prompt Modal */}
      <ClickToCallModal
        incomingNumber={clickToCall.incomingNumber}
        onDismiss={clickToCall.dismissIncomingNumber}
      />

      {/* Verification Code Floating Copy Toast */}
      <VerificationCodeToast
        incomingCode={clickToCall.incomingCode}
        onDismiss={clickToCall.dismissIncomingCode}
      />

      {/* Find My Phone Alarm Siren Modal */}
      <FindPhoneAlarmModal
        isOpen={phoneControl.isAlarmActive}
        triggeredBy={phoneControl.alarmTriggeredBy}
        onDismiss={phoneControl.dismissAlarm}
      />

      {/* Screen Flashlight Mode (Full White Screen) */}
      <ScreenFlashlightOverlay
        isActive={phoneControl.isScreenFlashlight}
        onTurnOff={() => phoneControl.toggleTorch(false)}
      />

      {/* Remote Instant Clipboard Received Toast */}
      <ClipboardSyncToast
        text={phoneControl.incomingClipboardText}
        senderName={phoneControl.incomingClipboardSender}
        onDismiss={phoneControl.dismissClipboardToast}
        onCopy={phoneControl.copyIncomingClipboard}
      />

      {/* Peek Mac Screen Remote Snapshot Modal */}
      <PeekScreenModal
        isOpen={phoneControl.isPeekOpen}
        imageSrc={phoneControl.peekImageSrc}
        isLoading={phoneControl.isPeekLoading}
        lastUpdated={phoneControl.peekLastUpdated}
        onRefresh={phoneControl.requestPeekScreen}
        onClose={phoneControl.closePeekScreen}
      />

      {/* Wireless Trackpad & Presentation Clicker Modal */}
      <RemoteTrackpadModal
        isOpen={phoneControl.isTrackpadOpen}
        sessionId={sessionId || undefined}
        onClose={phoneControl.closeTrackpad}
        onPromptAccessibility={phoneControl.promptAccessibility}
      />

      {/* Mobile Footer */}
      <footer className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-white/80 backdrop-blur-md border-t border-slate-200/80 text-center text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
        <span>Direct Wi-Fi Transfer • Zero Cloud Storage</span>
      </footer>
    </div>
  );
};
