/**
 * Zero-dependency OfflineAudioContext cozy healing BGM composer & renderer.
 * Pre-renders 3 original loop-seamless acoustic/lo-fi tracks (41s ~ 60s) into static
 * AudioBuffers at 24 kHz stereo (~15ms render time, ~0% runtime CPU, 0 KB network download).
 */

export type BgmTrackId = "home" | "cozy_sunlit" | "playful_breeze";

export type BgmInstrument =
  | "rhodes"
  | "kalimba"
  | "celesta"
  | "marimba"
  | "bass"
  | "shaker";

export interface BgmNoteEvent {
  instrument: BgmInstrument;
  timeSec: number;
  durationSec: number;
  freqHz: number;
  gain: number;
  pan: number;
}

export interface BgmTrackScore {
  trackId: BgmTrackId;
  title: string;
  bpm: number;
  bars: number;
  loopDurationSec: number;
  notes: BgmNoteEvent[];
}

const SAMPLE_RATE = 24000;
const LOOP_TAIL_SEC = 1.6;

export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

interface ChordSpec {
  bass: number;
  voicing: number[];
}

function buildHomeScore(): BgmTrackScore {
  // 《午后手账时光》 — 92 BPM, 16 bars (~41.74s), Key of F Major (warm cafe Rhodes + Celesta)
  const bpm = 92;
  const beat = 60 / bpm;
  const bars = 16;
  const notes: BgmNoteEvent[] = [];

  // 8-bar progression played twice (second pass adds a gentle variation in melody)
  const prog: ChordSpec[] = [
    { bass: 41, voicing: [53, 57, 60, 64, 67] }, // Fmaj9
    { bass: 50, voicing: [53, 57, 60, 64] }, // Dm9
    { bass: 43, voicing: [53, 58, 62, 65] }, // Gm7
    { bass: 48, voicing: [53, 58, 62, 64] }, // C13sus4
    { bass: 45, voicing: [55, 60, 64, 67] }, // Am7
    { bass: 50, voicing: [53, 57, 60, 64] }, // Dm9
    { bass: 46, voicing: [53, 57, 60, 62] }, // Bbmaj9
    { bass: 48, voicing: [55, 58, 62, 64] }, // C9
  ];

  // Sparse, breathing celesta melody per bar: [beatOffset, midi, durationBeats]
  const melodyPassA: Array<Array<[number, number, number]>> = [
    [[0.5, 72, 1.4], [2.0, 76, 1.2], [3.5, 74, 0.9]],
    [[0.5, 72, 1.5], [2.5, 69, 1.6]],
    [[0.5, 70, 1.2], [2.0, 74, 1.2], [3.25, 72, 1.0]],
    [[0.5, 69, 1.6], [2.5, 67, 1.5]],
    [[0.5, 72, 1.2], [2.0, 76, 1.4], [3.5, 79, 1.0]],
    [[0.5, 77, 1.4], [2.25, 76, 1.0], [3.25, 72, 1.1]],
    [[0.5, 74, 1.6], [2.5, 72, 1.4]],
    [[0.5, 69, 1.2], [2.0, 67, 2.0]],
  ];
  const melodyPassB: Array<Array<[number, number, number]>> = [
    [[0.0, 77, 1.5], [2.0, 76, 1.2], [3.25, 72, 1.1]],
    [[0.5, 74, 1.6], [2.5, 72, 1.4]],
    [[0.5, 70, 1.2], [1.75, 72, 1.0], [3.0, 74, 1.4]],
    [[0.5, 76, 1.8], [2.75, 72, 1.2]],
    [[0.5, 79, 1.5], [2.5, 76, 1.5]],
    [[0.5, 74, 1.4], [2.25, 72, 1.2], [3.5, 69, 0.9]],
    [[0.5, 70, 1.4], [2.0, 74, 1.2], [3.25, 76, 1.1]],
    [[0.5, 72, 2.6]],
  ];

  for (let bar = 0; bar < bars; bar++) {
    const ch = prog[bar % prog.length];
    const barStart = bar * 4 * beat;

    // Warm Felt Rhodes rolled chord on beat 1 and light re-voicing on beat 3.5
    ch.voicing.forEach((m, idx) => {
      notes.push({
        instrument: "rhodes",
        timeSec: barStart + idx * 0.032,
        durationSec: 3.1 * beat,
        freqHz: midiToHz(m),
        gain: 0.056,
        pan: -0.18 + idx * 0.06,
      });
    });
    notes.push({
      instrument: "rhodes",
      timeSec: barStart + 2.5 * beat,
      durationSec: 1.4 * beat,
      freqHz: midiToHz(ch.voicing[ch.voicing.length - 1]),
      gain: 0.038,
      pan: -0.12,
    });

    // Soft Upright Bass root + fifth pulse
    notes.push({
      instrument: "bass",
      timeSec: barStart,
      durationSec: 1.85 * beat,
      freqHz: midiToHz(ch.bass),
      gain: 0.145,
      pan: 0,
    });
    notes.push({
      instrument: "bass",
      timeSec: barStart + 2.0 * beat,
      durationSec: 1.5 * beat,
      freqHz: midiToHz(ch.bass + 7),
      gain: 0.1,
      pan: 0,
    });

    // Whisper-light cafe brushed wood shaker on off-beats
    for (const off of [0.5, 1.5, 2.5, 3.5]) {
      notes.push({
        instrument: "shaker",
        timeSec: barStart + off * beat,
        durationSec: 0.04,
        freqHz: 4200,
        gain: off === 1.5 || off === 3.5 ? 0.015 : 0.009,
        pan: 0.22,
      });
    }

    // Breathing Celesta melody
    const phrase = bar < 8 ? melodyPassA[bar] : melodyPassB[bar - 8];
    for (const [bOff, midi, durB] of phrase) {
      notes.push({
        instrument: "celesta",
        timeSec: barStart + bOff * beat,
        durationSec: durB * beat,
        freqHz: midiToHz(midi),
        gain: 0.072,
        pan: 0.16,
      });
    }
  }

  return {
    trackId: "home",
    title: "午后手账时光",
    bpm,
    bars,
    loopDurationSec: bars * 4 * beat,
    notes,
  };
}

function buildCozySunlitScore(): BgmTrackScore {
  // 《阳光微缩房间》 — 96 BPM, 24 bars (60.0s exact), Key of G Major (Kalimba + Harp + Felt Pad)
  const bpm = 96;
  const beat = 60 / bpm;
  const bars = 24;
  const notes: BgmNoteEvent[] = [];

  const prog: ChordSpec[] = [
    { bass: 43, voicing: [55, 59, 62, 66] }, // Gmaj7
    { bass: 40, voicing: [55, 59, 62, 66] }, // Em9
    { bass: 48, voicing: [55, 59, 62, 64] }, // Cmaj9
    { bass: 50, voicing: [55, 57, 62, 64] }, // D9sus4
    { bass: 47, voicing: [54, 57, 62, 66] }, // Bm7
    { bass: 40, voicing: [52, 55, 59, 62] }, // Em7
    { bass: 45, voicing: [55, 59, 60, 64] }, // Am9
    { bass: 50, voicing: [54, 57, 60, 64] }, // D13
  ];

  // 3 sections of 8 bars: A (Kalimba + gentle melody), B (calm breathing ambient), C (warm lifting return)
  const melodyA: Array<Array<[number, number, number]>> = [
    [[0.5, 74, 1.2], [2.0, 76, 1.0], [3.0, 79, 1.2]],
    [[0.5, 78, 1.5], [2.5, 74, 1.4]],
    [[0.5, 76, 1.2], [2.0, 74, 1.2], [3.25, 71, 1.0]],
    [[0.5, 69, 2.2]],
    [[0.5, 71, 1.2], [2.0, 74, 1.2], [3.25, 78, 1.0]],
    [[0.5, 76, 1.4], [2.25, 74, 1.4]],
    [[0.5, 72, 1.2], [1.75, 74, 1.0], [3.0, 76, 1.2]],
    [[0.5, 74, 2.4]],
  ];
  const melodyC: Array<Array<[number, number, number]>> = [
    [[0.0, 79, 1.4], [1.5, 78, 1.0], [2.75, 74, 1.4]],
    [[0.5, 76, 1.6], [2.5, 71, 1.4]],
    [[0.5, 72, 1.2], [2.0, 76, 1.2], [3.25, 79, 1.1]],
    [[0.5, 78, 1.6], [2.5, 74, 1.4]],
    [[0.5, 74, 1.2], [2.0, 78, 1.2], [3.25, 81, 1.0]],
    [[0.5, 79, 1.5], [2.5, 76, 1.4]],
    [[0.5, 74, 1.2], [2.0, 72, 1.2], [3.25, 71, 1.0]],
    [[0.5, 69, 1.4], [2.25, 71, 1.6]],
  ];

  for (let bar = 0; bar < bars; bar++) {
    const ch = prog[bar % prog.length];
    const section = Math.floor(bar / 8); // 0, 1, 2
    const barStart = bar * 4 * beat;

    // Sustained warm felt Rhodes pad on beat 1
    ch.voicing.forEach((m, idx) => {
      notes.push({
        instrument: "rhodes",
        timeSec: barStart + idx * 0.028,
        durationSec: 3.5 * beat,
        freqHz: midiToHz(m),
        gain: section === 1 ? 0.062 : 0.048,
        pan: -0.2 + idx * 0.1,
      });
    });

    // Gentle wooden Kalimba arpeggio pattern
    const arpOrder = [0, 1, 2, 3, 2, 1];
    const arpBeats = [0, 0.75, 1.5, 2.25, 3.0, 3.5];
    for (let i = 0; i < arpOrder.length; i++) {
      if (section === 1 && (i === 1 || i === 4)) continue; // More breathing room in calm B section
      const midi = ch.voicing[arpOrder[i]] + (i === 3 ? 12 : 0);
      notes.push({
        instrument: "kalimba",
        timeSec: barStart + arpBeats[i] * beat,
        durationSec: 1.1 * beat,
        freqHz: midiToHz(midi),
        gain: section === 1 ? 0.048 : 0.062,
        pan: -0.15 + (i % 3) * 0.14,
      });
    }

    // Soft Upright Bass
    notes.push({
      instrument: "bass",
      timeSec: barStart,
      durationSec: 2.2 * beat,
      freqHz: midiToHz(ch.bass),
      gain: 0.14,
      pan: 0,
    });
    if (section !== 1) {
      notes.push({
        instrument: "bass",
        timeSec: barStart + 2.5 * beat,
        durationSec: 1.2 * beat,
        freqHz: midiToHz(ch.bass + 7),
        gain: 0.095,
        pan: 0,
      });
    }

    // Melody phrases in sections A & C (section B rests cleanly with subtle sparkle accents)
    if (section === 0 || section === 2) {
      const phrase = section === 0 ? melodyA[bar % 8] : melodyC[bar % 8];
      for (const [bOff, midi, durB] of phrase) {
        notes.push({
          instrument: "celesta",
          timeSec: barStart + bOff * beat,
          durationSec: durB * beat,
          freqHz: midiToHz(midi),
          gain: 0.068,
          pan: 0.18,
        });
      }
    } else if (bar % 2 === 0) {
      notes.push({
        instrument: "celesta",
        timeSec: barStart + 2.0 * beat,
        durationSec: 2.0 * beat,
        freqHz: midiToHz(ch.voicing[3] + 12),
        gain: 0.052,
        pan: 0.2,
      });
    }
  }

  return {
    trackId: "cozy_sunlit",
    title: "阳光微缩房间",
    bpm,
    bars,
    loopDurationSec: bars * 4 * beat,
    notes,
  };
}

function buildPlayfulBreezeScore(): BgmTrackScore {
  // 《轻快收纳圆舞》 — 102 BPM, 24 bars (~56.47s), Key of C Major (Marimba + Pizzicato + Glockenspiel)
  const bpm = 102;
  const beat = 60 / bpm;
  const bars = 24;
  const notes: BgmNoteEvent[] = [];

  const prog: ChordSpec[] = [
    { bass: 48, voicing: [55, 60, 64, 67] }, // Cmaj7
    { bass: 45, voicing: [55, 60, 64, 67] }, // Am7
    { bass: 50, voicing: [57, 60, 64, 65] }, // Dm9
    { bass: 43, voicing: [55, 59, 62, 65] }, // G7
    { bass: 52, voicing: [55, 59, 62, 67] }, // Em7
    { bass: 45, voicing: [52, 57, 60, 64] }, // Am7
    { bass: 41, voicing: [53, 57, 60, 64] }, // Fmaj7
    { bass: 43, voicing: [53, 57, 62, 64] }, // G13sus4
  ];

  const melodyA: Array<Array<[number, number, number]>> = [
    [[0.0, 76, 0.9], [1.0, 79, 0.9], [2.5, 76, 1.1]],
    [[0.5, 72, 1.0], [2.0, 74, 1.4]],
    [[0.0, 74, 0.9], [1.0, 77, 1.0], [2.5, 76, 1.1]],
    [[0.5, 74, 1.2], [2.25, 71, 1.4]],
    [[0.5, 76, 1.0], [1.75, 79, 1.0], [3.0, 81, 1.0]],
    [[0.5, 79, 1.2], [2.0, 76, 1.4]],
    [[0.0, 77, 1.0], [1.5, 76, 1.0], [2.75, 74, 1.1]],
    [[0.5, 72, 1.2], [2.0, 74, 1.6]],
  ];
  const melodyC: Array<Array<[number, number, number]>> = [
    [[0.5, 79, 1.0], [1.75, 81, 0.9], [2.75, 79, 1.1]],
    [[0.5, 76, 1.2], [2.25, 72, 1.4]],
    [[0.5, 74, 1.0], [1.75, 76, 1.0], [3.0, 77, 1.0]],
    [[0.5, 79, 1.5], [2.5, 74, 1.2]],
    [[0.5, 83, 1.1], [2.0, 79, 1.2], [3.25, 76, 0.9]],
    [[0.5, 74, 1.2], [2.0, 72, 1.4]],
    [[0.5, 76, 1.0], [1.75, 74, 1.0], [3.0, 72, 1.0]],
    [[0.5, 74, 1.0], [2.0, 72, 1.8]],
  ];

  for (let bar = 0; bar < bars; bar++) {
    const ch = prog[bar % prog.length];
    const section = Math.floor(bar / 8);
    const barStart = bar * 4 * beat;

    // Warm bouncy wooden Marimba accompaniment (light bossa syncopation)
    const marimbaSlots: Array<[number, number]> = [
      [0.0, 0],
      [0.5, 2],
      [1.5, 1],
      [2.0, 3],
      [3.0, 2],
      [3.5, 1],
    ];
    for (const [bOff, vIdx] of marimbaSlots) {
      if (section === 1 && (bOff === 0.5 || bOff === 3.5)) continue;
      notes.push({
        instrument: "marimba",
        timeSec: barStart + bOff * beat,
        durationSec: 0.72 * beat,
        freqHz: midiToHz(ch.voicing[vIdx]),
        gain: 0.066,
        pan: -0.18 + vIdx * 0.1,
      });
    }

    // Soft Rhodes glue chord on beat 1 in sections B & C
    if (section >= 1) {
      notes.push({
        instrument: "rhodes",
        timeSec: barStart,
        durationSec: 3.0 * beat,
        freqHz: midiToHz(ch.voicing[1]),
        gain: 0.044,
        pan: -0.12,
      });
      notes.push({
        instrument: "rhodes",
        timeSec: barStart + 0.025,
        durationSec: 3.0 * beat,
        freqHz: midiToHz(ch.voicing[3]),
        gain: 0.044,
        pan: 0.12,
      });
    }

    // Playful Pizzicato / Upright Bass
    notes.push({
      instrument: "bass",
      timeSec: barStart,
      durationSec: 1.4 * beat,
      freqHz: midiToHz(ch.bass),
      gain: 0.145,
      pan: 0,
    });
    notes.push({
      instrument: "bass",
      timeSec: barStart + 2.0 * beat,
      durationSec: 1.2 * beat,
      freqHz: midiToHz(ch.bass + 7),
      gain: 0.105,
      pan: 0,
    });

    // Subtle shaker pulse
    for (const off of [0.5, 1.5, 2.5, 3.5]) {
      notes.push({
        instrument: "shaker",
        timeSec: barStart + off * beat,
        durationSec: 0.036,
        freqHz: 4500,
        gain: off === 1.5 || off === 3.5 ? 0.016 : 0.008,
        pan: 0.24,
      });
    }

    // Sparkling Celesta / Glockenspiel melody
    if (section === 0 || section === 2) {
      const phrase = section === 0 ? melodyA[bar % 8] : melodyC[bar % 8];
      for (const [bOff, midi, durB] of phrase) {
        notes.push({
          instrument: "celesta",
          timeSec: barStart + bOff * beat,
          durationSec: durB * beat,
          freqHz: midiToHz(midi),
          gain: 0.068,
          pan: 0.18,
        });
      }
    } else if (bar % 2 === 0) {
      notes.push({
        instrument: "kalimba",
        timeSec: barStart + 1.5 * beat,
        durationSec: 1.4 * beat,
        freqHz: midiToHz(ch.voicing[2] + 12),
        gain: 0.062,
        pan: 0.14,
      });
    }
  }

  return {
    trackId: "playful_breeze",
    title: "轻快收纳圆舞",
    bpm,
    bars,
    loopDurationSec: bars * 4 * beat,
    notes,
  };
}

export function buildBgmScore(trackId: BgmTrackId): BgmTrackScore {
  switch (trackId) {
    case "home":
      return buildHomeScore();
    case "cozy_sunlit":
      return buildCozySunlitScore();
    case "playful_breeze":
      return buildPlayfulBreezeScore();
  }
}

function createNoiseBuffer(ctx: BaseAudioContext, seconds = 0.06): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // Deterministic PRNG for clean repeatable shaker texture
  let seed = 0x51a7c3d1;
  for (let i = 0; i < len; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return buf;
}

function connectWithPan(
  ctx: BaseAudioContext,
  node: AudioNode,
  pan: number,
  dryDest: AudioNode,
  wetDest?: AudioNode
): void {
  if (typeof ctx.createStereoPanner === "function" && Math.abs(pan) > 0.01) {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), 0);
    node.connect(panner);
    panner.connect(dryDest);
    if (wetDest) panner.connect(wetDest);
  } else {
    node.connect(dryDest);
    if (wetDest) node.connect(wetDest);
  }
}

function scheduleNote(
  ctx: BaseAudioContext,
  ev: BgmNoteEvent,
  noiseBuf: AudioBuffer,
  dryBus: AudioNode,
  wetBus: AudioNode
): void {
  const t = ev.timeSec;
  const dur = Math.max(0.03, ev.durationSec);

  if (ev.instrument === "shaker") {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(ev.freqHz, t);
    bp.Q.setValueAtTime(2.4, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(ev.gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp);
    bp.connect(g);
    connectWithPan(ctx, g, ev.pan, dryBus);
    src.start(t);
    src.stop(t + dur + 0.01);
    return;
  }

  if (ev.instrument === "bass") {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = "sine";
    osc2.type = "triangle";
    osc1.frequency.setValueAtTime(ev.freqHz, t);
    osc2.frequency.setValueAtTime(ev.freqHz, t);

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(360, t);

    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.72, t);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.28, t);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(ev.gain, t + 0.016);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0001, ev.gain * 0.25), t + dur * 0.7);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc1.connect(g1);
    osc2.connect(g2);
    g1.connect(lp);
    g2.connect(lp);
    lp.connect(env);
    connectWithPan(ctx, env, ev.pan, dryBus);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + dur + 0.02);
    osc2.stop(t + dur + 0.02);
    return;
  }

  if (ev.instrument === "rhodes") {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = "sine";
    osc2.type = "sine";
    osc1.frequency.setValueAtTime(ev.freqHz, t);
    osc2.frequency.setValueAtTime(ev.freqHz * 2, t);

    const bellGain = ctx.createGain();
    bellGain.gain.setValueAtTime(ev.gain * 0.22, t);
    bellGain.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.45, dur * 0.45));

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(ev.gain, t + 0.028);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0001, ev.gain * 0.42), t + dur * 0.65);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc1.connect(env);
    osc2.connect(bellGain);
    bellGain.connect(dryBus);
    connectWithPan(ctx, env, ev.pan, dryBus, wetBus);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + dur + 0.03);
    osc2.stop(t + Math.min(dur, 0.5) + 0.02);
    return;
  }

  // Kalimba / Marimba / Celesta plucked acoustic voices
  const oscMain = ctx.createOscillator();
  const oscOver = ctx.createOscillator();
  oscMain.type = "sine";
  oscOver.type = ev.instrument === "kalimba" ? "triangle" : "sine";

  const overMult =
    ev.instrument === "kalimba" ? 2.98 : ev.instrument === "marimba" ? 4.0 : 2.0;
  const overDecay =
    ev.instrument === "celesta" ? Math.min(dur * 0.6, 0.55) : 0.042;
  const overRatio =
    ev.instrument === "celesta" ? 0.26 : ev.instrument === "kalimba" ? 0.18 : 0.16;

  oscMain.frequency.setValueAtTime(ev.freqHz, t);
  oscOver.frequency.setValueAtTime(ev.freqHz * overMult, t);

  const mainEnv = ctx.createGain();
  mainEnv.gain.setValueAtTime(0.0001, t);
  mainEnv.gain.linearRampToValueAtTime(ev.gain, t + 0.006);
  mainEnv.gain.exponentialRampToValueAtTime(0.0001, t + dur);

  const overEnv = ctx.createGain();
  overEnv.gain.setValueAtTime(0.0001, t);
  overEnv.gain.linearRampToValueAtTime(ev.gain * overRatio, t + 0.003);
  overEnv.gain.exponentialRampToValueAtTime(0.0001, t + overDecay);

  oscMain.connect(mainEnv);
  oscOver.connect(overEnv);
  overEnv.connect(mainEnv);
  connectWithPan(ctx, mainEnv, ev.pan, dryBus, wetBus);

  oscMain.start(t);
  oscOver.start(t);
  oscMain.stop(t + dur + 0.03);
  oscOver.stop(t + overDecay + 0.02);
}

/**
 * Renders a track into a seamless-loop stereo AudioBuffer off the realtime audio thread.
 * Folds the 1.6s reverb/decay tail onto the loop head so `source.loop = true` wraps click-free.
 */
export async function renderBgmTrackBuffer(
  trackId: BgmTrackId
): Promise<AudioBuffer | null> {
  if (typeof window === "undefined") return null;
  const OAC =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (!OAC) return null;

  const score = buildBgmScore(trackId);
  const loopFrames = Math.max(1, Math.round(score.loopDurationSec * SAMPLE_RATE));
  const tailFrames = Math.round(LOOP_TAIL_SEC * SAMPLE_RATE);
  const totalFrames = loopFrames + tailFrames;

  const offline = new OAC(2, totalFrames, SAMPLE_RATE);

  const master = offline.createGain();
  master.gain.setValueAtTime(1.0, 0);
  master.connect(offline.destination);

  const dryBus = offline.createGain();
  dryBus.gain.setValueAtTime(0.92, 0);
  dryBus.connect(master);

  // Lightweight warm stereo room echo bus (rendered once offline -> 0 runtime DSP cost!)
  const wetInput = offline.createGain();
  wetInput.gain.setValueAtTime(0.24, 0);

  const lpRoom = offline.createBiquadFilter();
  lpRoom.type = "lowpass";
  lpRoom.frequency.setValueAtTime(2100, 0);

  const delayL = offline.createDelay(0.5);
  delayL.delayTime.setValueAtTime(0.145, 0);
  const delayR = offline.createDelay(0.5);
  delayR.delayTime.setValueAtTime(0.215, 0);

  const fbL = offline.createGain();
  fbL.gain.setValueAtTime(0.24, 0);
  const fbR = offline.createGain();
  fbR.gain.setValueAtTime(0.22, 0);

  const merger = offline.createChannelMerger(2);
  wetInput.connect(lpRoom);
  lpRoom.connect(delayL);
  lpRoom.connect(delayR);
  delayL.connect(fbL);
  fbL.connect(delayR);
  delayR.connect(fbR);
  fbR.connect(delayL);
  delayL.connect(merger, 0, 0);
  delayR.connect(merger, 0, 1);
  merger.connect(master);

  const noiseBuf = createNoiseBuffer(offline, 0.06);
  for (const ev of score.notes) {
    scheduleNote(offline, ev, noiseBuf, dryBus, wetInput);
  }

  const rendered = await offline.startRendering();

  // Fold the 1.6s tail back onto [0..tailFrames] for a 100% seamless loop wrap
  const loopBuf = offline.createBuffer(2, loopFrames, SAMPLE_RATE);
  let peak = 0;
  for (let ch = 0; ch < 2; ch++) {
    const src = rendered.getChannelData(ch);
    const dst = loopBuf.getChannelData(ch);
    for (let i = 0; i < loopFrames; i++) {
      let sample = src[i];
      if (i < tailFrames && loopFrames + i < src.length) {
        sample += src[loopFrames + i];
      }
      dst[i] = sample;
      const abs = Math.abs(sample);
      if (abs > peak) peak = abs;
    }
  }

  // Gentle ceiling normalization to keep BGM warm & comfortably below foreground SFX
  const targetPeak = 0.62;
  if (peak > 0.001) {
    const scale = Math.min(1.4, targetPeak / peak);
    for (let ch = 0; ch < 2; ch++) {
      const dst = loopBuf.getChannelData(ch);
      for (let i = 0; i < loopFrames; i++) {
        dst[i] *= scale;
      }
    }
  }

  return loopBuf;
}
