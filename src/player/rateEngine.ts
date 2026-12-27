import { ensureGraph } from './audioGraph';

/**
 * Playback speed through Web Audio, for Linux (WebKitGTK), where the media element cannot change
 * its speed cleanly. The track is decoded once and played from an AudioBufferSourceNode whose
 * playbackRate changes speed and pitch together, like a record. Rate changes ramp in place (no
 * hard stop/restart clicks), and start/pause/seek/stop apply short micro-fades so the equalizer's
 * filters never ring or pop. Output goes through the equalizer's graph when it exists.
 */

/** Longer tracks would not fit comfortably in memory as decoded PCM (about 100 MB for 5 minutes). */
export const MAX_RATE_SECONDS = 15 * 60;
const RATE_TIME_CONSTANT = 0.015;
const VOL_TIME_CONSTANT = 0.012;
const FADE_IN_SEC = 0.01;
const FADE_OUT_SEC = 0.008;

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let buffer: AudioBuffer | null = null;
let bufferKey = '';
let src: AudioBufferSourceNode | null = null;
let srcGain: GainNode | null = null;
let rate = 1;
let volume = 1;
let offset = 0;
let anchorTime = 0;
let timer: ReturnType<typeof setInterval> | undefined;
let onEnded: (() => void) | null = null;
let onTick: ((pos: number) => void) | null = null;

function context(): AudioContext {
  if (!ctx) {
    // The equalizer's context when it exists: the buffer then passes through the same graph.
    const g = ensureGraph();
    ctx = g ? g.ctx : new AudioContext();
    out = ctx.createGain();
    out.gain.value = volume;
    out.connect(g ? g.preamp : ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** Commit elapsed playback time into `offset` before changing rate or stopping. */
function syncClock(now: number) {
  if (!src) return;
  const dt = Math.max(0, now - anchorTime);
  offset += dt * rate;
  if (buffer) offset = Math.min(buffer.duration, offset);
  anchorTime = now;
}

export const hasBuffer = (key: string) => buffer !== null && bufferKey === key;
export const isPlaying = () => src !== null;

/** Decode a whole track. Throws when the browser cannot decode it or it is too long. */
export async function load(key: string, blob: Blob, current: () => boolean): Promise<void> {
  const c = context();
  const data = await blob.arrayBuffer();
  if (!current()) return;
  const pcm = await c.decodeAudioData(data);
  if (!current()) return;
  if (pcm.duration > MAX_RATE_SECONDS) throw new Error(`track is ${Math.round(pcm.duration)} s, speed works up to ${MAX_RATE_SECONDS} s`);
  buffer = pcm;
  bufferKey = key;
}

export function setHandlers(ended: () => void, tick: (pos: number) => void) {
  onEnded = ended;
  onTick = tick;
}

/** Where the sound is now, in track seconds. */
export function position(): number {
  if (!buffer) return offset;
  if (!src || !ctx) return Math.min(buffer.duration, Math.max(0, offset));
  const elapsed = Math.max(0, ctx.currentTime - anchorTime);
  return Math.min(buffer.duration, Math.max(0, offset + elapsed * rate));
}

function stopSource(fade = true) {
  clearInterval(timer);
  timer = undefined;
  const oldSrc = src;
  const oldGain = srcGain;
  src = null;
  srcGain = null;
  if (!oldSrc) return;
  oldSrc.onended = null;
  if (fade && ctx && oldGain) {
    const now = ctx.currentTime;
    const stopAt = now + FADE_OUT_SEC + 0.002;
    try {
      oldGain.gain.cancelScheduledValues(now);
      oldGain.gain.setValueAtTime(oldGain.gain.value, now);
      oldGain.gain.linearRampToValueAtTime(0, now + FADE_OUT_SEC);
      oldSrc.stop(stopAt);
    } catch {
      /* already stopped */
    }
    setTimeout(() => {
      try {
        oldSrc.disconnect();
        oldGain.disconnect();
      } catch {
        /* already disconnected */
      }
    }, Math.ceil((FADE_OUT_SEC + 0.03) * 1000));
    return;
  }
  try {
    oldSrc.stop();
  } catch {
    /* already stopped */
  }
  oldSrc.disconnect();
  oldGain?.disconnect();
}

function startSource() {
  if (!buffer) return;
  const c = context();
  const now = c.currentTime;
  const s = c.createBufferSource();
  const g = c.createGain();
  s.buffer = buffer;
  s.playbackRate.setValueAtTime(rate, now);
  g.gain.setValueAtTime(0, now);
  g.gain.linearRampToValueAtTime(1, now + FADE_IN_SEC);
  s.connect(g);
  g.connect(out!);
  s.onended = () => {
    if (src !== s) return;
    offset = 0;
    anchorTime = 0;
    stopSource(false);
    onEnded?.();
  };
  s.start(0, Math.min(Math.max(0, offset), Math.max(0, buffer.duration - 0.001)));
  anchorTime = now;
  src = s;
  srcGain = g;
  timer = setInterval(() => onTick?.(position()), 250);
}

/** Start from `from` (or from where it was paused). */
export function play(from?: number) {
  if (from !== undefined) offset = Math.min(Math.max(0, from), buffer?.duration ?? 0);
  if (src) return;
  startSource();
}

/** Stop with a short micro-fade and keep the position. Returns it. */
export function pause(): number {
  const p = position();
  stopSource(true);
  offset = p;
  return p;
}

/** Jump to `t`; crossfades cleanly if already playing. */
export function seek(t: number) {
  const wasPlaying = src !== null;
  stopSource(wasPlaying);
  offset = Math.min(Math.max(0, t), buffer?.duration ?? 0);
  if (wasPlaying) startSource();
}

/** Ramp the speed smoothly in place — never stops or restarts the playing node. */
export function setRate(r: number) {
  if (r === rate) return;
  if (src && ctx) {
    const now = ctx.currentTime;
    syncClock(now);
    rate = r;
    src.playbackRate.cancelScheduledValues(now);
    src.playbackRate.setValueAtTime(src.playbackRate.value, now);
    src.playbackRate.setTargetAtTime(rate, now, RATE_TIME_CONSTANT);
    return;
  }
  rate = r;
}

export function setVolume(v: number) {
  volume = v;
  if (!out) return;
  if (ctx) {
    const now = ctx.currentTime;
    out.gain.cancelScheduledValues(now);
    out.gain.setTargetAtTime(v, now, VOL_TIME_CONSTANT);
  } else {
    out.gain.value = v;
  }
}

/** Forget the buffer (track change, or back to normal speed). */
export function stop() {
  stopSource(true);
  buffer = null;
  bufferKey = '';
  offset = 0;
  anchorTime = 0;
}
