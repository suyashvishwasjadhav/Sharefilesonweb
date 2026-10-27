import { useState, useEffect, useRef, useCallback } from 'react';
import { getSocket } from '../../services/socketClient.js';
import { DEFAULT_ICE_SERVERS } from '../../services/webrtcManager.js';
import type {
  StreamCallRequest,
  StreamMode,
  DeviceInfo,
} from '../../../shared/socketTypes.js';
import {
  playPttStartChirp,
  playPttEndRoger,
  playIncomingRing,
} from './audioChimes.js';

export interface UseLiveStreamProps {
  sessionId?: string;
  myDeviceName: string;
  connectedDevices: DeviceInfo[];
  isActiveTab?: boolean;
}

export type CallState = 'idle' | 'calling' | 'ringing' | 'connected';

export function useLiveStream({
  sessionId,
  myDeviceName,
  connectedDevices,
  isActiveTab: _isActiveTab = false,
}: UseLiveStreamProps) {
  const [streamMode, setStreamMode] = useState<StreamMode>('walkie_talkie');
  const [callState, setCallState] = useState<CallState>('idle');
  const [activeCallId, setActiveCallId] = useState<string | null>(null);
  const [peerDeviceId, setPeerDeviceId] = useState<string | null>(null);
  const [peerDeviceName, setPeerDeviceName] = useState<string | null>(null);
  const [incomingCall, setIncomingCall] = useState<StreamCallRequest | null>(null);

  // Audio & PTT states
  const [isTalking, setIsTalking] = useState<boolean>(false);
  const [isPeerTalking, setIsPeerTalking] = useState<boolean>(false);
  const [isHandsFreeLocked, setIsHandsFreeLocked] = useState<boolean>(false);
  const [isRemoteAudioMuted, setIsRemoteAudioMuted] = useState<boolean>(false);
  const [cameraFacing, setCameraFacing] = useState<'user' | 'environment'>('environment');

  // Media streams
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

  // Audio level meters (0 - 100)
  const [localAudioLevel, setLocalAudioLevel] = useState<number>(0);
  const [remoteAudioLevel, setRemoteAudioLevel] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Refs for WebRTC & Audio Context
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localAnalyserRef = useRef<AnalyserNode | null>(null);
  const remoteAnalyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const isInitiatorRef = useRef<boolean>(false);
  const activeCallIdRef = useRef<string | null>(null);
  activeCallIdRef.current = activeCallId;
  const peerDeviceIdRef = useRef<string | null>(null);
  peerDeviceIdRef.current = peerDeviceId;

  // Clean up media streams and WebRTC connections
  const cleanupMediaAndPeer = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
      setLocalStream(null);
    }

    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((track) => track.stop());
      remoteStreamRef.current = null;
      setRemoteStream(null);
    }

    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }

    localAnalyserRef.current = null;
    remoteAnalyserRef.current = null;
    pendingCandidatesRef.current = [];

    setCallState('idle');
    setActiveCallId(null);
    setPeerDeviceId(null);
    setPeerDeviceName(null);
    setIsTalking(false);
    setIsPeerTalking(false);
    setIsHandsFreeLocked(false);
    setLocalAudioLevel(0);
    setRemoteAudioLevel(0);
  }, []);

  // Setup Web Audio Analyser for volume bars
  const setupAudioAnalyser = useCallback((stream: MediaStream, isLocal: boolean) => {
    try {
      const audioTrack = stream.getAudioTracks()[0];
      if (!audioTrack) return;

      const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return;

      const audioCtx = new AudioContextClass();
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }

      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.5;
      source.connect(analyser);

      if (isLocal) {
        localAnalyserRef.current = analyser;
      } else {
        remoteAnalyserRef.current = analyser;
      }

      // Start volume polling loop if not running
      if (!animFrameRef.current) {
        const checkLevels = () => {
          if (localAnalyserRef.current) {
            const dataArray = new Uint8Array(localAnalyserRef.current.frequencyBinCount);
            localAnalyserRef.current.getByteFrequencyData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
            const avg = sum / dataArray.length;
            setLocalAudioLevel(Math.min(100, Math.round((avg / 128) * 100)));
          }

          if (remoteAnalyserRef.current) {
            const dataArray = new Uint8Array(remoteAnalyserRef.current.frequencyBinCount);
            remoteAnalyserRef.current.getByteFrequencyData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
            const avg = sum / dataArray.length;
            setRemoteAudioLevel(Math.min(100, Math.round((avg / 128) * 100)));
          }

          animFrameRef.current = requestAnimationFrame(checkLevels);
        };
        animFrameRef.current = requestAnimationFrame(checkLevels);
      }
    } catch (err) {
      console.warn('[LiveStream] Analyser setup skipped:', err);
    }
  }, []);

  // Initialize WebRTC Peer Connection
  const createPeerConnection = useCallback((targetDevId: string, currentCallId: string, _mode: StreamMode) => {
    const pc = new RTCPeerConnection({
      iceServers: DEFAULT_ICE_SERVERS,
    });
    pcRef.current = pc;

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        const socket = getSocket();
        socket.emit('stream:signal_candidate', {
          callId: currentCallId,
          targetDeviceId: targetDevId,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (event) => {
      console.log(`[LiveStream] Received remote track: ${event.track.kind}`);
      if (!remoteStreamRef.current) {
        const newStream = new MediaStream();
        remoteStreamRef.current = newStream;
        setRemoteStream(newStream);
      }
      remoteStreamRef.current.addTrack(event.track);
      if (event.track.kind === 'audio') {
        setupAudioAnalyser(remoteStreamRef.current, false);
      }
    };

    pc.onconnectionstatechange = () => {
      console.log(`[LiveStream] Connection state: ${pc.connectionState}`);
      if (pc.connectionState === 'connected') {
        setCallState('connected');
        setErrorMessage(null);
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        setErrorMessage('Stream connection disconnected.');
        cleanupMediaAndPeer();
      }
    };

    return pc;
  }, [cleanupMediaAndPeer, setupAudioAnalyser]);

  // Start outgoing call
  const startCall = useCallback(async (
    targetDevId?: string,
    mode: StreamMode = 'walkie_talkie',
    facing: 'user' | 'environment' = 'environment',
  ) => {
    if (!sessionId) {
      setErrorMessage('No active session.');
      return;
    }

    const isMediaSupported = typeof navigator !== 'undefined' && !!navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function';
    if (!isMediaSupported) {
      setErrorMessage('Microphone and camera streaming requires a Secure Context (HTTPS). Please switch to Internet Mode (HTTPS) on your Mac to connect securely.');
      return;
    }

    // Determine target device (or default to peer; if deviceId is empty, server automatically resolves to host/peer)
    const effectiveTargetId = targetDevId || (connectedDevices.length > 0 ? connectedDevices[0]?.deviceId : '') || '';
    const effectiveTargetName = connectedDevices.find((d) => d.deviceId === effectiveTargetId)?.deviceName || 'Peer Device';

    try {
      setErrorMessage(null);
      setStreamMode(mode);
      setCameraFacing(facing);
      setPeerDeviceId(effectiveTargetId);
      setPeerDeviceName(effectiveTargetName);
      setCallState('calling');
      isInitiatorRef.current = true;

      // Acquire local media
      let stream: MediaStream;
      if (mode === 'video_monitor') {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } else {
        // Walkie-Talkie: audio only
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        // Start muted in Walkie-Talkie until PTT is held
        stream.getAudioTracks().forEach((track) => {
          track.enabled = false;
        });
      }

      localStreamRef.current = stream;
      setLocalStream(stream);
      setupAudioAnalyser(stream, true);

      const callId = `call_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      setActiveCallId(callId);

      const socket = getSocket();
      socket.emit('stream:call_request', {
        callId,
        sessionId,
        callerDeviceId: socket.id || '',
        callerName: myDeviceName,
        targetDeviceId: effectiveTargetId,
        mode,
        cameraFacing: facing,
        timestamp: Date.now(),
      });
    } catch (err) {
      console.error('[LiveStream] Failed to get user media for call:', err);
      setErrorMessage(err instanceof Error ? err.message : 'Camera or microphone permission was denied.');
      cleanupMediaAndPeer();
    }
  }, [sessionId, connectedDevices, myDeviceName, setupAudioAnalyser, cleanupMediaAndPeer]);

  // Accept incoming call
  const acceptIncomingCall = useCallback(async () => {
    if (!incomingCall) return;
    const { callId, callerDeviceId, callerName, mode } = incomingCall;

    const isMediaSupported = typeof navigator !== 'undefined' && !!navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function';
    if (!isMediaSupported) {
      const errMsg = 'Microphone and camera streaming requires a Secure Context (HTTPS). Please switch to Internet Mode (HTTPS) on your Mac to connect securely.';
      setErrorMessage(errMsg);
      const socket = getSocket();
      socket.emit('stream:call_response', {
        callId,
        targetDeviceId: callerDeviceId,
        accepted: false,
        reason: errMsg,
      });
      setIncomingCall(null);
      setCallState('idle');
      return;
    }

    try {
      setErrorMessage(null);
      setStreamMode(mode);
      setPeerDeviceId(callerDeviceId);
      setPeerDeviceName(callerName);
      setActiveCallId(callId);
      setCallState('connected');
      isInitiatorRef.current = false;

      // Acquire media: For walkie-talkie, audio is required.
      // For video monitor receiver, audio is requested so you can talk back or hear.
      let stream: MediaStream;
      if (mode === 'walkie_talkie') {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        stream.getAudioTracks().forEach((track) => {
          track.enabled = false;
        });
      } else {
        // In video monitor mode, the receiver only needs microphone (or audio) to talk back as 2-way intercom
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
          stream.getAudioTracks().forEach((track) => {
            track.enabled = false;
          });
        } catch {
          // If microphone not available, create silent placeholder stream
          stream = new MediaStream();
        }
      }

      localStreamRef.current = stream;
      setLocalStream(stream);
      setupAudioAnalyser(stream, true);

      const socket = getSocket();
      socket.emit('stream:call_response', {
        callId,
        targetDeviceId: callerDeviceId,
        accepted: true,
      });

      setIncomingCall(null);
    } catch (err) {
      console.error('[LiveStream] Failed to accept call:', err);
      const errMsg = err instanceof Error ? err.message : 'Microphone access was denied.';
      setErrorMessage(errMsg);
      const socket = getSocket();
      socket.emit('stream:call_response', {
        callId,
        targetDeviceId: callerDeviceId,
        accepted: false,
        reason: errMsg,
      });
      setIncomingCall(null);
      cleanupMediaAndPeer();
    }
  }, [incomingCall, setupAudioAnalyser, cleanupMediaAndPeer]);

  // Decline incoming call
  const declineIncomingCall = useCallback((reason?: string) => {
    if (!incomingCall) return;

    const socket = getSocket();
    socket.emit('stream:call_response', {
      callId: incomingCall.callId,
      targetDeviceId: incomingCall.callerDeviceId,
      accepted: false,
      reason: reason || 'Declined by user',
    });

    setIncomingCall(null);
    setCallState('idle');
  }, [incomingCall]);

  // End active call
  const endCall = useCallback(() => {
    const callId = activeCallIdRef.current;
    const targetDevId = peerDeviceIdRef.current;

    if (callId && targetDevId) {
      const socket = getSocket();
      socket.emit('stream:call_end', {
        callId,
        targetDeviceId: targetDevId,
      });
    }

    cleanupMediaAndPeer();
  }, [cleanupMediaAndPeer]);

  // Push-to-Talk (PTT) Start Speaking
  const startTalking = useCallback(() => {
    if (callState !== 'connected') return;

    playPttStartChirp();
    setIsTalking(true);

    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = true;
      });
    }

    const socket = getSocket();
    if (activeCallIdRef.current && peerDeviceIdRef.current) {
      socket.emit('stream:talk_state', {
        callId: activeCallIdRef.current,
        targetDeviceId: peerDeviceIdRef.current,
        isTalking: true,
      });
    }
  }, [callState]);

  // Push-to-Talk (PTT) Stop Speaking
  const stopTalking = useCallback(() => {
    if (isHandsFreeLocked) return; // Keep locked if in hands-free mode

    playPttEndRoger();
    setIsTalking(false);

    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = false;
      });
    }

    const socket = getSocket();
    if (activeCallIdRef.current && peerDeviceIdRef.current) {
      socket.emit('stream:talk_state', {
        callId: activeCallIdRef.current,
        targetDeviceId: peerDeviceIdRef.current,
        isTalking: false,
      });
    }
  }, [isHandsFreeLocked]);

  // Toggle Hands-Free / Lock-Open Mic
  const toggleHandsFree = useCallback(() => {
    setIsHandsFreeLocked((prev) => {
      const next = !prev;
      if (next) {
        playPttStartChirp();
        setIsTalking(true);
        if (localStreamRef.current) {
          localStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = true));
        }
        if (activeCallIdRef.current && peerDeviceIdRef.current) {
          getSocket().emit('stream:talk_state', {
            callId: activeCallIdRef.current,
            targetDeviceId: peerDeviceIdRef.current,
            isTalking: true,
          });
        }
      } else {
        playPttEndRoger();
        setIsTalking(false);
        if (localStreamRef.current) {
          localStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = false));
        }
        if (activeCallIdRef.current && peerDeviceIdRef.current) {
          getSocket().emit('stream:talk_state', {
            callId: activeCallIdRef.current,
            targetDeviceId: peerDeviceIdRef.current,
            isTalking: false,
          });
        }
      }
      return next;
    });
  }, []);

  // Flip Camera lens (front vs rear)
  const flipCamera = useCallback(async () => {
    const nextFacing = cameraFacing === 'user' ? 'environment' : 'user';
    setCameraFacing(nextFacing);

    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: nextFacing },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });

      const newVideoTrack = newStream.getVideoTracks()[0];
      if (newVideoTrack && pcRef.current && localStreamRef.current) {
        const oldVideoTrack = localStreamRef.current.getVideoTracks()[0];
        if (oldVideoTrack) {
          oldVideoTrack.stop();
          localStreamRef.current.removeTrack(oldVideoTrack);
        }
        localStreamRef.current.addTrack(newVideoTrack);
        setLocalStream(new MediaStream(localStreamRef.current.getTracks()));

        // Replace track on WebRTC sender
        const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(newVideoTrack);
        }
      }
    } catch (err) {
      console.warn('[LiveStream] Failed to flip camera lens:', err);
    }
  }, [cameraFacing]);

  // Toggle Mute Remote Audio
  const toggleMuteRemoteAudio = useCallback(() => {
    setIsRemoteAudioMuted((prev) => !prev);
  }, []);

  // Socket event listeners for stream signaling
  useEffect(() => {
    const socket = getSocket();

    const onCallRequested = (request: StreamCallRequest) => {
      console.log(`[LiveStream] Incoming call request: ${request.callId} (${request.mode}) from ${request.callerName}`);
      playIncomingRing();
      setIncomingCall(request);
      setCallState('ringing');
    };

    const onCallResponse = async (payload: {
      callId: string;
      responderDeviceId: string;
      accepted: boolean;
      reason?: string;
    }) => {
      if (payload.callId !== activeCallIdRef.current) return;

      if (!payload.accepted) {
        setErrorMessage(payload.reason || 'Call declined by peer.');
        cleanupMediaAndPeer();
        return;
      }

      console.log(`[LiveStream] Call accepted! Creating WebRTC offer for ${payload.responderDeviceId}`);
      setCallState('connected');

      // Create peer connection & offer
      const pc = createPeerConnection(payload.responderDeviceId, payload.callId, streamMode);
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        socket.emit('stream:signal_offer', {
          callId: payload.callId,
          targetDeviceId: payload.responderDeviceId,
          sdp: offer,
          mode: streamMode,
        });
      } catch (err) {
        console.error('[LiveStream] Failed to create offer:', err);
        setErrorMessage('Failed to negotiate WebRTC connection.');
        cleanupMediaAndPeer();
      }
    };

    const onSignalOffer = async (payload: {
      callId: string;
      senderDeviceId: string;
      sdp: unknown;
      mode: StreamMode;
    }) => {
      console.log(`[LiveStream] Received WebRTC offer from ${payload.senderDeviceId}`);
      const pc = createPeerConnection(payload.senderDeviceId, payload.callId, payload.mode);

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp as RTCSessionDescriptionInit));

        // Flush any pending candidates
        while (pendingCandidatesRef.current.length > 0) {
          const candidate = pendingCandidatesRef.current.shift();
          if (candidate) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          }
        }

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        socket.emit('stream:signal_answer', {
          callId: payload.callId,
          targetDeviceId: payload.senderDeviceId,
          sdp: answer,
          mode: payload.mode,
        });
      } catch (err) {
        console.error('[LiveStream] Failed to handle offer and create answer:', err);
      }
    };

    const onSignalAnswer = async (payload: {
      callId: string;
      senderDeviceId: string;
      sdp: unknown;
      mode: StreamMode;
    }) => {
      console.log(`[LiveStream] Received WebRTC answer from ${payload.senderDeviceId}`);
      if (pcRef.current) {
        try {
          await pcRef.current.setRemoteDescription(
            new RTCSessionDescription(payload.sdp as RTCSessionDescriptionInit),
          );

          while (pendingCandidatesRef.current.length > 0) {
            const candidate = pendingCandidatesRef.current.shift();
            if (candidate) {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate));
            }
          }
        } catch (err) {
          console.error('[LiveStream] Failed to set remote description answer:', err);
        }
      }
    };

    const onSignalCandidate = async (payload: {
      callId: string;
      senderDeviceId: string;
      candidate: unknown;
    }) => {
      const candidateInit = payload.candidate as RTCIceCandidateInit;
      if (pcRef.current && pcRef.current.remoteDescription) {
        try {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(candidateInit));
        } catch (err) {
          console.warn('[LiveStream] Error adding ICE candidate:', err);
        }
      } else {
        pendingCandidatesRef.current.push(candidateInit);
      }
    };

    const onTalkState = (payload: {
      callId: string;
      senderDeviceId: string;
      isTalking: boolean;
    }) => {
      setIsPeerTalking(payload.isTalking);
    };

    const onCallEnded = (payload: { callId: string; reason?: string }) => {
      console.log(`[LiveStream] Call ended: ${payload.reason || 'Disconnected'}`);
      setErrorMessage(payload.reason || 'Call ended by peer.');
      cleanupMediaAndPeer();
    };

    socket.on('stream:call_requested', onCallRequested);
    socket.on('stream:call_response', onCallResponse);
    socket.on('stream:signal_offer', onSignalOffer);
    socket.on('stream:signal_answer', onSignalAnswer);
    socket.on('stream:signal_candidate', onSignalCandidate);
    socket.on('stream:talk_state', onTalkState);
    socket.on('stream:call_ended', onCallEnded);

    return () => {
      socket.off('stream:call_requested', onCallRequested);
      socket.off('stream:call_response', onCallResponse);
      socket.off('stream:signal_offer', onSignalOffer);
      socket.off('stream:signal_answer', onSignalAnswer);
      socket.off('stream:signal_candidate', onSignalCandidate);
      socket.off('stream:talk_state', onTalkState);
      socket.off('stream:call_ended', onCallEnded);
    };
  }, [createPeerConnection, streamMode, cleanupMediaAndPeer]);

  // Clean up on component unmount
  useEffect(() => {
    return () => {
      cleanupMediaAndPeer();
    };
  }, [cleanupMediaAndPeer]);

  return {
    streamMode,
    setStreamMode,
    callState,
    activeCallId,
    peerDeviceId,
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
    isMediaSupported: typeof navigator !== 'undefined' && !!navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function',
    startCall,
    acceptIncomingCall,
    declineIncomingCall,
    endCall,
    startTalking,
    stopTalking,
    toggleHandsFree,
    flipCamera,
    toggleMuteRemoteAudio,
    dismissError: () => setErrorMessage(null),
  };
}
