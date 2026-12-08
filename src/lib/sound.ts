// Sound effects, synthesized live with Web Audio (no audio files).
//
// The palette is wooden and glassy: short noise "clacks" and low thuds for the
// slab editor, marimba and bell tones (C major pentatonic, so nothing clashes)
// for feedback, and soft pads with a shared reverb for the moments that
// deserve some atmosphere (a new puzzle, revealing a rule, a win).
//
// Everything is quiet and short by design. Sounds are skipped while muted,
// and the audio engine only starts after the first user gesture.

const MUTE_KEY = 'slab.soundMuted';
const MASTER_GAIN = 0.9;
const NOISE_BOOST = 5;
// The level of the sound being played (see LEVELS); building blocks scale by it.
let level = 1;

type Ctx = BaseAudioContext;
let ctx: Ctx | null = null;
let master: GainNode | null = null;
let reverbIn: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let muted = typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1';
const listeners = new Set<(muted: boolean) => void>();

// C major pentatonic, C4 upward.
const SCALE = [261.63, 293.66, 329.63, 392.0, 440.0];
/** Frequency of pentatonic step n (0 = C4; 5 = C5; ...). */
function note(step: number): number {
  const octave = Math.floor(step / SCALE.length);
  return SCALE[((step % SCALE.length) + SCALE.length) % SCALE.length] * 2 ** octave;
}

function makeImpulse(c: Ctx, seconds: number, decay: number): AudioBuffer {
  const length = Math.floor(c.sampleRate * seconds);
  const buffer = c.createBuffer(2, length, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** decay;
  }
  return buffer;
}

function setup(): Ctx | null {
  if (ctx) return ctx;
  const AC: typeof AudioContext | undefined =
    typeof window !== 'undefined' ? (window.AudioContext || (window as any).webkitAudioContext) : undefined;
  if (!AC) return null;
  try {
    ctx = new AC({ latencyHint: 'interactive' });
  } catch {
    return null;
  }
  buildGraph(ctx);
  return ctx;
}

// Master bus (gain + gentle limiter), a shared reverb, and a noise buffer.
function buildGraph(c: Ctx): void {
  ctx = c;
  master = ctx.createGain();
  master.gain.value = MASTER_GAIN;
  // A peak limiter so stacked sounds never get harsh. (A narrow knee: the
  // default 30 dB knee would squash even quiet sounds.)
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -8;
  comp.knee.value = 3;
  comp.ratio.value = 12;
  comp.attack.value = 0.002;
  comp.release.value = 0.12;
  master.connect(comp).connect(ctx.destination);

  const reverb = ctx.createConvolver();
  reverb.buffer = makeImpulse(ctx, 1.7, 3.2);
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 5200;
  reverbIn = ctx.createGain();
  reverbIn.gain.value = 0.9;
  reverbIn.connect(reverb).connect(tone).connect(master);

  noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
}

/** The running audio context, or null when muted or unavailable. */
function audio(): Ctx | null {
  if (muted) return null;
  const c = setup();
  if (!c) return null;
  if (c instanceof AudioContext && c.state === 'suspended') c.resume().catch(() => {});
  return c;
}

/** Call from a user gesture: browsers only allow audio to start after one. */
export function unlockAudio(): void {
  if (muted) return;
  const c = setup();
  if (c instanceof AudioContext && c.state !== 'running') c.resume().catch(() => {});
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(value: boolean): void {
  muted = value;
  localStorage.setItem(MUTE_KEY, value ? '1' : '0');
  if (ctx instanceof AudioContext) {
    if (value) ctx.suspend().catch(() => {});
    else ctx.resume().catch(() => {});
  }
  listeners.forEach(l => l(value));
  if (!value) sound.unmute();
}

export function onMuteChange(listener: (muted: boolean) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// ---------------------------------------------------------------------------
// Building blocks

interface ToneOpts {
  freq: number;
  type?: OscillatorType;
  at?: number;          // seconds from now
  attack?: number;
  decay: number;        // time to fade out
  gain: number;
  slideTo?: number;     // pitch glide target
  slideTime?: number;
  filter?: number;      // lowpass cutoff
  reverb?: number;      // send amount 0..1
  pan?: number;
  detune?: number;
}

function out(c: Ctx, node: AudioNode, reverb = 0, pan = 0): void {
  let last: AudioNode = node;
  if (pan && c.createStereoPanner) {
    const p = c.createStereoPanner();
    p.pan.value = pan;
    last.connect(p);
    last = p;
  }
  last.connect(master!);
  if (reverb > 0) {
    const send = c.createGain();
    send.gain.value = reverb;
    last.connect(send).connect(reverbIn!);
  }
}

function tone(o: ToneOpts): void {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + (o.at ?? 0);
  const osc = c.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.freq, t);
  if (o.detune) osc.detune.value = o.detune;
  if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, t + (o.slideTime ?? o.decay * 0.6));
  const g = c.createGain();
  const attack = o.attack ?? 0.003;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.gain * level, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + o.decay);
  let node: AudioNode = osc;
  if (o.filter) {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.filter;
    node.connect(f);
    node = f;
  }
  node.connect(g);
  out(c, g, o.reverb, o.pan);
  osc.start(t);
  osc.stop(t + attack + o.decay + 0.05);
}

interface NoiseOpts {
  at?: number;
  decay: number;
  gain: number;
  freq: number;          // filter center
  q?: number;
  type?: BiquadFilterType;
  sweepTo?: number;
  attack?: number;
  reverb?: number;
  pan?: number;
}

function noise(o: NoiseOpts): void {
  const c = audio();
  if (!c || !noiseBuffer) return;
  const t = c.currentTime + (o.at ?? 0);
  const src = c.createBufferSource();
  src.buffer = noiseBuffer;
  const f = c.createBiquadFilter();
  f.type = o.type ?? 'bandpass';
  f.frequency.setValueAtTime(o.freq, t);
  f.Q.value = o.q ?? 1;
  if (o.sweepTo) f.frequency.exponentialRampToValueAtTime(o.sweepTo, t + o.decay);
  const g = c.createGain();
  const attack = o.attack ?? 0.001;
  // Filtered noise keeps only a sliver of the spectrum, so it needs more gain
  // than a tone to sound as loud.
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.gain * NOISE_BOOST * level, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + o.decay);
  src.connect(f).connect(g);
  out(c, g, o.reverb, o.pan);
  src.start(t, Math.random() * 0.5);
  src.stop(t + attack + o.decay + 0.05);
}

/** A struck bar: sine fundamental plus a quickly fading 4x partial (marimba-ish). */
function marimba(freq: number, gain: number, at = 0, reverb = 0.15, pan = 0): void {
  tone({ freq, at, decay: 0.45, gain, reverb, pan });
  tone({ freq: freq * 4, at, decay: 0.06, gain: gain * 0.35, reverb, pan });
  noise({ at, decay: 0.012, gain: gain * 0.25, freq: freq * 3, q: 2, pan });
}

/** A small glass bell: FM tone with an inharmonic modulator that fades out. */
function bell(freq: number, gain: number, at = 0, decay = 1.1, reverb = 0.35, pan = 0): void {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + at;
  const carrier = c.createOscillator();
  const mod = c.createOscillator();
  const modGain = c.createGain();
  carrier.frequency.value = freq;
  mod.frequency.value = freq * 3.5;
  modGain.gain.setValueAtTime(freq * 2.2, t);
  modGain.gain.exponentialRampToValueAtTime(freq * 0.05, t + decay * 0.5);
  mod.connect(modGain).connect(carrier.frequency);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain * level, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  carrier.connect(g);
  out(c, g, reverb, pan);
  carrier.start(t); mod.start(t);
  carrier.stop(t + decay + 0.05); mod.stop(t + decay + 0.05);
}

/** A soft, slow chord: detuned triangle voices through a lowpass, into the reverb. */
function pad(freqs: number[], gain: number, at = 0, attack = 0.7, hold = 0.5, release = 2.2, cutoff = 1400): void {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + at;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(cutoff * 0.5, t);
  f.frequency.linearRampToValueAtTime(cutoff, t + attack);
  f.frequency.linearRampToValueAtTime(cutoff * 0.4, t + attack + hold + release);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain * level, t + attack);
  g.gain.setValueAtTime(gain * level, t + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
  f.connect(g);
  out(c, g, 0.8);
  const end = t + attack + hold + release + 0.1;
  freqs.forEach((freq, i) => {
    for (const detune of [-7, 7]) {
      const osc = c.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.detune.value = detune + (i % 2 ? 3 : -3);
      osc.connect(f);
      osc.start(t);
      osc.stop(end);
    }
  });
}

// Keeps rapid-fire sounds (drag clacks) from piling up.
const lastPlayed = new Map<string, number>();
function throttle(key: string, ms: number): boolean {
  const now = performance.now();
  if (now - (lastPlayed.get(key) ?? 0) < ms) return false;
  lastPlayed.set(key, now);
  return true;
}

const jitter = (amount: number) => 1 + (Math.random() * 2 - 1) * amount;

// Chords for the start-of-puzzle ambience, picked per puzzle.
const CHORDS: number[][] = [
  [130.81, 196.0, 246.94, 329.63],   // Cmaj7
  [174.61, 220.0, 261.63, 392.0],    // Fmaj9-ish
  [110.0, 164.81, 196.0, 261.63],    // Am7
  [146.83, 220.0, 261.63, 349.23],   // Dm7
  [98.0, 146.83, 220.0, 293.66],     // Gsus
  [164.81, 246.94, 293.66, 392.0],   // Em7
];

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return Math.abs(h);
}

// ---------------------------------------------------------------------------
// The sounds

const raw = {
  /** Any button: a tiny soft wooden tick. */
  tap() {
    if (!throttle('tap', 40)) return;
    noise({ decay: 0.018, gain: 0.05, freq: 2600 * jitter(0.08), q: 2.5 });
    tone({ freq: 1250 * jitter(0.05), slideTo: 900, decay: 0.03, gain: 0.025 });
  },

  /** Pressing on a slab cell. */
  press() {
    noise({ decay: 0.02, gain: 0.06, freq: 1500 * jitter(0.06), q: 2 });
    tone({ freq: 180, slideTo: 120, decay: 0.035, gain: 0.08, filter: 900 });
  },

  /** A cell clacking into the piece being dragged. Rises a little with each cell. */
  clack(count: number) {
    if (!throttle('clack', 26)) return;
    const lift = Math.min(count, 14);
    const pan = (Math.random() - 0.5) * 0.3;
    noise({ decay: 0.022, gain: 0.11, freq: (1700 + lift * 70) * jitter(0.05), q: 3.5, pan });
    tone({ freq: (150 + lift * 6) * jitter(0.03), slideTo: 95, slideTime: 0.04, decay: 0.05, gain: 0.16, filter: 700, pan });
  },

  /** Breaking a piece apart: a low crack, then pebbles scattering. */
  split(cells: number) {
    tone({ freq: 140, slideTo: 70, decay: 0.08, gain: 0.16, filter: 600 });
    noise({ decay: 0.05, gain: 0.08, freq: 900, q: 1.2 });
    const n = Math.min(Math.max(cells, 2), 9);
    for (let i = 0; i < n; i++) {
      noise({
        at: 0.025 + i * 0.016 + Math.random() * 0.012,
        decay: 0.014,
        gain: 0.06 * (1 - i / (n + 2)),
        freq: (2200 + Math.random() * 2200),
        q: 4,
        pan: (Math.random() - 0.5) * 0.8,
      });
    }
  },

  /** Paint spreading over a piece: a soft, widening swell; pitch follows the color. */
  paint(color: number) {
    const f = color === 0 ? note(3) : note(5 + color);
    // Two slightly detuned voices drifting apart in the stereo field, easing up into pitch.
    tone({ freq: f * 0.97, slideTo: f, slideTime: 0.12, attack: 0.025, decay: 0.26, gain: 0.07, type: 'triangle', filter: 1800, detune: -6, reverb: 0.08, pan: -0.3 });
    tone({ freq: f * 0.97, slideTo: f, slideTime: 0.12, attack: 0.025, decay: 0.26, gain: 0.07, type: 'triangle', filter: 1800, detune: 6, reverb: 0.08, pan: 0.3 });
    tone({ freq: f * 1.5, attack: 0.04, decay: 0.22, gain: 0.02, reverb: 0.15 });
    // A soft wash whose filter opens up, like color flowing outward.
    noise({ decay: 0.2, gain: 0.012, freq: 500, sweepTo: 2600, type: 'lowpass', q: 0.7, attack: 0.03, reverb: 0.1 });
  },

  /** Picking a color swatch. */
  swatch(color: number) {
    const f = color === 0 ? note(8) : note(9 + color);
    tone({ freq: f, decay: 0.07, gain: 0.05 });
    tone({ freq: f * 2, decay: 0.03, gain: 0.015 });
  },

  undo() {
    tone({ freq: 880, slideTo: 620, decay: 0.08, gain: 0.05, type: 'triangle' });
    tone({ at: 0.05, freq: 620, slideTo: 470, decay: 0.08, gain: 0.04, type: 'triangle' });
  },

  /** Wiping the slab clean: a soft brush. */
  reset() {
    noise({ decay: 0.22, gain: 0.05, freq: 4200, q: 0.8, type: 'lowpass', sweepTo: 400, attack: 0.03 });
    tone({ at: 0.1, freq: 196, decay: 0.12, gain: 0.05, filter: 800 });
  },

  /** The rule's verdict on a slab you built. */
  verdict(star: boolean) {
    if (star) {
      bell(note(12), 0.07, 0, 0.9, 0.3);
      bell(note(14), 0.06, 0.07, 1.1, 0.35);
    } else {
      // A muted wooden knock: clearly "no", never harsh.
      tone({ freq: 233, slideTo: 180, decay: 0.12, gain: 0.12, type: 'triangle', filter: 900 });
      tone({ at: 0.08, freq: 175, slideTo: 140, decay: 0.16, gain: 0.1, type: 'triangle', filter: 700 });
      noise({ decay: 0.03, gain: 0.04, freq: 800, q: 2 });
    }
  },

  /** Starting a guess round: a hush, then three rising notes. */
  guessStart() {
    noise({ decay: 0.4, gain: 0.025, freq: 600, q: 0.7, sweepTo: 2400, attack: 0.25, reverb: 0.5 });
    [7, 9, 11].forEach((s, i) => marimba(note(s), 0.07, 0.12 + i * 0.09, 0.3));
  },

  /** A right answer; climbs higher with each one in a row. */
  right(streak: number) {
    const step = 9 + Math.min(streak, 6);
    marimba(note(step), 0.12, 0, 0.25);
    bell(note(step + 5), 0.035, 0.05, 0.7, 0.4);
  },

  /** A wrong answer: two soft falling notes. */
  wrong() {
    tone({ freq: 196, slideTo: 185, decay: 0.16, gain: 0.1, type: 'square', filter: 650 });
    tone({ at: 0.11, freq: 165, slideTo: 150, decay: 0.24, gain: 0.09, type: 'square', filter: 520 });
  },

  /** Every slab in a round right. */
  perfectRound() {
    [5, 7, 9, 10, 12].forEach((s, i) => bell(note(s), 0.06, i * 0.07, 0.8, 0.4, (i - 2) * 0.15));
    noise({ at: 0.3, decay: 0.4, gain: 0.02, freq: 7000, q: 0.8, reverb: 0.6 });
  },

  /** A round with misses: a gentle resolving cadence, not a scolding. */
  missedRound() {
    marimba(note(7), 0.08, 0, 0.3);
    marimba(note(6), 0.07, 0.14, 0.3);
    pad([note(-2), note(1), note(3)], 0.035, 0.2, 0.3, 0.1, 0.9, 900);
  },

  /** A new badge: a small fanfare. */
  win() {
    pad([note(0), note(2), note(5)], 0.045, 0, 0.3, 0.3, 1.2, 1800);
    [10, 12, 13, 15].forEach((s, i) => bell(note(s), 0.065, 0.05 + i * 0.1, 0.9, 0.4, (i - 1.5) * 0.2));
    marimba(note(15), 0.08, 0.5, 0.4);
  },

  /** All guesses used without a win. */
  outOfGuesses() {
    pad([note(-5), note(-2), note(1)], 0.04, 0, 0.4, 0.2, 1.2, 800);
    marimba(note(4), 0.06, 0.2, 0.4);
    marimba(note(1), 0.06, 0.45, 0.4);
  },

  /** Opening a puzzle: a soft swell, its chord picked by the puzzle. */
  puzzleStart(seed: string) {
    if (!throttle('puzzleStart', 1500)) return;
    const chord = CHORDS[hash(seed) % CHORDS.length];
    pad(chord, 0.032, 0, 0.6, 0.3, 1.6, 1200);
    noise({ decay: 1.0, gain: 0.012, freq: 1800, q: 0.5, attack: 0.5, reverb: 0.6 });
    bell(chord[3] * 2, 0.03, 0.35, 1.1, 0.5, 0.2);
  },

  /** Revealing a rule: a shimmering rise into a warm chord. */
  reveal() {
    pad([note(0), note(3), note(7)], 0.04, 0, 0.5, 0.4, 1.5, 1600);
    [5, 7, 8, 10, 12, 13, 15].forEach((s, i) => bell(note(s), 0.04, i * 0.075, 1.0, 0.45, (i - 3) * 0.12));
    noise({ decay: 0.6, gain: 0.015, freq: 6000, q: 0.7, attack: 0.3, reverb: 0.6 });
  },

  /** A small accomplishment (tutorial checklist, idea ruled out). */
  check() {
    bell(note(14), 0.045, 0, 0.6, 0.3);
    bell(note(17), 0.04, 0.06, 0.8, 0.35);
  },

  /** Crossing something out. */
  strike() {
    noise({ decay: 0.12, gain: 0.04, freq: 3200, q: 1.2, sweepTo: 1300 });
  },

  /** A slab card sliding to another section. */
  move(up: boolean) {
    noise({ decay: 0.07, gain: 0.03, freq: up ? 1400 : 2400, q: 1, sweepTo: up ? 2600 : 1200 });
    tone({ freq: up ? 520 : 600, slideTo: up ? 700 : 450, decay: 0.07, gain: 0.04 });
  },

  /** Slabs arriving in a list: a light cascade. */
  arrive(count: number) {
    const n = Math.min(count, 6);
    for (let i = 0; i < n; i++) tone({ at: i * 0.035, freq: note(10 + i) * jitter(0.01), decay: 0.06, gain: 0.03 });
  },

  remove() {
    tone({ freq: 300, slideTo: 140, decay: 0.09, gain: 0.07, filter: 900 });
    noise({ decay: 0.04, gain: 0.04, freq: 1100, q: 1.5 });
  },

  /** Something finished well (a link created). */
  success() {
    [9, 12, 14].forEach((s, i) => bell(note(s), 0.06, i * 0.08, 0.8, 0.3));
  },

  /** A problem the player should notice (rule error). */
  problem() {
    tone({ freq: 311, decay: 0.12, gain: 0.05, type: 'triangle', filter: 1200 });
    tone({ at: 0.1, freq: 277, decay: 0.18, gain: 0.05, type: 'triangle', filter: 1000 });
  },

  /** Moving between tutorial steps. */
  page(forward: boolean) {
    noise({ decay: 0.1, gain: 0.025, freq: forward ? 1800 : 2600, q: 0.9, sweepTo: forward ? 3600 : 1200, attack: 0.02 });
  },

  /** Sound switched back on. */
  unmute() {
    bell(note(12), 0.05, 0.02, 0.7, 0.3);
    bell(note(16), 0.04, 0.09, 0.9, 0.35);
  },
};

// How loud each sound is relative to the numbers written above, calibrated by
// rendering every sound offline and measuring its peak. Targets: UI ticks just
// audible (~0.06), slab sounds present but short (~0.15-0.22), feedback and
// celebrations a little louder (~0.2-0.35), ambience soft (~0.18).
const LEVELS: Partial<Record<keyof typeof raw, number>> = {
  tap: 4, press: 6.5, clack: 7, split: 3.2, paint: 2.1, swatch: 5.5, undo: 2.3, reset: 0.9,
  verdict: 1.7, guessStart: 1.3, right: 2.6, wrong: 1.35, perfectRound: 1.0, missedRound: 0.85,
  win: 0.8, outOfGuesses: 0.65, puzzleStart: 0.5, reveal: 0.7, check: 1.6, strike: 2.2,
  move: 4, arrive: 1.9, remove: 3.8, success: 1.0, problem: 1.8, page: 1.5, unmute: 1.35,
};

export const sound = Object.fromEntries(
  (Object.keys(raw) as (keyof typeof raw)[]).map(name => [name, (...args: unknown[]) => {
    level = LEVELS[name] ?? 1;
    try {
      (raw[name] as (...a: unknown[]) => void)(...args);
    } finally {
      level = 1;
    }
  }]),
) as typeof raw;

// Unlock audio on the first gesture, and give every button a tap sound
// unless it (or an ancestor) has data-sound, meaning it plays its own.
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', ev => {
    unlockAudio();
    const target = ev.target as Element | null;
    const button = target?.closest?.('button, a[href], [role="button"], [role="tab"]') as HTMLButtonElement | null;
    if (!button || button.closest('[data-sound]') || (button as HTMLButtonElement).disabled) return;
    sound.tap();
  }, { capture: true, passive: true });
  document.addEventListener('keydown', unlockAudio, { capture: true, passive: true });
}

/**
 * Renders sounds into a buffer instead of playing them, for checking levels
 * and lengths (development only; not used by the app).
 */
export async function renderOffline(play: () => void, seconds = 3, sampleRate = 44100): Promise<AudioBuffer> {
  const saved = { ctx, master, reverbIn, noiseBuffer, muted };
  const offline = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  buildGraph(offline);
  muted = false;
  lastPlayed.clear();
  try {
    play();
  } finally {
    ({ ctx, master, reverbIn, noiseBuffer, muted } = saved);
    lastPlayed.clear();
  }
  return offline.startRendering();
}
