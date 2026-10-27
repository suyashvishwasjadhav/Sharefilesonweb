import { Router, type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import busboy from 'busboy';
import { env } from '../config/env.js';

export const mediaRouter = Router();

// Cache synthesized demo buffer in memory
let cachedDemoWav: Buffer | null = null;

function generateAmbientWavBuffer(durationSeconds = 6): Buffer {
  const sampleRate = 22050;
  const numSamples = sampleRate * durationSeconds;
  const dataSize = numSamples * 2; // 16-bit mono
  const buffer = Buffer.alloc(44 + dataSize);

  // RIFF header
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);

  // fmt subchunk
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // Subchunk1Size
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // Mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28); // ByteRate
  buffer.writeUInt16LE(2, 32); // BlockAlign
  buffer.writeUInt16LE(16, 34); // BitsPerSample

  // data subchunk
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  // Warm chord frequencies: C4 (261.63), E4 (329.63), G4 (392.00), B4 (493.88)
  const freqs = [261.63, 329.63, 392.00, 493.88];

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;

    // Smooth envelope: 0.5s fade in, long decay
    const envelope = Math.min(1, t / 0.5) * Math.exp(-t / 2.5);

    // Sum chord harmonics with gentle vibrato
    let sample = 0;
    for (const f of freqs) {
      sample += Math.sin(2 * Math.PI * f * t);
    }
    sample = (sample / freqs.length) * envelope * 0.7;

    const int16 = Math.max(-32768, Math.min(32767, Math.floor(sample * 32767)));
    buffer.writeInt16LE(int16, 44 + i * 2);
  }

  return buffer;
}

/**
 * GET /api/media/demo.wav
 * Serves a clean, self-hosted offline ambient audio chime
 */
mediaRouter.get('/media/demo.wav', (_req: Request, res: Response) => {
  if (!cachedDemoWav) {
    cachedDemoWav = generateAmbientWavBuffer(6);
  }

  res.setHeader('Content-Type', 'audio/wav');
  res.setHeader('Content-Length', cachedDemoWav.length);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.setHeader('Accept-Ranges', 'bytes');
  res.send(cachedDemoWav);
});

const mediaDir = path.join(env.STORAGE_DIR, 'media');
if (!fs.existsSync(mediaDir)) {
  fs.mkdirSync(mediaDir, { recursive: true });
}

const MIME_MAP: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
};

/**
 * POST /api/media/upload
 * Allows uploading audio or video files for synchronized cross-device playback
 */
mediaRouter.post('/media/upload', (req: Request, res: Response) => {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('multipart/form-data')) {
    res.status(400).json({ error: 'Expected multipart/form-data' });
    return;
  }

  const bb = busboy({ headers: req.headers, limits: { fileSize: 500 * 1024 * 1024 } }); // 500MB limit
  let uploadedFilename = '';
  let originalName = '';
  let detectedMime = '';
  let writeError: Error | null = null;
  let activeWrites = 0;
  let isFinished = false;

  const tryRespond = () => {
    if (!isFinished || activeWrites > 0) return;
    if (writeError) {
      res.status(500).json({ error: 'Failed to save media file', details: String(writeError) });
      return;
    }
    if (!uploadedFilename) {
      res.status(400).json({ error: 'No media file provided' });
      return;
    }

    const mediaUrl = `/api/media/stream/${uploadedFilename}`;
    res.json({
      success: true,
      mediaUrl,
      fileName: originalName,
      fileType: detectedMime,
    });
  };

  bb.on('file', (_name, fileStream, info) => {
    activeWrites++;
    const safeName = info.filename || 'media';
    originalName = safeName;
    detectedMime = info.mimeType;
    const ext = path.extname(safeName).toLowerCase() || '.mp3';
    const safeBase = safeName.replace(/[^a-zA-Z0-9_-]/g, '_');
    uploadedFilename = `media_${Date.now()}_${safeBase}${ext}`;
    const destination = path.join(mediaDir, uploadedFilename);

    const writeStream = fs.createWriteStream(destination);
    fileStream.pipe(writeStream);

    writeStream.on('finish', () => {
      activeWrites--;
      tryRespond();
    });

    writeStream.on('error', (err) => {
      writeError = err;
      activeWrites--;
      tryRespond();
    });
  });

  bb.on('error', (err) => {
    res.status(500).json({ error: 'Upload failed', details: String(err) });
  });

  bb.on('finish', () => {
    isFinished = true;
    tryRespond();
  });

  req.pipe(bb);
});

/**
 * GET /api/media/stream/:filename
 * Streams uploaded video or audio with HTTP 206 Partial Content range seeking
 */
mediaRouter.get('/media/stream/:filename', (req: Request, res: Response) => {
  const filename = path.basename(req.params.filename);
  const filePath = path.join(mediaDir, filename);

  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Media file not found' });
    return;
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const ext = path.extname(filename).toLowerCase();
  const contentType = MIME_MAP[ext] || 'application/octet-stream';

  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = isNaN(parseInt(parts[0], 10)) ? 0 : parseInt(parts[0], 10);
    let end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    if (isNaN(end) || end >= fileSize) {
      end = fileSize - 1;
    }

    if (start >= fileSize || start < 0 || start > end) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }

    const chunkSize = end - start + 1;
    const fileStream = fs.createReadStream(filePath, { start, end });

    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': contentType,
    });

    fileStream.pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
    });

    fs.createReadStream(filePath).pipe(res);
  }
});

