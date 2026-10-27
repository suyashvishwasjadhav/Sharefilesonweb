import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { WakeLockManager } from '../../src/client/utils/wakeLockManager.js';

describe('WakeLockManager (Feature #16: No Sleeping Mid-Transfer)', () => {
  let mockSentinel: {
    released: boolean;
    release: ReturnType<typeof vi.fn>;
    addEventListener: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockSentinel = {
      released: false,
      release: vi.fn().mockImplementation(() => {
        mockSentinel.released = true;
        return Promise.resolve();
      }),
      addEventListener: vi.fn(),
    };

    vi.stubGlobal('navigator', {
      wakeLock: {
        request: vi.fn().mockResolvedValue(mockSentinel),
      },
    });

    vi.stubGlobal('document', {
      visibilityState: 'visible',
      createElement: vi.fn().mockReturnValue({
        setAttribute: vi.fn(),
        style: {},
        play: vi.fn().mockResolvedValue(undefined),
        pause: vi.fn(),
        remove: vi.fn(),
      }),
      body: {
        appendChild: vi.fn(),
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('detects native Screen Wake Lock API support', () => {
    const manager = new WakeLockManager();
    expect(manager.hasSupport).toBe(true);
    expect(manager.isActive).toBe(false);
  });

  it('requests screen wake lock and notifies state change listener', async () => {
    const stateCallback = vi.fn();
    const manager = new WakeLockManager(stateCallback);

    const ok = await manager.request();
    expect(ok).toBe(true);
    expect(navigator.wakeLock.request).toHaveBeenCalledWith('screen');
    expect(manager.isActive).toBe(true);
    expect(stateCallback).toHaveBeenCalledWith(true);
  });

  it('releases screen wake lock and notifies state change listener', async () => {
    const stateCallback = vi.fn();
    const manager = new WakeLockManager(stateCallback);

    await manager.request();
    expect(manager.isActive).toBe(true);

    await manager.release();
    expect(mockSentinel.release).toHaveBeenCalled();
    expect(manager.isActive).toBe(false);
    expect(stateCallback).toHaveBeenCalledWith(false);
  });

  it('re-acquires wake lock when visibility changes to visible after being released', async () => {
    const manager = new WakeLockManager();
    await manager.request();
    expect(navigator.wakeLock.request).toHaveBeenCalledTimes(1);

    // Browser releases wakeLock when tab is hidden
    mockSentinel.released = true;

    await manager.handleVisibilityChange();
    expect(navigator.wakeLock.request).toHaveBeenCalledTimes(2);
  });
});
