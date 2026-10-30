/**
 * Dual-Mode Buzzer Service: Looping Web Audio API Siren + Hardware Vibration
 */
class BuzzerService {
  private audioCtx: AudioContext | null = null;
  private oscillator: OscillatorNode | null = null;
  private gainNode: GainNode | null = null;
  private intervalId: number | null = null;
  private vibrateIntervalId: number | null = null;
  private isBuzzerActive: boolean = false;

  public start(): void {
    if (this.isBuzzerActive) return;
    this.isBuzzerActive = true;

    // 1. Start Hardware Vibration (Android / Chrome)
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([500, 200, 500, 200, 800, 300]);
        this.vibrateIntervalId = window.setInterval(() => {
          if ('vibrate' in navigator) {
            navigator.vibrate([500, 200, 500, 200, 800, 300]);
          }
        }, 2600);
      } catch (err) {
        console.warn('[Buzzer] Vibrate failed:', err);
      }
    }

    // 2. Start Web Audio Dual-Tone Siren
    try {
      const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return;

      this.audioCtx = new AudioContextClass();
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume();
      }

      this.oscillator = this.audioCtx.createOscillator();
      this.gainNode = this.audioCtx.createGain();

      this.oscillator.type = 'sawtooth';
      this.oscillator.frequency.setValueAtTime(880, this.audioCtx.currentTime); // A5

      // Loud siren gain
      this.gainNode.gain.setValueAtTime(0.7, this.audioCtx.currentTime);

      this.oscillator.connect(this.gainNode);
      this.gainNode.connect(this.audioCtx.destination);
      this.oscillator.start();

      let toggle = false;
      this.intervalId = window.setInterval(() => {
        if (!this.oscillator || !this.audioCtx) return;
        toggle = !toggle;
        const freq = toggle ? 1760 : 880; // Alternates between A5 and A6
        this.oscillator.frequency.setValueAtTime(freq, this.audioCtx.currentTime);
      }, 250);
    } catch (err) {
      console.warn('[Buzzer] Web Audio siren failed:', err);
    }
  }

  public stop(): void {
    this.isBuzzerActive = false;

    // Stop vibration
    if (this.vibrateIntervalId !== null) {
      clearInterval(this.vibrateIntervalId);
      this.vibrateIntervalId = null;
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(0);
      } catch {}
    }

    // Stop audio siren
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }

    try {
      if (this.oscillator) {
        this.oscillator.stop();
        this.oscillator.disconnect();
        this.oscillator = null;
      }
      if (this.gainNode) {
        this.gainNode.disconnect();
        this.gainNode = null;
      }
      if (this.audioCtx) {
        this.audioCtx.close();
        this.audioCtx = null;
      }
    } catch (err) {
      console.warn('[Buzzer] Audio cleanup error:', err);
    }
  }

  public isActive(): boolean {
    return this.isBuzzerActive;
  }
}

export const buzzerService = new BuzzerService();

