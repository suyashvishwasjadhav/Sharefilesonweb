import { describe, it, expect } from 'vitest';
import { formatBytes } from '../../src/client/utils/formatBytes.js';
import { formatSpeed } from '../../src/client/utils/formatSpeed.js';
import { formatDuration } from '../../src/client/utils/formatDuration.js';
import { formatFilename } from '../../src/client/utils/formatFilename.js';

describe('Client UI Formatters', () => {
  describe('formatBytes', () => {
    it('formats bytes accurately', () => {
      expect(formatBytes(0)).toBe('0 B');
      expect(formatBytes(500)).toBe('500 B');
      expect(formatBytes(1500)).toBe('1.5 KB');
      expect(formatBytes(10_000_000)).toBe('10 MB');
      expect(formatBytes(2_500_000_000)).toBe('2.5 GB');
    });

    it('handles binary flag when requested', () => {
      expect(formatBytes(1024, 0, true)).toBe('1 KiB');
      expect(formatBytes(1048576, 0, true)).toBe('1 MiB');
    });
  });

  describe('formatSpeed', () => {
    it('converts byte rates to MB/s and Mbps consistently', () => {
      // 0 bytes
      expect(formatSpeed(0).mbsText).toBe('0 MB/s');
      expect(formatSpeed(0).mbpsText).toBe('0 Mbps');

      // 1 MB/s = 1,000,000 bytes/sec -> 8 Mbps
      const speed1 = formatSpeed(1_000_000);
      expect(speed1.mbsText).toBe('1.00 MB/s');
      expect(speed1.mbpsText).toBe('8.00 Mbps');

      // 60 MB/s = 60,000,000 bytes/sec -> 480 Mbps
      const speed60 = formatSpeed(60_000_000);
      expect(speed60.mbsText).toBe('60.0 MB/s');
      expect(speed60.mbpsText).toBe('480.0 Mbps');
    });
  });

  describe('formatDuration', () => {
    it('formats durations into readable units', () => {
      expect(formatDuration(0)).toBe('0s');
      expect(formatDuration(42)).toBe('42s');
      expect(formatDuration(90)).toBe('1m 30s');
      expect(formatDuration(3665)).toBe('1h 1m 5s');
    });
  });

  describe('formatFilename', () => {
    it('leaves short names untouched', () => {
      expect(formatFilename('short.pdf', 24)).toBe('short.pdf');
    });

    it('middle truncates long names and preserves extension', () => {
      const longName = 'annual_financial_report_final_version_2026.pdf';
      const truncated = formatFilename(longName, 26);
      expect(truncated.endsWith('.pdf')).toBe(true);
      expect(truncated.includes('...')).toBe(true);
      expect(truncated.length).toBeLessThanOrEqual(26);
    });
  });
});
