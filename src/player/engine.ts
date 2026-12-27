import type Hls from 'hls.js';
import { api } from '../core';
import { audio } from './element';
import type { Track } from '../core/types';
import { isAndroid, isTauri, nativeFetch } from '../platform';
import { useLibrary } from '../store/library';
import { usePlayer } from '../store/player';
import { useSettings } from '../store/settings';
import { pushNotice, tr } from '../store/islandNotice';
import { toast } from '../ui/components/Toast';
import { audioMime, downloadRanged, fetchAudioFile, mediaProxyBase, PROXIED, YT_UA } from './fetchAudio';
import * as rateEngine from './rateEngine';
import { continueQueue, wantsContinuation } from './autoplay';
import { castSeek, castSetPlaying, castSetVolume, castTrack, hasCastOutput, isCasting, stopCastOutput, useCast } from './cast';
import { initOffline, isDownloaded, offlineBlob, offlinePlayback } from './offline';
import { useStats } from '../store/stats';
import { useEq } from './equalizer';
import { useSleep } from './sleep';
import { findFallbacks } from './fallback';

void initOffline();

/**
 * Single audio element driven by the player store. Subscribes to the store and
 * reacts to track/playing changes; pushes time updates back into the store.
 */
audio.preload = 'auto';

let hls: Hls | null = null;
let hlsStartup: ReturnType<typeof setTimeout> | undefined;
let pendingSeek: { token: number; position: number } | null = null;
let loadedKey: string | null = null;
let loadToken = 0;
let loadingToken: number | null = null;
let speedToken = 0;
let speedAbort: AbortController | null = null;
function invalidateSpeed() {
  speedAbort?.abort();
  speedAbort = null;
  return ++speedToken;
}
let bufferingKey: string | null = null;
let elementToken = -1;
const isCurrentLoad = (token: number, key: string) =>
  token === loadToken && usePlayer.getState().current()?.key === key;
let blobUrl: string | null = null;
/** Key of the track playing from its download (see brokenDownload). */
let localKey: string | null = null;
/** True while a new source is being attached (the element may emit a spurious pause). */
let switching = false;

const resetSource = () => {
  clearTimeout(hlsStartup);
  hls?.destroy();
  hls = null;
  const old = blobUrl;
  blobUrl = null;
  // Release the previous URL after attach or clear has replaced the element source.
  if (old) queueMicrotask(() => URL.revokeObjectURL(old));
};

/**
 * Native platforms: download YouTube audio through the native fetch in parallel 1 MB ranges and
 * play it from a blob. The webview's own media stack cannot be used for googlevideo URLs:
 * WebKitGTK's GStreamer source never starts (play() hangs without an error) and other webviews
 * get 403 for URLs issued to the iOS client.
 */
async function viaNativeBlob(url: string, token: number) {
  if (!nativeFetch) throw new Error('unavailable');
  const parts = await downloadRanged(url, nativeFetch, { headers: /\.googlevideo\.com\//.test(url) ? { 'User-Agent': YT_UA } : {}, alive: () => token === loadToken });
  if (token !== loadToken) throw new Error('superseded');
  return URL.createObjectURL(new Blob(parts, { type: audioMime(url) }));
}

const isYouTubeAudio = (t: Track) => t.source === 'youtube' || t.source === 'deezer' || t.source === 'yandex';

async function attach(url: string, kind: 'progressive' | 'hls', token: number, ownsUrl = false) {
  const HlsCtor = kind === 'hls' && (isAndroid || !audio.canPlayType('application/vnd.apple.mpegurl'))
    ? (await import('hls.js')).default : null;
  if (token !== loadToken) {
    if (ownsUrl) URL.revokeObjectURL(url);
    return;
  }
  suppressPause();
  resetSource();
  if (ownsUrl) blobUrl = url;
  elementToken = token;
  applyRate(usePlayer.getState().rate);
  // Android's WebView claims native HLS but its media player cannot open SoundCloud's signed playlists
  // (FileNotFoundException: No content provider): those go through hls.js there.
  if (HlsCtor) {
    const instance = new HlsCtor({ enableWorker: true });
    hls = instance;
    const fail = (message: string) => {
      if (token !== loadToken || hls !== instance) return;
      const track = usePlayer.getState().current();
      if (!track) return;
      elementToken = -1;
      resetSource();
      if (localKey === track.key) brokenDownload(track, usePlayer.getState().position, new Error(message));
      else void onUnavailable(track, new Error(message));
    };
    instance.on(HlsCtor.Events.ERROR, (_event, data) => {
      if (data.fatal) fail(data.details);
    });
    hlsStartup = setTimeout(() => fail('HLS manifest timed out'), 20_000);
    instance.once(HlsCtor.Events.MANIFEST_PARSED, () => {
      clearTimeout(hlsStartup);
      if (usePlayer.getState().playing && !speedByBuffer()) {
        hlsStartup = setTimeout(() => {
          if (usePlayer.getState().playing && audio.readyState < 3) fail('HLS audio startup timed out');
        }, 20_000);
      }
    });
    instance.loadSource(url);
    instance.attachMedia(audio);
    return;
  }
  console.info(`[player] attach ${kind} ${url.slice(0, 24)}… token ${loadToken}`);
  audio.src = url;
}

/** Pause the local element without the store hearing about it (its pause event would stop the cast). */
function quiet() {
  suppressPause();
  audio.pause();
}

let pauseTimer: ReturnType<typeof setTimeout>;
function suppressPause() {
  clearTimeout(pauseTimer);
  switching = true;
  pauseTimer = setTimeout(() => { switching = false; }, 150);
}

// player/cast.ts: a device was connected / left.
window.addEventListener('sonara-cast', () => {
  const state = usePlayer.getState();
  const track = state.current();
  if (track) void load(track, state.position);
});
window.addEventListener('sonara-cast-end', () => {
  const st = usePlayer.getState();
  const cur = st.current();
  if (!cur) return;
  ++loadToken;
  invalidateSpeed();
  bufferingKey = null;
  loadingToken = null;
  loadedKey = null; // force a reload of the source on this device
  if (st.playing) void load(cur, st.position);
  else st.patch({ loading: false });
});

const alternates = new Map<string, Track>();

async function load(track: Track, startAt = 0, sourceTrack = alternates.get(track.key) ?? track) {
  const token = ++loadToken;
  loadingToken = token;
  invalidateSpeed();
  bufferingKey = null;
  rateEngine.stop();
  quiet();
  useEq.getState().followTrack(track);
  if (loadedKey !== track.key) retried.delete(track.key);
  loadedKey = track.key;
  usePlayer.getState().patch({ loading: true, error: null, buffered: 0, position: startAt, duration: track.duration || 0 });
  updateMediaSession(track);
  try {
    if (isCasting()) {
      if (await castTrack(track, () => isCurrentLoad(token, track.key))) return;
      if (!isCurrentLoad(token, track.key)) return;
    }
    // Downloaded: play the stored file, no network needed.
    const local = sourceTrack.key === track.key && !streamOnly.has(track.key) ? await offlinePlayback(track.key) : null;
    if (token !== loadToken) return;
    const s = local ? { url: local.url, kind: local.kind } : await api.stream(sourceTrack);
    if (token !== loadToken) return;
    localKey = local ? track.key : null;
    // offline.ts keeps the object URLs alive while the track plays and revokes them afterwards.
    if (local) await attach(local.url, local.kind, token);
    // Desktop (Tauri): always through the native fetch, see viaNativeBlob. Android plays the
    // URL directly and falls back to it in playSafe.
    else if (isYouTubeAudio(sourceTrack) && isTauri && PROXIED.test(s.url)) {
      // Desktop: through the app's local media proxy (src-tauri/src/media_proxy.rs): streams,
      // seeks with Range, and keeps megabytes of audio out of the IPC bridge.
      const base = await mediaProxyBase();
      if (token !== loadToken) return;
      const url = base ? base + encodeURIComponent(s.url) : await viaNativeBlob(s.url, token);
      await attach(url, 'progressive', token, !base);
    } else await attach(s.url, s.kind, token);
    if (!isCurrentLoad(token, track.key)) return;
    const position = usePlayer.getState().position;
    // Resume position only once metadata is known; setting it earlier is ignored or aborts play().
    if (speedByBuffer()) {
      quiet();
      await playBuffered(track, position);
    } else {
      if (position > 0) seekElement(position);
      if (usePlayer.getState().playing) await playSafe(sourceTrack, s.url, token);
      else usePlayer.getState().patch({ loading: false });
    }
    if (isCurrentLoad(token, track.key)) useLibrary.getState().pushRecent(track);
  } catch (e) {
    if (token !== loadToken) return;
    if (localKey === track.key) return brokenDownload(track, usePlayer.getState().position, e as Error);
    void onUnavailable(track, e as Error, sourceTrack);
  } finally {
    if (loadingToken === token) loadingToken = null;
  }
}

/** A download that does not play (damaged file): drop it and stream the track instead. */
/** Tracks whose saved copy did not play in this session: they stream, and the copy is kept. */
const streamOnly = new Set<string>();

/** A saved copy that does not play is kept (never deleted): the track plays from the network instead. */
function brokenDownload(track: Track, startAt: number, e: Error) {
  console.warn('[player] saved copy does not play, streaming it; the copy stays in downloads:', track.title, e);
  localKey = null;
  streamOnly.add(track.key);
  void load(track, startAt);
}

async function playSafe(track: Track, url: string, token: number) {
  const shouldPlay = () => token === loadToken && token === elementToken && usePlayer.getState().playing;
  try {
    await audio.play();
  } catch (e) {
    if (!shouldPlay()) return;
    const name = (e as Error).name;
    if (name === 'NotAllowedError') {
      usePlayer.getState().patch({ playing: false, loading: false });
      return;
    }
    // A fresh source can abort the first play() (seek / source switch in flight): retry when ready.
    if (name === 'AbortError') {
      await new Promise<void>((resolve) => {
        if (audio.readyState >= 3) return resolve();
        audio.addEventListener('canplay', () => resolve(), { once: true });
        setTimeout(resolve, 4000);
      });
      if (shouldPlay()) await audio.play();
      return;
    }
    if (isYouTubeAudio(track) && nativeFetch && !isTauri && !url.startsWith('blob:')) {
      const source = await viaNativeBlob(url, token);
      await attach(source, 'progressive', token, true);
      if (token === loadToken) seekElement(usePlayer.getState().position);
      if (shouldPlay()) await audio.play();
      return;
    }
    throw e;
  }
}

/** Tracks already retried with a fresh link (a cached one may have expired early). */
const retried = new Set<string>();
const fallbackSearch = new Map<string, Promise<Track[]>>();
const triedFallbacks = new Map<string, Set<string>>();
const findingFallback = new Set<string>();

async function onUnavailable(track: Track, e: Error, sourceTrack = alternates.get(track.key) ?? track) {
  const token = loadToken;
  if (usePlayer.getState().current()?.key !== track.key || findingFallback.has(track.key)) return;
  if (!retried.has(sourceTrack.key)) {
    retried.add(sourceTrack.key);
    console.warn('[player] retrying with a fresh link:', track.title, e);
    api.forgetStream(sourceTrack.key);
    void load(track, usePlayer.getState().position, sourceTrack);
    return;
  }
  findingFallback.add(track.key);
  usePlayer.getState().patch({ loading: true });
  const tried = triedFallbacks.get(track.key) ?? new Set<string>();
  tried.add(sourceTrack.key);
  triedFallbacks.set(track.key, tried);
  try {
    if (!fallbackSearch.has(track.key)) {
      const { sources } = useSettings.getState();
      fallbackSearch.set(track.key, findFallbacks(track, (q, source) => api.search(q, source), {
        soundcloud: sources.soundcloud,
        youtube: sources.youtube,
      }));
    }
    const next = (await fallbackSearch.get(track.key)!).find((candidate) => !tried.has(candidate.key));
    if (token !== loadToken || usePlayer.getState().current()?.key !== track.key) return;
    if (next) {
      tried.add(next.key);
      alternates.set(track.key, next);
      console.info(`[player] ${track.title}: trying ${next.source} copy ${next.id}`);
      pushNotice({ kind: 'queue', text: tr('Trying another source', 'Пробуем другой источник'), detail: `${track.title} · ${next.source === 'youtube' ? 'YouTube' : 'SoundCloud'}` });
      void load(track, usePlayer.getState().position, next);
      return;
    }
  } catch (searchError) {
    console.warn('[player] alternative search failed:', track.title, searchError);
  } finally {
    findingFallback.delete(track.key);
  }
  if (!isCurrentLoad(token, track.key)) return;
  console.warn('[player]', track.title, e);
  const st = usePlayer.getState();
  const skip = useSettings.getState().skipUnavailable && st.playing && st.index + 1 < st.queue.length;
  st.patch({ loading: false, error: e.message, ...(skip ? {} : { playing: false }) });
  if (useSettings.getState().islandPlayer) pushNotice({ kind: 'warn', text: tr('Track unavailable', 'Трек недоступен'), detail: track.title });
  else toast(`«${track.title}» — ${navigator.language.startsWith('ru') ? 'недоступен' : 'unavailable'}`);
  if (skip) {
    setTimeout(() => {
      if (isCurrentLoad(token, track.key) && usePlayer.getState().playing) usePlayer.getState().next();
    }, 400);
  }
}

audio.addEventListener('timeupdate', () => {
  if (elementToken !== loadToken || hasCastOutput() || speedByBuffer()) return;
  usePlayer.getState().patch({ position: audio.currentTime });
  if (!audio.paused) trackListening(audio.currentTime);
});

// Count elapsed listening time while the active output makes progress.
let statPlayback: { key: string; restart: number; position: number; sampledAt: number; seconds: number; counted: boolean } | null = null;
function trackListening(position: number) {
  const player = usePlayer.getState();
  const track = player.current();
  if (!track || !player.playing || player.loading) return;
  const now = performance.now();
  if (!statPlayback || statPlayback.key !== track.key || statPlayback.restart !== player.restart) {
    statPlayback = { key: track.key, restart: player.restart, position, sampledAt: now, seconds: 0, counted: false };
    return;
  }
  const advance = position - statPlayback.position;
  const wallSeconds = (now - statPlayback.sampledAt) / 1000;
  statPlayback.position = position;
  statPlayback.sampledAt = now;
  const rate = hasCastOutput() ? 1 : player.rate;
  const elapsed = Math.min(wallSeconds, advance / rate);
  if (elapsed <= 0) return;
  useStats.getState().add(track.artist, elapsed);
  statPlayback.seconds += elapsed;
  if (!statPlayback.counted && statPlayback.seconds >= 30) {
    statPlayback.counted = true;
    useStats.getState().countPlay(track.artist, track);
  }
}

usePlayer.subscribe((state, previous) => {
  if (statPlayback && (state.playing !== previous.playing || state.loading !== previous.loading || state.rate !== previous.rate)) {
    statPlayback.position = state.position;
    statPlayback.sampledAt = performance.now();
  }
  if (hasCastOutput() && useCast.getState().state === 'playing' && state.position !== previous.position) {
    trackListening(state.position);
  }
});
audio.addEventListener('durationchange', () => {
  // Streams without a known length report 0 or Infinity: keep the catalogue duration then.
  if (elementToken === loadToken && Number.isFinite(audio.duration) && audio.duration > 0) usePlayer.getState().patch({ duration: audio.duration });
});
audio.addEventListener('progress', () => {
  if (elementToken === loadToken && audio.buffered.length) usePlayer.getState().patch({ buffered: audio.buffered.end(audio.buffered.length - 1) });
});
// Element events only mirror *external* changes (media keys, OS interruptions) into the store.
// Our own play()/pause() calls already match the store, so these become no-ops — no feedback loop.
audio.addEventListener('playing', () => {
  const st = usePlayer.getState();
  if (elementToken !== loadToken || !st.playing || hasCastOutput() || speedByBuffer()) {
    audio.pause();
    return;
  }
  clearTimeout(hlsStartup);
  st.patch({ loading: false });
});
audio.addEventListener('waiting', () => {
  if (elementToken === loadToken && usePlayer.getState().playing && !hasCastOutput() && !speedByBuffer()) usePlayer.getState().patch({ loading: true });
});
audio.addEventListener('pause', () => {
  if (switching || loadingToken === loadToken || hasCastOutput() || speedByBuffer() || audio.ended) return;
  const st = usePlayer.getState();
  if (st.playing) st.patch({ playing: false, loading: false });
});
audio.addEventListener('error', () => {
  const t = usePlayer.getState().current();
  if (elementToken !== loadToken || hasCastOutput() || !t || t.key !== loadedKey || !audio.src) return;
  const sourceTrack = alternates.get(t.key) ?? t;
  console.warn(`[player] element error on ${audio.src.slice(0, 24)}…: code ${audio.error?.code}, ${audio.error?.message}, readyState ${audio.readyState}, networkState ${audio.networkState}, blobUrl ${blobUrl ? blobUrl.slice(-8) : 'none'}, localKey ${localKey ? 'yes' : 'no'}`);
  if (localKey === t.key) return brokenDownload(t, audio.currentTime, new Error(audio.error?.message || 'Playback error'));
  // Android: retry through the native fetch. Desktop never does (megabytes over IPC freeze the page).
  if (isYouTubeAudio(sourceTrack) && nativeFetch && !isTauri && !blobUrl) {
    const src = audio.src;
    const token = loadToken;
    viaNativeBlob(src, token)
      .then(async (u) => {
        await attach(u, 'progressive', token, true);
        if (!isCurrentLoad(token, t.key)) return;
        seekElement(usePlayer.getState().position);
        if (usePlayer.getState().playing) return audio.play();
      })
      .catch((e) => { if (isCurrentLoad(token, t.key)) void onUnavailable(t, e, sourceTrack); });
    return;
  }
  void onUnavailable(t, new Error(audio.error?.message || 'Playback error'), sourceTrack);
});
async function onEnded() {
  // Sleep timer "end of track": stop here instead of moving on.
  if (useSleep.getState().endOfTrack) {
    useSleep.getState().set(null);
    usePlayer.getState().patch({ playing: false, position: 0 });
    return;
  }
  const st = usePlayer.getState();
  const atEnd = st.index + 1 >= st.queue.length && st.repeat === 'off';
  // The Wave refills its own queue (player/wave.ts); other contexts get similar tracks appended
  // when their last track starts (player/autoplay.ts). If that did not finish in time, wait here.
  if (atEnd && st.context.id === 'wave') await (await import('./wave')).refillWave();
  else if (atEnd && wantsContinuation()) await continueQueue();
  const current = usePlayer.getState();
  if (current.context !== st.context || current.queue[current.index]?.key !== st.queue[st.index]?.key || current.restart !== st.restart || !current.playing) return;
  current.next(true);
}

audio.addEventListener('ended', () => {
  if (elementToken === loadToken && !hasCastOutput() && !speedByBuffer()) void onEnded();
});
window.addEventListener('sonara-cast-finished', () => void onEnded());

export const seek = (t: number) => {
  if (!Number.isFinite(t)) return;
  if (statPlayback) {
    statPlayback.position = t;
    statPlayback.sampledAt = performance.now();
  }
  if (elementToken !== loadToken && !hasCastOutput()) {
    usePlayer.getState().patch({ position: t });
    return;
  }
  if (hasCastOutput()) {
    castSeek(t);
    return usePlayer.getState().patch({ position: t });
  }
  if (speedByBuffer()) {
    rateEngine.seek(t);
    return usePlayer.getState().patch({ position: t });
  }
  seekElement(t);
  usePlayer.getState().patch({ position: t });
};

/** Flip the desired state; the store subscription below performs the actual play / pause. */
export const togglePlay = () => {
  const st = usePlayer.getState();
  if (!st.current()) return;
  st.patch({ playing: !st.playing });
};

export const setVolume = (v: number) => {
  audio.volume = v;
  rateEngine.setVolume(v);
  castSetVolume(v);
  usePlayer.getState().patch({ volume: v });
};

/** Speed in steps of 0.05 between 0.5 and 1.5. Pitch changes with it, as on a record. */
export const setRate = (r: number) => {
  if (!Number.isFinite(r)) return;
  const rate = Math.min(1.5, Math.max(0.5, Math.round(r * 20) / 20));
  if (rate === usePlayer.getState().rate) return;
  if (rate === 1) {
    invalidateSpeed();
    bufferingKey = null;
  }
  usePlayer.getState().patch({ rate });
  if (!usesBuffer()) return void applyRate(rate);
  // Linux (WebKitGTK): the element stays at 1x; the speed comes from the decoded buffer.
  const cur = usePlayer.getState().current();
  if (!cur || hasCastOutput() || loadedKey !== cur.key || elementToken !== loadToken) return;
  if (rate === 1) {
    // Back to the element: continue from where the sound is.
    const from = rateEngine.hasBuffer(cur.key) ? rateEngine.pause() : usePlayer.getState().position;
    rateEngine.stop();
    seekElement(from);
    const state = usePlayer.getState();
    if (state.playing) audio.play().catch(() => {});
    else state.patch({ loading: false });
    return;
  }
  if (rateEngine.hasBuffer(cur.key)) return void rateEngine.setRate(rate);
  // Avoid restarting a multi-MB decode on every dial tick while the buffer is already loading.
  if (bufferingKey === cur.key) return;
  const from = audio.currentTime;
  quiet();
  void playBuffered(cur, from);
};

function applyPendingSeek() {
  const request = pendingSeek;
  if (!request || request.token !== loadToken || elementToken !== loadToken || audio.readyState < 1) return;
  pendingSeek = null;
  const t = request.position;
  audio.currentTime = Math.max(0, Math.min(t, Number.isFinite(audio.duration) ? audio.duration : t));
}

function seekElement(t: number) {
  pendingSeek = { token: loadToken, position: t };
  applyPendingSeek();
}

audio.addEventListener('loadedmetadata', applyPendingSeek);

/** Linux (WebKitGTK), speed other than 1×: the element is not used for sound. */
const speedByBuffer = () => usesBuffer() && usePlayer.getState().rate !== 1;
/**
 * Windows (WebView2/Chromium), macOS (WKWebView), Android and iOS handle `preservesPitch = false`
 * natively with far cleaner resampling and zero buffering/clicks. Only Linux (WebKitGTK/GStreamer)
 * needs the decoded Web Audio buffer fallback.
 */
const usesBuffer = () => !nativeRate;

/** The track as one decoded buffer for rateEngine: offline copy first (if matching source), then active stream. */
async function speedBuffer(track: Track, current: () => boolean, signal: AbortSignal) {
  if (rateEngine.hasBuffer(track.key)) return;
  if (track.duration > rateEngine.MAX_RATE_SECONDS) throw new Error('Track exceeds the speed buffer limit');
  const source = alternates.get(track.key) ?? track;
  const local = source.key === track.key && !streamOnly.has(track.key) ? await offlineBlob(track.key) : null;
  if (!current()) return;
  const blob = local ?? (await fetchAudioFile(await api.stream(source), undefined, current, signal));
  if (current()) await rateEngine.load(track.key, blob, current);
}

function setSpeedHandlers() {
  rateEngine.setHandlers(
    () => void onEnded(),
    (p) => {
      usePlayer.getState().patch({ position: p });
      trackListening(p);
    },
  );
}

/** Plays `track` from `from` through Web Audio at the chosen speed. Falls back to 1× if it cannot. */
async function playBuffered(track: Track, from: number) {
  const token = loadToken;
  const request = invalidateSpeed();
  const controller = new AbortController();
  speedAbort = controller;
  bufferingKey = track.key;
  const positionAtStart = usePlayer.getState().position;
  const current = () => request === speedToken && isCurrentLoad(token, track.key) && speedByBuffer() && !hasCastOutput();
  try {
    await speedBuffer(track, current, controller.signal);
  } catch (e) {
    if (current()) {
      console.warn('[speed] cannot decode, playing at 1x:', track.title, e);
      toast(tr('Speed is not available for this track', 'Скорость для этого трека недоступна'));
      usePlayer.getState().patch({ rate: 1 });
      return void load(track, usePlayer.getState().position);
    }
  } finally {
    if (request === speedToken) {
      speedAbort = null;
      if (bufferingKey === track.key) bufferingKey = null;
    }
  }
  if (!current()) return;
  setSpeedHandlers();
  rateEngine.setRate(usePlayer.getState().rate);
  rateEngine.setVolume(usePlayer.getState().volume);
  const state = usePlayer.getState();
  rateEngine.seek(state.position === positionAtStart ? from : state.position);
  if (state.playing) rateEngine.play();
  usePlayer.getState().patch({ loading: false });
}

/**
 * Speed through the media element works on Android, Windows, macOS and iOS. On Linux (WebKitGTK with
 * GStreamer) any playbackRate other than 1 stops playback and can crash the web process, so there
 * the speed comes from a decoded buffer instead (rateEngine.ts).
 */
export const nativeRate = !isTauri || !/Linux/i.test(navigator.userAgent);

/**
 * Speed of the element. A new source starts at defaultPlaybackRate (set here), and the rate itself
 * is applied once the metadata is in: changing it while the source is still loading made WebKit's
 * GStreamer pipeline start in the wrong place and end early.
 */
function applyRate(rate: number) {
  if (usesBuffer()) return void (audio.playbackRate = 1);
  audio.preservesPitch = false;
  (audio as HTMLAudioElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch = false;
  audio.defaultPlaybackRate = rate;
  if (audio.readyState >= 1) audio.playbackRate = rate;
}
audio.addEventListener('loadedmetadata', () => applyRate(usePlayer.getState().rate));

// React to store changes — edge-triggered: only a change of track or of `playing` acts on the element.
let prevKey: string | undefined;
usePlayer.subscribe((s, prev) => {
  const cur = s.queue[s.index];
  if (cur?.key !== prevKey) {
    prevKey = cur?.key;
    ++loadToken;
    invalidateSpeed();
    bufferingKey = null;
    loadingToken = null;
    rateEngine.stop();
    stopCastOutput();
    quiet();
    if (cur && s.playing) void load(cur, s.position);
    // Paused and the track changed (shuffle, queue edits): the old position must not carry over.
    else if (cur) usePlayer.setState({
      loading: false, duration: cur.duration || 0, buffered: 0, error: null,
      ...(s.restart === prev.restart && { position: 0 }),
    });
    else if (!cur) {
      audio.pause();
      resetSource();
      audio.removeAttribute('src');
      loadedKey = null;
      usePlayer.getState().patch({ loading: false });
    }
    return;
  }
  if (s.restart !== prev.restart) {
    if (!cur) return;
    if (!s.playing) {
      if (hasCastOutput()) castSetPlaying(false);
      rateEngine.pause();
      quiet();
      seek(s.position);
      return;
    }
    const castOutput = hasCastOutput();
    if (castOutput ? useCast.getState().state === 'idle'
      : loadedKey !== cur.key || elementToken !== loadToken || loadingToken === loadToken) {
      void load(cur, s.position);
      return;
    }
    seek(s.position);
    if (hasCastOutput()) castSetPlaying(true);
    else if (speedByBuffer()) {
      if (rateEngine.hasBuffer(cur.key)) rateEngine.play();
      else if (bufferingKey !== cur.key) void playBuffered(cur, s.position);
    } else void audio.play().catch(() => {});
    return;
  }
  if (!cur || s.playing === prev.playing) return;
  if (hasCastOutput() && loadedKey === cur.key) {
    castSetPlaying(s.playing);
    return;
  }
  if (s.playing) {
    if (loadingToken === loadToken) return;
    if (loadedKey !== cur.key || elementToken !== loadToken) return void load(cur, s.position);
    if (speedByBuffer()) {
      if (rateEngine.hasBuffer(cur.key)) rateEngine.play();
      else if (bufferingKey !== cur.key) void playBuffered(cur, s.position);
      return;
    }
    const token = loadToken;
    audio.play().catch((e) => {
      if (isCurrentLoad(token, cur.key) && (e as Error).name !== 'AbortError') usePlayer.getState().patch({ playing: false });
    });
  } else {
    if (speedByBuffer()) rateEngine.pause();
    if (!audio.paused) audio.pause();
  }
});

// Restore the last session paused.
{
  const s = usePlayer.getState();
  prevKey = s.queue[s.index]?.key;
  audio.volume = s.volume;
  applyRate(s.rate);
  usePlayer.setState({ playing: false, loading: false });
}

function updateMediaSession(t: Track) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: t.title,
    artist: t.artist,
    album: usePlayer.getState().context.title,
    artwork: t.artworkLarge ? [{ src: t.artworkLarge, sizes: '500x500', type: 'image/jpeg' }] : [],
  });
}

if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  ms.setActionHandler('play', () => usePlayer.getState().patch({ playing: true }));
  ms.setActionHandler('pause', () => usePlayer.getState().patch({ playing: false }));
  ms.setActionHandler('nexttrack', () => usePlayer.getState().next());
  ms.setActionHandler('previoustrack', () => usePlayer.getState().prev());
  ms.setActionHandler('seekto', (d) => d.seekTime != null && seek(d.seekTime));
}


// Sleep timer: pause once the time is up.
setInterval(() => {
  const { until } = useSleep.getState();
  if (until && Date.now() >= until) {
    useSleep.getState().set(null);
    usePlayer.getState().patch({ playing: false });
  }
}, 1000);

// Resolve the next track's stream a few seconds into playback (core/api.ts caches it), so the
// switch is instant: no search, no YouTube token on the boundary.
let prefetched = '';
audio.addEventListener('playing', () => {
  const st = usePlayer.getState();
  const next = st.queue[st.index + 1];
  if (!next || prefetched === next.key || isDownloaded(next.key)) return;
  prefetched = next.key;
  setTimeout(() => void api.stream(next).catch(() => {}), 5000);
});
