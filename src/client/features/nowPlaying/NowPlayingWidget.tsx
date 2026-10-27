import React, { useRef } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  Music,
  Disc,
  Upload,
  Monitor,
  Smartphone,
  Film,
  Loader2,
  Maximize2,
  Headphones,
  Tv,
  RefreshCw,
} from 'lucide-react';
import type { MediaTrackInfo, MediaRoutingConfig } from '../../../shared/socketTypes.js';

interface NowPlayingWidgetProps {
  track: MediaTrackInfo | null;
  deviceRole?: 'laptop' | 'phone';
  routing?: MediaRoutingConfig;
  wantsVideo?: boolean;
  wantsAudio?: boolean;
  onTogglePlay: () => void;
  onSeekRelative: (delta: number) => void;
  onSeek: (seconds: number) => void;
  onForceSync?: () => void;
  onSetVolume: (volume: number) => void;
  onToggleLaptopVideo?: () => void;
  onToggleLaptopAudio?: () => void;
  onTogglePhoneVideo?: () => void;
  onTogglePhoneAudio?: () => void;
  onUploadMediaFile?: (file: File) => void;
  isPending?: boolean;
  isUploading?: boolean;
  isSynchronizing?: boolean;
  setVideoRef?: (el: HTMLVideoElement | null) => void;
}

function formatTime(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

const DEFAULT_ROUTING: MediaRoutingConfig = {
  laptopVideo: true,
  laptopAudio: true,
  phoneVideo: false,
  phoneAudio: true,
};

export const NowPlayingWidget: React.FC<NowPlayingWidgetProps> = ({
  track,
  deviceRole = 'laptop',
  routing: propRouting,
  wantsVideo: propWantsVideo,
  wantsAudio: propWantsAudio,
  onTogglePlay,
  onSeekRelative,
  onSeek,
  onForceSync,
  onSetVolume,
  onToggleLaptopVideo,
  onToggleLaptopAudio,
  onTogglePhoneVideo,
  onTogglePhoneAudio,
  onUploadMediaFile,
  isPending = false,
  isUploading = false,
  isSynchronizing = false,
  setVideoRef,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);

  const [isScrubbing, setIsScrubbing] = React.useState<boolean>(false);
  const [scrubTime, setScrubTime] = React.useState<number>(0);

  const isPlaying = track?.isPlaying || false;
  const currentTime = track?.currentTime || 0;
  const duration = track?.duration || 180;
  const volume = track?.volume ?? 0.8;
  const isVideo = track?.kind === 'video';

  const displayedTime = isScrubbing ? scrubTime : currentTime;

  const routing: MediaRoutingConfig = propRouting || track?.routing || DEFAULT_ROUTING;

  const wantsVideo =
    propWantsVideo !== undefined
      ? propWantsVideo
      : (deviceRole === 'laptop' ? routing.laptopVideo : routing.phoneVideo) && isVideo;

  const wantsAudio =
    propWantsAudio !== undefined
      ? propWantsAudio
      : (deviceRole === 'laptop' ? routing.laptopAudio : routing.phoneAudio);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onUploadMediaFile) {
      onUploadMediaFile(file);
    }
    e.target.value = '';
  };

  const handleFullscreenVideo = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (localVideoRef.current) {
      if (localVideoRef.current.requestFullscreen) {
        localVideoRef.current.requestFullscreen();
      } else if ((localVideoRef.current as unknown as { webkitEnterFullscreen?: () => void }).webkitEnterFullscreen) {
        (localVideoRef.current as unknown as { webkitEnterFullscreen: () => void }).webkitEnterFullscreen();
      }
    }
  };

  const attachVideo = (el: HTMLVideoElement | null) => {
    localVideoRef.current = el;
    if (setVideoRef) {
      setVideoRef(el);
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
      {/* Hidden File Picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,video/*,.mp4,.webm,.mov,.mkv,.mp3,.wav,.ogg,.m4a,.flac,.aac"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Modern Header */}
      <div className="flex items-center justify-between p-4 bg-slate-50/90 border-b border-slate-100">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold shrink-0">
            {isVideo ? <Film className="w-4 h-4 text-indigo-600" /> : <Music className="w-4 h-4 text-indigo-600" />}
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 leading-tight truncate">
              {track ? track.title : 'Media Player'}
            </h3>
            <p className="text-[11px] text-slate-500 truncate mt-0.5">
              {track ? (isVideo ? 'Video Stream' : 'Audio Track') : 'Synchronized media playback across devices'}
            </p>
          </div>
        </div>

        {track && onUploadMediaFile && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 active:bg-slate-200 border border-slate-200 rounded-xl shadow-2xs flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-50"
            >
              {isUploading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 text-indigo-600 animate-spin" />
                  <span>Uploading...</span>
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Upload Media</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Two-Phase Synchronization Barrier Toast */}
      {isSynchronizing && (
        <div className="flex items-center justify-center gap-2 py-2 px-4 bg-amber-50 border-b border-amber-200/80 text-xs font-semibold text-amber-900 animate-pulse">
          <Loader2 className="w-3.5 h-3.5 text-amber-600 animate-spin" />
          <span>Syncing devices together... Starting in 0.3s</span>
        </div>
      )}

      {/* CLEAN, MINIMALIST OUTPUT ROUTING CARD (iOS-STYLE MATRIX) */}
      <div className="p-4 bg-slate-50/40 border-b border-slate-100 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Where to Play
          </span>
          {onForceSync && track && (
            <button
              type="button"
              onClick={onForceSync}
              className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold border border-indigo-200/80 flex items-center gap-1 transition-all cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Force Sync</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          {/* Laptop Column */}
          <div className="p-3 bg-white rounded-2xl border border-slate-200/80 shadow-2xs space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Monitor className="w-4 h-4 text-indigo-600" />
                <span className="text-xs font-bold text-slate-800">Laptop</span>
              </div>
              {deviceRole === 'laptop' && (
                <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-indigo-50 text-indigo-600 font-bold">
                  Here
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {isVideo && (
                <button
                  type="button"
                  onClick={onToggleLaptopVideo}
                  className={`flex-1 py-1.5 text-xs font-bold rounded-xl flex items-center justify-center gap-1 transition-all cursor-pointer ${
                    routing.laptopVideo
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-400 hover:text-slate-600'
                  }`}
                >
                  <Tv className="w-3.5 h-3.5" />
                  <span>Video</span>
                </button>
              )}
              <button
                type="button"
                onClick={onToggleLaptopAudio}
                className={`flex-1 py-1.5 text-xs font-bold rounded-xl flex items-center justify-center gap-1 transition-all cursor-pointer ${
                  routing.laptopAudio
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-400 hover:text-slate-600'
                }`}
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>Audio</span>
              </button>
            </div>
          </div>

          {/* Phone Column */}
          <div className="p-3 bg-white rounded-2xl border border-slate-200/80 shadow-2xs space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-indigo-600" />
                <span className="text-xs font-bold text-slate-800">Phone</span>
              </div>
              {deviceRole === 'phone' && (
                <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-indigo-50 text-indigo-600 font-bold">
                  Here
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {isVideo && (
                <button
                  type="button"
                  onClick={onTogglePhoneVideo}
                  className={`flex-1 py-1.5 text-xs font-bold rounded-xl flex items-center justify-center gap-1 transition-all cursor-pointer ${
                    routing.phoneVideo
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-400 hover:text-slate-600'
                  }`}
                >
                  <Tv className="w-3.5 h-3.5" />
                  <span>Video</span>
                </button>
              )}
              <button
                type="button"
                onClick={onTogglePhoneAudio}
                className={`flex-1 py-1.5 text-xs font-bold rounded-xl flex items-center justify-center gap-1 transition-all cursor-pointer ${
                  routing.phoneAudio
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-400 hover:text-slate-600'
                }`}
              >
                <Headphones className="w-3.5 h-3.5" />
                <span>Audio</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Player Body */}
      <div className="p-4 sm:p-5 space-y-4">
        {track ? (
          <>
            {/* Visual Screen / Vinyl Display */}
            {isVideo && wantsVideo ? (
              <div
                onClick={onTogglePlay}
                className="relative rounded-2xl overflow-hidden bg-black aspect-video flex items-center justify-center shadow-md group cursor-pointer"
              >
                <video
                  ref={attachVideo}
                  src={track.mediaUrl}
                  playsInline
                  autoPlay
                  preload="auto"
                  className="w-full h-full object-contain pointer-events-none"
                />
                <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 z-10">
                  {!wantsAudio && (
                    <span className="px-2 py-0.5 rounded-lg bg-black/75 text-[10px] font-semibold text-white backdrop-blur-xs flex items-center gap-1">
                      <VolumeX className="w-3 h-3 text-amber-400" />
                      <span>Audio on other device</span>
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleFullscreenVideo}
                    className="p-1.5 rounded-lg bg-black/60 hover:bg-black/80 text-white backdrop-blur-xs transition-colors cursor-pointer"
                    title="Fullscreen"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {!isPlaying && !isSynchronizing && (
                  <div className="absolute inset-0 bg-black/40 flex items-center justify-center backdrop-blur-[2px]">
                    <div className="w-14 h-14 rounded-full bg-white/90 text-slate-900 flex items-center justify-center shadow-lg transition-transform group-hover:scale-105">
                      <Play className="w-6 h-6 ml-1 text-slate-900" />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="py-4 flex items-center gap-4 bg-slate-50/70 p-4 rounded-2xl border border-slate-100">
                <div className={`w-14 h-14 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-md shrink-0 ${isPlaying ? 'animate-spin' : ''}`}>
                  <Disc className="w-7 h-7" />
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-sm font-bold text-slate-900 truncate">{track.title}</h4>
                  <p className="text-xs text-slate-500 truncate mt-0.5">
                    {track.artist} {track.album ? `• ${track.album}` : ''}
                  </p>
                  <p className="text-[11px] font-medium text-indigo-600 mt-1">
                    {wantsAudio ? '🔊 Playing sound here' : '📱 Handheld Remote Controller'}
                  </p>
                </div>
              </div>
            )}

            {/* Scrubber & Time */}
            <div className="space-y-1.5 pt-1">
              <input
                type="range"
                min="0"
                max={duration || 100}
                step="0.1"
                value={displayedTime}
                onPointerDown={(e) => {
                  setIsScrubbing(true);
                  setScrubTime(parseFloat(e.currentTarget.value));
                }}
                onTouchStart={(e) => {
                  setIsScrubbing(true);
                  setScrubTime(parseFloat(e.currentTarget.value));
                }}
                onMouseDown={(e) => {
                  setIsScrubbing(true);
                  setScrubTime(parseFloat(e.currentTarget.value));
                }}
                onChange={(e) => {
                  setScrubTime(parseFloat(e.target.value));
                }}
                onPointerUp={(e) => {
                  setIsScrubbing(false);
                  onSeek(parseFloat(e.currentTarget.value));
                }}
                onTouchEnd={(e) => {
                  setIsScrubbing(false);
                  onSeek(parseFloat(e.currentTarget.value));
                }}
                onMouseUp={(e) => {
                  setIsScrubbing(false);
                  onSeek(parseFloat(e.currentTarget.value));
                }}
                className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
              />
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 font-mono">
                <span>{formatTime(displayedTime)}</span>
                <span>{formatTime(duration)}</span>
              </div>
            </div>

            {/* Spacious, Clean Playback Controls */}
            <div className="flex items-center justify-center gap-6 py-2">
              <button
                type="button"
                onClick={() => onSeekRelative(-10)}
                className="p-2.5 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-100 active:bg-slate-200 transition-all cursor-pointer"
                title="Rewind 10 seconds"
              >
                <RotateCcw className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                disabled={isPending || isSynchronizing}
                className="w-14 h-14 rounded-full bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white flex items-center justify-center shadow-md transition-all cursor-pointer disabled:opacity-75"
                title={isPlaying ? 'Pause' : 'Play'}
              >
                {isSynchronizing ? (
                  <Loader2 className="w-6 h-6 animate-spin text-white" />
                ) : isPlaying ? (
                  <Pause className="w-6 h-6 fill-current" />
                ) : (
                  <Play className="w-6 h-6 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => onSeekRelative(10)}
                className="p-2.5 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-100 active:bg-slate-200 transition-all cursor-pointer"
                title="Forward 10 seconds"
              >
                <RotateCw className="w-5 h-5" />
              </button>
            </div>

            {/* Clean Volume Slider */}
            <div className="flex items-center gap-3 px-2 pt-1 max-w-xs mx-auto">
              <button
                type="button"
                onClick={() => onSetVolume(volume === 0 ? 0.8 : 0)}
                className="text-slate-400 hover:text-slate-700 transition-colors"
              >
                {volume === 0 ? <VolumeX className="w-4 h-4 text-rose-500" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={volume}
                onChange={(e) => onSetVolume(parseFloat(e.target.value))}
                className="flex-1 h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
              />
              <span className="text-[10px] font-semibold text-slate-400 w-7 text-right">
                {Math.round(volume * 100)}%
              </span>
            </div>
          </>
        ) : (
          /* Empty State */
          <div className="py-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto shadow-2xs">
              <Film className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-800">No Media Loaded</h4>
              <p className="text-xs text-slate-500 max-w-xs mx-auto mt-0.5">
                Upload any video or audio file to synchronize playback across devices.
              </p>
            </div>
            <div className="flex items-center justify-center pt-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-98 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isUploading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                    <span>Uploading...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4 text-white" />
                    <span>Upload Media</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
