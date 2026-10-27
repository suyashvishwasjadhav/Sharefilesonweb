/**
 * Format bytes per second into human-readable speed in both MB/s and Mbps
 * 1 MB/s = 8 Mbps (Megabits per second, decimal: 1 MB = 1,000,000 bytes)
 */
export interface FormattedSpeed {
  mbpsText: string;
  mbsText: string;
  combinedText: string;
  megabytesPerSec: number;
  megabitsPerSec: number;
}

export function formatSpeed(bytesPerSec: number): FormattedSpeed {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) {
    return {
      mbpsText: '0 Mbps',
      mbsText: '0 MB/s',
      combinedText: '0 MB/s (0 Mbps)',
      megabytesPerSec: 0,
      megabitsPerSec: 0,
    };
  }

  // Decimal MB/s: 1 MB = 1,000,000 bytes
  const mbPerSec = bytesPerSec / 1_000_000;
  // Decimal Mbps: 1 byte = 8 bits
  const mbps = (bytesPerSec * 8) / 1_000_000;

  const mbsFormatted = mbPerSec >= 10 ? mbPerSec.toFixed(1) : mbPerSec >= 0.1 ? mbPerSec.toFixed(2) : mbPerSec.toFixed(3);
  const mbpsFormatted = mbps >= 10 ? mbps.toFixed(1) : mbps.toFixed(2);

  const mbsText = `${mbsFormatted} MB/s`;
  const mbpsText = `${mbpsFormatted} Mbps`;

  return {
    mbsText,
    mbpsText,
    combinedText: `${mbsText} • ${mbpsText}`,
    megabytesPerSec: mbPerSec,
    megabitsPerSec: mbps,
  };
}
