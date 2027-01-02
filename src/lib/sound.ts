/**
 * Auction alerts made with the Web Audio API (no sound files).
 * Phones only allow audio after the player has touched the page, so
 * `unlockAudio()` is called from the first tap.
 */

type Ctx = AudioContext;
let ctx: Ctx | null = null;
/** Browsers refuse vibration (and log an error) before the first tap. */
let touched = false;
const KEY = 'auction-arena.sound';

export function soundEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSoundEnabled(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // ignore: the choice just won't be remembered
  }
}

/** Creates/resumes the audio engine. Must run inside a tap or click. */
export function unlockAudio(): void {
  touched = true;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

export function audioReady(): boolean {
  return !!ctx && ctx.state === 'running';
}

function tone(freq: number, startOffsetS: number, durS: number, volume: number, type: OscillatorType = 'sine') {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + startOffsetS;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  // Short attack and release so beeps don't click.
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + durS);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + durS + 0.02);
}

function vibrate(pattern: number | number[]) {
  if (!touched) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // not supported (e.g. iPhone): ignore
  }
}

/** Countdown beep for 5…1 seconds left; the last second is higher and longer. */
export function countdownBeep(secondsLeft: number): void {
  if (!soundEnabled()) return;
  const last = secondsLeft <= 1;
  tone(last ? 1320 : 880, 0, last ? 0.32 : 0.13, last ? 0.32 : 0.22, 'square');
  vibrate(last ? 180 : 60);
}

/** Two rising notes when a player is sold. */
export function soldChime(): void {
  if (!soundEnabled()) return;
  tone(660, 0, 0.18, 0.25, 'triangle');
  tone(990, 0.16, 0.32, 0.25, 'triangle');
  vibrate([80, 60, 120]);
}

/** One low note when nobody bid. */
export function unsoldTone(): void {
  if (!soundEnabled()) return;
  tone(330, 0, 0.35, 0.2, 'sine');
}

/** A short burst of filtered noise: the wooden knock of a gavel or a soft pop. */
function knock(startOffsetS: number, volume: number, freq = 180, durS = 0.12) {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + startOffsetS;
  const len = Math.max(1, Math.floor(ctx.sampleRate * durS));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(freq, t);
  filter.Q.setValueAtTime(1.2, t);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, t);
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start(t);
  src.stop(t + durS + 0.02);
}

/** Gavel: two quick knocks on the block, used before every result. */
function gavel() {
  knock(0, 1.4, 160, 0.14);
  knock(0.16, 1.6, 150, 0.18);
}

/** A new player is on the block: a quick rising sweep. */
export function newLotSound(): void {
  if (!soundEnabled()) return;
  tone(440, 0, 0.1, 0.12, 'triangle');
  tone(587, 0.08, 0.1, 0.12, 'triangle');
  tone(784, 0.16, 0.18, 0.14, 'triangle');
}

/** Someone else raised the price: a light tick. */
export function bidTick(): void {
  if (!soundEnabled()) return;
  tone(1200, 0, 0.05, 0.1, 'square');
}

/** Your leading bid was beaten: two falling notes and a buzz. */
export function outbidAlert(): void {
  if (!soundEnabled()) return;
  tone(880, 0, 0.12, 0.26, 'sawtooth');
  tone(587, 0.12, 0.22, 0.26, 'sawtooth');
  vibrate([60, 40, 60]);
}

/** Hammer falls for someone else: gavel, then the sold chime. */
export function soldSound(): void {
  if (!soundEnabled()) return;
  gavel();
  tone(660, 0.36, 0.18, 0.2, 'triangle');
  tone(990, 0.5, 0.3, 0.2, 'triangle');
  vibrate([80, 60, 120]);
}

/** The player is yours: gavel and a short fanfare. */
export function wonFanfare(): void {
  if (!soundEnabled()) return;
  gavel();
  const notes = [523, 659, 784, 1047];
  notes.forEach((f, i) => tone(f, 0.36 + i * 0.1, 0.16, 0.22, 'triangle'));
  tone(1047, 0.76, 0.5, 0.24, 'triangle');
  tone(1319, 0.76, 0.5, 0.14, 'sine');
  vibrate([100, 50, 100, 50, 220]);
}

let lastPop = 0;
/** Someone reacted: a soft pop, at most a few a second so a flood of emojis stays pleasant. */
export function reactionPop(): void {
  if (!soundEnabled()) return;
  const now = Date.now();
  if (now - lastPop < 250) return;
  lastPop = now;
  knock(0, 0.5, 1400 + Math.random() * 600, 0.05);
}
