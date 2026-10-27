import type { DeviceInfo } from '../../shared/socketTypes.js';

/**
 * Detects device name and operating system type from browser environment.
 */
export function detectDevice(): {
  deviceName: string;
  deviceType: DeviceInfo['deviceType'];
} {
  if (typeof navigator === 'undefined') {
    return { deviceName: 'Unknown Device', deviceType: 'browser' };
  }

  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';

  // iOS detection
  if (/iPad|iPhone|iPod/.test(ua) || (platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    if (/iPad/.test(ua) || (platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
      return { deviceName: 'Apple iPad', deviceType: 'ios' };
    }
    return { deviceName: 'Apple iPhone', deviceType: 'ios' };
  }

  // Android detection with common OEM detection
  if (/Android/i.test(ua)) {
    let brand = 'Android Phone';
    if (/Samsung|SM-|GT-/i.test(ua)) {
      brand = 'Samsung Galaxy';
    } else if (/Pixel/i.test(ua)) {
      brand = 'Google Pixel';
    } else if (/OnePlus/i.test(ua)) {
      brand = 'OnePlus Phone';
    } else if (/Xiaomi|Redmi|POCO/i.test(ua)) {
      brand = 'Xiaomi Phone';
    } else if (/OPPO|CPH/i.test(ua)) {
      brand = 'Oppo Phone';
    } else if (/vivo/i.test(ua)) {
      brand = 'Vivo Phone';
    }
    return { deviceName: brand, deviceType: 'android' };
  }

  // macOS detection
  if (/Macintosh|MacIntel|MacPPC|Mac68K/i.test(ua)) {
    return { deviceName: 'MacBook', deviceType: 'mac' };
  }

  // Windows detection
  if (/Win32|Win64|Windows/i.test(ua)) {
    return { deviceName: 'Windows PC', deviceType: 'windows' };
  }

  // Linux detection
  if (/Linux/i.test(ua)) {
    return { deviceName: 'Linux PC', deviceType: 'linux' };
  }

  return { deviceName: 'Web Browser', deviceType: 'browser' };
}
