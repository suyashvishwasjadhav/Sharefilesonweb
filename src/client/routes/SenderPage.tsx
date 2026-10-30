import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { QRCodePanel } from '../components/QRCodePanel.js';
import { NetworkDiagnostics } from '../components/NetworkDiagnostics.js';
import { ErrorBanner } from '../components/ErrorBanner.js';
import { RoomTopBar } from '../components/RoomTopBar.js';
import { DeviceRoster } from '../components/DeviceRoster.js';
import { EndRoomModal } from '../components/EndRoomModal.js';
import { JoinModal } from '../components/JoinModal.js';
import { usePairing } from '../hooks/usePairing.js';
import {
  FilePicker,
  SelectedFilesList,
  TransferQueue,
  TransferProgressGrid,
  IncomingTransferDialog,
  BroadcastApprovalDialog,
  useTransfers,
} from '../features/fileTransfer/index.js';
import { getSocket } from '../services/socketClient.js';
import { webrtcManager } from '../services/webrtcManager.js';
import type { FileMetadata, DeviceTransferStatus, BroadcastPermissionRequest } from '../../shared/socketTypes.js';
import { RefreshCw, FolderDown, FileText, Radio } from 'lucide-react';
import { LiveTextHub, useLiveText } from '../features/liveText/index.js';
import {
  useRemoteCapture,
  InsertFromPhoneButton,
  CapturedArrivalModal,
  MobileCapturePrompt,
} from '../features/remoteCapture/index.js';
import { LiveStreamHub } from '../features/liveStream/index.js';
import {
  useClickToCall,
  ClickToCallModal,
  VerificationCodeToast,
} from '../features/clickToCall/index.js';
import { useWakeLock } from '../hooks/useWakeLock.js';
import { useNowPlaying, NowPlayingWidget } from '../features/nowPlaying/index.js';
import { Disc, ShieldCheck, Film, Eye } from 'lucide-react';

export const SenderPage: React.FC = () => {
  const navigate = useNavigate();
  const {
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
    error: pairingError,
    changeRoomMode,
    toggleNetworkMode,
    refreshSession,
    revokeSession,
    initSession,
  } = usePairing({ autoStart: true });

  const {
    selectedFiles,
    activeTransfers,
    isSending,
    addFiles,
    removeFile,
    clearFiles,
    sendFiles,
  } = useTransfers();

  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [incomingOffer, setIncomingOffer] = useState<FileMetadata | null>(null);
  const [broadcastRequest, setBroadcastRequest] = useState<BroadcastPermissionRequest | null>(null);
  const [deviceStatuses, setDeviceStatuses] = useState<Record<string, DeviceTransferStatus>>({});
  const [isEndModalOpen, setIsEndModalOpen] = useState<boolean>(false);
  const [isJoinModalOpen, setIsJoinModalOpen] = useState<boolean>(false);
  const acceptedIncomingTransferIdsRef = useRef<Set<string>>(new Set());
  const [activeRightTab, setActiveRightTab] = useState<'files' | 'text' | 'stream' | 'media'>('files');
  const [isPeekMirrorActive, setIsPeekMirrorActive] = useState<boolean>(false);
  const [isPeekPromptOpen, setIsPeekPromptOpen] = useState<boolean>(false);
  const peekStreamRef = useRef<MediaStream | null>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;

  const sendPeekFrameFromStream = useCallback((stream: MediaStream) => {
    const sId = sessionRef.current?.sessionId;
    if (!sId) return;
    const track = stream.getVideoTracks()[0];
    if (!track) return;
    const socket = getSocket();
    try {
      const video = document.createElement('video');
      video.srcObject = new MediaStream([track]);
      video.muted = true;
      video.onloadedmetadata = () => {
        video.play().then(() => {
          const canvas = document.createElement('canvas');
          canvas.width = Math.min(1280, video.videoWidth || 1280);
          canvas.height = Math.round((canvas.width / (video.videoWidth || 1280)) * (video.videoHeight || 720));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.75);
            socket.emit('screen:peek_frame', {
              sessionId: sId,
              imageBase64: dataUrl,
            });
            video.pause();
            video.srcObject = null;
          }
        }).catch(() => {});
      };
    } catch {}
  }, []);

  const startPeekMirror = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 5 },
        audio: false,
      });
      peekStreamRef.current = stream;
      setIsPeekMirrorActive(true);
      setIsPeekPromptOpen(false);
      sendPeekFrameFromStream(stream);

      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          peekStreamRef.current = null;
          setIsPeekMirrorActive(false);
        };
      }
    } catch (err) {
      console.warn('Screen share permission cancelled or denied:', err);
      setIsPeekPromptOpen(false);
    }
  }, [sendPeekFrameFromStream]);

  const togglePeekMirror = useCallback(async () => {
    if (isPeekMirrorActive && peekStreamRef.current) {
      peekStreamRef.current.getTracks().forEach((t) => t.stop());
      peekStreamRef.current = null;
      setIsPeekMirrorActive(false);
      return;
    }
    await startPeekMirror();
  }, [isPeekMirrorActive, startPeekMirror]);

  const remoteCapture = useRemoteCapture({
    sessionId: session?.sessionId,
    hostName: 'MacBook (Host)',
    connectedDevices,
  });

  const isRemoteCaptureRequestingRef = useRef(remoteCapture.isRequesting);
  isRemoteCaptureRequestingRef.current = remoteCapture.isRequesting;
  const remoteCaptureRef = useRef(remoteCapture);
  remoteCaptureRef.current = remoteCapture;

  const liveText = useLiveText({
    sessionId: session?.sessionId,
    deviceName: 'MacBook (Host)',
    isHubActive: activeRightTab === 'text',
  });

  const clickToCall = useClickToCall({
    sessionId: session?.sessionId,
    myDeviceName: 'MacBook (Host)',
  });

  // Feature #16: No Sleeping Mid-Transfer
  const isTransferring = isSending || activeTransfers.length > 0;
  const { isWakeLockActive } = useWakeLock(isTransferring);

  // Feature #28: Now Playing Media Remote & Lock-Screen Controller
  const nowPlaying = useNowPlaying({
    sessionId: session?.sessionId,
    myDeviceName: 'MacBook (Host)',
    isHost: true,
    deviceRole: 'laptop',
  });

  // Automatically switch to media tab when a video or audio is loaded or played
  useEffect(() => {
    if (nowPlaying.track && (nowPlaying.track.isPlaying || nowPlaying.track.kind === 'video')) {
      setActiveRightTab('media');
    }
  }, [
    nowPlaying.track?.id,
    nowPlaying.track?.isPlaying,
    nowPlaying.track?.kind,
  ]);

  const handleConfirmEndRoom = async () => {
    setIsEndModalOpen(false);
    clearFiles();
    setDeviceStatuses({});
    await revokeSession();
    await initSession();
  };

  // Automatically restore solo mode session if session is ever revoked
  useEffect(() => {
    if (sessionStatus === 'revoked') {
      initSession();
    }
  }, [sessionStatus, initSession]);

  const isPaired = sessionStatus === 'paired';

  useEffect(() => {
    const socket = getSocket();

    const onIncoming = (metadata: FileMetadata) => {
      // If Mac was actively requesting a capture from phone, auto-accept immediately
      if (isRemoteCaptureRequestingRef.current) {
        acceptedIncomingTransferIdsRef.current.add(metadata.transferId);
        const socket = getSocket();
        socket.emit('transfer:accept', { transferId: metadata.transferId });
        return;
      }
      setIncomingOffer(metadata);
    };

    const onReady = (payload: { transferId: string; downloadUrl: string; fileMetadata: FileMetadata }) => {
      // Only download on Mac if this was an incoming transfer from phone accepted by the Mac
      if (!acceptedIncomingTransferIdsRef.current.has(payload.transferId)) {
        return;
      }

      remoteCaptureRef.current.handleFileArrival({
        fileName: payload.fileMetadata?.fileName || 'downloaded_file',
        fileSize: payload.fileMetadata?.fileSize || 0,
        fileType: payload.fileMetadata?.fileType || 'application/octet-stream',
        url: payload.downloadUrl,
      });

      const link = document.createElement('a');
      link.href = payload.downloadUrl;
      link.download = payload.fileMetadata?.fileName || 'downloaded_file';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    };

    const onPeerStatus = (payload: DeviceTransferStatus) => {
      setDeviceStatuses((prev) => ({
        ...prev,
        [payload.deviceId]: payload,
      }));
    };

    const onDeviceDisconnected = (payload: { deviceId: string }) => {
      setDeviceStatuses((prev) => {
        if (!prev[payload.deviceId]) return prev;
        return {
          ...prev,
          [payload.deviceId]: {
            ...prev[payload.deviceId],
            status: 'failed',
            error: 'Device disconnected mid-transfer',
          },
        };
      });
    };

    const onPermissionRequested = (req: BroadcastPermissionRequest) => {
      setBroadcastRequest(req);
    };

    const onPermissionTimeout = (payload: { requestId: string }) => {
      setBroadcastRequest((prev) => (prev?.requestId === payload.requestId ? null : prev));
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
          remoteCaptureRef.current.handleFileArrival({
            fileName: item.fileName,
            fileSize: item.fileSize,
            fileType: item.fileType || 'application/octet-stream',
            url: item.blobUrl,
            blob: item.blob,
          });

          try {
            const link = document.createElement('a');
            link.href = item.blobUrl;
            link.download = item.fileName;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
          } catch (e) {
            console.warn('Auto download prompt deferred', e);
          }
        },
      });
    };

    const onWebRtcAnswer = (payload: { senderDeviceId: string; sdp: unknown; transferId?: string }) => {
      webrtcManager.handleIncomingAnswer(payload.senderDeviceId, payload.sdp as RTCSessionDescriptionInit);
    };

    const onWebRtcIceCandidate = (payload: { senderDeviceId: string; candidate: unknown; transferId?: string }) => {
      webrtcManager.handleIceCandidate(payload.senderDeviceId, payload.candidate as RTCIceCandidateInit);
    };

    const onScreenPeekRequested = async () => {
      if (!session?.sessionId) return;

      // 1. Capture from active peek mirror display stream if enabled
      if (peekStreamRef.current && peekStreamRef.current.active) {
        sendPeekFrameFromStream(peekStreamRef.current);
        return;
      }

      // 2. Open prompt dialog on Mac so user can approve via gesture
      setIsPeekPromptOpen(true);
    };

    socket.on('transfer:incoming', onIncoming);
    socket.on('transfer:ready', onReady);
    socket.on('transfer:peer_status', onPeerStatus);
    socket.on('device:disconnected', onDeviceDisconnected);
    socket.on('transfer:permission_requested', onPermissionRequested);
    socket.on('transfer:permission_timeout', onPermissionTimeout);
    socket.on('webrtc:offer', onWebRtcOffer);
    socket.on('webrtc:answer', onWebRtcAnswer);
    socket.on('webrtc:ice_candidate', onWebRtcIceCandidate);
    socket.on('screen:peek_requested', onScreenPeekRequested);

    return () => {
      socket.off('transfer:incoming', onIncoming);
      socket.off('transfer:ready', onReady);
      socket.off('transfer:peer_status', onPeerStatus);
      socket.off('device:disconnected', onDeviceDisconnected);
      socket.off('transfer:permission_requested', onPermissionRequested);
      socket.off('transfer:permission_timeout', onPermissionTimeout);
      socket.off('webrtc:offer', onWebRtcOffer);
      socket.off('webrtc:answer', onWebRtcAnswer);
      socket.off('webrtc:ice_candidate', onWebRtcIceCandidate);
      socket.off('screen:peek_requested', onScreenPeekRequested);
    };
  }, []);

  const handleAllowBroadcast = (requestId: string) => {
    const socket = getSocket();
    socket.emit('transfer:permission_response', { requestId, granted: true });
    setBroadcastRequest(null);
  };

  const handleDeclineBroadcast = (requestId: string, reason?: string) => {
    const socket = getSocket();
    socket.emit('transfer:permission_response', { requestId, granted: false, reason });
    setBroadcastRequest(null);
  };

  const handleAcceptIncoming = (transferId: string) => {
    acceptedIncomingTransferIdsRef.current.add(transferId);
    const socket = getSocket();
    socket.emit('transfer:accept', { transferId });
    setIncomingOffer(null);
  };

  const handleDeclineIncoming = (transferId: string) => {
    const socket = getSocket();
    socket.emit('transfer:decline', { transferId, reason: 'Declined by Mac user' });
    setIncomingOffer(null);
  };

  const handleSend = () => {
    if (!session) {
      setErrorMessage('No active session available. Please refresh the QR code.');
      return;
    }
    if (!isPaired) {
      setErrorMessage('Please scan the QR code with your Android phone before sending files.');
      return;
    }

    // Initialize per-device waiting status for all connected devices
    const initialStatuses: Record<string, DeviceTransferStatus> = {};
    const totalBytes = selectedFiles.reduce((acc, f) => acc + f.size, 0);
    for (const dev of connectedDevices) {
      initialStatuses[dev.deviceId] = {
        deviceId: dev.deviceId,
        deviceName: dev.deviceName,
        transferId: '',
        progress: 0,
        bytesTransferred: 0,
        totalBytes,
        speedBytesPerSec: 0,
        status: 'waiting',
        updatedAt: Date.now(),
      };
    }
    setDeviceStatuses(initialStatuses);

    sendFiles(session.sessionId, session.token, connectedDevices);
  };

  const handleRetryDevice = (deviceId: string) => {
    if (activeTransfers.length > 0 && session) {
      const socket = getSocket();
      socket.emit('transfer:propose', {
        transferId: activeTransfers[0].id,
        sessionId: session.sessionId,
        fileName: activeTransfers[0].file.name,
        fileSize: activeTransfers[0].file.size,
        fileType: activeTransfers[0].file.type || 'application/octet-stream',
      });
      setDeviceStatuses((prev) => ({
        ...prev,
        [deviceId]: {
          ...prev[deviceId],
          status: 'waiting',
          error: undefined,
        },
      }));
    }
  };

  const handlePingDevice = useCallback((targetDeviceId: string, active: boolean) => {
    if (!session?.sessionId) return;
    const socket = getSocket();
    if (socket.connected) {
      socket.emit('phone:find_buzz', {
        sessionId: session.sessionId,
        targetDeviceId,
        active,
      });
    }
  }, [session?.sessionId]);

  const handleToggleTorch = useCallback((targetDeviceId: string, enabled: boolean) => {
    if (!session?.sessionId) return;
    const socket = getSocket();
    if (socket.connected) {
      socket.emit('phone:torch_toggle', {
        sessionId: session.sessionId,
        targetDeviceId,
        enabled,
      });
    }
  }, [session?.sessionId]);

  const handlePushClipboard = useCallback(async (targetDeviceId: string) => {
    if (!session?.sessionId) return;
    try {
      let clipText = '';
      if (navigator.clipboard?.readText) {
        clipText = await navigator.clipboard.readText();
      }
      if (!clipText && liveText.scratchpad) {
        clipText = liveText.scratchpad;
      }
      if (!clipText) return;

      const socket = getSocket();
      if (socket.connected) {
        socket.emit('clipboard:push', {
          sessionId: session.sessionId,
          text: clipText,
          targetDeviceId,
          senderName: 'MacBook (Host)',
        });
      }
    } catch (err) {
      console.warn('Clipboard read failed:', err);
    }
  }, [session?.sessionId, liveText.scratchpad]);

  return (
    <div className="min-h-screen bg-slate-50/60 text-slate-900 flex flex-col">
      {/* Top Navigation Bar with Masked Room Code & Action Buttons */}
      <RoomTopBar
        roomCode={isRoomStarted ? session?.roomCode : undefined}
        isRoomStarted={isRoomStarted}
        role="host"
        status={sessionStatus}
        connectedCount={connectedDevices.length}
        roomMode={roomMode}
        networkMode={networkMode}
        isTunnelStarting={isTunnelStarting}
        onToggleMode={changeRoomMode}
        onToggleNetworkMode={toggleNetworkMode}
        onOpenDiagnostics={() => setDiagnosticsOpen(true)}
        onOpenJoinModal={() => setIsJoinModalOpen(true)}
        onStartRoom={!isRoomStarted ? startRoom : undefined}
        onLeaveOrEnd={isRoomStarted ? () => setIsEndModalOpen(true) : undefined}
      />

      {/* Main Container */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex-1 w-full space-y-6">
        {/* Error Banners */}
        {pairingError && <ErrorBanner message={pairingError} onDismiss={() => setErrorMessage(null)} />}
        {errorMessage && <ErrorBanner message={errorMessage} onDismiss={() => setErrorMessage(null)} />}

        {/* Active Two-Column Landing UI (Scan & Drag-and-Drop immediately for solo users!) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start animate-in fade-in">
            {/* Left Column: QR & Pairing Panel */}
            <div className="lg:col-span-5 space-y-4">
              <QRCodePanel
                joinUrl={session?.joinUrl || ''}
                lanAddress={session?.lanAddress || ''}
                roomCode={session?.roomCode}
                status={sessionStatus}
                isRoomStarted={isRoomStarted}
                receiverDeviceName={pairedDevice?.deviceName}
                connectedDevices={connectedDevices}
                expiresAt={session?.expiresAt}
                networkMode={networkMode}
                publicUrl={publicUrl}
                onRefresh={refreshSession}
                onOpenDiagnostics={() => setDiagnosticsOpen(true)}
              />

              {/* Offline Info Card */}
              <div className="p-4 rounded-xl bg-slate-100/70 border border-slate-200/60 text-xs text-slate-600 space-y-1.5">
                <p className="font-semibold text-slate-800">100% Offline & Private</p>
                <p className="text-[11px] leading-relaxed text-slate-500">
                  All bytes travel straight across your local Wi-Fi or mobile hotspot. No internet is required, and no data is uploaded to any cloud server.
                </p>
              </div>
            </div>

            {/* Right Column: Devices, File Selection & Transfers OR Live Text */}
            <div className="lg:col-span-7 space-y-6">
              {/* Tab Selector: Files & Transfer vs Live Text vs Intercom vs Now Playing */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-slate-200/60 p-1 rounded-xl gap-2">
                <div className="grid grid-cols-4 gap-1 w-full sm:w-auto sm:flex sm:items-center">
                  <button
                    type="button"
                    onClick={() => setActiveRightTab('files')}
                    className={`px-3 sm:px-4 py-2 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      activeRightTab === 'files'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FolderDown className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Files & Transfer</span>
                    {selectedFiles.length > 0 && (
                      <span className="ml-1 px-1.5 py-0.5 rounded-full bg-emerald-100 text-[10px] font-bold text-emerald-700">
                        {selectedFiles.length}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveRightTab('text')}
                    className={`px-3 sm:px-4 py-2 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer relative ${
                      activeRightTab === 'text'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Live Text</span>
                    {liveText.unreadCount > 0 && (
                      <span className="ml-1 px-1.5 py-0.5 rounded-full bg-indigo-600 text-[10px] font-bold text-white">
                        {liveText.unreadCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveRightTab('stream')}
                    className={`px-3 sm:px-4 py-2 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer relative ${
                      activeRightTab === 'stream'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Radio className="w-3.5 h-3.5 text-teal-600" />
                    <span>Walkie-Talkie & Cam</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveRightTab('media')}
                    className={`px-3 sm:px-4 py-2 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer relative ${
                      activeRightTab === 'media'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Disc className={`w-3.5 h-3.5 text-purple-600 ${nowPlaying.track?.isPlaying ? 'animate-spin' : ''}`} />
                    <span>Now Playing</span>
                    {nowPlaying.track?.isPlaying && (
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse ml-0.5" />
                    )}
                  </button>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {/* Screen Peek Mirroring Toggle */}
                  <button
                    type="button"
                    onClick={togglePeekMirror}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                      isPeekMirrorActive
                        ? 'bg-indigo-100 border-indigo-300 text-indigo-900 shadow-2xs'
                        : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700 shadow-2xs'
                    }`}
                    title="Share screen display to allow phone to peek screen"
                  >
                    <Eye className={`w-3.5 h-3.5 ${isPeekMirrorActive ? 'text-indigo-600' : 'text-slate-500'}`} />
                    <span>{isPeekMirrorActive ? 'Peek Mirror: Active' : 'Enable Peek Mirror'}</span>
                  </button>

                  {/* Awake Guard Status Badge (Feature #16) */}
                  {isWakeLockActive && (
                    <div className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-100/80 border border-amber-300/80 text-[11px] font-semibold text-amber-900">
                      <ShieldCheck className="w-3.5 h-3.5 text-amber-700" />
                      <span>Awake Guard Active</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Feature #28: Now Playing Media Player - Always kept mounted so video element & audio ref are never unmounted */}
              <div style={{ display: activeRightTab === 'media' ? 'block' : 'none' }}>
                <NowPlayingWidget
                  track={nowPlaying.track}
                  deviceRole="laptop"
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

              {activeRightTab === 'stream' ? (
                <LiveStreamHub
                  sessionId={session?.sessionId}
                  myDeviceName="MacBook (Host)"
                  connectedDevices={connectedDevices}
                  isActiveTab={activeRightTab === 'stream'}
                />
              ) : activeRightTab === 'text' ? (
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
                  deviceRole="laptop"
                />
              ) : activeRightTab === 'files' ? (
                <>
                  {/* Live Connected Devices Roster */}
                  <DeviceRoster
                    devices={connectedDevices}
                    hostDeviceName="MacBook (Host)"
                    onPingDevice={handlePingDevice}
                    onToggleTorch={handleToggleTorch}
                    onPushClipboard={handlePushClipboard}
                  />

                  {/* Continuity Camera: Insert from Phone Button */}
                  <div className="flex items-center justify-between">
                    <InsertFromPhoneButton
                      connectedDevices={connectedDevices}
                      isRequesting={remoteCapture.isRequesting}
                      targetDeviceName={remoteCapture.targetDeviceName}
                      declinedMessage={remoteCapture.declinedMessage}
                      busyMessage={remoteCapture.busyMessage}
                      onRequestCapture={remoteCapture.requestCapture}
                      onCancelCapture={remoteCapture.cancelCapture}
                      onDismissDeclined={remoteCapture.dismissDeclined}
                      onDismissBusy={remoteCapture.dismissBusy}
                    />
                  </div>

                  {/* File Picker - Drag and drop without clicking anything! */}
                  <FilePicker
                    onFilesSelected={addFiles}
                    disabled={isSending}
                  />

                  {/* Selected Files List */}
                  <SelectedFilesList
                    files={selectedFiles}
                    onRemoveFile={removeFile}
                    onClearFiles={clearFiles}
                    onSend={handleSend}
                    isSending={isSending}
                    disabled={!isPaired}
                    networkMode={networkMode}
                  />

                  {!isPaired && selectedFiles.length > 0 && (
                    <div className="p-3 bg-amber-50 border border-amber-200/80 rounded-xl text-xs text-amber-800 flex items-center justify-between">
                      <span>Scan the QR code with phone to enable sending</span>
                      <button
                        onClick={refreshSession}
                        className="font-medium text-amber-900 underline flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" /> Refresh QR
                      </button>
                    </div>
                  )}

                  {/* Per-Device Live Transfer Status Grid */}
                  {connectedDevices.length > 0 && (activeTransfers.length > 0 || Object.keys(deviceStatuses).length > 0) && (
                    <TransferProgressGrid
                      fileName={activeTransfers[0]?.file?.name || selectedFiles[0]?.name || 'Broadcasting Files'}
                      fileSize={activeTransfers[0]?.file?.size || selectedFiles.reduce((acc, f) => acc + f.size, 0)}
                      devices={connectedDevices}
                      deviceStatuses={deviceStatuses}
                      onRetryDevice={handleRetryDevice}
                    />
                  )}

                  {/* Live Transfers Queue */}
                  <TransferQueue transfers={activeTransfers} />
                </>
              ) : null}
            </div>
          </div>
      </main>

      {/* Network Diagnostics Modal */}
      <NetworkDiagnostics
        isOpen={diagnosticsOpen}
        onClose={() => setDiagnosticsOpen(false)}
        sessionStatus={sessionStatus}
        pairedDeviceName={pairedDevice?.deviceName}
        advertisedUrl={session?.joinUrl || ''}
      />

      {/* Incoming File Transfer Modal from Phone */}
      <IncomingTransferDialog
        offer={incomingOffer}
        onAccept={handleAcceptIncoming}
        onDecline={handleDeclineIncoming}
      />

      {/* Broadcast Request Approval Modal (Phase 19 Admin Mode) */}
      <BroadcastApprovalDialog
        request={broadcastRequest}
        onAllow={handleAllowBroadcast}
        onDecline={handleDeclineBroadcast}
      />

      {/* Host End Room Confirmation Modal (Phase 20) */}
      <EndRoomModal
        isOpen={isEndModalOpen}
        connectedCount={connectedDevices.length}
        onConfirm={handleConfirmEndRoom}
        onCancel={() => setIsEndModalOpen(false)}
      />

      {/* Join Room Modal (Phase 18 Code Entry) */}
      <JoinModal
        isOpen={isJoinModalOpen}
        onClose={() => setIsJoinModalOpen(false)}
        onSuccess={(sessionInfo) => {
          navigate(`/join?token=${sessionInfo.token}`);
        }}
      />

      {/* Remote Capture Request from another device (Vice-versa) */}
      <MobileCapturePrompt
        request={remoteCapture.incomingRequest}
        onFileCaptured={async (file) => {
          remoteCapture.dismissIncomingRequest();
          addFiles([file]);
          if (session) {
            sendFiles(session.sessionId, session.token, connectedDevices, [file]);
          }
        }}
        onDecline={(reason) => remoteCapture.declineIncomingRequest(reason)}
      />

      {/* Continuity Camera Arrival Modal (with 1-click clipboard copy) */}
      <CapturedArrivalModal
        item={remoteCapture.capturedItem}
        onDismiss={remoteCapture.dismissCapturedItem}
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

      {/* Floating Video Display Pill for Laptop Display when browsing other tabs */}
      {activeRightTab !== 'media' && nowPlaying.track && nowPlaying.routing.laptopVideo && (
        <div
          onClick={() => setActiveRightTab('media')}
          className="fixed bottom-5 right-5 z-50 bg-slate-900/95 text-white rounded-2xl shadow-2xl p-2.5 border border-indigo-500/40 flex items-center gap-3 cursor-pointer hover:scale-[1.02] active:scale-[0.98] transition-all max-w-xs backdrop-blur-md animate-in slide-in-from-bottom"
        >
          <div className="w-10 h-10 rounded-xl bg-indigo-600/30 flex items-center justify-center shrink-0 overflow-hidden relative">
            <Film className="w-5 h-5 text-indigo-400" />
            {nowPlaying.track.isPlaying && (
              <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-white truncate">{nowPlaying.track.title}</p>
            <p className="text-[10px] text-indigo-300">
              {nowPlaying.track.isPlaying ? 'Playing on Laptop • Click to View' : 'Paused • Click to View'}
            </p>
          </div>
        </div>
      )}

      {/* Screen Peek Approval Dialog for Phone */}
      {isPeekPromptOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-sm w-full p-6 text-center space-y-4 animate-in zoom-in-95 duration-150">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
              <Eye className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-800">Phone Requested Screen Peek</h3>
              <p className="text-xs text-slate-500 mt-1">
                Your connected phone wants to view a snapshot of your Mac display. Click below to approve.
              </p>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsPeekPromptOpen(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Dismiss
              </button>
              <button
                type="button"
                onClick={startPeekMirror}
                className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
              >
                Approve &amp; Share
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
