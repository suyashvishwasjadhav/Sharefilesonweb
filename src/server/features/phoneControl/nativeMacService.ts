import { exec, execFile, spawn, ChildProcess } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { promisify } from 'util';

const execAsync = promisify(exec);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

class NativeMacService {
  private daemonProcess: ChildProcess | null = null;
  private binPath: string | null = null;

  constructor() {
    this.binPath = this.resolveBinaryPath();
    if (process.platform === 'darwin') {
      this.initDaemon();
    }
  }

  private resolveBinaryPath(): string | null {
    const candidatePaths = [
      path.resolve(process.cwd(), 'bin', 'mac_input'),
      path.resolve(__dirname, '../../../../bin/mac_input'),
      path.resolve(__dirname, '../../../bin/mac_input'),
      path.resolve(__dirname, '../../bin/mac_input'),
      '/Users/macm2/Downloads/idk/bin/mac_input',
    ];
    for (const p of candidatePaths) {
      if (fs.existsSync(p)) return p;
    }
    return null;
  }

  private initDaemon(): void {
    if (!this.binPath && !this.resolveBinaryPath()) return;
    const bin = this.binPath || this.resolveBinaryPath();
    if (!bin) return;

    try {
      this.daemonProcess = spawn(bin, ['daemon'], {
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      this.daemonProcess.on('exit', () => {
        this.daemonProcess = null;
      });

      this.daemonProcess.on('error', () => {
        this.daemonProcess = null;
      });
    } catch (err) {
      console.warn('[NativeMacService] Failed to spawn mac_input daemon:', err);
      this.daemonProcess = null;
    }
  }

  private sendDaemonCommand(cmd: string): void {
    if (process.platform !== 'darwin') return;

    if (!this.daemonProcess || this.daemonProcess.killed || !this.daemonProcess.stdin?.writable) {
      this.initDaemon();
    }

    if (this.daemonProcess && this.daemonProcess.stdin?.writable) {
      this.daemonProcess.stdin.write(`${cmd}\n`);
    } else {
      // Fallback to one-shot execFile
      const bin = this.binPath || this.resolveBinaryPath();
      if (!bin) return;
      const parts = cmd.split(' ');
      execFile(bin, parts, () => {});
    }
  }

  /**
   * Lock Host Machine Screen (macOS / Windows / Linux)
   */
  public async lockScreen(): Promise<{ success: boolean; error?: string }> {
    const platform = process.platform;
    try {
      if (platform === 'darwin') {
        try {
          // Method 1: macOS official native SACLockScreenImmediate (login.framework)
          await execAsync(
            'python3 -c "import ctypes; ctypes.cdll.LoadLibrary(\'/System/Library/PrivateFrameworks/login.framework/Versions/Current/login\').SACLockScreenImmediate()"'
          );
          return { success: true };
        } catch {
          // Method 2: Fallback to display sleep
          await execAsync('/usr/bin/pmset displaysleepnow');
          return { success: true };
        }
      }
      if (platform === 'win32') {
        await execAsync('rundll32.exe user32.dll,LockWorkStation');
        return { success: true };
      }
      if (platform === 'linux') {
        await execAsync('loginctl lock-session || xdg-screensaver lock');
        return { success: true };
      }
      return { success: false, error: `Unsupported OS: ${platform}` };
    } catch (err) {
      console.warn('[NativeMacService] Lock screen error:', err);
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  /**
   * Move Mouse Cursor relative to current position (0ms daemon latency)
   */
  public moveMouse(dx: number, dy: number): void {
    this.sendDaemonCommand(`move ${dx} ${dy}`);
  }

  /**
   * Click Mouse Button
   */
  public clickMouse(button: 'left' | 'right' | 'double'): void {
    this.sendDaemonCommand(`click ${button}`);
  }

  /**
   * Scroll Mouse Wheel
   */
  public scrollMouse(dy: number): void {
    this.sendDaemonCommand(`scroll ${dy}`);
  }

  /**
   * Send Presentation / Navigation Key
   */
  public sendKey(key: 'left' | 'right' | 'space' | 'esc'): void {
    this.sendDaemonCommand(`key ${key}`);
  }

  /**
   * Request macOS Accessibility authorization prompt
   */
  public promptAccessibility(): void {
    this.sendDaemonCommand('prompt_ax');
    if (process.platform === 'darwin') {
      exec('open "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"', () => {});
    }
  }

  /**
   * Attempt Native Screen Capture snapshot
   */
  public async captureScreen(): Promise<string | null> {
    if (process.platform !== 'darwin') return null;
    const tempFile = path.join('/tmp', `peek_${Date.now()}.jpg`);
    try {
      await execAsync(`/usr/sbin/screencapture -x -t jpg "${tempFile}"`);
      if (fs.existsSync(tempFile)) {
        const buffer = fs.readFileSync(tempFile);
        fs.unlinkSync(tempFile);
        return `data:image/jpeg;base64,${buffer.toString('base64')}`;
      }
      return null;
    } catch {
      if (fs.existsSync(tempFile)) {
        try { fs.unlinkSync(tempFile); } catch {}
      }
      return null;
    }
  }
}

export const nativeMacService = new NativeMacService();
