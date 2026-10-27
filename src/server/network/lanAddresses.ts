import os from 'os';

export interface NetworkDiscoveryResult {
  primaryAddress: string | null;
  candidateAddresses: string[];
  isOverridden: boolean;
  allInterfaces: Record<string, string[]>;
}

/**
 * Checks whether an IPv4 address is in a private network range (RFC 1918 + RFC 6598)
 */
export function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some(isNaN)) {
    return false;
  }

  const [b0, b1] = parts;

  // 10.0.0.0/8
  if (b0 === 10) return true;

  // 172.16.0.0/12 (172.16.0.0 to 172.31.255.255)
  if (b0 === 172 && b1 >= 16 && b1 <= 31) return true;

  // 192.168.0.0/16
  if (b0 === 192 && b1 === 168) return true;

  // 100.64.0.0/10 (Carrier-Grade NAT / Hotspots sometimes use this)
  if (b0 === 100 && b1 >= 64 && b1 <= 127) return true;

  return false;
}

/**
 * Interface names that are virtual, tunnel, or loopback interfaces on macOS / Linux
 */
const VIRTUAL_INTERFACE_REGEX = /^(lo|utun|awdl|llw|docker|vboxnet|vmnet|bridge|tun|tap|p2p|gif|stf)/i;

/**
 * Preferred Wi-Fi/Ethernet interface name patterns
 */
const PREFERRED_INTERFACE_REGEX = /^(en0|en1|wlan0|eth0|wl)/i;

/**
 * Discover reachable local network IPv4 addresses
 */
export function getLanAddresses(
  customInterfaces?: NodeJS.Dict<os.NetworkInterfaceInfo[]>,
  ipOverride?: string,
): NetworkDiscoveryResult {
  if (ipOverride && isPrivateIPv4(ipOverride)) {
    return {
      primaryAddress: ipOverride,
      candidateAddresses: [ipOverride],
      isOverridden: true,
      allInterfaces: { override: [ipOverride] },
    };
  }

  const interfaces = customInterfaces || os.networkInterfaces();
  const allInterfaces: Record<string, string[]> = {};
  const preferredCandidates: string[] = [];
  const otherCandidates: string[] = [];

  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs || VIRTUAL_INTERFACE_REGEX.test(name)) {
      continue;
    }

    const validIps: string[] = [];

    for (const info of addrs) {
      // Must be IPv4, not internal/loopback, and a private network address
      const isIPv4 = info.family === 'IPv4' || (info.family as unknown as number) === 4;
      if (!info.internal && isIPv4 && isPrivateIPv4(info.address)) {
        validIps.push(info.address);
        if (PREFERRED_INTERFACE_REGEX.test(name)) {
          preferredCandidates.push(info.address);
        } else {
          otherCandidates.push(info.address);
        }
      }
    }

    if (validIps.length > 0) {
      allInterfaces[name] = validIps;
    }
  }

  // Combine unique candidates with preferred first
  const candidateAddresses = Array.from(new Set([...preferredCandidates, ...otherCandidates]));
  const primaryAddress = candidateAddresses.length > 0 ? candidateAddresses[0] : null;

  return {
    primaryAddress,
    candidateAddresses,
    isOverridden: false,
    allInterfaces,
  };
}
