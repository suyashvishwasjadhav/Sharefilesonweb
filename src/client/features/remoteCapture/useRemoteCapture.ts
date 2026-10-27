import { useState, useEffect, useCallback, useRef } from 'react';
import { getSocket } from '../../services/socketClient.js';
import type { CaptureRequest, DeviceInfo } from '../../../shared/socketTypes.js';

export interface CapturedItem {
  fileName: string;
  fileSize: number;
  fileType: string;
  url: string;
  blob?: Blob;
  isImage: boolean;
  isVideo: boolean;
  isAudio: boolean;
  receivedAt: number;
}

interface UseRemoteCaptureOptions {
  sessionId?: string;
  hostName?: string;
  connectedDevices: DeviceInfo[];
}

export function useRemoteCapture({
  sessionId,
  hostName = 'Device',
  connectedDevices,
}: UseRemoteCaptureOptions) {
  const [isRequesting, setIsRequesting] = useState<boolean>(false);
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const [targetDeviceName, setTargetDeviceName] = useState<string | null>(null);
  const [declinedMessage, setDeclinedMessage] = useState<string | null>(null);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [capturedItem, setCapturedItem] = useState<CapturedItem | null>(null);
  const [incomingRequest, setIncomingRequest] = useState<CaptureRequest | null>(null);

  const activeRequestIdRef = useRef<string | null>(null);
  activeRequestIdRef.current = activeRequestId;
  const incomingRequestRef = useRef<CaptureRequest | null>(null);
  incomingRequestRef.current = incomingRequest;

  // Listen for socket events related to capture
  useEffect(() => {
    if (!sessionId) return;
    const socket = getSocket();

    const onCaptureDeclined = (payload: { requestId: string; deviceName?: string; reason?: string }) => {
      if (activeRequestIdRef.current === payload.requestId) {
        setIsRequesting(false);
        setActiveRequestId(null);
        setDeclinedMessage(
          `${payload.deviceName || 'The remote device'} declined the capture request${payload.reason ? `: "${payload.reason}"` : '.'}`,
        );
      }
    };

    const onCaptureBusy = (payload: { busyDeviceName: string; mode?: string; message: string }) => {
      setIsRequesting(false);
      setActiveRequestId(null);
      setTargetDeviceName(null);
      setBusyMessage(payload.message || `${payload.busyDeviceName} is currently capturing media. Please wait a moment.`);
    };

    const onCaptureLockReleased = () => {
      setBusyMessage(null);
    };

    const onCaptureRequested = (req: CaptureRequest) => {
      setIncomingRequest(req);
    };

    const onCaptureCanceled = (payload: { requestId: string }) => {
      if (incomingRequestRef.current?.requestId === payload.requestId) {
        setIncomingRequest(null);
      }
    };

    socket.on('capture:declined', onCaptureDeclined);
    socket.on('capture:busy', onCaptureBusy);
    socket.on('capture:lock_released', onCaptureLockReleased);
    socket.on('capture:requested', onCaptureRequested);
    socket.on('capture:canceled', onCaptureCanceled);

    return () => {
      socket.off('capture:declined', onCaptureDeclined);
      socket.off('capture:busy', onCaptureBusy);
      socket.off('capture:lock_released', onCaptureLockReleased);
      socket.off('capture:requested', onCaptureRequested);
      socket.off('capture:canceled', onCaptureCanceled);
    };
  }, [sessionId]);

  const requestCapture = useCallback(
    (mode: 'photo' | 'video' | 'audio' | 'document', targetDeviceId?: string) => {
      if (!sessionId) return;
      const socket = getSocket();
      const requestId = 'req_' + Math.random().toString(36).substring(2, 9) + Date.now().toString(36);

      let targetName = 'All Connected Devices';
      if (targetDeviceId) {
        const found = connectedDevices.find((d) => d.deviceId === targetDeviceId);
        targetName = found ? found.deviceName : 'Device';
      } else if (connectedDevices.length === 1) {
        targetName = connectedDevices[0].deviceName;
      }

      setTargetDeviceName(targetName);
      setActiveRequestId(requestId);
      setIsRequesting(true);
      setDeclinedMessage(null);
      setBusyMessage(null);

      const payload: CaptureRequest = {
        requestId,
        sessionId,
        requesterDeviceId: socket.id || 'peer',
        requesterName: hostName,
        targetDeviceId,
        mode,
        timestamp: Date.now(),
      };

      socket.emit('capture:request', payload, (res) => {
        if (res && !res.success && res.error === 'BUSY') {
          setIsRequesting(false);
          setActiveRequestId(null);
          setTargetDeviceName(null);
          setBusyMessage(
            res.message || `${res.busyDeviceName || 'Another device'} is currently capturing media. Please wait for it to complete.`,
          );
        }
      });
    },
    [sessionId, hostName, connectedDevices],
  );

  const cancelCapture = useCallback(() => {
    if (!sessionId || !activeRequestId) return;
    const socket = getSocket();
    socket.emit('capture:cancel', { requestId: activeRequestId, sessionId });
    setIsRequesting(false);
    setActiveRequestId(null);
    setTargetDeviceName(null);
  }, [sessionId, activeRequestId]);

  const declineIncomingRequest = useCallback((reason?: string) => {
    if (!incomingRequest) return;
    const socket = getSocket();
    socket.emit('capture:declined', {
      requestId: incomingRequest.requestId,
      sessionId: sessionId || incomingRequest.sessionId,
      reason,
    });
    setIncomingRequest(null);
  }, [incomingRequest, sessionId]);

  const dismissIncomingRequest = useCallback(() => {
    setIncomingRequest(null);
  }, []);

  const handleFileArrival = useCallback((file: {
    fileName: string;
    fileSize: number;
    fileType: string;
    url: string;
    blob?: Blob;
  }) => {
    setIsRequesting(false);
    setActiveRequestId(null);
    setTargetDeviceName(null);

    const isImage = file.fileType.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|svg|avif|heic)$/i.test(file.fileName);
    const isVideo = file.fileType.startsWith('video/') || /\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(file.fileName);
    const isAudio = file.fileType.startsWith('audio/') || /\.(mp3|wav|m4a|aac|flac|ogg|weba)$/i.test(file.fileName);

    setCapturedItem({
      fileName: file.fileName,
      fileSize: file.fileSize,
      fileType: file.fileType,
      url: file.url,
      blob: file.blob,
      isImage,
      isVideo,
      isAudio,
      receivedAt: Date.now(),
    });
  }, []);

  const dismissCapturedItem = useCallback(() => {
    setCapturedItem(null);
  }, []);

  const dismissDeclined = useCallback(() => {
    setDeclinedMessage(null);
  }, []);

  const dismissBusy = useCallback(() => {
    setBusyMessage(null);
  }, []);

  return {
    isRequesting,
    targetDeviceName,
    declinedMessage,
    busyMessage,
    capturedItem,
    incomingRequest,
    requestCapture,
    cancelCapture,
    declineIncomingRequest,
    dismissIncomingRequest,
    handleFileArrival,
    dismissCapturedItem,
    dismissDeclined,
    dismissBusy,
  };
}

/**
 * Robust cross-browser image-to-clipboard writer.
 * Converts to PNG canvas blob if needed (required by standard macOS/Windows Web Clipboard API).
 */
export async function copyImageBlobToClipboard(url: string, existingBlob?: Blob): Promise<boolean> {
  try {
    if (!navigator.clipboard?.write) {
      return false;
    }

    let blob = existingBlob;
    if (!blob) {
      const resp = await fetch(url);
      blob = await resp.blob();
    }

    let pngBlob = blob;
    if (blob.type !== 'image/png') {
      const objectUrl = URL.createObjectURL(blob);
      try {
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('Failed to load image for PNG conversion'));
          img.src = objectUrl;
        });

        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('No 2d context');
        ctx.drawImage(img, 0, 0);

        const converted = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/png'),
        );
        if (converted) {
          pngBlob = converted;
        }
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    }

    await navigator.clipboard.write([
      new ClipboardItem({
        'image/png': pngBlob,
      }),
    ]);
    return true;
  } catch (err) {
    console.error('[RemoteCapture] Clipboard write failed:', err);
    return false;
  }
}
