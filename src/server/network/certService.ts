import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

export interface SslCredentials {
  key: Buffer;
  cert: Buffer;
}

const CERTS_DIR = path.resolve(process.cwd(), 'certs');
const KEY_PATH = path.join(CERTS_DIR, 'key.pem');
const CERT_PATH = path.join(CERTS_DIR, 'cert.pem');

/**
 * Ensures SSL certificate and private key exist for offline HTTPS.
 * If not found, generates a self-signed certificate with SAN entries for localhost and LAN IP.
 */
export function getOrCreateCertificates(lanIp?: string): SslCredentials {
  if (!fs.existsSync(CERTS_DIR)) {
    fs.mkdirSync(CERTS_DIR, { recursive: true });
  }

  const hasExistingCerts = fs.existsSync(KEY_PATH) && fs.existsSync(CERT_PATH);

  if (!hasExistingCerts) {
    console.log('[CertService] Generating local self-signed SSL certificate for offline HTTPS...');

    const ipEntries = ['IP:127.0.0.1'];
    if (lanIp && lanIp !== '127.0.0.1') {
      ipEntries.push(`IP:${lanIp}`);
    }

    const sanList = ['DNS:localhost', ...ipEntries].join(',');

    try {
      execSync(
        `openssl req -x509 -newkey rsa:2048 -nodes -sha256 ` +
          `-subj "/CN=localsend-offline-lan" ` +
          `-addext "subjectAltName=${sanList}" ` +
          `-days 825 -keyout "${KEY_PATH}" -out "${CERT_PATH}"`,
        { stdio: 'pipe' },
      );
      console.log(`[CertService] Self-signed SSL certificate generated for ${sanList}`);
    } catch (err) {
      console.warn('[CertService] OpenSSL command failed, falling back to minimal keypair generation:', err);
      throw err;
    }
  }

  return {
    key: fs.readFileSync(KEY_PATH),
    cert: fs.readFileSync(CERT_PATH),
  };
}
