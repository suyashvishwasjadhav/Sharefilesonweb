import { Router, type Request, type Response } from 'express';
import fs from 'fs';
import busboy from 'busboy';
import { transferService } from '../services/transferService.js';
import { fileStorageService } from '../services/fileStorageService.js';
import { sessionService } from '../services/sessionService.js';
import { tunnelService } from '../services/tunnelService.js';
import { env } from '../config/env.js';
import { getSocketServer } from '../sockets/socketServer.js';
import {
  TransferOfferRequestSchema,
  type TransferOfferResponse,
  type TransferStatusResponse,
  type ApiErrorResponse,
} from '../../shared/apiTypes.js';

export const transferRouter = Router();

/**
 * POST /api/transfers/offer
 * Register a new transfer offer
 */
transferRouter.post(
  '/transfers/offer',
  async (req: Request, res: Response<TransferOfferResponse | ApiErrorResponse>) => {
    const parseResult = TransferOfferRequestSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: 'Invalid file transfer offer payload',
        code: 'VALIDATION_ERROR',
        details: parseResult.error.format(),
      });
    }

    const { sessionId, token, fileName, fileSize, fileType } = parseResult.data;

    // Verify active session for transfer offer
    if (!sessionService.isSessionActive(sessionId, token)) {
      return res.status(403).json({
        error: 'Invalid, expired, or revoked session token',
        code: 'UNAUTHORIZED_SESSION',
      });
    }

    // Record tunnel activity
    tunnelService.recordActivity();

    // Check file size limits: 2 GB cap in Internet Mode to protect host bandwidth, otherwise local limit (20 GB)
    const isInternetMode = tunnelService.getStatus().active;
    const maxAllowedBytes = isInternetMode ? env.PUBLIC_MAX_FILE_SIZE_BYTES : env.MAX_FILE_SIZE_BYTES;

    if (fileSize > maxAllowedBytes) {
      if (isInternetMode) {
        return res.status(413).json({
          error: 'File size exceeds the 2 GB maximum limit for Internet Mode transfers to prevent host bandwidth exhaustion.',
          code: 'FILE_TOO_LARGE_FOR_INTERNET',
        });
      }
      return res.status(413).json({
        error: `File size exceeds the maximum allowed limit of ${Math.round(env.MAX_FILE_SIZE_BYTES / (1024 * 1024 * 1024))} GB`,
        code: 'FILE_TOO_LARGE',
      });
    }

    // Check disk space availability
    const hasSpace = await fileStorageService.hasSufficientDiskSpace(fileSize);
    if (!hasSpace) {
      return res.status(507).json({
        error: 'Insufficient disk space available on host Mac to receive this file',
        code: 'INSUFFICIENT_STORAGE',
      });
    }

    // Create transfer record
    const transfer = transferService.createTransferOffer({
      sessionId,
      fileName,
      fileSize,
      fileType,
    });

    // Auto-accept if offer was initiated by sender
    transferService.acceptTransfer(transfer.transferId);

    res.status(201).json({
      transferId: transfer.transferId,
      status: transfer.status,
      uploadToken: transfer.uploadToken,
    });
  },
);

/**
 * POST /api/transfers/:id/upload
 * Stream incoming file bytes directly to disk
 */
transferRouter.post('/transfers/:id/upload', async (req: Request, res: Response) => {
  const { id: transferId } = req.params;
  const authHeader = req.headers.authorization;
  const token = (req.query.token as string) || (authHeader ? authHeader.replace(/^Bearer\s+/i, '') : '');

  if (!token || !transferService.verifyUploadAuth(transferId, token)) {
    return res.status(401).json({
      error: 'Unauthorized upload token',
      code: 'UNAUTHORIZED_UPLOAD',
    });
  }

  const transfer = transferService.getTransfer(transferId);
  if (!transfer) {
    return res.status(404).json({ error: 'Transfer not found', code: 'TRANSFER_NOT_FOUND' });
  }

  // Ensure storage directory for this transfer exists
  const transferDir = fileStorageService.getTransferDir(transferId);
  await fs.promises.mkdir(transferDir, { recursive: true });

  req.socket?.setNoDelay(true);
  res.socket?.setNoDelay(true);

  const destinationPath = transfer.filePath;
  const writeStream = fs.createWriteStream(destinationPath, { highWaterMark: 4 * 1024 * 1024 });
  transferService.markUploadStarted(transferId);

  let bytesWritten = 0;
  let hasAborted = false;

  const cleanupPartial = async () => {
    if (!hasAborted) {
      hasAborted = true;
      writeStream.destroy();
      await fileStorageService.deleteTransferFiles(transferId);
      transferService.markTransferFailed(transferId, 'Upload aborted');
    }
  };

  let hasHandledCompletion = false;

  const onUploadSuccess = () => {
    if (hasHandledCompletion || hasAborted) return;
    hasHandledCompletion = true;

    transferService.markUploadReady(transferId, bytesWritten);
    const downloadUrl = `/api/transfers/${transferId}/download?token=${transfer.downloadToken}`;

    // Broadcast transfer:ready over Socket.IO to the session room so the phone receives the download notification
    const io =
      (req.app?.get('io') as ReturnType<typeof getSocketServer>) || getSocketServer();
    if (io && transfer.sessionId) {
      console.log(
        `[Socket] Transfer ${transferId} ready on disk, notifying session:${transfer.sessionId} for "${transfer.fileName}"`,
      );
      io.to(`session:${transfer.sessionId}`).emit('transfer:ready', {
        transferId,
        downloadUrl,
        downloadToken: transfer.downloadToken,
        fileMetadata: {
          transferId,
          sessionId: transfer.sessionId,
          fileName: transfer.originalFileName || transfer.fileName,
          fileSize: bytesWritten || transfer.fileSize,
          fileType: transfer.fileType,
        },
      });
    }

    res.json({
      transferId,
      status: 'ready',
      bytesWritten,
      downloadUrl,
      downloadToken: transfer.downloadToken,
    });
  };

  req.on('aborted', cleanupPartial);
  req.on('error', cleanupPartial);

  tunnelService.recordActivity();
  const isInternetMode = tunnelService.getStatus().active;
  const maxAllowedBytes = isInternetMode ? env.PUBLIC_MAX_FILE_SIZE_BYTES : env.MAX_FILE_SIZE_BYTES;
  const contentLength = parseInt(req.headers['content-length'] || '', 10);
  if (!isNaN(contentLength) && contentLength > maxAllowedBytes) {
    return res.status(413).json({
      error: isInternetMode
        ? 'File size exceeds 2 GB limit for Internet Mode'
        : 'File size limit exceeded',
      code: isInternetMode ? 'FILE_TOO_LARGE_FOR_INTERNET' : 'FILE_TOO_LARGE',
    });
  }

  const contentType = req.headers['content-type'] || '';
  if (contentType.includes('multipart/form-data')) {
    // Multipart stream via Busboy
    const bb = busboy({ headers: req.headers, limits: { fileSize: maxAllowedBytes } });

    bb.on('file', (_name, fileStream) => {
      fileStream.on('data', (chunk: Buffer) => {
        bytesWritten += chunk.length;
        if (bytesWritten > maxAllowedBytes) {
          fileStream.resume();
          cleanupPartial();
          res.status(413).json({
            error: isInternetMode
              ? 'File size exceeds 2 GB limit for Internet Mode'
              : 'File size limit exceeded',
            code: isInternetMode ? 'FILE_TOO_LARGE_FOR_INTERNET' : 'FILE_TOO_LARGE',
          });
        }
      });

      fileStream.pipe(writeStream);
    });

    writeStream.on('finish', () => {
      bytesWritten = writeStream.bytesWritten || bytesWritten;
      onUploadSuccess();
    });

    bb.on('finish', () => {
      setTimeout(() => {
        bytesWritten = writeStream.bytesWritten || bytesWritten;
        onUploadSuccess();
      }, 50);
    });

    bb.on('error', (err) => {
      cleanupPartial();
      res.status(500).json({ error: 'Upload stream processing error', details: String(err) });
    });

    req.pipe(bb);
  } else {
    // Zero-overhead direct pipe from TCP socket straight to disk without V8 Buffer allocations
    writeStream.on('finish', () => {
      bytesWritten = writeStream.bytesWritten || bytesWritten;
      onUploadSuccess();
    });

    writeStream.on('error', (err) => {
      cleanupPartial();
      res.status(500).json({ error: 'Failed to write file to disk', details: String(err) });
    });

    req.pipe(writeStream);
  }
});

/**
 * GET /api/transfers/:id/download
 * Stream file to receiving browser with HTTP Range support
 */
transferRouter.get('/transfers/:id/download', async (req: Request, res: Response) => {
  tunnelService.recordActivity();
  const { id: transferId } = req.params;
  const token = req.query.token as string;

  if (!token || !transferService.verifyDownloadAuth(transferId, token)) {
    return res.status(401).json({
      error: 'Invalid or missing download authorization token',
      code: 'UNAUTHORIZED_DOWNLOAD',
    });
  }

  const transfer = transferService.getTransfer(transferId);
  if (!transfer || !fs.existsSync(transfer.filePath)) {
    return res.status(404).json({
      error: 'File not found or has already expired',
      code: 'FILE_NOT_FOUND',
    });
  }

  try {
    const stats = await fs.promises.stat(transfer.filePath);
    const totalSize = stats.size;
    const range = req.headers.range;

    // Safe sanitized filename encoding (RFC 6266 & RFC 5987)
    const sanitized = transfer.fileName;
    const encoded = encodeURIComponent(transfer.originalFileName);
    const disposition = `attachment; filename="${sanitized}"; filename*=UTF-8''${encoded}`;

    res.setHeader('Content-Disposition', disposition);
    res.setHeader('Content-Type', transfer.fileType || 'application/octet-stream');
    res.setHeader('Accept-Ranges', 'bytes');

    req.socket?.setNoDelay(true);
    res.socket?.setNoDelay(true);

    if (range) {
      // Parse Range header (e.g. "bytes=0-1024" or "bytes=1024-")
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : totalSize - 1;

      if (isNaN(start) || isNaN(end) || start > end || start >= totalSize || end >= totalSize) {
        res.setHeader('Content-Range', `bytes */${totalSize}`);
        return res.status(416).json({
          error: 'Requested range not satisfiable',
          code: 'INVALID_RANGE',
        });
      }

      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      res.setHeader('Content-Length', chunkSize);

      transferService.markDownloadStarted(transferId);
      const fileStream = fs.createReadStream(transfer.filePath, {
        start,
        end,
        highWaterMark: 4 * 1024 * 1024,
      });
      fileStream.pipe(res);
    } else {
      // Full download
      res.status(200);
      res.setHeader('Content-Length', totalSize);

      transferService.markDownloadStarted(transferId);
      const fileStream = fs.createReadStream(transfer.filePath, {
        highWaterMark: 4 * 1024 * 1024,
      });
      fileStream.pipe(res);

      res.on('finish', () => {
        transferService.markTransferCompleted(transferId);
      });
    }
  } catch (err) {
    res.status(500).json({
      error: 'Error reading file for download',
      code: 'DOWNLOAD_FAILED',
      details: String(err),
    });
  }
});

/**
 * GET /api/transfers/:id/status
 * Get transfer status
 */
transferRouter.get(
  '/transfers/:id/status',
  (req: Request, res: Response<TransferStatusResponse | ApiErrorResponse>) => {
    const { id } = req.params;
    const transfer = transferService.getTransfer(id);

    if (!transfer) {
      return res.status(404).json({
        error: 'Transfer not found',
        code: 'TRANSFER_NOT_FOUND',
      });
    }

    res.json({
      transferId: transfer.transferId,
      sessionId: transfer.sessionId,
      fileName: transfer.fileName,
      fileSize: transfer.fileSize,
      fileType: transfer.fileType,
      status: transfer.status,
      bytesTransferred: transfer.bytesTransferred,
      createdAt: transfer.createdAt.toISOString(),
      error: transfer.error,
    });
  },
);
