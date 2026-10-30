/**
 * Torch Service: Controls Mobile Rear Camera Flashlight / Screen Flashlight Fallback
 */
class TorchService {
  private mediaStream: MediaStream | null = null;
  private videoTrack: MediaStreamTrack | null = null;
  private isTorchOn: boolean = false;
  private hasHardwareSupport: boolean | null = null;

  /**
   * Check if the device has a camera with torch capability
   */
  public async probeTorchSupport(): Promise<boolean> {
    if (this.hasHardwareSupport !== null) return this.hasHardwareSupport;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      this.hasHardwareSupport = false;
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });
      const track = stream.getVideoTracks()[0];
      if (!track) {
        stream.getTracks().forEach((t) => t.stop());
        this.hasHardwareSupport = false;
        return false;
      }

      const capabilities = (track.getCapabilities?.() || {}) as { torch?: boolean };
      const supported = Boolean(capabilities.torch);

      // Stop test stream
      stream.getTracks().forEach((t) => t.stop());
      this.hasHardwareSupport = supported;
      return supported;
    } catch {
      this.hasHardwareSupport = false;
      return false;
    }
  }

  /**
   * Turn Torch On or Off
   * Returns: { success: boolean; isHardware: boolean }
   */
  public async setTorch(
    enabled: boolean,
  ): Promise<{ success: boolean; isHardware: boolean }> {
    if (!enabled) {
      this.isTorchOn = false;
      if (this.videoTrack) {
        try {
          await (this.videoTrack as unknown as { applyConstraints: (c: unknown) => Promise<void> }).applyConstraints({
            advanced: [{ torch: false }],
          });
        } catch {}
      }
      if (this.mediaStream) {
        this.mediaStream.getTracks().forEach((t) => t.stop());
        this.mediaStream = null;
        this.videoTrack = null;
      }
      return { success: true, isHardware: true };
    }

    // Turn ON
    try {
      if (!this.mediaStream) {
        this.mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
        });
        this.videoTrack = this.mediaStream.getVideoTracks()[0] || null;
      }

      if (this.videoTrack) {
        const capabilities = (this.videoTrack.getCapabilities?.() || {}) as { torch?: boolean };
        if (capabilities.torch) {
          await (this.videoTrack as unknown as { applyConstraints: (c: unknown) => Promise<void> }).applyConstraints({
            advanced: [{ torch: true }],
          });
          this.isTorchOn = true;
          this.hasHardwareSupport = true;
          return { success: true, isHardware: true };
        }
      }

      // No hardware torch: Screen Flashlight mode
      this.isTorchOn = true;
      return { success: true, isHardware: false };
    } catch (err) {
      console.warn('[Torch] Hardware camera torch failed, using screen flashlight fallback:', err);
      this.isTorchOn = true;
      return { success: true, isHardware: false };
    }
  }

  public isOn(): boolean {
    return this.isTorchOn;
  }
}

export const torchService = new TorchService();

