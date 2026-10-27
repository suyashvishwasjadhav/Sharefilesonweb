/**
 * Formats a duration in seconds into human-readable time (e.g. "45s", "2m 15s", "1h 10m")
 */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0s';

  const s = Math.round(seconds);
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const remainingSec = s % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m ${remainingSec}s`;
  }
  if (minutes > 0) {
    return `${minutes}m ${remainingSec}s`;
  }
  return `${remainingSec}s`;
}
