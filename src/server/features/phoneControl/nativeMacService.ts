import { exec, execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';

const execAsync = promisify(exec);

class NativeMacService {
  private binPath: string;
  private hasBinary: boolean = false;

  constructor() {
    this.binPath = path.resolve(process.cwd(), 'bin', 'mac_input');
    this.hasBinary = fs.existsSync(this.binPath);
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
   * Move Mouse Cursor relative to current position
   */
  public moveMouse(dx: number, dy: number): void {
    if (process.platform !== 'darwin' || !this.hasBinary) return;
    execFile(this.binPath, ['move', dx.toString(), dy.toString()], () => {});
  }

  /**
   * Click Mouse Button
   */
  public clickMouse(button: 'left' | 'right' | 'double'): void {
    if (process.platform !== 'darwin' || !this.hasBinary) return;
    execFile(this.binPath, ['click', button], () => {});
  }

  /**
   * Scroll Mouse Wheel
   */
  public scrollMouse(dy: number): void {
    if (process.platform !== 'darwin' || !this.hasBinary) return;
    execFile(this.binPath, ['scroll', dy.toString()], () => {});
  }

  /**
   * Send Presentation / Navigation Key
   */
  public sendKey(key: 'left' | 'right' | 'space' | 'esc'): void {
    if (process.platform !== 'darwin' || !this.hasBinary) return;
    execFile(this.binPath, ['key', key], () => {});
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
