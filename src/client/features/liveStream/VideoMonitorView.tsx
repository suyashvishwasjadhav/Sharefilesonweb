import React, { useRef, useEffect, useState } from 'react';
import {
  Maximize,
  Minimize,
  Volume2,
  VolumeX,
  PhoneOff,
  SwitchCamera,
  PictureInPicture,
  Video,
} from 'lucide-react';

interface VideoMonitorViewProps {
  peerName: string;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  cameraFacing: 'user' | 'environment';
  isRemoteAudioMuted: boolean;
  onFlipCamera: () => void;
  onToggleMuteRemoteAudio: () => void;
  onEndCall: () => void;
}

export const VideoMonitorView: React.FC<VideoMonitorViewProps> = ({
  peerName,
  localStream,
  remoteStream,
  cameraFacing,
  isRemoteAudioMuted,
  onFlipCamera,
  onToggleMuteRemoteAudio,
  onEndCall,
}) => {
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isPipSupported, setIsPipSupported] = useState<boolean>(false);

  // Attach remote stream to video element
  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
      remoteVideoRef.current.play().catch(() => {});
    }
  }, [remoteStream]);

  // Attach local stream to preview element
  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
      localVideoRef.current.play().catch(() => {});
    }
  }, [localStream]);

  // Detect Picture-in-Picture support
  useEffect(() => {
    if (typeof document !== 'undefined' && 'pictureInPictureEnabled' in document) {
      setIsPipSupported(true);
    }
  }, []);

  const handleToggleFullscreen = async () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      await containerRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const handleTogglePip = async () => {
    if (!remoteVideoRef.current) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await remoteVideoRef.current.requestPictureInPicture();
      }
    } catch (err) {
      console.warn('[VideoMonitor] PiP error:', err);
    }
  };

  const hasRemoteVideo = !!remoteStream && remoteStream.getVideoTracks().length > 0;
  const hasLocalVideo = !!localStream && localStream.getVideoTracks().length > 0;

  return (
    <div
      ref={containerRef}
      className="relative flex flex-col items-center justify-between bg-slate-950 text-white rounded-2xl overflow-hidden shadow-2xl border border-slate-800 min-h-[460px] w-full"
    >
      {/* Top Overlay Badge */}
      <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between pointer-events-none">
        <div className="flex items-center gap-2 bg-slate-900/80 backdrop-blur-md px-3 py-1 rounded-full border border-slate-700/60 pointer-events-auto">
          <div className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
          <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <Video className="w-3.5 h-3.5 text-emerald-400" />
            {peerName}
          </span>
        </div>

        <div className="flex items-center gap-1 bg-slate-900/80 backdrop-blur-md px-2.5 py-1 rounded-full border border-slate-700/60 pointer-events-auto text-[10px] text-emerald-400 font-mono">
          <span>LIVE • 1080p P2P</span>
        </div>
      </div>

      {/* Main Video Surface */}
      <div className="relative w-full h-full flex-1 flex items-center justify-center bg-black min-h-[360px]">
        {hasRemoteVideo ? (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            muted={isRemoteAudioMuted}
            className="w-full h-full object-contain max-h-[500px]"
          />
        ) : hasLocalVideo ? (
          // In initiator mode, show local video if waiting for peer video
          <div className="relative w-full h-full flex items-center justify-center">
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-contain max-h-[500px]"
            />
            <div className="absolute bottom-4 left-4 bg-slate-900/80 backdrop-blur-md px-3 py-1 rounded-full text-xs text-slate-300 border border-slate-700/60">
              Broadcasting your camera feed to {peerName}...
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center text-slate-500 gap-2 p-8">
            <Video className="w-10 h-10 animate-pulse text-slate-600" />
            <span className="text-xs">Connecting live video stream...</span>
          </div>
        )}

        {/* Picture-in-Picture Local Self-View (if both have video) */}
        {hasRemoteVideo && hasLocalVideo && (
          <div className="absolute bottom-4 right-4 z-20 w-28 h-20 sm:w-36 sm:h-24 bg-slate-900 rounded-xl overflow-hidden border-2 border-white/20 shadow-2xl">
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
          </div>
        )}
      </div>

      {/* Bottom Floating Control Bar */}
      <div className="w-full bg-slate-900/90 backdrop-blur-md p-3 border-t border-slate-800 flex items-center justify-between z-20">
        <div className="flex items-center gap-2">
          {/* Mute/Unmute Remote Audio */}
          <button
            type="button"
            onClick={onToggleMuteRemoteAudio}
            className={`p-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              isRemoteAudioMuted
                ? 'bg-rose-950/60 text-rose-300 border border-rose-800/60'
                : 'bg-slate-800 text-slate-300 hover:text-white border border-slate-700'
            }`}
            title={isRemoteAudioMuted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {isRemoteAudioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {/* Flip Camera (Selfie vs Room/Baby Lens) */}
          {hasLocalVideo && (
            <button
              type="button"
              onClick={onFlipCamera}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 text-slate-300 hover:text-white border border-slate-700 transition-colors cursor-pointer"
              title="Flip between front and rear cameras"
            >
              <SwitchCamera className="w-4 h-4 text-emerald-400" />
              <span className="hidden sm:inline">
                {cameraFacing === 'user' ? 'Front Lens' : 'Rear Lens'}
              </span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Picture-in-Picture (PiP) */}
          {isPipSupported && hasRemoteVideo && (
            <button
              type="button"
              onClick={handleTogglePip}
              className="p-2.5 rounded-xl bg-slate-800 text-slate-300 hover:text-white border border-slate-700 transition-colors cursor-pointer"
              title="Picture in Picture"
            >
              <PictureInPicture className="w-4 h-4" />
            </button>
          )}

          {/* Fullscreen */}
          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="p-2.5 rounded-xl bg-slate-800 text-slate-300 hover:text-white border border-slate-700 transition-colors cursor-pointer"
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          >
            {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
          </button>

          {/* End Call / Stream */}
          <button
            type="button"
            onClick={onEndCall}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-300 bg-rose-950/60 hover:bg-rose-900 border border-rose-800/60 transition-colors cursor-pointer"
          >
            <PhoneOff className="w-4 h-4" />
            <span>End Monitor</span>
          </button>
        </div>
      </div>
    </div>
  );
};
