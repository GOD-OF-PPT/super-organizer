/**
 * Zero-dependency Web Audio API procedural cozy sound synthesizer + vibration feedback.
 * Synthesizes crisp tactile marimba/woodblock pops, ascending xylophone fill notes,
 * tape-seal chimes, combo fanfares, danger ticks, and victory harp glissandos.
 */
export class SoundManager {
  private ctx: AudioContext | null = null;
  private idleSuspendTimer = 0;
  public sfxEnabled = true;
  public vibrateEnabled = true;

  public unlock(): void {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    this.scheduleIdleSuspend();
  }

  public suspend(): void {
    if (this.idleSuspendTimer && typeof window !== "undefined") {
      window.clearTimeout(this.idleSuspendTimer);
      this.idleSuspendTimer = 0;
    }
    if (this.ctx && this.ctx.state === "running") {
      void this.ctx.suspend();
    }
  }

  private scheduleIdleSuspend(): void {
    if (typeof window === "undefined") return;
    if (this.idleSuspendTimer) {
      window.clearTimeout(this.idleSuspendTimer);
    }
    // Let OS hardware audio thread sleep after 12s of silence (wakes in <1ms on next tap)
    this.idleSuspendTimer = window.setTimeout(() => {
      this.idleSuspendTimer = 0;
      if (this.ctx && this.ctx.state === "running") {
        void this.ctx.suspend();
      }
    }, 12000);
  }

  public vibrate(pattern: number | number[]): void {
    if (!this.vibrateEnabled) return;
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(pattern);
      }
    } catch {
      // iOS Safari silently ignores
    }
  }

  public playPick(): void {
    this.vibrate(10);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const pitch = 540 + (Math.random() - 0.5) * 60;
    this.playTone(ctx, now, "triangle", pitch, pitch * 1.45, 0.08, 0.22);
  }

  public playBlocked(): void {
    this.vibrate([12, 24, 12]);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, "sine", 190, 125, 0.11, 0.24);
  }

  public playBoxDeposit(stepIndex: number): void {
    this.vibrate(14);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    // Ascending pentatonic marimba scale: C5, D5, E5, G5, A5, C6, D6
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
    const freq = scale[Math.min(scale.length - 1, Math.max(0, stepIndex - 1))];
    const now = ctx.currentTime;
    this.playTone(ctx, now, "triangle", freq, freq * 1.02, 0.14, 0.24);
    this.playTone(ctx, now + 0.01, "sine", freq * 2, freq * 2, 0.08, 0.08);
  }

  public playBufferDeposit(): void {
    this.vibrate(8);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, "sine", 370, 310, 0.09, 0.16);
  }

  public playBoxClear(combo: number): void {
    this.vibrate(24);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const shift = Math.pow(2, Math.min(combo - 1, 6) / 12);
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(ctx, now + idx * 0.055, "triangle", n * shift, n * shift, 0.22, 0.2);
    });
  }

  public playDangerTick(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, "sine", 420, 340, 0.09, 0.14);
  }

  public playProp(): void {
    this.vibrate(18);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, "sine", 440, 880, 0.18, 0.2);
  }

  public playVictory(): void {
    this.vibrate([25, 45, 55]);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const harp = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1318.5, 1567.98];
    harp.forEach((f, idx) => {
      this.playTone(ctx, now + idx * 0.065, "triangle", f, f, 0.36, 0.18);
    });
  }

  public playFail(): void {
    this.vibrate([40, 60, 40]);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, "sawtooth", 310, 220, 0.18, 0.12);
    this.playTone(ctx, now + 0.16, "sawtooth", 220, 150, 0.28, 0.12);
  }

  private ensureContext(): AudioContext | null {
    if (!this.ctx) this.unlock();
    if (this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    this.scheduleIdleSuspend();
    return this.ctx;
  }

  private playTone(
    ctx: AudioContext,
    startTime: number,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    duration: number,
    volume: number
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), startTime + duration);
    }
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // Ignore already disconnected nodes
      }
    };
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }
}
