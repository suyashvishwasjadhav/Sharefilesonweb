import { useState, useCallback, useRef } from 'react';
import { getSocket } from '../../services/socketClient.js';
import { apiClient } from '../../services/apiClient.js';
import { webrtcManager, MAX_WEBRTC_FILE_SIZE } from '../../services/webrtcManager.js';
import { TransferState, type TransferStateType } from '../../../shared/constants.js';

export interface ActiveTransferItem {
  id: string;
  file: File;
  bytesTransferred: number;
  speedBytesPerSec: number;
  status: TransferStateType;
  error?: string;
}

export function useTransfers() {
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [activeTransfers, setActiveTransfers] = useState<ActiveTransferItem[]>([]);
  const [isSending, setIsSending] = useState(false);

  const addFiles = useCallback((newFiles: File[]) => {
    setSelectedFiles((prev) => {
      // Deduplicate by name and size
      const existingKeys = new Set(prev.map((f) => `${f.name}_${f.size}`));
      const filtered = newFiles.filter((f) => !existingKeys.has(`${f.name}_${f.size}`));
      return [...prev, ...filtered];
    });
  }, []);

  const removeFile = useCallback((index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const clearFiles = useCallback(() => {
    setSelectedFiles([]);
  }, []);

  const speedTrackerRef = useRef<Map<string, { lastBytes: number; lastTime: number; speed: number }>>(new Map());

  const sendFiles = useCallback(
    async (
      sessionId: string,
      sessionToken: string,
      targetDevices?: { deviceId: string }[],
      overrideFiles?: File[],
    ) => {
      const filesToSend = overrideFiles && overrideFiles.length > 0 ? overrideFiles : selectedFiles;
      if (filesToSend.length === 0 || isSending) return;
      setIsSending(true);

      const socket = getSocket();

      for (const file of filesToSend) {
        let offerRes;
        try {
          offerRes = await apiClient.createTransferOffer({
            sessionId,
            token: sessionToken,
            fileName: file.name,
            fileSize: file.size,
            fileType: file.type || 'application/octet-stream',
          });
        } catch (err) {
          console.error('Failed to create transfer offer:', err);
          continue;
        }

        const transferId = offerRes.transferId;
        const uploadToken = offerRes.uploadToken;

        const transferItem: ActiveTransferItem = {
          id: transferId,
          file,
          bytesTransferred: 0,
          speedBytesPerSec: 0,
          status: TransferState.OFFERED,
        };

        setActiveTransfers((prev) => [transferItem, ...prev]);

        // Propose to phone via socket
        const acceptedPromise = new Promise<{ uploadToken: string }>((resolve, reject) => {
          const onAccepted = (payload: { transferId: string; uploadToken: string }) => {
            if (payload.transferId === transferId) {
              cleanup();
              resolve(payload);
            }
          };

          const onDeclined = (payload: { transferId: string; reason?: string }) => {
            if (payload.transferId === transferId) {
              cleanup();
              reject(new Error(payload.reason || 'Declined by phone'));
            }
          };

          const cleanup = () => {
            socket.off('transfer:accepted', onAccepted);
            socket.off('transfer:declined', onDeclined);
          };

          socket.on('transfer:accepted', onAccepted);
          socket.on('transfer:declined', onDeclined);

          socket.emit(
            'transfer:propose',
            {
              transferId,
              sessionId,
              fileName: file.name,
              fileSize: file.size,
              fileType: file.type || 'application/octet-stream',
            },
            (ack) => {
              if (ack && !ack.success) {
                cleanup();
                reject(new Error(ack.error || 'Failed to propose transfer'));
              }
            },
          );
        });

        try {
          const acceptedPayload = await acceptedPromise;
          const finalUploadToken = acceptedPayload.uploadToken || uploadToken;

          setActiveTransfers((prev) =>
            prev.map((t) => (t.id === transferId ? { ...t, status: TransferState.UPLOADING } : t)),
          );

          let p2pCompleted = false;
          // Attempt direct WebRTC DataChannel transfer if target device is provided, supported, and within RAM threshold
          if (
            targetDevices &&
            targetDevices.length === 1 &&
            webrtcManager.isSupported() &&
            file.size <= MAX_WEBRTC_FILE_SIZE
          ) {
            speedTrackerRef.current.set(transferId, {
              lastBytes: 0,
              lastTime: Date.now(),
              speed: 0,
            });

            const peer = targetDevices[0];
            p2pCompleted = await new Promise<boolean>((resolve) => {
              webrtcManager
                .sendFileP2P({
                  targetDeviceId: peer.deviceId,
                  transferId,
                  file,
                  timeoutMs: 12000,
                  onProgress: (loaded) => {
                    const now = Date.now();
                    const tracker = speedTrackerRef.current.get(transferId);
                    let speed = 0;
                    if (tracker) {
                      const timeDiff = (now - tracker.lastTime) / 1000;
                      if (timeDiff >= 0.3) {
                        const byteDiff = loaded - tracker.lastBytes;
                        speed = byteDiff / timeDiff;
                        tracker.lastBytes = loaded;
                        tracker.lastTime = now;
                        tracker.speed = speed;
                      } else {
                        speed = tracker.speed;
                      }
                    }

                    setActiveTransfers((prev) =>
                      prev.map((t) =>
                        t.id === transferId
                          ? {
                              ...t,
                              bytesTransferred: loaded,
                              speedBytesPerSec: speed,
                              status: loaded >= file.size ? TransferState.COMPLETED : TransferState.UPLOADING,
                            }
                          : t,
                      ),
                    );
                    if (loaded >= file.size) {
                      resolve(true);
                    }
                  },
                  onFallback: (reason) => {
                    console.log(`[WebRTC] Falling back to HTTP streaming: ${reason}`);
                    resolve(false);
                  },
                })
                .then((started) => {
                  if (!started) resolve(false);
                })
                .catch(() => resolve(false));
            });
          }

          // If WebRTC was not used, fell back, or timed out, use rock-solid HTTP upload stream
          if (!p2pCompleted) {
            speedTrackerRef.current.set(transferId, {
              lastBytes: 0,
              lastTime: Date.now(),
              speed: 0,
            });

            await apiClient.uploadFileStream(transferId, finalUploadToken, file, (loaded) => {
              const now = Date.now();
              const tracker = speedTrackerRef.current.get(transferId);

              let speed = 0;
              if (tracker) {
                const timeDiff = (now - tracker.lastTime) / 1000;
                if (timeDiff >= 0.3) {
                  const byteDiff = loaded - tracker.lastBytes;
                  speed = byteDiff / timeDiff;
                  tracker.lastBytes = loaded;
                  tracker.lastTime = now;
                  tracker.speed = speed;
                } else {
                  speed = tracker.speed;
                }
              }

              setActiveTransfers((prev) =>
                prev.map((t) =>
                  t.id === transferId
                    ? {
                        ...t,
                        bytesTransferred: loaded,
                        speedBytesPerSec: speed,
                        status: loaded >= file.size ? TransferState.READY : TransferState.UPLOADING,
                      }
                    : t,
                ),
              );
            });
          }

          setActiveTransfers((prev) =>
            prev.map((t) =>
              t.id === transferId
                ? {
                    ...t,
                    status: TransferState.COMPLETED,
                    bytesTransferred: file.size,
                    speedBytesPerSec: 0,
                  }
                : t,
            ),
          );
        } catch (err) {
          setActiveTransfers((prev) =>
            prev.map((t) =>
              t.id === transferId
                ? {
                    ...t,
                    status: TransferState.FAILED,
                    error: err instanceof Error ? err.message : 'Transfer failed',
                  }
                : t,
            ),
          );
        }
      }

      if (!overrideFiles) {
        clearFiles();
      }
      setIsSending(false);
    },
    [selectedFiles, isSending, clearFiles],
  );

  return {
    selectedFiles,
    activeTransfers,
    isSending,
    addFiles,
    removeFile,
    clearFiles,
    sendFiles,
  };
}
