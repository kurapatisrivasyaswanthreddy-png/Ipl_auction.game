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
