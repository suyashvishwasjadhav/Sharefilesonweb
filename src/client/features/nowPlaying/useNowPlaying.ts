import { useState, useEffect, useCallback, useRef } from 'react';
import { getSocket } from '../../services/socketClient.js';
import type {
  MediaTrackInfo,
  MediaCommandAction,
  MediaRoutingConfig,
  MediaPlaybackTarget,
  MediaKind,
} from '../../../shared/socketTypes.js';

export interface UseNowPlayingOptions {
  sessionId?: string;
  myDeviceName?: string;
  isHost?: boolean;
  deviceRole?: 'laptop' | 'phone';
}

const DEFAULT_ROUTING: MediaRoutingConfig = {
  laptopVideo: true,
  laptopAudio: true,
  phoneVideo: false,
  phoneAudio: true,
};

export function useNowPlaying({
  sessionId,
  myDeviceName = 'Device',
  isHost = false,
  deviceRole = isHost ? 'laptop' : 'phone',
}: UseNowPlayingOptions = {}) {
  const [track, setTrack] = useState<MediaTrackInfo | null>(null);
  const trackRef = useRef<MediaTrackInfo | null>(null);
  trackRef.current = track;

  const [isRemoteActionPending, setIsRemoteActionPending] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [isSynchronizing, setIsSynchronizing] = useState<boolean>(false);
  const isSynchronizingRef = useRef<boolean>(false);
  isSynchronizingRef.current = isSynchronizing;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastTimeUpdateRef = useRef<number>(0);
  const scheduledStartTimerRef = useRef<NodeJS.Timeout | null>(null);
  const serverClockOffsetRef = useRef<number>(0);
  const sendCommandRef = useRef<((action: MediaCommandAction, value?: number | string | MediaRoutingConfig | MediaTrackInfo) => Promise<boolean>) | null>(null);

  // Current active routing configuration
  const routing: MediaRoutingConfig = track?.routing || DEFAULT_ROUTING;

  // Determine what this device should output
  const wantsVideo = (deviceRole === 'laptop' ? routing.laptopVideo : routing.phoneVideo) && track?.kind === 'video';
  const wantsAudio = deviceRole === 'laptop' ? routing.laptopAudio : routing.phoneAudio;

  /**
   * Clock calibration: measures network RTT and estimates server monotonic clock offset
   */
  useEffect(() => {
    const socket = getSocket();
    let isCancelled = false;

    const pingClock = () => {
      const sendTime = Date.now();
      socket.emit('media:ping_clock', { clientSendTime: sendTime }, (res) => {
        if (isCancelled || !res) return;
        const receiveTime = Date.now();
        const rtt = Math.max(0, receiveTime - res.clientSendTime);
        const estimatedServerTimeAtReceive = res.serverTime + rtt / 2;
        serverClockOffsetRef.current = estimatedServerTimeAtReceive - receiveTime;
      });
    };

    if (socket.connected) {
      pingClock();
    }
    socket.on('connect', pingClock);
    const interval = setInterval(pingClock, 15000);

    return () => {
      isCancelled = true;
      socket.off('connect', pingClock);
      clearInterval(interval);
    };
  }, []);

  /**
   * Directly synchronize local audio/video elements with desired playback state
   */
  const applyLocalMediaState = useCallback(
    (targetTrack: MediaTrackInfo | null) => {
      if (!targetTrack) {
        if (audioRef.current) audioRef.current.pause();
        if (videoRef.current) videoRef.current.pause();
        return;
      }

      const currentRouting = targetTrack.routing || DEFAULT_ROUTING;
      const deviceWantsVid = (deviceRole === 'laptop' ? currentRouting.laptopVideo : currentRouting.phoneVideo) && targetTrack.kind === 'video';
      const deviceWantsAud = deviceRole === 'laptop' ? currentRouting.laptopAudio : currentRouting.phoneAudio;

      if (!targetTrack.isPlaying) {
        // Paused on this device
        if (audioRef.current && !audioRef.current.paused) audioRef.current.pause();
        if (videoRef.current && !videoRef.current.paused) videoRef.current.pause();
        return;
      }

      // Playing state
      if (deviceWantsVid && videoRef.current) {
        // Video output active on this device
        if (audioRef.current && !audioRef.current.paused) audioRef.current.pause();

        const vid = videoRef.current;
        const currentSrc = vid.src || '';

        if (targetTrack.mediaUrl && currentSrc !== targetTrack.mediaUrl && !currentSrc.endsWith(targetTrack.mediaUrl)) {
          vid.src = targetTrack.mediaUrl;
          vid.load();
        }

        // Mute video if audio output is disabled on this device (e.g. video on laptop, audio on phone)
        vid.muted = !deviceWantsAud;
        vid.volume = targetTrack.volume ?? 0.8;

        if (vid.readyState >= 2 && Math.abs(vid.currentTime - targetTrack.currentTime) > 1.2) {
          vid.currentTime = targetTrack.currentTime;
        }

        if (vid.paused && !isSynchronizingRef.current) {
          const playPromise = vid.play();
          if (playPromise !== undefined) {
            playPromise.catch(() => {
              if (videoRef.current) {
                videoRef.current.muted = true;
                videoRef.current.play().catch(() => {});
              }
            });
          }
        }
      } else if (deviceWantsAud && audioRef.current) {
        // Audio output active on this device (either audio file or video's sound track)
        if (videoRef.current && !videoRef.current.paused) videoRef.current.pause();

        const aud = audioRef.current;
        const currentSrc = aud.src || '';

        if (targetTrack.mediaUrl && currentSrc !== targetTrack.mediaUrl && !currentSrc.endsWith(targetTrack.mediaUrl)) {
          aud.src = targetTrack.mediaUrl;
          aud.load();
        }

        aud.muted = false;
        aud.volume = targetTrack.volume ?? 0.8;

        if (aud.readyState >= 2 && Math.abs(aud.currentTime - targetTrack.currentTime) > 1.2) {
          aud.currentTime = targetTrack.currentTime;
        }

        if (aud.paused && !isSynchronizingRef.current) {
          aud.play().catch(() => {});
        }
      } else {
        // Device is silent / remote only
        if (audioRef.current && !audioRef.current.paused) audioRef.current.pause();
        if (videoRef.current && !videoRef.current.paused) videoRef.current.pause();
      }
    },
    [deviceRole],
  );

  const handleMediaEnded = useCallback((activeEl: HTMLMediaElement) => {
    const dur = trackRef.current?.duration || activeEl.duration || 0;
    setTrack((prev) => (prev ? { ...prev, isPlaying: false, currentTime: dur } : null));
    sendCommandRef.current?.('pause', dur);
  }, []);

  const setVideoRef = useCallback(
    (el: HTMLVideoElement | null) => {
      if (videoRef.current && videoRef.current !== el) {
        videoRef.current.ontimeupdate = null;
        videoRef.current.onended = null;
        videoRef.current.oncanplay = null;
      }
      videoRef.current = el;
      if (el) {
        el.ontimeupdate = () => {
          const now = Date.now();
          if (now - lastTimeUpdateRef.current > 500) {
            lastTimeUpdateRef.current = now;
            setTrack((prev) => (prev && prev.kind === 'video' ? { ...prev, currentTime: el.currentTime } : prev));
          }
        };
        el.onended = () => {
          handleMediaEnded(el);
        };
        el.oncanplay = () => {
          if (trackRef.current?.isPlaying && el.paused && !isSynchronizingRef.current) {
            const p = el.play();
            if (p !== undefined) {
              p.catch(() => {
                el.muted = true;
                el.play().catch(() => {});
              });
            }
          }
        };
        // Immediately sync media element when newly mounted in DOM
        if (trackRef.current) {
          applyLocalMediaState(trackRef.current);
        }
      }
    },
    [applyLocalMediaState, handleMediaEnded],
  );

  // Keep local playback in sync whenever track state changes
  useEffect(() => {
    if (track) {
      applyLocalMediaState(track);
    }
  }, [track?.id, track?.isPlaying, track?.mediaUrl, track?.routing, applyLocalMediaState]);

  // Initialize background audio element for audio playback & lock-screen session
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const audio = new Audio();
      audio.preload = 'metadata';
      audioRef.current = audio;

      const handleTimeUpdate = () => {
        const now = Date.now();
        if (now - lastTimeUpdateRef.current > 500) {
          lastTimeUpdateRef.current = now;
          setTrack((prev) => (prev && prev.kind !== 'video' ? { ...prev, currentTime: audio.currentTime } : prev));
        }
      };

      const handleLoadedMetadata = () => {
        setTrack((prev) => (prev ? { ...prev, duration: audio.duration || prev.duration } : null));
      };

      const handleEnded = () => {
        handleMediaEnded(audio);
      };

      audio.addEventListener('timeupdate', handleTimeUpdate);
      audio.addEventListener('loadedmetadata', handleLoadedMetadata);
      audio.addEventListener('ended', handleEnded);

      return () => {
        audio.removeEventListener('timeupdate', handleTimeUpdate);
        audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
        audio.removeEventListener('ended', handleEnded);
        audio.pause();
        audio.src = '';
      };
    }
  }, []);

  // Update MediaSession API for mobile lock screen & control center
  useEffect(() => {
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator && track) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: track.title,
          artist: track.artist || 'LocalSend Web',
          album: track.album || (track.kind === 'video' ? 'Room Video Stream' : 'Room Audio Stream'),
          artwork: [
            {
              src:
                track.artworkUrl ||
                'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect fill="%234f46e5" width="100" height="100" rx="20"/><path fill="white" d="M35 30v40l35-20z"/></svg>',
              sizes: '96x96',
              type: 'image/svg+xml',
            },
          ],
        });

        navigator.mediaSession.playbackState = wantsAudio && track.isPlaying ? 'playing' : 'paused';

        if (track.duration > 0 && typeof navigator.mediaSession.setPositionState === 'function') {
          navigator.mediaSession.setPositionState({
            duration: track.duration,
            playbackRate: 1,
            position: Math.min(track.currentTime, track.duration),
          });
        }
      } catch {
        // MediaSession not fully supported in this context
      }
    }
  }, [track, wantsAudio]);

  // Socket event listeners for state sync, ready barrier, and smooth PLL time sync
  useEffect(() => {
    const socket = getSocket();

    const onStateChanged = (updatedTrack: MediaTrackInfo) => {
      setTrack(updatedTrack);
      applyLocalMediaState(updatedTrack);
    };

    /**
     * Barrier Phase 1: Prepare and buffer media at target timestamp, then report ready
     */
    const onPreparePlay = (payload: { sessionId: string; triggerId: string; targetMediaTime: number }) => {
      setIsSynchronizing(true);
      if (scheduledStartTimerRef.current) {
        clearTimeout(scheduledStartTimerRef.current);
        scheduledStartTimerRef.current = null;
      }

      const activeEl = trackRef.current?.kind === 'video' && videoRef.current ? videoRef.current : audioRef.current;
      if (activeEl) {
        if (!activeEl.paused) activeEl.pause();
        activeEl.currentTime = payload.targetMediaTime;
        activeEl.playbackRate = 1.0;

        let hasReported = false;
        const reportReady = () => {
          if (hasReported) return;
          hasReported = true;
          activeEl.removeEventListener('canplay', reportReady);
          activeEl.removeEventListener('seeked', reportReady);
          socket.emit('media:client_ready', { sessionId: payload.sessionId, triggerId: payload.triggerId });
        };

        if (activeEl.readyState >= 2) {
          // Already buffered enough to play
          reportReady();
        } else {
          activeEl.addEventListener('canplay', reportReady, { once: true });
          activeEl.addEventListener('seeked', reportReady, { once: true });
          // Fallback timer if browser event is delayed
          setTimeout(reportReady, 400);
        }
      } else {
        socket.emit('media:client_ready', { sessionId: payload.sessionId, triggerId: payload.triggerId });
      }
    };

    /**
     * Barrier Phase 2: Start playback simultaneously at the exact scheduled future timestamp
     */
    const onStartPlay = (payload: { sessionId: string; triggerId: string; startAtServerTime: number; startMediaTime: number }) => {
      if (scheduledStartTimerRef.current) {
        clearTimeout(scheduledStartTimerRef.current);
        scheduledStartTimerRef.current = null;
      }

      const nowServer = Date.now() + serverClockOffsetRef.current;
      const delayMs = payload.startAtServerTime - nowServer;

      const triggerPlayback = () => {
        setIsSynchronizing(false);
        const activeEl = trackRef.current?.kind === 'video' && videoRef.current ? videoRef.current : audioRef.current;
        if (activeEl) {
          activeEl.playbackRate = 1.0;
          const p = activeEl.play();
          if (p !== undefined) {
            p.catch(() => {
              activeEl.muted = true;
              activeEl.play().catch(() => {});
            });
          }
        }
        setTrack((prev) => (prev ? { ...prev, isPlaying: true, currentTime: payload.startMediaTime } : null));
      };

      if (delayMs > 0) {
        scheduledStartTimerRef.current = setTimeout(triggerPlayback, delayMs);
      } else {
        triggerPlayback();
      }
    };

    const onCommandReceived = (cmd: { action: MediaCommandAction; value?: unknown }) => {
      if (cmd.action === 'pause') {
        if (scheduledStartTimerRef.current) {
          clearTimeout(scheduledStartTimerRef.current);
          scheduledStartTimerRef.current = null;
        }
        setIsSynchronizing(false);
        if (audioRef.current && !audioRef.current.paused) audioRef.current.pause();
        if (videoRef.current && !videoRef.current.paused) videoRef.current.pause();
        setTrack((prev) => (prev ? { ...prev, isPlaying: false } : null));
      } else if (cmd.action === 'load' && cmd.value && typeof cmd.value === 'object') {
        const val = cmd.value as MediaTrackInfo;
        setTrack(val);
        applyLocalMediaState(val);
      } else if (cmd.action === 'seek' && typeof cmd.value === 'number') {
        const val = cmd.value;
        if (audioRef.current) audioRef.current.currentTime = val;
        if (videoRef.current) videoRef.current.currentTime = val;
        setTrack((prev) => (prev ? { ...prev, currentTime: val } : null));
      } else if (cmd.action === 'volume' && typeof cmd.value === 'number') {
        const vol = cmd.value;
        if (audioRef.current) audioRef.current.volume = vol;
        if (videoRef.current) videoRef.current.volume = vol;
        setTrack((prev) => (prev ? { ...prev, volume: vol } : null));
      } else if (cmd.action === 'routing' && cmd.value && typeof cmd.value === 'object') {
        const newRouting = cmd.value as MediaRoutingConfig;
        const current = trackRef.current;
        if (current) {
          const next = { ...current, routing: newRouting };
          setTrack(next);
          applyLocalMediaState(next);
        }
      }
    };

    /**
     * Smooth Phase-Locked Loop (PLL) micro-pacing drift correction
     */
    const onTimeSync = (payload: { currentTime: number; isPlaying: boolean; timestamp: number }) => {
      const activeEl = trackRef.current?.kind === 'video' && videoRef.current ? videoRef.current : audioRef.current;
      if (!activeEl || isSynchronizingRef.current || !trackRef.current?.isPlaying) return;
      if (activeEl.readyState < 2) return;

      const nowServer = Date.now() + serverClockOffsetRef.current;
      const transitSec = Math.max(0, (nowServer - (payload.timestamp || nowServer)) / 1000);
      const expectedTime = payload.isPlaying ? payload.currentTime + transitSec : payload.currentTime;

      const drift = activeEl.currentTime - expectedTime;

      // Micro-rate synchronization
      if (Math.abs(drift) > 1.2) {
        // Large drift: snap directly
        activeEl.currentTime = expectedTime;
        activeEl.playbackRate = 1.0;
      } else if (drift < -0.04) {
        // Lagging by >40ms: smooth 4% speedup
        activeEl.playbackRate = 1.04;
      } else if (drift > 0.04) {
        // Ahead by >40ms: smooth 4% slowdown
        activeEl.playbackRate = 0.96;
      } else {
        // In tight sync (<40ms): 1.0x normal speed
        if (activeEl.playbackRate !== 1.0) {
          activeEl.playbackRate = 1.0;
        }
      }

      if (payload.isPlaying && activeEl.paused) {
        const p = activeEl.play();
        if (p !== undefined) {
          p.catch(() => {
            activeEl.muted = true;
            activeEl.play().catch(() => {});
          });
        }
      } else if (!payload.isPlaying && !activeEl.paused) {
        activeEl.pause();
      }
    };

    socket.on('media:state_changed', onStateChanged);
    socket.on('media:command_received', onCommandReceived);
    socket.on('media:time_sync', onTimeSync);
    socket.on('media:prepare_play', onPreparePlay);
    socket.on('media:start_play', onStartPlay);

    return () => {
      socket.off('media:state_changed', onStateChanged);
      socket.off('media:command_received', onCommandReceived);
      socket.off('media:time_sync', onTimeSync);
      socket.off('media:prepare_play', onPreparePlay);
      socket.off('media:start_play', onStartPlay);
    };
  }, [applyLocalMediaState]);

  // Periodic active time sync pulse while playing to prevent cross-device drift
  useEffect(() => {
    if (!sessionId || !track?.isPlaying || isSynchronizing) return;

    const interval = setInterval(() => {
      const activeEl = trackRef.current?.kind === 'video' && videoRef.current ? videoRef.current : audioRef.current;
      if (activeEl && !activeEl.paused) {
        const socket = getSocket();
        socket.emit('media:sync_time', {
          sessionId,
          currentTime: activeEl.currentTime,
          isPlaying: true,
        });
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [sessionId, track?.isPlaying, isSynchronizing]);

  // Send command to room
  const sendCommand = useCallback(
    async (
      action: MediaCommandAction,
      value?: number | string | MediaRoutingConfig | MediaTrackInfo,
    ): Promise<boolean> => {
      if (!sessionId) return false;
      setIsRemoteActionPending(true);
      const socket = getSocket();

      return new Promise<boolean>((resolve) => {
        socket.emit(
          'media:command',
          {
            sessionId,
            action,
            value,
            senderName: myDeviceName,
          },
          (res) => {
            setIsRemoteActionPending(false);
            if (res?.success && res.state) {
              setTrack(res.state);
              resolve(true);
            } else {
              resolve(false);
            }
          },
        );
      });
    },
    [sessionId, myDeviceName],
  );
  sendCommandRef.current = sendCommand;

  /**
   * Pause media instantaneously across devices
   */
  const pause = useCallback(() => {
    if (scheduledStartTimerRef.current) {
      clearTimeout(scheduledStartTimerRef.current);
      scheduledStartTimerRef.current = null;
    }
    setIsSynchronizing(false);

    if (audioRef.current && !audioRef.current.paused) audioRef.current.pause();
    if (videoRef.current && !videoRef.current.paused) videoRef.current.pause();
    setTrack((prev) => (prev ? { ...prev, isPlaying: false } : null));

    return sendCommand('pause');
  }, [sendCommand]);

  /**
   * Play with Two-Phase Ready Barrier
   */
  const play = useCallback(() => {
    const current = trackRef.current;
    if (current) {
      const activeEl = current.kind === 'video' && videoRef.current ? videoRef.current : audioRef.current;
      let resumeTime = activeEl && !isNaN(activeEl.currentTime) ? activeEl.currentTime : current.currentTime;
      // If reached or near the end, restart from beginning
      if (current.duration > 0 && (resumeTime >= current.duration - 0.5 || (activeEl && activeEl.ended))) {
        resumeTime = 0;
        if (activeEl) activeEl.currentTime = 0;
      }
      setIsSynchronizing(true);
      return sendCommand('play', resumeTime);
    }
    return Promise.resolve(false);
  }, [sendCommand]);

  const togglePlay = useCallback(() => {
    const current = trackRef.current;
    const isActuallyPlaying =
      current?.isPlaying ||
      (audioRef.current && !audioRef.current.paused) ||
      (videoRef.current && !videoRef.current.paused);

    if (isActuallyPlaying) {
      pause();
    } else {
      play();
    }
  }, [play, pause]);

  const seek = useCallback(
    (seconds: number) => {
      const target = Math.max(0, Math.min(seconds, trackRef.current?.duration || 300));
      if (audioRef.current) audioRef.current.currentTime = target;
      if (videoRef.current) videoRef.current.currentTime = target;
      setTrack((prev) => (prev ? { ...prev, currentTime: target } : null));
      return sendCommand('seek', target);
    },
    [sendCommand],
  );

  const seekRelative = useCallback(
    (delta: number) => {
      const current = trackRef.current?.currentTime || 0;
      return seek(current + delta);
    },
    [seek],
  );

  /**
   * Force instantaneous exact resynchronization across all devices in room
   */
  const forceSync = useCallback(() => {
    const current = trackRef.current;
    if (!current) return Promise.resolve(false);

    const activeEl = current.kind === 'video' && videoRef.current ? videoRef.current : audioRef.current;
    const exactTime = activeEl ? activeEl.currentTime : current.currentTime;

    setIsSynchronizing(true);
    return sendCommand('force_sync', exactTime);
  }, [sendCommand]);

  const setVolume = useCallback(
    (volume: number) => {
      if (audioRef.current) audioRef.current.volume = volume;
      if (videoRef.current) videoRef.current.volume = volume;
      setTrack((prev) => (prev ? { ...prev, volume } : null));
      return sendCommand('volume', volume);
    },
    [sendCommand],
  );

  /**
   * Update full 4-toggle routing configuration
   */
  const updateRouting = useCallback(
    (newRouting: MediaRoutingConfig) => {
      const current = trackRef.current;
      if (current) {
        const next = { ...current, routing: newRouting };
        setTrack(next);
        applyLocalMediaState(next);
      }
      return sendCommand('routing', newRouting);
    },
    [sendCommand, applyLocalMediaState],
  );

  const toggleLaptopVideo = useCallback(() => {
    updateRouting({ ...routing, laptopVideo: !routing.laptopVideo });
  }, [routing, updateRouting]);

  const toggleLaptopAudio = useCallback(() => {
    updateRouting({ ...routing, laptopAudio: !routing.laptopAudio });
  }, [routing, updateRouting]);

  const togglePhoneVideo = useCallback(() => {
    updateRouting({ ...routing, phoneVideo: !routing.phoneVideo });
  }, [routing, updateRouting]);

  const togglePhoneAudio = useCallback(() => {
    updateRouting({ ...routing, phoneAudio: !routing.phoneAudio });
  }, [routing, updateRouting]);

  const setTarget = useCallback(
    (target: MediaPlaybackTarget) => {
      const current = trackRef.current;
      if (current) {
        const next = { ...current, target };
        setTrack(next);
        applyLocalMediaState(next);
      }
      return sendCommand('target', target);
    },
    [sendCommand, applyLocalMediaState],
  );

  const loadTrack = useCallback(
    (newTrack: MediaTrackInfo) => {
      const fullTrack: MediaTrackInfo = {
        ...newTrack,
        target: newTrack.target || 'both',
        kind: newTrack.kind || 'audio',
        routing: newTrack.routing || {
          laptopVideo: newTrack.kind === 'video',
          laptopAudio: true,
          phoneVideo: newTrack.kind === 'video',
          phoneAudio: true,
        },
        updatedAt: Date.now(),
        updatedBy: myDeviceName,
      };

      setTrack(fullTrack);
      applyLocalMediaState(fullTrack);
      return sendCommand('load', fullTrack);
    },
    [sendCommand, applyLocalMediaState, myDeviceName],
  );

  /**
   * Upload video or audio file:
   * Uploads file to server first, loads on both devices, and starts synchronized playback via barrier
   */
  const uploadMedia = useCallback(
    async (file: File): Promise<boolean> => {
      setIsUploading(true);
      try {
        const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov|mkv|avi)$/i.test(file.name);
        const kind: MediaKind = isVideo ? 'video' : 'audio';

        // 1. Upload file in background so all room devices stream the same source
        const formData = new FormData();
        formData.append('file', file);

        const res = await fetch('/api/media/upload', {
          method: 'POST',
          body: formData,
        });

        if (!res.ok) {
          throw new Error(`Upload failed with status ${res.status}`);
        }

        const data = await res.json();
        const serverMediaUrl = data.mediaUrl;

        // 2. Measure media duration
        const tempMedia = document.createElement(isVideo ? 'video' : 'audio');
        tempMedia.src = serverMediaUrl;

        const duration = await new Promise<number>((resolve) => {
          tempMedia.onloadedmetadata = () => {
            resolve(tempMedia.duration || 180);
          };
          tempMedia.onerror = () => {
            resolve(180);
          };
        });

        const syncedTrack: MediaTrackInfo = {
          id: `media-${Date.now()}`,
          title: file.name.replace(/\.[^/.]+$/, ''),
          artist: isVideo ? 'Video File' : 'Audio File',
          album: `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
          duration: Math.round(duration),
          currentTime: 0,
          isPlaying: false,
          volume: trackRef.current?.volume ?? 0.8,
          mediaUrl: serverMediaUrl,
          kind,
          routing: {
            laptopVideo: isVideo,
            laptopAudio: true,
            phoneVideo: isVideo,
            phoneAudio: true,
          },
          updatedAt: Date.now(),
          updatedBy: myDeviceName,
        };

        // 3. Load track across all room devices
        await sendCommand('load', syncedTrack);

        // 4. Trigger synchronized barrier start
        await sendCommand('play');
        return true;
      } catch (err) {
        console.error('[Media] Upload error:', err);
        return false;
      } finally {
        setIsUploading(false);
      }
    },
    [sendCommand, myDeviceName],
  );

  return {
    track,
    isHost,
    deviceRole,
    routing,
    wantsVideo,
    wantsAudio,
    isRemoteActionPending,
    isUploading,
    isSynchronizing,
    play,
    pause,
    togglePlay,
    seek,
    seekRelative,
    forceSync,
    setVolume,
    setTarget,
    updateRouting,
    toggleLaptopVideo,
    toggleLaptopAudio,
    togglePhoneVideo,
    togglePhoneAudio,
    loadTrack,
    uploadMedia,
    videoRef,
    setVideoRef,
  };
}
