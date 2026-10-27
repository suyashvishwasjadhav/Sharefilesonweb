import type {
  HealthResponse,
  CreateSessionResponse,
  VerifySessionResponse,
  TransferOfferRequest,
  TransferOfferResponse,
  TunnelStatusResponse,
} from '../../shared/apiTypes.js';

class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const apiClient = {
  async getHealth(): Promise<HealthResponse> {
    const res = await fetch('/api/health');
    if (!res.ok) throw new ApiError(res.status, 'HEALTH_FAILED', 'Failed to retrieve server health');
    return res.json();
  },

  async createSession(deviceName?: string): Promise<CreateSessionResponse> {
    const res = await fetch('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceName }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, err.code || 'SESSION_CREATE_FAILED', err.error || 'Failed to create session');
    }
    return res.json();
  },

  async resumeSession(sessionId: string, token: string): Promise<CreateSessionResponse> {
    const res = await fetch('/api/sessions/resume', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId, token }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, err.code || 'SESSION_RESUME_FAILED', err.error || 'Failed to resume session');
    }
    return res.json();
  },

  async verifySessionToken(token: string): Promise<VerifySessionResponse> {
    const res = await fetch(`/api/sessions/${encodeURIComponent(token)}/verify`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, err.code || 'VERIFY_FAILED', err.error || 'Failed to verify session token');
    }
    return res.json();
  },

  async verifyRoomCode(code: string): Promise<VerifySessionResponse & { token: string }> {
    const res = await fetch(`/api/sessions/code/${encodeURIComponent(code)}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, err.code || 'VERIFY_FAILED', err.error || 'Failed to verify room code');
    }
    return res.json();
  },

  async revokeSession(sessionId: string): Promise<void> {
    const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/revoke`, {
      method: 'POST',
    });
    if (!res.ok) {
      throw new ApiError(res.status, 'REVOKE_FAILED', 'Failed to revoke session');
    }
  },

  async refreshSession(sessionId: string): Promise<CreateSessionResponse> {
    const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/refresh`, {
      method: 'POST',
    });
    if (!res.ok) {
      throw new ApiError(res.status, 'REFRESH_FAILED', 'Failed to refresh session');
    }
    return res.json();
  },

  async createTransferOffer(payload: TransferOfferRequest): Promise<TransferOfferResponse> {
    const res = await fetch('/api/transfers/offer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, err.code || 'OFFER_FAILED', err.error || 'Failed to register transfer offer');
    }
    return res.json();
  },

  uploadFileStream(
    transferId: string,
    uploadToken: string,
    file: File,
    onProgress: (loaded: number, total: number) => void,
  ): Promise<{ downloadUrl: string; downloadToken: string }> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/transfers/${encodeURIComponent(transferId)}/upload?token=${encodeURIComponent(uploadToken)}`);
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          onProgress(event.loaded, event.total);
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const data = JSON.parse(xhr.responseText);
            resolve(data);
          } catch {
            reject(new Error('Invalid response from upload server'));
          }
        } else {
          reject(new ApiError(xhr.status, 'UPLOAD_FAILED', `Upload failed with status ${xhr.status}`));
        }
      };

      xhr.onerror = () => {
        reject(new ApiError(0, 'NETWORK_ERROR', 'Network connection interrupted during file upload'));
      };

      xhr.onabort = () => {
        reject(new ApiError(0, 'ABORTED', 'Upload canceled by user'));
      };

      xhr.send(file);
    });
  },

  async getTunnelStatus(): Promise<TunnelStatusResponse> {
    const res = await fetch('/api/tunnel/status');
    if (!res.ok) throw new ApiError(res.status, 'TUNNEL_STATUS_FAILED', 'Failed to retrieve tunnel status');
    return res.json();
  },

  async startTunnel(): Promise<{ success: boolean; publicUrl?: string }> {
    const res = await fetch('/api/tunnel/start', { method: 'POST' });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, err.code || 'TUNNEL_START_FAILED', err.error || 'Failed to start tunnel');
    }
    return res.json();
  },

  async stopTunnel(): Promise<{ success: boolean }> {
    const res = await fetch('/api/tunnel/stop', { method: 'POST' });
    if (!res.ok) {
      throw new ApiError(res.status, 'TUNNEL_STOP_FAILED', 'Failed to stop tunnel');
    }
    return res.json();
  },
};
