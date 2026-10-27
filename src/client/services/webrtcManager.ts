import { getSocket } from './socketClient.js';

export const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export const CHUNK_SIZE = 128 * 1024; // 128 KB chunk for modern SCTP throughput
export const BLOCK_SIZE = 2 * 1024 * 1024; // 2 MB disk read block (optimal for V8 young gen)
export const BUFFER_THRESHOLD = 8 * 1024 * 1024; // 8 MB buffer threshold for peak throughput
export const BUFFER_LOW_THRESHOLD = 2 * 1024 * 1024; // 2 MB threshold to resume streaming early
export const WEBRTC_FALLBACK_TIMEOUT_MS = 3000; // 3 seconds fallback gate (default)
export const MAX_WEBRTC_FILE_SIZE = 2 * 1024 * 1024 * 1024; // 2 GB threshold for P2P direct transfer

export interface WebRTCFileHeader {
  type: 'header';
  transferId: string;
  fileName: string;
  fileSize: number;
  fileType: string;
}

export interface WebRTCFileComplete {
  type: 'complete';
  transferId: string;
}

export type WebRTCControlMessage = WebRTCFileHeader | WebRTCFileComplete;

export class WebRTCManager {
  private activeConnections = new Map<string, RTCPeerConnection>();
  private activeChannels = new Map<string, RTCDataChannel>();
  private pendingCandidates = new Map<string, RTCIceCandidateInit[]>();

  public isSupported(): boolean {
    return typeof window !== 'undefined' && 'RTCPeerConnection' in window;
  }

  /**
   * Initialize a P2P sender channel with adaptive fallback timeout
   */
  public async sendFileP2P(params: {
    targetDeviceId: string;
    transferId: string;
    file: File;
    timeoutMs?: number;
    onProgress?: (bytesTransferred: number, totalBytes: number) => void;
    onFallback: (reason: string) => void;
  }): Promise<boolean> {
    const { targetDeviceId, transferId, file, timeoutMs, onProgress, onFallback } = params;

    if (!this.isSupported()) {
      onFallback('WebRTC is not supported in this browser environment');
      return false;
    }

    // Direct HTTP LAN streaming is used if file exceeds threshold
    if (file.size > MAX_WEBRTC_FILE_SIZE) {
      console.log(`[WebRTC] File size (${file.size} bytes) exceeds WebRTC threshold (2GB), using streaming engine`);
      onFallback('Large file: using direct HTTP LAN stream');
      return false;
    }

    const socket = getSocket();
    let hasConnected = false;
    let fallbackTriggered = false;

    // Adaptive fallback timeout (12s for cloud deployments to allow STUN gathering, 3s for local unit tests)
    const isCloudEnv = typeof window !== 'undefined' && !window.location.hostname.includes('localhost') && !window.location.hostname.includes('127.0.0.1');
    const fallbackTimeout = timeoutMs ?? (isCloudEnv ? 12000 : WEBRTC_FALLBACK_TIMEOUT_MS);

    // Set fallback gate
    const fallbackTimer = setTimeout(() => {
      if (!hasConnected && !fallbackTriggered) {
        fallbackTriggered = true;
        console.warn(`[WebRTC] Connection to ${targetDeviceId} timed out after ${fallbackTimeout}ms, falling back to HTTP`);
        this.cleanup(targetDeviceId);
        onFallback('P2P connection timed out (AP isolation or UDP blocked)');
      }
    }, fallbackTimeout);

    try {
      const pc = new RTCPeerConnection({
        iceServers: DEFAULT_ICE_SERVERS,
      });
      this.activeConnections.set(targetDeviceId, pc);

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('webrtc:ice_candidate', {
            targetDeviceId,
            candidate: event.candidate.toJSON(),
            transferId,
          });
        }
      };

      pc.onconnectionstatechange = () => {
        console.log(`[WebRTC] Sender connection state: ${pc.connectionState}`);
        if (pc.connectionState === 'connected') {
          hasConnected = true;
          clearTimeout(fallbackTimer);
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
          if (!fallbackTriggered) {
            fallbackTriggered = true;
            clearTimeout(fallbackTimer);
            this.cleanup(targetDeviceId);
            onFallback(`WebRTC connection ${pc.connectionState}`);
          }
        }
      };

      // Create high-throughput reliable ordered DataChannel
      const dc = pc.createDataChannel('fileTransfer', {
        ordered: true,
      });
      dc.binaryType = 'arraybuffer';
      dc.bufferedAmountLowThreshold = BUFFER_LOW_THRESHOLD;
      this.activeChannels.set(targetDeviceId, dc);

      dc.onopen = async () => {
        try {
          hasConnected = true;
          clearTimeout(fallbackTimer);
          console.log(`[WebRTC] DataChannel opened to ${targetDeviceId}, streaming ${file.name} directly`);

          // 1. Send file header packet
          const header: WebRTCFileHeader = {
            type: 'header',
            transferId,
            fileName: file.name,
            fileSize: file.size,
            fileType: file.type || 'application/octet-stream',
          };
          dc.send(JSON.stringify(header));

          // 2. High-speed 2MB block-buffered stream
          let offset = 0;
          let lastProgressReport = 0;

          while (offset < file.size) {
            if (dc.readyState !== 'open') {
              throw new Error('DataChannel closed mid-transfer');
            }

            // High-throughput backpressure check
            if (dc.bufferedAmount > BUFFER_THRESHOLD) {
              await new Promise<void>((resolve) => {
                let resolved = false;
                const timer = setTimeout(() => {
                  if (!resolved) {
                    resolved = true;
                    dc.onbufferedamountlow = null;
                    resolve();
                  }
                }, 1000);

                dc.onbufferedamountlow = () => {
                  if (!resolved) {
                    resolved = true;
                    clearTimeout(timer);
                    dc.onbufferedamountlow = null;
                    resolve();
                  }
                };
              });
            }

            // Read a 2 MB block from storage in ONE async operation
            const blockEnd = Math.min(offset + BLOCK_SIZE, file.size);
            const blockBuffer = await file.slice(offset, blockEnd).arrayBuffer();

            // Synchronously slice the block in memory into SCTP chunks
            let blockOffset = 0;
            while (blockOffset < blockBuffer.byteLength) {
              if (dc.readyState !== 'open') {
                throw new Error('DataChannel closed mid-transfer');
              }

              // Check backpressure if pipe fills mid-block
              if (dc.bufferedAmount > BUFFER_THRESHOLD) {
                await new Promise<void>((resolve) => {
                  let resolved = false;
                  const timer = setTimeout(() => {
                    if (!resolved) {
                      resolved = true;
                      dc.onbufferedamountlow = null;
                      resolve();
                    }
                  }, 1000);

                  dc.onbufferedamountlow = () => {
                    if (!resolved) {
                      resolved = true;
                      clearTimeout(timer);
                      dc.onbufferedamountlow = null;
                      resolve();
                    }
                  };
                });
              }

              const chunkLen = Math.min(CHUNK_SIZE, blockBuffer.byteLength - blockOffset);
              const chunk = blockBuffer.slice(blockOffset, blockOffset + chunkLen);
              dc.send(chunk);
              blockOffset += chunkLen;
              offset += chunkLen;

              // Throttle onProgress updates so React doesn't spend CPU re-rendering
              if (offset - lastProgressReport >= 512 * 1024 || offset >= file.size) {
                lastProgressReport = offset;
                onProgress?.(offset, file.size);
              }
            }
          }

          // 3. Send complete packet
          const completeMsg: WebRTCFileComplete = {
            type: 'complete',
            transferId,
          };
          dc.send(JSON.stringify(completeMsg));
          console.log(`[WebRTC] Finished direct P2P stream of ${file.name}`);
        } catch (err) {
          console.warn('[WebRTC] Stream error during P2P transfer:', err);
          if (!fallbackTriggered) {
            fallbackTriggered = true;
            clearTimeout(fallbackTimer);
            this.cleanup(targetDeviceId);
            onFallback(err instanceof Error ? err.message : 'DataChannel transfer error');
          }
        }
      };

      dc.onclose = () => {
        if (!fallbackTriggered) {
          fallbackTriggered = true;
          clearTimeout(fallbackTimer);
          this.cleanup(targetDeviceId);
          onFallback('DataChannel closed unexpectedly');
        }
      };

      dc.onerror = (err) => {
        console.error('[WebRTC] DataChannel error:', err);
        if (!fallbackTriggered) {
          fallbackTriggered = true;
          clearTimeout(fallbackTimer);
          this.cleanup(targetDeviceId);
          onFallback('DataChannel error encountered');
        }
      };

      // Create and send SDP offer
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      socket.emit('webrtc:offer', {
        targetDeviceId,
        sdp: offer,
        transferId,
        fileMetadata: {
          transferId,
          fileName: file.name,
          fileSize: file.size,
          fileType: file.type || 'application/octet-stream',
        },
      });

      return true;
    } catch (err) {
      clearTimeout(fallbackTimer);
      if (!fallbackTriggered) {
        this.cleanup(targetDeviceId);
        onFallback(err instanceof Error ? err.message : 'WebRTC initialization failed');
      }
      return false;
    }
  }

  /**
   * Handle incoming WebRTC offer on receiver device
   */
  public async handleIncomingOffer(params: {
    senderDeviceId: string;
    sdp: RTCSessionDescriptionInit;
    transferId?: string;
    onFileReceived: (item: {
      transferId: string;
      fileName: string;
      fileSize: number;
      blobUrl: string;
      blob?: Blob;
      fileType?: string;
    }) => void;
    onProgress?: (bytesTransferred: number, totalBytes: number) => void;
  }): Promise<void> {
    const { senderDeviceId, sdp, transferId, onFileReceived, onProgress } = params;
    if (!this.isSupported()) return;

    const socket = getSocket();
    const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
    this.activeConnections.set(senderDeviceId, pc);

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        socket.emit('webrtc:ice_candidate', {
          targetDeviceId: senderDeviceId,
          candidate: event.candidate.toJSON(),
          transferId,
        });
      }
    };

    let currentHeader: WebRTCFileHeader | null = null;
    let receivedChunks: ArrayBuffer[] = [];
    let receivedBytes = 0;

    pc.ondatachannel = (event) => {
      const dc = event.channel;
      dc.binaryType = 'arraybuffer';
      this.activeChannels.set(senderDeviceId, dc);

      dc.onmessage = (msgEvent) => {
        if (typeof msgEvent.data === 'string') {
          try {
            const control: WebRTCControlMessage = JSON.parse(msgEvent.data);
            if (control.type === 'header') {
              currentHeader = control;
              receivedChunks = [];
              receivedBytes = 0;
              console.log(`[WebRTC] Receiving direct P2P stream: ${control.fileName} (${control.fileSize} bytes)`);
            } else if (control.type === 'complete') {
              if (currentHeader) {
                const blob = new Blob(receivedChunks, { type: currentHeader.fileType });
                const blobUrl = URL.createObjectURL(blob);
                onFileReceived({
                  transferId: currentHeader.transferId,
                  fileName: currentHeader.fileName,
                  fileSize: currentHeader.fileSize,
                  blobUrl,
                  blob,
                  fileType: currentHeader.fileType,
                });
                console.log(`[WebRTC] Received complete file ${currentHeader.fileName} (${blob.size} bytes)`);
              }
            }
          } catch (e) {
            console.error('[WebRTC] Error parsing control message', e);
          }
        } else if (msgEvent.data instanceof ArrayBuffer) {
          receivedChunks.push(msgEvent.data);
          receivedBytes += msgEvent.data.byteLength;
          if (currentHeader) {
            onProgress?.(receivedBytes, currentHeader.fileSize);
          }
        }
      };
    };

    await pc.setRemoteDescription(new RTCSessionDescription(sdp));

    // Drain queued candidates if any arrived before remote description
    const queued = this.pendingCandidates.get(senderDeviceId);
    if (queued) {
      for (const cand of queued) {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      }
      this.pendingCandidates.delete(senderDeviceId);
    }

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    socket.emit('webrtc:answer', {
      targetDeviceId: senderDeviceId,
      sdp: answer,
      transferId,
    });
  }

  /**
   * Handle incoming answer on sender device
   */
  public async handleIncomingAnswer(senderDeviceId: string, sdp: RTCSessionDescriptionInit): Promise<void> {
    const pc = this.activeConnections.get(senderDeviceId);
    if (pc && pc.signalingState !== 'closed') {
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));

      const queued = this.pendingCandidates.get(senderDeviceId);
      if (queued) {
        for (const cand of queued) {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        }
        this.pendingCandidates.delete(senderDeviceId);
      }
    }
  }

  /**
   * Handle incoming ICE candidate
   */
  public async handleIceCandidate(senderDeviceId: string, candidate: RTCIceCandidateInit): Promise<void> {
    const pc = this.activeConnections.get(senderDeviceId);
    if (pc && pc.remoteDescription && pc.signalingState !== 'closed') {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.warn('[WebRTC] Failed to add ICE candidate', err);
      }
    } else {
      const list = this.pendingCandidates.get(senderDeviceId) || [];
      list.push(candidate);
      this.pendingCandidates.set(senderDeviceId, list);
    }
  }

  /**
   * Clean up connections and channels
   */
  public cleanup(targetDeviceId?: string): void {
    if (targetDeviceId) {
      this.activeChannels.get(targetDeviceId)?.close();
      this.activeChannels.delete(targetDeviceId);

      this.activeConnections.get(targetDeviceId)?.close();
      this.activeConnections.delete(targetDeviceId);

      this.pendingCandidates.delete(targetDeviceId);
    } else {
      for (const dc of this.activeChannels.values()) {
        dc.close();
      }
      this.activeChannels.clear();

      for (const pc of this.activeConnections.values()) {
        pc.close();
      }
      this.activeConnections.clear();
      this.pendingCandidates.clear();
    }
  }
}

export const webrtcManager = new WebRTCManager();
