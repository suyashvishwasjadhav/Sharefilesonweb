import { describe, it, expect } from 'vitest';
import { isPrivateIPv4, getLanAddresses } from '../../src/server/network/lanAddresses.js';
import type { NetworkInterfaceInfo } from 'os';

describe('LAN Address Discovery', () => {
  it('correctly identifies private IPv4 ranges', () => {
    // 10.x.x.x
    expect(isPrivateIPv4('10.0.0.1')).toBe(true);
    expect(isPrivateIPv4('10.255.255.255')).toBe(true);

    // 172.16-31.x.x
    expect(isPrivateIPv4('172.16.0.1')).toBe(true);
    expect(isPrivateIPv4('172.31.255.254')).toBe(true);
    expect(isPrivateIPv4('172.32.0.1')).toBe(false);

    // 192.168.x.x
    expect(isPrivateIPv4('192.168.1.1')).toBe(true);
    expect(isPrivateIPv4('192.168.0.254')).toBe(true);

    // Public / invalid / loopback
    expect(isPrivateIPv4('8.8.8.8')).toBe(false);
    expect(isPrivateIPv4('127.0.0.1')).toBe(false);
    expect(isPrivateIPv4('1.1.1.1')).toBe(false);
    expect(isPrivateIPv4('invalid-ip')).toBe(false);
  });

  it('filters out loopback and virtual interfaces', () => {
    const mockInterfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = {
      lo0: [
        {
          address: '127.0.0.1',
          netmask: '255.0.0.0',
          family: 'IPv4',
          mac: '00:00:00:00:00:00',
          internal: true,
          cidr: '127.0.0.1/8',
        },
      ],
      utun0: [
        {
          address: '10.8.0.2',
          netmask: '255.255.255.0',
          family: 'IPv4',
          mac: '00:00:00:00:00:00',
          internal: false,
          cidr: '10.8.0.2/24',
        },
      ],
      en0: [
        {
          address: '192.168.1.50',
          netmask: '255.255.255.0',
          family: 'IPv4',
          mac: '02:00:00:00:00:00',
          internal: false,
          cidr: '192.168.1.50/24',
        },
      ],
    };

    const result = getLanAddresses(mockInterfaces);
    expect(result.primaryAddress).toBe('192.168.1.50');
    expect(result.candidateAddresses).toEqual(['192.168.1.50']);
    expect(result.isOverridden).toBe(false);
  });

  it('honors manual LAN IP override', () => {
    const result = getLanAddresses(undefined, '192.168.10.99');
    expect(result.primaryAddress).toBe('192.168.10.99');
    expect(result.isOverridden).toBe(true);
  });

  it('ignores invalid manual LAN IP override', () => {
    const result = getLanAddresses(
      {
        en0: [
          {
            address: '192.168.1.20',
            netmask: '255.255.255.0',
            family: 'IPv4',
            mac: '02:00:00:00:00:00',
            internal: false,
            cidr: '192.168.1.20/24',
          },
        ],
      },
      'not-a-valid-ip',
    );
    expect(result.primaryAddress).toBe('192.168.1.20');
    expect(result.isOverridden).toBe(false);
  });
});
