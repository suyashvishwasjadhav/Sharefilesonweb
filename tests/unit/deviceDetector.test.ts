import { describe, it, expect, vi, afterEach } from 'vitest';
import { detectDevice } from '../../src/client/utils/deviceDetector.js';

describe('deviceDetector (Phase 16)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('detects Apple iPhone from iOS user-agent', () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15',
      platform: 'iPhone',
      maxTouchPoints: 5,
    });
    const device = detectDevice();
    expect(device.deviceType).toBe('ios');
    expect(device.deviceName).toBe('Apple iPhone');
  });

  it('detects Apple iPad from iPad user-agent', () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15',
      platform: 'iPad',
      maxTouchPoints: 5,
    });
    const device = detectDevice();
    expect(device.deviceType).toBe('ios');
    expect(device.deviceName).toBe('Apple iPad');
  });

  it('detects Samsung Galaxy from Android Samsung user-agent', () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 Chrome/120.0 Mobile',
      platform: 'Linux armv8l',
      maxTouchPoints: 5,
    });
    const device = detectDevice();
    expect(device.deviceType).toBe('android');
    expect(device.deviceName).toBe('Samsung Galaxy');
  });

  it('detects Google Pixel from Android Pixel user-agent', () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36 Chrome/120.0 Mobile',
      platform: 'Linux aarch64',
      maxTouchPoints: 5,
    });
    const device = detectDevice();
    expect(device.deviceType).toBe('android');
    expect(device.deviceName).toBe('Google Pixel');
  });

  it('detects MacBook from macOS user-agent', () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0',
      platform: 'MacIntel',
      maxTouchPoints: 0,
    });
    const device = detectDevice();
    expect(device.deviceType).toBe('mac');
    expect(device.deviceName).toBe('MacBook');
  });

  it('detects Windows PC from Windows user-agent', () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0',
      platform: 'Win32',
      maxTouchPoints: 0,
    });
    const device = detectDevice();
    expect(device.deviceType).toBe('windows');
    expect(device.deviceName).toBe('Windows PC');
  });

  it('detects Linux PC from Linux desktop user-agent', () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0',
      platform: 'Linux x86_64',
      maxTouchPoints: 0,
    });
    const device = detectDevice();
    expect(device.deviceType).toBe('linux');
    expect(device.deviceName).toBe('Linux PC');
  });
});
