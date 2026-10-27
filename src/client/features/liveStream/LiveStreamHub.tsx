import React, { useRef, useEffect } from 'react';
import {
  Radio,
  Video,
  PhoneCall,
  Loader2,
  AlertCircle,
  ShieldCheck,
  Zap,
  Users,
} from 'lucide-react';
import type { DeviceInfo } from '../../../shared/socketTypes.js';
import { useLiveStream } from './useLiveStream.js';
import { WalkieTalkieView } from './WalkieTalkieView.js';
import { VideoMonitorView } from './VideoMonitorView.js';
import { IncomingStreamModal } from './IncomingStreamModal.js';

interface LiveStreamHubProps {
  sessionId?: string;
  myDeviceName: string;
  connectedDevices: DeviceInfo[];
  isActiveTab?: boolean;
}

export const LiveStreamHub: React.FC<LiveStreamHubProps> = ({
  sessionId,
  myDeviceName,
  connectedDevices,
  isActiveTab = false,
}) => {
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const {
    streamMode,
    setStreamMode,
    callState,
    peerDeviceName,
    incomingCall,
    isTalking,
    isPeerTalking,
    isHandsFreeLocked,
    isRemoteAudioMuted,
    cameraFacing,
    localStream,
    remoteStream,
    localAudioLevel,
    remoteAudioLevel,
    errorMessage,
    isMediaSupported,
    startCall,
    acceptIncomingCall,
    declineIncomingCall,
    endCall,
    startTalking,
    stopTalking,
    toggleHandsFree,
    flipCamera,
    toggleMuteRemoteAudio,
    dismissError,
  } = useLiveStream({
    sessionId,
    myDeviceName,
    connectedDevices,
    isActiveTab,
  });

  const [selectedTargetId, setSelectedTargetId] = React.useState<string>('');

  // Default target device to first connected device
  useEffect(() => {
    if (connectedDevices.length > 0 && !selectedTargetId) {
      setSelectedTargetId(connectedDevices[0].deviceId);
    }
  }, [connectedDevices, selectedTargetId]);

  // Attach remote stream to hidden background audio tag for Walkie-Talkie
  useEffect(() => {
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
      remoteAudioRef.current.play().catch(() => {});
    }
  }, [remoteStream]);

  const isConnected = callState === 'connected';
  const isCalling = callState === 'calling';

  const handleStartCall = () => {
    startCall(selectedTargetId || undefined, streamMode);
  };

  return (
    <div className="flex flex-col gap-4 w-full">
      {/* Hidden audio element for remote WebRTC audio */}
      <audio ref={remoteAudioRef} autoPlay playsInline muted={isRemoteAudioMuted} />

      {/* Incoming Call Dialog */}
      <IncomingStreamModal
        request={incomingCall}
        onAccept={acceptIncomingCall}
        onDecline={declineIncomingCall}
      />

      {/* Secure Context (HTTPS) Required Banner */}
      {!isMediaSupported && (
        <div className="p-3.5 bg-amber-50 border border-amber-200/90 rounded-xl flex items-start gap-2.5 text-xs text-amber-900 animate-in fade-in">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1 space-y-1">
            <div className="font-bold text-amber-950">Secure Context (HTTPS) Required on Mobile</div>
            <p className="text-[11px] text-amber-800 leading-relaxed">
              Mobile browsers (Chrome / Safari) strictly block live microphone and camera streaming on insecure plain HTTP IP addresses (<code className="font-mono text-amber-950 font-bold">http://</code>).
            </p>
            <p className="text-[11px] text-amber-800 leading-relaxed">
              To use Walkie-Talkie & Video Monitor from your phone, toggle <strong>Internet (Anywhere)</strong> on your Mac to generate a secure <code className="font-mono text-amber-950 font-bold">https://</code> QR code.
            </p>
          </div>
        </div>
      )}

      {/* Error Banner */}
      {errorMessage && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-between text-xs text-rose-800 animate-in fade-in">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={dismissError}
            className="text-rose-900 font-bold hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Active Stream Views */}
      {isConnected ? (
        streamMode === 'walkie_talkie' ? (
          <WalkieTalkieView
            peerName={peerDeviceName || 'Connected Device'}
            isTalking={isTalking}
            isPeerTalking={isPeerTalking}
            isHandsFreeLocked={isHandsFreeLocked}
            localAudioLevel={localAudioLevel}
            remoteAudioLevel={remoteAudioLevel}
            onStartTalking={startTalking}
            onStopTalking={stopTalking}
            onToggleHandsFree={toggleHandsFree}
            onEndCall={endCall}
          />
        ) : (
          <VideoMonitorView
            peerName={peerDeviceName || 'Connected Device'}
            localStream={localStream}
            remoteStream={remoteStream}
            cameraFacing={cameraFacing}
            isRemoteAudioMuted={isRemoteAudioMuted}
            onFlipCamera={flipCamera}
            onToggleMuteRemoteAudio={toggleMuteRemoteAudio}
            onEndCall={endCall}
          />
        )
      ) : isCalling ? (
        /* Outgoing Ringing State */
        <div className="flex flex-col items-center justify-center p-12 bg-white rounded-2xl shadow-sm border border-slate-200/80 text-center min-h-[360px]">
          <div className="w-16 h-16 rounded-full bg-emerald-50 border-2 border-emerald-200 flex items-center justify-center text-emerald-600 mb-4 animate-pulse">
            <Loader2 className="w-8 h-8 animate-spin" />
          </div>
          <h3 className="text-base font-bold text-slate-900">
            Calling {peerDeviceName || 'Peer'}...
          </h3>
          <p className="text-xs text-slate-500 mt-1 mb-6">
            Waiting for peer to accept {streamMode === 'walkie_talkie' ? 'intercom' : 'video monitor'} request.
          </p>
          <button
            type="button"
            onClick={endCall}
            className="px-5 py-2.5 rounded-xl font-semibold text-xs text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer"
          >
            Cancel Call
          </button>
        </div>
      ) : (
        /* Idle Setup & Mode Launcher */
        <div className="flex flex-col gap-4 bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80">
          {/* Mode Switcher Tabs */}
          <div className="grid grid-cols-2 p-1 bg-slate-100/90 rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setStreamMode('walkie_talkie')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                streamMode === 'walkie_talkie'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Radio className="w-4 h-4 text-emerald-600" />
              <span>Walkie-Talkie (Intercom)</span>
            </button>

            <button
              type="button"
              onClick={() => setStreamMode('video_monitor')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                streamMode === 'video_monitor'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Video className="w-4 h-4 text-indigo-600" />
              <span>Video Monitor (Camera Relay)</span>
            </button>
          </div>

          {/* Feature Card Description */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/60 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
              {streamMode === 'walkie_talkie' ? (
                <>
                  <Radio className="w-4 h-4 text-emerald-600" />
                  <span>Push-To-Talk Audio Intercom</span>
                </>
              ) : (
                <>
                  <Video className="w-4 h-4 text-indigo-600" />
                  <span>Wireless Camera & Baby/Pet Monitor</span>
                </>
              )}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {streamMode === 'walkie_talkie'
                ? 'Stream ultra-low latency (<15ms) voice audio between devices over local Wi-Fi. Press and hold to talk, or lock hands-free open. 100% offline with zero cloud accounts.'
                : 'Turn your phone or laptop into a live 1080p camera monitor. Ideal for baby monitoring, pet observation, inspection camera, or wireless desk webcam.'}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2 text-[11px] text-slate-500 font-medium">
              <span className="flex items-center gap-1">
                <Zap className="w-3.5 h-3.5 text-amber-500" />
                Sub-20ms Local WebRTC
              </span>
              <span className="flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Zero Cloud Eavesdropping
              </span>
            </div>
          </div>

          {/* Connected Device Target Selector (if multiple) */}
          {connectedDevices.length > 1 && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-slate-500" />
                <span>Select Target Device:</span>
              </label>
              <select
                value={selectedTargetId}
                onChange={(e) => setSelectedTargetId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 border border-slate-200 text-slate-800 font-medium focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
              >
                {connectedDevices.map((dev) => (
                  <option key={dev.deviceId} value={dev.deviceId}>
                    {dev.deviceName} ({dev.deviceType})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Launch Call Button */}
          {(connectedDevices.length > 0 || !!sessionId) ? (
            <button
              type="button"
              onClick={handleStartCall}
              className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl font-bold text-xs text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
            >
              <PhoneCall className="w-4 h-4" />
              <span>
                {streamMode === 'walkie_talkie'
                  ? 'Start Walkie-Talkie Intercom'
                  : 'Start Video Monitor Stream'}
              </span>
            </button>
          ) : (
            <div className="p-3 bg-amber-50 border border-amber-200/80 rounded-xl text-xs text-amber-800 text-center">
              Scan the QR code or join the room on your phone or laptop to start streaming.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
