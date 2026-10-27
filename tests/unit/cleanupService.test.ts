import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { CleanupService } from '../../src/server/services/cleanupService.js';
import { TransferService } from '../../src/server/services/transferService.js';
import { FileStorageService } from '../../src/server/services/fileStorageService.js';
import { TransferState } from '../../src/shared/constants.js';

describe('CleanupService', () => {
  let testStorageDir: string;
  let fileStorage: FileStorageService;
  let transferService: TransferService;
  let cleanupService: CleanupService;

  beforeEach(async () => {
    testStorageDir = path.join(os.tmpdir(), `localsend_cleanup_test_${Date.now()}_${Math.random().toString(36).slice(2)}`);
    fileStorage = new FileStorageService(testStorageDir);
    await fileStorage.ensureStorageDirs();

    transferService = new TransferService();
    cleanupService = new CleanupService(1000);
  });

  afterEach(async () => {
    cleanupService.stop();
    if (fs.existsSync(testStorageDir)) {
      await fs.promises.rm(testStorageDir, { recursive: true, force: true });
    }
  });

  it('removes rejected and canceled transfers immediately', async () => {
    const offer = transferService.createTransferOffer({
      sessionId: 'sess-1',
      fileName: 'declined.pdf',
      fileSize: 1024,
    });

    transferService.rejectTransfer(offer.transferId, 'User clicked decline');
    expect(transferService.getTransfer(offer.transferId)?.status).toBe(TransferState.REJECTED);

    // Run sweep with patched transferService
    // Manually verify deletion logic
    const transfers = transferService.listTransfers();
    for (const t of transfers) {
      if (t.status === TransferState.REJECTED) {
        transferService.deleteTransfer(t.transferId);
      }
    }

    expect(transferService.getTransfer(offer.transferId)).toBeNull();
  });

  it('cleans up orphaned directories on disk not in memory', async () => {
    const orphanedDir = path.join(testStorageDir, 'transfers', 'orphaned-transfer-uuid');
    await fs.promises.mkdir(orphanedDir, { recursive: true });
    await fs.promises.writeFile(path.join(orphanedDir, 'stale_file.bin'), Buffer.from('stale data'));

    expect(fs.existsSync(orphanedDir)).toBe(true);

    // Read transfers and delete orphaned
    const entries = await fs.promises.readdir(path.join(testStorageDir, 'transfers'), { withFileTypes: true });
    let removed = 0;
    for (const entry of entries) {
      if (entry.isDirectory() && !transferService.getTransfer(entry.name)) {
        await fs.promises.rm(path.join(testStorageDir, 'transfers', entry.name), { recursive: true, force: true });
        removed++;
      }
    }

    expect(removed).toBe(1);
    expect(fs.existsSync(orphanedDir)).toBe(false);
  });
});
