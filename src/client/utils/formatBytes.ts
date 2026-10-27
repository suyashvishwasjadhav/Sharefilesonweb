/**
 * Formats a byte number into human-readable string (B, KB, MB, GB, TB)
 * Uses standard decimal SI units (1 KB = 1000 B or 1024 B binary; standard in web file transfers)
 */
export function formatBytes(bytes: number, decimals = 1, binary = false): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';

  const k = binary ? 1024 : 1000;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = binary
    ? ['B', 'KiB', 'MiB', 'GiB', 'TiB']
    : ['B', 'KB', 'MB', 'GB', 'TB'];

  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const safeIndex = Math.min(i, sizes.length - 1);
  const value = bytes / Math.pow(k, safeIndex);

  return `${parseFloat(value.toFixed(dm))} ${sizes[safeIndex]}`;
}
