import { describe, it, expect } from 'vitest';
import { sanitizeFilename, FileStorageService } from '../../src/server/services/fileStorageService.js';
import path from 'path';
import os from 'os';

describe('FileStorageService & Filename Sanitization', () => {
  it('neutralizes path traversal attempts', () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFilename('..\\..\\windows\\system32\\cmd.exe')).toBe('cmd.exe');
    expect(sanitizeFilename('/var/log/system.log')).toBe('system.log');
  });

  it('strips null bytes and dangerous control characters', () => {
    expect(sanitizeFilename('my\x00malicious\x1Ffile.txt')).toBe('my_malicious_file.txt');
    expect(sanitizeFilename('photo<script>.png')).toBe('photo_script_.png');
    expect(sanitizeFilename('weird:name|file?*.jpg')).toBe('weird_name_file__.jpg');
  });

  it('safely handles Windows reserved device names', () => {
    expect(sanitizeFilename('CON')).toBe('file_CON');
    expect(sanitizeFilename('aux.txt')).toBe('file_aux.txt');
    expect(sanitizeFilename('NUL.tar.gz')).toBe('file_NUL.tar.gz');
  });

  it('provides safe fallback for empty or whitespace-only names', () => {
    expect(sanitizeFilename('')).toBe('unnamed_file');
    expect(sanitizeFilename('   ')).toBe('unnamed_file');
    expect(sanitizeFilename('...')).toBe('unnamed_file');
  });

  it('truncates oversized filenames preserving extension', () => {
    const longBase = 'a'.repeat(300);
    const sanitized = sanitizeFilename(`${longBase}.pdf`);
    expect(sanitized.length).toBeLessThanOrEqual(255);
    expect(sanitized.endsWith('.pdf')).toBe(true);
  });

  it('checks disk space availability', async () => {
    const tempDir = path.join(os.tmpdir(), `localsend_test_${Date.now()}`);
    const service = new FileStorageService(tempDir);
    const hasSpace = await service.hasSufficientDiskSpace(1024 * 1024); // 1 MB
    expect(typeof hasSpace).toBe('boolean');
    expect(hasSpace).toBe(true);
  });
});
