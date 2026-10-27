import http from 'http';
import https from 'https';
import { createApp } from './app.js';
import { createSocketServer } from './sockets/socketServer.js';
import { cleanupService } from './services/cleanupService.js';
import { env } from './config/env.js';
import { getLanAddresses } from './network/lanAddresses.js';
import { getOrCreateCertificates } from './network/certService.js';

const app = createApp();

const lanResult = getLanAddresses(undefined, env.LAN_IP_OVERRIDE);
const primaryLanIp = lanResult.primaryAddress || '127.0.0.1';

let server: http.Server | https.Server;
let isHttps = false;

if (env.USE_HTTPS && env.NODE_ENV !== 'test') {
  try {
    const creds = getOrCreateCertificates(primaryLanIp);
    server = https.createServer({ key: creds.key, cert: creds.cert }, app);
    isHttps = true;
    app.set('isHttps', true);
  } catch (err) {
    console.warn('[Server] Failed to initialize HTTPS with local certs, falling back to HTTP:', err);
    server = http.createServer(app);
    app.set('isHttps', false);
  }
} else {
  server = http.createServer(app);
  app.set('isHttps', false);
}

const io = createSocketServer(server);
app.set('io', io);

const scheme = isHttps ? 'https' : 'http';

server.listen(env.PORT, env.HOST, () => {
  console.log('\n======================================================');
  console.log('       LocalSend Web — Offline Local File Transfer    ');
  console.log('======================================================');
  console.log(`[Status]  Server running in ${env.NODE_ENV.toUpperCase()} mode (${scheme.toUpperCase()})`);
  console.log(`[Local]   ${scheme}://localhost:${env.PORT}`);

  if (lanResult.primaryAddress) {
    console.log(`[LAN]     ${scheme}://${lanResult.primaryAddress}:${env.PORT}`);
    if (lanResult.isOverridden) {
      console.log('          (Set via LAN_IP_OVERRIDE environment variable)');
    }
  } else {
    console.warn('[LAN]     [!] No private LAN IPv4 address detected.');
    console.warn('          Make sure your Mac is connected to Wi-Fi or a hotspot.');
  }

  if (lanResult.candidateAddresses.length > 1) {
    console.log('[Info]    Other reachable network addresses:');
    for (const ip of lanResult.candidateAddresses.slice(1)) {
      console.log(`          ${scheme}://${ip}:${env.PORT}`);
    }
  }

  if (isHttps) {
    console.log('[Security] Offline Local HTTPS enabled (Self-Signed SSL)');
    console.log('          Full mobile camera and microphone streaming unlocked!');
  }

  console.log('======================================================\n');

  // Start background storage retention sweeps
  cleanupService.start();
});

async function handleShutdown(signal: string) {
  console.log(`\n[LocalSend Server] Received ${signal}, closing server and cleaning up...`);
  await cleanupService.cleanupAllOnShutdown();
  io.close(() => {
    server.close(() => {
      console.log('[LocalSend Server] Server closed cleanly.');
      process.exit(0);
    });
  });
}

process.on('SIGINT', () => handleShutdown('SIGINT'));
process.on('SIGTERM', () => handleShutdown('SIGTERM'));
