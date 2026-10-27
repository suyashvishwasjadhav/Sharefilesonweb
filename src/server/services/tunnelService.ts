import { spawn, execSync, type ChildProcess } from 'child_process';
import { env } from '../config/env.js';

export interface TunnelState {
  active: boolean;
  publicUrl: string | null;
  isStarting: boolean;
  error?: string;
  cloudflaredAvailable: boolean;
}

export class TunnelService {
  private process: ChildProcess | null = null;
  private publicUrl: string | null = null;
  private isStarting = false;
  private lastError: string | null = null;
  private binaryPath: string | null = null;
  private lastActivityTime = Date.now();
  private idleTimeoutMs: number = env.TUNNEL_IDLE_TIMEOUT_MS;
  private idleWatchdogInterval: NodeJS.Timeout | null = null;
  private stateChangeListeners: Array<(state: TunnelState) => void> = [];

  constructor() {
    this.detectCloudflaredPath();
  }

  /**
   * Subscribe to tunnel state changes (e.g. idle collapse, start, stop)
   */
  public onStateChange(listener: (state: TunnelState) => void): () => void {
    this.stateChangeListeners.push(listener);
    return () => {
      this.stateChangeListeners = this.stateChangeListeners.filter((l) => l !== listener);
    };
  }

  private notifyListeners(): void {
    const state = this.getStatus();
    for (const listener of this.stateChangeListeners) {
      try {
        listener(state);
      } catch (err) {
        console.error('[TunnelService] Error notifying state listener:', err);
      }
    }
  }

  /**
   * Record network/transfer activity to reset the idle countdown
   */
  public recordActivity(): void {
    this.lastActivityTime = Date.now();
  }

  /**
   * Configure idle timeout duration (useful for tests)
   */
  public setIdleTimeout(ms: number): void {
    this.idleTimeoutMs = ms;
  }

  /**
   * Get remaining idle seconds before auto-collapse
   */
  public getIdleTimeRemaining(): number {
    const elapsed = Date.now() - this.lastActivityTime;
    return Math.max(0, Math.ceil((this.idleTimeoutMs - elapsed) / 1000));
  }

  private startIdleWatchdog(): void {
    this.stopIdleWatchdog();
    this.idleWatchdogInterval = setInterval(async () => {
      if (this.getStatus().active) {
        const elapsed = Date.now() - this.lastActivityTime;
        if (elapsed >= this.idleTimeoutMs) {
          console.log(
            `[TunnelService] Idle timeout reached (${Math.round(
              this.idleTimeoutMs / 1000,
            )}s with no activity). Collapsing tunnel and reverting to Local Wi-Fi.`,
          );
          await this.stopTunnel();
        }
      }
    }, 2000); // Check every 2 seconds
    if (this.idleWatchdogInterval.unref) {
      this.idleWatchdogInterval.unref();
    }
  }

  private stopIdleWatchdog(): void {
    if (this.idleWatchdogInterval) {
      clearInterval(this.idleWatchdogInterval);
      this.idleWatchdogInterval = null;
    }
  }

  /**
   * Detect cloudflared executable path on this host
   */
  public detectCloudflaredPath(): string | null {
    if (this.binaryPath) return this.binaryPath;

    // Check custom path in process.env
    if (process.env.CLOUDFLARED_PATH) {
      this.binaryPath = process.env.CLOUDFLARED_PATH;
      return this.binaryPath;
    }

    const candidatePaths = [
      '/opt/homebrew/bin/cloudflared',
      '/usr/local/bin/cloudflared',
      '/usr/bin/cloudflared',
    ];

    for (const p of candidatePaths) {
      try {
        execSync(`test -x "${p}"`, { stdio: 'ignore' });
        this.binaryPath = p;
        return p;
      } catch {
        // Continue searching
      }
    }

    try {
      const detected = execSync('which cloudflared', { encoding: 'utf8' }).trim();
      if (detected) {
        this.binaryPath = detected;
        return detected;
      }
    } catch {
      // Not installed in PATH
    }

    return null;
  }

  public isAvailable(): boolean {
    return this.detectCloudflaredPath() !== null;
  }

  public getStatus(): TunnelState {
    return {
      active: this.process !== null && this.publicUrl !== null,
      publicUrl: this.publicUrl,
      isStarting: this.isStarting,
      error: this.lastError || undefined,
      cloudflaredAvailable: this.isAvailable(),
    };
  }

  /**
   * Start a quick tunnel for the local port
   */
  public async startTunnel(port: number = env.PORT): Promise<{ success: boolean; publicUrl?: string; error?: string }> {
    if (this.process && this.publicUrl) {
      return { success: true, publicUrl: this.publicUrl };
    }

    const binary = this.detectCloudflaredPath();
    if (!binary) {
      const err = 'cloudflared executable not found. Install it via "brew install cloudflared" to enable Internet Mode.';
      this.lastError = err;
      return { success: false, error: err };
    }

    this.isStarting = true;
    this.lastError = null;

    return new Promise((resolve) => {
      let resolved = false;

      const timeout = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          this.isStarting = false;
          this.lastError = 'Cloudflare Tunnel startup timed out after 15 seconds.';
          this.stopTunnel();
          resolve({ success: false, error: this.lastError });
        }
      }, 15000);

      try {
        const isHttpsLocal = env.USE_HTTPS && env.NODE_ENV !== 'test';
        const tunnelArgs = isHttpsLocal
          ? ['tunnel', '--no-tls-verify', '--url', `https://127.0.0.1:${port}`]
          : ['tunnel', '--url', `http://127.0.0.1:${port}`];

        const proc = spawn(binary, tunnelArgs, {
          stdio: ['ignore', 'pipe', 'pipe'],
        });

        this.process = proc;

        const onData = (chunk: Buffer) => {
          const text = chunk.toString();
          // Look for: https://[a-zA-Z0-9-]+\.trycloudflare\.com
          const match = text.match(/https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/);
          if (match && !resolved) {
            resolved = true;
            clearTimeout(timeout);
            this.publicUrl = match[0];
            this.lastActivityTime = Date.now();
            this.startIdleWatchdog();
            this.notifyListeners();
            resolve({ success: true, publicUrl: this.publicUrl });
          }
        };

        proc.stdout?.on('data', onData);
        proc.stderr?.on('data', onData);

        proc.on('error', (err) => {
          if (!resolved) {
            resolved = true;
            clearTimeout(timeout);
            this.isStarting = false;
            this.lastError = err.message;
            this.process = null;
            this.publicUrl = null;
            this.notifyListeners();
            resolve({ success: false, error: err.message });
          }
        });

        proc.on('close', (code) => {
          console.log(`[TunnelService] Cloudflare process exited with code ${code}`);
          this.process = null;
          this.publicUrl = null;
          this.isStarting = false;
          this.stopIdleWatchdog();
          this.notifyListeners();
          if (!resolved) {
            resolved = true;
            clearTimeout(timeout);
            this.lastError = `cloudflared exited unexpectedly with code ${code}`;
            resolve({ success: false, error: this.lastError });
          }
        });
      } catch (err) {
        clearTimeout(timeout);
        this.isStarting = false;
        this.lastError = err instanceof Error ? err.message : 'Failed to spawn cloudflared';
        this.notifyListeners();
        resolve({ success: false, error: this.lastError });
      }
    });
  }

  /**
   * Stop the active tunnel process
   */
  public async stopTunnel(): Promise<void> {
    this.stopIdleWatchdog();
    this.isStarting = false;
    this.publicUrl = null;

    if (this.process) {
      const proc = this.process;
      this.process = null;
      try {
        proc.kill('SIGTERM');
        // Fallback kill after 1s if still alive
        setTimeout(() => {
          try {
            if (!proc.killed) proc.kill('SIGKILL');
          } catch {
            // Already dead
          }
        }, 1000);
      } catch (e) {
        console.warn('[TunnelService] Failed to cleanly kill cloudflared:', e);
      }
    }

    console.log('[TunnelService] Cloudflare Tunnel stopped. Returned to Local Wi-Fi.');
    this.notifyListeners();
  }
}

export const tunnelService = new TunnelService();
