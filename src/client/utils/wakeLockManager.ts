export class WakeLockManager {
  private sentinel: WakeLockSentinel | null = null;
  private isRequested = false;
  private fallbackVideo: HTMLVideoElement | null = null;
  private onStateChange?: (active: boolean) => void;

  constructor(onStateChange?: (active: boolean) => void) {
    this.onStateChange = onStateChange;
  }

  get hasSupport(): boolean {
    return typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  }

  get isActive(): boolean {
    return this.sentinel !== null || this.fallbackVideo !== null;
  }

  async request(): Promise<boolean> {
    this.isRequested = true;

    // 1. Try native W3C Wake Lock API
    if (this.hasSupport) {
      try {
        if (this.sentinel && !this.sentinel.released) {
          return true;
        }
        const sentinel = await navigator.wakeLock.request('screen');
        this.sentinel = sentinel;

        sentinel.addEventListener('release', () => {
          this.sentinel = null;
          if (!this.isRequested) {
            this.onStateChange?.(false);
          }
        });

        this.onStateChange?.(true);
        return true;
      } catch {
        // Fall back to video loop
      }
    }

    // 2. Fallback: Invisible silent video loop
    return this.acquireFallbackVideo();
  }

  private acquireFallbackVideo(): boolean {
    try {
      if (!this.fallbackVideo && typeof document !== 'undefined') {
        const video = document.createElement('video');
        video.setAttribute('playsinline', '');
        video.setAttribute('muted', '');
        video.setAttribute('loop', '');
        video.style.position = 'fixed';
        video.style.top = '-9999px';
        video.style.left = '-9999px';
        video.style.width = '1px';
        video.style.height = '1px';
        video.style.opacity = '0.01';
        video.style.pointerEvents = 'none';

        const canvas = document.createElement('canvas');
        canvas.width = 1;
        canvas.height = 1;
        const stream = canvas.captureStream ? canvas.captureStream(1) : null;
        if (stream) {
          video.srcObject = stream;
        }

        document.body.appendChild(video);
        this.fallbackVideo = video;
      }

      if (this.fallbackVideo) {
        const playPromise = this.fallbackVideo.play();
        if (playPromise) {
          playPromise.catch(() => {});
        }
        this.onStateChange?.(true);
        return true;
      }
    } catch {
      // Failed silently
    }
    return false;
  }

  async release(): Promise<void> {
    this.isRequested = false;

    if (this.sentinel) {
      try {
        await this.sentinel.release();
      } catch {
        // Ignored
      }
      this.sentinel = null;
    }

    if (this.fallbackVideo) {
      try {
        this.fallbackVideo.pause();
        this.fallbackVideo.remove();
      } catch {
        // Ignored
      }
      this.fallbackVideo = null;
    }

    this.onStateChange?.(false);
  }

  async handleVisibilityChange(): Promise<void> {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible' && this.isRequested) {
      await this.request();
    }
  }
}
