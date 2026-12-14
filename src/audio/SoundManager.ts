import { renderBgmTrackBuffer, type BgmTrackId } from "./bgmComposer.ts";

const BGM_BASE_GAIN = 0.34;

/**
 * Zero-dependency Web Audio API cozy BGM controller + rich tactile ASMR sound effects + vibration.
 * - Background music uses OfflineAudioContext pre-rendered loop-seamless AudioBuffers (~0% runtime CPU).
 * - Foreground SFX combine multi-harmonic acoustic tones and shaped noise bursts (wood, tape seal, broom).
 * - Automatically suspends AudioContext in background / when idle without BGM for zero battery drain.
 */
export class SoundManager {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private idleSuspendTimer = 0;
  private duckResetTimer = 0;

  private readonly bgmCache = new Map<BgmTrackId, AudioBuffer>();
  private desiredTrack: BgmTrackId | null = null;
  private activeTrack: BgmTrackId | null = null;
  private bgmSource: AudioBufferSourceNode | null = null;
  private bgmMasterGain: GainNode | null = null;
  private bgmGen = 0;
  private bgmDuckFactor = 1;
  private unlockedOnce = false;

  public sfxEnabled = true;
  public bgmEnabled = true;
  public vibrateEnabled = true;

  public getDesiredBgmTrack(): BgmTrackId | null {
    return this.desiredTrack;
  }

  public getActiveBgmTrack(): BgmTrackId | null {
    return this.activeTrack;
  }

  public unlock(): void {
    if (typeof window === "undefined") return;

    // Respect iOS silent switch like native casual games where supported
    try {
      const nav = navigator as unknown as { audioSession?: { type: string } };
      if (nav.audioSession && nav.audioSession.type !== "ambient") {
        nav.audioSession.type = "ambient";
      }
    } catch {
      // Ignore unsupported audioSession API
    }

    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.ctx.onstatechange = () => {
          if (this.ctx?.state === "running" && this.bgmEnabled && this.desiredTrack) {
            void this.syncBgmPlayback();
          }
        };
      }
    }

    const ctx = this.ctx;
    if (!ctx) return;

    if (!this.unlockedOnce) {
      this.unlockedOnce = true;
      // 1-frame silent buffer unlock trick for strict iOS Safari / standalone PWA audio sessions
      try {
        const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.onended = () => {
          try {
            src.disconnect();
          } catch {
            // Ignore
          }
        };
        src.start(0);
      } catch {
        // Ignore
      }
    }

    if (ctx.state !== "running") {
      void ctx
        .resume()
        .then(() => {
          if (this.bgmEnabled && this.desiredTrack) {
            void this.syncBgmPlayback();
          }
        })
        .catch(() => {
          // Will retry on next user gesture
        });
    } else if (this.bgmEnabled && this.desiredTrack && this.activeTrack !== this.desiredTrack) {
      void this.syncBgmPlayback();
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

  public resumeFromBackground(): void {
    if (typeof document !== "undefined" && document.hidden) return;
    if (!this.ctx) return;
    if (this.bgmEnabled && this.desiredTrack) {
      if (this.ctx.state !== "running") {
        void this.ctx
          .resume()
          .then(() => {
            void this.syncBgmPlayback();
          })
          .catch(() => {
            // iOS may require next tap to resume after lock screen
          });
      } else {
        void this.syncBgmPlayback();
      }
    }
  }

  public setBgmTrack(track: BgmTrackId | null): void {
    if (this.desiredTrack === track && this.activeTrack === track && this.bgmSource) {
      return;
    }
    this.desiredTrack = track;
    if (!track || !this.bgmEnabled) {
      this.stopBgmNode(true);
      this.scheduleIdleSuspend();
      return;
    }
    if (this.ctx && this.ctx.state === "running") {
      void this.syncBgmPlayback();
    }
  }

  public setBgmEnabled(enabled: boolean): void {
    this.bgmEnabled = enabled;
    if (!enabled) {
      this.stopBgmNode(true);
      this.scheduleIdleSuspend();
      return;
    }
    if (this.desiredTrack) {
      if (this.ctx && this.ctx.state === "running") {
        void this.syncBgmPlayback();
      } else if (this.ctx && this.ctx.state === "suspended") {
        void this.ctx
          .resume()
          .then(() => {
            if (this.bgmEnabled && this.desiredTrack) {
              void this.syncBgmPlayback();
            }
          })
          .catch(() => {
            // Will start on next user gesture
          });
      }
    }
  }

  private async syncBgmPlayback(): Promise<void> {
    if (!this.bgmEnabled || !this.desiredTrack) {
      this.stopBgmNode(true);
      return;
    }
    if (typeof document !== "undefined" && document.hidden) return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;

    const target = this.desiredTrack;
    if (this.activeTrack === target && this.bgmSource) {
      return;
    }

    const gen = ++this.bgmGen;
    let buffer = this.bgmCache.get(target);
    if (!buffer) {
      try {
        const rendered = await renderBgmTrackBuffer(target);
        if (!rendered) return;
        this.bgmCache.set(target, rendered);
        buffer = rendered;
      } catch {
        return;
      }
    }

    if (
      gen !== this.bgmGen ||
      !this.bgmEnabled ||
      this.desiredTrack !== target ||
      !this.ctx ||
      this.ctx.state !== "running" ||
      (typeof document !== "undefined" && document.hidden)
    ) {
      return;
    }

    this.stopBgmNode(true);

    // Ensure shared bgm master gain exists
    if (!this.bgmMasterGain) {
      this.bgmMasterGain = ctx.createGain();
      this.bgmMasterGain.gain.setValueAtTime(BGM_BASE_GAIN * this.bgmDuckFactor, ctx.currentTime);
      this.bgmMasterGain.connect(ctx.destination);
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = 0;
    src.loopEnd = buffer.duration;

    const fadeGain = ctx.createGain();
    const now = ctx.currentTime;
    fadeGain.gain.setValueAtTime(0.0001, now);
    fadeGain.gain.linearRampToValueAtTime(1.0, now + 0.45);

    src.connect(fadeGain);
    fadeGain.connect(this.bgmMasterGain);
    src.onended = () => {
      try {
        src.disconnect();
        fadeGain.disconnect();
      } catch {
        // Ignore
      }
    };
    src.start(now);

    this.bgmSource = src;
    this.activeTrack = target;
    this.cancelIdleSuspend();
  }

  private stopBgmNode(gentleFade: boolean): void {
    this.bgmGen += 1;
    const prev = this.bgmSource;
    this.bgmSource = null;
    this.activeTrack = null;
    if (!prev) return;

    const ctx = this.ctx;
    if (gentleFade && ctx && this.bgmMasterGain && ctx.state === "running") {
      const now = ctx.currentTime;
      try {
        // Quick fade on a per-stop schedule then restore master gain for next start
        prev.stop(now + 0.08);
      } catch {
        try {
          prev.stop();
        } catch {
          // Ignore
        }
      }
      return;
    }

    try {
      prev.stop();
    } catch {
      // Ignore already stopped source
    }
  }

  private duckBgm(factor = 0.25, holdSec = 2.0): void {
    if (!this.bgmMasterGain || !this.ctx || !this.bgmEnabled) return;
    this.bgmDuckFactor = factor;
    const now = this.ctx.currentTime;
    try {
      this.bgmMasterGain.gain.cancelScheduledValues(now);
      this.bgmMasterGain.gain.setTargetAtTime(BGM_BASE_GAIN * factor, now, 0.08);
    } catch {
      // Ignore
    }
    if (typeof window !== "undefined") {
      if (this.duckResetTimer) window.clearTimeout(this.duckResetTimer);
      this.duckResetTimer = window.setTimeout(() => {
        this.duckResetTimer = 0;
        this.bgmDuckFactor = 1;
        if (this.bgmMasterGain && this.ctx && this.ctx.state === "running") {
          const t = this.ctx.currentTime;
          this.bgmMasterGain.gain.cancelScheduledValues(t);
          this.bgmMasterGain.gain.setTargetAtTime(BGM_BASE_GAIN, t, 0.35);
        }
      }, Math.round(holdSec * 1000));
    }
  }

  private cancelIdleSuspend(): void {
    if (this.idleSuspendTimer && typeof window !== "undefined") {
      window.clearTimeout(this.idleSuspendTimer);
      this.idleSuspendTimer = 0;
    }
  }

  private scheduleIdleSuspend(): void {
    if (typeof window === "undefined") return;
    this.cancelIdleSuspend();
    // Never cut off running background music while player is thinking!
    if (this.bgmEnabled && this.desiredTrack !== null) {
      return;
    }
    // When BGM is off, let OS hardware audio thread sleep after 12s of SFX silence
    this.idleSuspendTimer = window.setTimeout(() => {
      this.idleSuspendTimer = 0;
      if (this.ctx && this.ctx.state === "running" && (!this.bgmEnabled || !this.desiredTrack)) {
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

  // =========================================================================
  // Tactile Cozy ASMR Sound Effects
  // =========================================================================

  /** Subtle warm wooden click for DOM UI buttons, chapter tabs & toggles */
  public playUiTap(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const base = 660 + (Math.random() - 0.5) * 40;
    this.playTone(ctx, now, "triangle", base, base * 1.24, 0.032, 0.095);
  }

  /** Soft airy paper-pop when opening Settings / Leaderboard / Cloud Sync modals */
  public playModalOpen(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, "sine", 240, 480, 0.075, 0.11);
    this.playFilteredNoise(ctx, now, 0.06, 1600, 1.5, 0.045);
  }

  /** Crisp two-layer ASMR woody pop when picking an unlocked room item */
  public playPick(): void {
    this.vibrate(10);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const jitter = (Math.random() - 0.5) * 56;
    const body = 530 + jitter;
    this.playTone(ctx, now, "triangle", body, body * 1.48, 0.072, 0.21);
    this.playTone(ctx, now, "sine", body * 1.9, body * 2.55, 0.022, 0.09);
    this.playFilteredNoise(ctx, now, 0.018, 2600, 1.8, 0.04);
  }

  /** Muffled double wooden knock ("笃笃") when tapping a buried/occluded item */
  public playBlocked(): void {
    this.vibrate([12, 24, 12]);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, "sine", 185, 122, 0.075, 0.2);
    this.playTone(ctx, now + 0.068, "sine", 165, 112, 0.085, 0.18);
  }

  /** Gentle bubble pop ("啵") when tapping a buffer slot to inspect category name */
  public playBufferInspect(): void {
    this.vibrate(6);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, "sine", 470, 740, 0.065, 0.15);
  }

  /** Ascending pentatonic Kalimba + Celesta chime as items fill a storage box */
  public playBoxDeposit(stepIndex: number, targetCount = 6): void {
    this.vibrate(14);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    // C5, D5, E5, G5, A5, C6, D6
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
    const freq = scale[Math.min(scale.length - 1, Math.max(0, stepIndex - 1))];
    const now = ctx.currentTime;
    this.playTone(ctx, now, "triangle", freq, freq * 1.015, 0.16, 0.23);
    this.playTone(ctx, now + 0.006, "sine", freq * 2, freq * 2, 0.11, 0.085);
    this.playTone(ctx, now, "sine", freq * 2.98, freq * 2.98, 0.028, 0.055);
    // Final item in box gets an extra sparkling harmonic shimmer
    if (stepIndex >= targetCount) {
      this.playTone(ctx, now + 0.04, "sine", freq * 1.5, freq * 1.5, 0.22, 0.11);
      this.playTone(ctx, now + 0.075, "sine", freq * 2, freq * 2, 0.24, 0.1);
    }
  }

  /** Cushioned felt/cardboard tray thump ("噗嗒") when an item lands in buffer */
  public playBufferDeposit(): void {
    this.vibrate(8);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, "triangle", 340, 225, 0.082, 0.15);
    this.playTone(ctx, now, "sine", 130, 88, 0.075, 0.14);
  }

  /** Brisk ascending wind-chime whoosh when matching items auto-fly from buffer/hold into a box */
  public playAutoCollectFly(chainIndex = 0): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const lift = Math.pow(2, Math.min(chainIndex, 7) / 12);
    this.playTone(ctx, now, "sine", 580 * lift, 960 * lift, 0.095, 0.12);
    this.playFilteredNoise(ctx, now, 0.07, 2200 * lift, 2.2, 0.03);
  }

  /** Cardboard lid close + tape seal ("嘶~啪") + celebratory combo chord chime */
  public playBoxClear(combo: number): void {
    this.vibrate(24);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // 1. Cardboard lid close thud + quick packing-tape seal
    this.playTone(ctx, now, "sine", 165, 92, 0.085, 0.2);
    this.playFilteredNoise(ctx, now + 0.015, 0.085, 2900, 1.3, 0.095);
    // 2. Pitch-shifted ascending major-9th fanfare scaling with combo
    const shift = Math.pow(2, Math.min(Math.max(0, combo - 1), 6) / 12);
    const notes = combo >= 2 ? [523.25, 659.25, 783.99, 987.77, 1046.5] : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      const f = n * shift;
      this.playTone(ctx, now + 0.045 + idx * 0.052, "triangle", f, f, 0.25, 0.19);
      this.playTone(ctx, now + 0.05 + idx * 0.052, "sine", f * 2, f * 2, 0.14, 0.06);
    });
  }

  /** Hollow cardboard bounce ("嘭嗒") when a fresh empty box drops into place */
  public playNewBoxSpawn(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, "triangle", 210, 138, 0.09, 0.15);
    this.playTone(ctx, now + 0.035, "sine", 340, 290, 0.055, 0.09);
  }

  /** Mechanical padlock click ("咔哒") + brass unlock chime for extra box / extra buffer slots */
  public playUnlock(): void {
    this.vibrate(18);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, "triangle", 1180, 1580, 0.024, 0.14);
    this.playTone(ctx, now + 0.032, "triangle", 1520, 2120, 0.026, 0.13);
    this.playTone(ctx, now + 0.07, "sine", 880, 880, 0.24, 0.16);
    this.playTone(ctx, now + 0.115, "sine", 1318.5, 1318.5, 0.28, 0.16);
  }

  /** Bristle broom sweep ("唰~唰") + magic highlight twinkle */
  public playBroomSweep(): void {
    this.vibrate(16);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playSweepNoise(ctx, now, 0.12, 700, 2100, 0.12);
    this.playSweepNoise(ctx, now + 0.11, 0.12, 900, 2500, 0.1);
    this.playTone(ctx, now + 0.18, "sine", 1046.5, 1046.5, 0.24, 0.14);
    this.playTone(ctx, now + 0.24, "sine", 1567.98, 1567.98, 0.28, 0.14);
  }

  /** Springy tray takeout whoosh + triple wooden tap */
  public playTakeout(): void {
    this.vibrate(16);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, "sine", 310, 620, 0.12, 0.16);
    [440, 554.37, 659.25].forEach((f, idx) => {
      this.playTone(ctx, now + 0.055 + idx * 0.045, "triangle", f, f * 1.03, 0.1, 0.15);
    });
  }

  /** Rapid cascading sparkle glissando when tapping "装满" */
  public playFillBox(): void {
    this.vibrate(20);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 987.77, 1046.5].forEach((f, idx) => {
      this.playTone(ctx, now + idx * 0.038, "triangle", f, f * 1.02, 0.16, 0.16);
    });
  }

  /** Backward-compatible generic prop chime */
  public playProp(): void {
    this.playUnlock();
  }

  /** Crisp non-harsh double woodblock warning tick when 1 slot remains */
  public playDangerTick(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, "triangle", 620, 520, 0.06, 0.13);
    this.playTone(ctx, now + 0.09, "triangle", 520, 440, 0.07, 0.12);
  }

  /** Uplifting chord swell when reviving from full buffer */
  public playRevive(): void {
    this.vibrate([16, 30, 22]);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [392.0, 523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      this.playTone(ctx, now + idx * 0.052, "triangle", f, f, 0.28, 0.17);
    });
  }

  /** Lush Victory harp glissando + star accents with gentle BGM ducking */
  public playVictory(stars = 3): void {
    this.vibrate([25, 45, 55]);
    this.duckBgm(0.24, 2.3);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const harp = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1318.5, 1567.98];
    harp.forEach((f, idx) => {
      this.playTone(ctx, now + idx * 0.062, "triangle", f, f, 0.42, 0.18);
      this.playTone(ctx, now + idx * 0.062, "sine", f * 2, f * 2, 0.22, 0.055);
    });
    // Sparkle star chimes matching earned star count
    const starCount = Math.max(1, Math.min(3, Math.round(stars)));
    const starNotes = [1046.5, 1318.5, 1567.98];
    for (let i = 0; i < starCount; i++) {
      const t = now + 0.56 + i * 0.16;
      this.playTone(ctx, t, "sine", starNotes[i], starNotes[i], 0.38, 0.16);
      this.playTone(ctx, t, "triangle", starNotes[i] * 2, starNotes[i] * 2, 0.18, 0.06);
    }
  }

  /** Playful cozy muted marimba descending sigh when buffer fills up */
  public playFail(): void {
    this.vibrate([36, 55, 36]);
    this.duckBgm(0.35, 1.4);
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [329.63, 311.13, 293.66, 261.63];
    notes.forEach((f, idx) => {
      this.playTone(ctx, now + idx * 0.115, "triangle", f, f * 0.96, 0.2, 0.17);
      this.playTone(ctx, now + idx * 0.115, "sine", f * 0.5, f * 0.48, 0.22, 0.1);
    });
  }

  // =========================================================================
  // Low-level self-cleaning Web Audio primitives
  // =========================================================================

  private ensureContext(): AudioContext | null {
    if (!this.ctx) this.unlock();
    if (this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    this.scheduleIdleSuspend();
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.max(1, Math.floor(ctx.sampleRate * 0.35));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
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
    gain.gain.linearRampToValueAtTime(volume, startTime + Math.min(0.012, duration * 0.3));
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

  private playFilteredNoise(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    centerFreq: number,
    q: number,
    volume: number
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(centerFreq, startTime);
    filter.Q.setValueAtTime(q, startTime);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + Math.min(0.01, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.onended = () => {
      try {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      } catch {
        // Ignore
      }
    };
    src.start(startTime);
    src.stop(startTime + duration + 0.015);
  }

  private playSweepNoise(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    startFreq: number,
    endFreq: number,
    volume: number
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(startFreq, startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq), startTime + duration);
    filter.Q.setValueAtTime(1.6, startTime);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + duration * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.onended = () => {
      try {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      } catch {
        // Ignore
      }
    };
    src.start(startTime);
    src.stop(startTime + duration + 0.015);
  }
}
