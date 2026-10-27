/**
 * Builds the mobile pairing URL for a given LAN address and session token
 */
export function buildPairingUrl(
  lanIp: string,
  port: number,
  token: string,
  isHttps: boolean = false,
): string {
  // Strip protocol if accidentally included
  const cleanIp = lanIp.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const protocol = isHttps ? 'https' : 'http';
  const url = new URL(`${protocol}://${cleanIp}:${port}/join`);
  url.searchParams.set('token', token);
  return url.toString();
}
