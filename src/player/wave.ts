import { usePreferences, preference, previousPicks, rememberPicks } from './preferences';
import { create } from 'zustand';
import { api } from '../core';
import type { Track } from '../core/types';
import { useLibrary } from '../store/library';
import { usePlayer } from '../store/player';
import { useSettings } from '../store/settings';
import { toast } from '../ui/components/Toast';
import { collect } from './similar';
import { useStats } from '../store/stats';
import { isBlocked, knownArtists, moodBias } from './waveMood';
import { strongTasteMatch, dedupeKey, features, makeCtx, mix, pick, topTokens, words, type Candidate, type Profile } from './taste';

/* Sonara Wave
   A live, endless playlist. A style profile (weighted tokens: genres, tags,
   artists, title words) is built from the seed — a search query, a track, a
   set of tracks or a genre. Candidates are gathered from "related" graphs,
   tag/genre charts and searches, scored against the profile and picked with a
   diversity rule. While it plays, listening behaviour reshapes the profile:
   full listens and likes pull it closer, quick skips and dislikes push away. */

export type WaveSeed =
  | { kind: 'query'; query: string }
  | { kind: 'genre'; urn: string; title: string }
  | { kind: 'track'; track: Track }
  | { kind: 'tracks'; tracks: Track[]; title: string };

interface WaveState {
  active: boolean;
  status: 'idle' | 'loading' | 'live';
  label: string;
  seedArt: string[];
  profile: Profile;
  /** Tracks played / queued in this wave (never repeat). */
  seen: string[];
  /** Why a track was picked, keyed by track key. */
  reasons: Record<string, string>;
  /** Strongest profile tokens, for display. */
  topTags: string[];
}

export const useWave = create<WaveState>(() => ({
  active: false,
  status: 'idle',
  label: '',
  seedArt: [],
  profile: {},
  seen: [],
  reasons: {},
  topTags: [],
}));

const WAVE_ID = 'wave';
const isWaveContext = () => usePlayer.getState().context.id === WAVE_ID;

/* Taste model (taste.ts) */

export { cosine, features, mix, topTokens, words, type Profile } from './taste';
export { relatedCache, tagCache } from './similar';

/* Candidates */

/** Anchors: the tracks the wave currently "likes" most (seeds, liked, fully played). */
let personalStation = false;
let anchors: Track[] = [];
let waveSeeds: Track[] = [];

/** Explain the pick: the anchor that listed it, else the strongest shared descriptor. */
function reasonFor(c: Candidate, profile: Profile, ru: boolean) {
  if (c.related > 0.5 && c.via[0]) return ru ? `Похож на «${c.via[0]}»` : `Like “${c.via[0]}”`;
  const f = features(c.track);
  let best = '';
  let bestW = 0;
  for (const k in f) {
    if (k.startsWith('w:')) continue;
    const w = (profile[k] ?? 0) * f[k];
    if (w > bestW) (bestW = w), (best = k);
  }
  if (best.startsWith('g:')) return `#${best.slice(2)}`;
  if (best.startsWith('a:')) return ru ? `Артист в вашей волне` : 'Artist in your wave';
  return c.via[0] ? (ru ? `Похож на «${c.via[0]}»` : `Like “${c.via[0]}”`) : ru ? 'В вашем стиле' : 'In your style';
}

let generation = 0;
let retryAfter = 0;
let refilling: { generation: number; work: Promise<void> } | undefined;

function candidateAllowed(track: Track, settings: ReturnType<typeof useSettings.getState>, known: Set<string>) {
  return settings.sources[track.source] !== false &&
    !isBlocked(track, settings.waveBlocked) &&
    !(settings.waveDiscovery && known.has(track.artist.toLowerCase().trim()));
}

/** Keep the current station isolated from requests for older seeds or queues. */
export function refillWave(count = 12): Promise<void> {
  if (!isWaveContext() || !useWave.getState().active || Date.now() < retryAfter) return Promise.resolve();
  if (refilling?.generation === generation) return refilling.work;
  const session = generation;
  const work = (async () => {
    const ru = navigator.language.toLowerCase().startsWith('ru');
    const station = useWave.getState();
    const candidates = await collect(anchors.slice(-4), station.profile);
    if (session !== generation || !isWaveContext() || !useWave.getState().active) return;

    const library = useLibrary.getState();
    const settings = useSettings.getState();
    const known = knownArtists(useStats.getState().artists);
    const queue = usePlayer.getState().queue;
    const seen = new Set([...station.seen, ...queue.map((track) => track.key), ...library.dislikes]);
    const recordings = new Set(queue.map(dedupeKey));
    const pool = candidates.filter(({ track }) =>
      !seen.has(track.key) && !recordings.has(dedupeKey(track)) && candidateAllowed(track, settings, known));
    const ctx = {
      ...makeCtx([...waveSeeds, ...anchors], station.profile, queue.slice(-6).map((track) => track.artist.toLowerCase().trim())),
      bias: moodBias(settings.waveMood, known),
    };
    const recent = new Set([...previousPicks(), ...library.recent.slice(0, 50).map(dedupeKey)]);
    const fresh = pool.filter(c => !recent.has(dedupeKey(c.track)) && (!personalStation || strongTasteMatch(c,ctx)));
    const chosen = pick(fresh, ctx, count);

    if (!chosen.length) {
      retryAfter = Date.now() + 15_000;
      return;
    }
    const picked = chosen.map((candidate) => candidate.track);
    rememberPicks(picked);
    const reasons = Object.fromEntries(chosen.map(({ track, cand }) => [track.key, reasonFor(cand, station.profile, ru)]));
    useWave.setState((state) => ({
      seen: [...state.seen, ...picked.map((track) => track.key)],
      reasons: { ...state.reasons, ...reasons },
    }));
    usePlayer.getState().addToQueue(picked);
  })().catch(() => {
    if (session === generation) retryAfter = Date.now() + 15_000;
  }).finally(() => {
    if (refilling?.generation === session) refilling = undefined;
  });
  refilling = { generation: session, work };
  return work;
}

function setProfile(profile: Profile) {
  useWave.setState({ profile, topTags: topTokens(profile, 'g:', 6) });
}

/* Public API */

interface Seeds {
  seeds: Track[];
  profile: Profile;
  title?: string;
}

/** The tracks a wave grows from, and the taste words the seed adds. */
async function seedsFor(s: WaveSeed | undefined): Promise<Seeds> {
  const profile: Profile = {};
  if (!s) {
    const { likes, recent, dislikes } = useLibrary.getState();
    const settings = useSettings.getState();
    const artists = usePreferences.getState().artists;
    const excluded = new Set(dislikes);
    const accepted = (track: Track) => !excluded.has(track.key) && settings.sources[track.source] !== false && !isBlocked(track,settings.waveBlocked);
    const listens = useStats.getState().timedPlays.slice(0,100);
    const plays = new Map<string,number>();
    for(const {track} of listens) plays.set(track.key,(plays.get(track.key)??0)+1);
    const repeated = listens.filter(p=>plays.get(p.track.key)!>1).map(p=>p.track);
    const pool = [...usePreferences.getState().seeds, ...likes.slice(0, 24), ...repeated, ...recent.slice(0,20)];
    const personal = [...new Map(pool.filter(accepted).map(t=>[t.key,t])).values()];
    for (const track of personal) {
      const weight = likes.some(t=>t.key===track.key) || artists.includes(track.artist) ? 1 : .25;
      const repeatBonus = Math.min(1,(plays.get(track.key)??0)*.2);
      mix(profile,features(track),preference(track,artists)*(weight+repeatBonus));
    }
    personal.sort((a,b) => preference(b,artists)-preference(a,artists));
    const byArtist = new Map<string, Track>();
    for (const track of personal) {
      const artist = track.artist.toLowerCase().trim();
      if (!byArtist.has(artist)) byArtist.set(artist, track);
    }
    if (!byArtist.size && (likes.length || recent.length || artists.length)) throw new Error("No eligible seeds");
    if (byArtist.size) return { seeds: [...byArtist.values()].slice(0, 8), profile };
    const home = await api.home();
    return { seeds: [...home.picks, ...(home.deezer ?? []), ...(home.youtube ?? [])].filter(accepted).slice(0, 8), profile };
  }
  switch (s.kind) {
    case 'query': {
      const q = s.query.trim();
      const [found, tagged] = await Promise.all([
        api.search(q, 'all').catch(() => ({ tracks: [] as Track[], playlists: [] })),
        api.tagTracks(q.toLowerCase()).catch(() => [] as Track[]),
      ]);
      for (const w of words(q)) {
        profile[`g:${w}`] = (profile[`g:${w}`] ?? 0) + 2.5;
        profile[`w:${w}`] = (profile[`w:${w}`] ?? 0) + 1;
      }
      if (words(q).length > 1) profile[`g:${words(q).join(' ')}`] = 2.5;
      // Best text matches first, then the tag chart (moods and genres like "phonk", "lofi").
      return { seeds: [...found.tracks.slice(0, 5), ...tagged.slice(0, 5)], profile, title: q };
    }
    case 'genre': {
      for (const w of words(s.title)) profile[`g:${w}`] = 3;
      return { seeds: ((await api.genre(s.urn)).tracks ?? []).slice(0, 10), profile, title: s.title };
    }
    case 'track':
      return { seeds: [s.track], profile, title: s.track.title };
    case 'tracks':
      return { seeds: s.tracks.slice(0, 10), profile, title: s.title };
  }
}

export async function startWave(seed?: WaveSeed, label?: string) {
  const ru = navigator.language.toLowerCase().startsWith('ru');
  const session = ++generation;
  retryAfter = 0;
  const initial = usePlayer.getState();
  const s = seed;
  useWave.setState({ active: true, status: 'loading', seen: [], reasons: {}, label: label ?? 'Wave', seedArt: [] });

  try {
    const found = await seedsFor(s);
    if (session !== generation) return;
    const current = usePlayer.getState();
    if (current.queue !== initial.queue && current.context.id !== WAVE_ID) return stopWave();
    const settings = useSettings.getState();
    const disliked = new Set(useLibrary.getState().dislikes);
    const known = knownArtists(useStats.getState().artists);
    const seeds = found.seeds.filter((track) => !disliked.has(track.key) &&
      (!s || s.kind === 'track' || candidateAllowed(track, settings, known)));
    const { profile } = found;
    const title = found.title ?? label ?? (ru ? 'Волна' : 'Wave');

    if (!seeds.length) throw new Error('empty');
    for (const t of seeds) mix(profile, features(t), 1);
    anchors = seeds.slice(0, 4);
    waveSeeds = seeds;
    setProfile(profile);
    useWave.setState({ label: title, seedArt: seeds.slice(0, 3).map((t) => t.artwork ?? '').filter(Boolean) });

    personalStation = !s;
    let first = seeds[0];
    if (!s) {
      const library = useLibrary.getState();
      const history = previousPicks();
      const recent = new Set(library.recent.slice(0,50).map(dedupeKey));
      const ctx = { ...makeCtx(seeds, profile), bias: moodBias(settings.waveMood, known) };
      const candidates = await collect(anchors, profile);
      if (session !== generation) return;
      if (usePlayer.getState().queue !== initial.queue && !isWaveContext()) return stopWave();
      const fresh = (t: Track) => !history.has(dedupeKey(t)) && !recent.has(dedupeKey(t)) &&
        !disliked.has(t.key) && candidateAllowed(t,settings,known);
      const ranked = pick(candidates.filter(c => fresh(c.track) && strongTasteMatch(c,ctx)),ctx,5);
      const start = ranked[Math.floor(Math.random()*ranked.length)]?.track ?? seeds.find(fresh);
      if (!start) throw new Error('No fresh matches');
      first = start;
    }
    rememberPicks([first]);
    useWave.setState({ seen: [first.key], reasons: { [first.key]: ru ? 'Начало волны' : 'Wave start' } });
    usePlayer.getState().playQueue([first], 0, { title: `${ru ? 'Волна' : 'Wave'} · ${title}`, id: WAVE_ID });
    await refillWave(14);
    if (session === generation) useWave.setState({ status: 'live' });
  } catch {
    if (session !== generation) return;
    useWave.setState({ active: false, status: 'idle' });
    toast(ru ? 'Не удалось собрать волну' : 'Could not build the wave');
  }
}

export function stopWave() {
  generation++;
  if (isWaveContext()) usePlayer.getState().patch({ playing: false });
  useWave.setState({ active: false, status: 'idle' });
}

/** Re-rank: drop the upcoming part of the queue and pick again with the current profile. */
export async function rerollWave() {
  if (!useWave.getState().active || !isWaveContext()) return;
  generation++;
  retryAfter = 0;
  useWave.setState({ status: 'live' });
  const p = usePlayer.getState();
  const generated = useWave.getState().reasons;
  const kept = p.queue.filter((track, index) => index <= p.index || !generated[track.key]);
  const keptKeys = new Set(kept.map((t) => t.key));
  useWave.setState((s) => ({

    reasons: Object.fromEntries(Object.entries(s.reasons).filter(([key]) => keptKeys.has(key))),
  }));
  usePlayer.setState({ queue: kept, baseQueue: kept });
  await refillWave(14);
}

/** Feedback moves the profile towards (+) or away from (−) a track. */
export function waveFeedback(track: Track, kind: 'like' | 'complete' | 'skip' | 'dislike') {
  const st = useWave.getState();
  if (!st.active) return;
  const weight = { like: 0.9, complete: 0.35, skip: -0.3, dislike: -1 }[kind];
  const profile = { ...st.profile };
  mix(profile, features(track), weight);
  setProfile(profile);
  if (weight > 0) anchors = [...anchors.filter((a) => a.key !== track.key), track].slice(-6);
  if (kind === 'dislike') {
    // Remove this recording. Artist-wide exclusions are explicit settings.
    const recording = dedupeKey(track);
    const p = usePlayer.getState();
    const queue = p.queue.filter((t, i) => i <= p.index || dedupeKey(t) !== recording);
    if (queue.length !== p.queue.length) usePlayer.setState({ queue, baseQueue: queue });
  }
}

/* Live behaviour */

let lastKey: string | undefined;
let lastPos = 0;
let lastDur = 0;

usePlayer.subscribe((s, prev) => {
  if (s.context.id !== WAVE_ID) {
    lastKey = undefined;
    lastPos = 0;
    lastDur = 0;
    if (useWave.getState().active && prev.context.id === WAVE_ID) stopWave();
    return;
  }
  const cur = s.queue[s.index];
  if (cur?.key !== lastKey) {
    // Judge the track we just left.
    const left = prev.queue.find((t) => t.key === lastKey);
    if (left && lastDur > 0) {
      const ratio = lastPos / lastDur;
      if (ratio > 0.85) waveFeedback(left, 'complete');
      else if (lastPos < 40 && ratio < 0.35) waveFeedback(left, 'skip');
    }
    lastKey = cur?.key;
    lastPos = 0;
  }
  lastPos = s.position;
  lastDur = s.duration;
  // Keep at least a few tracks ahead.
  if (s.playing && useWave.getState().status === 'live' && s.queue.length - s.index <= 4) void refillWave(10);
});

let prevLikes = new Set(useLibrary.getState().likes.map((t) => t.key));
let prevDislikes = new Set(useLibrary.getState().dislikes);
useLibrary.subscribe((s) => {
  if (!useWave.getState().active) {
    prevLikes = new Set(s.likes.map((t) => t.key));
    prevDislikes = new Set(s.dislikes);
    return;
  }
  for (const t of s.likes) if (!prevLikes.has(t.key)) waveFeedback(t, 'like');
  const queue = usePlayer.getState().queue;
  for (const k of s.dislikes) {
    if (prevDislikes.has(k)) continue;
    const t = queue.find((x) => x.key === k);
    if (t) waveFeedback(t, 'dislike');
  }
  prevLikes = new Set(s.likes.map((t) => t.key));
  prevDislikes = new Set(s.dislikes);
});


// Apply listening preferences to upcoming tracks, after the listener releases a slider.
let settingsTimer: ReturnType<typeof setTimeout> | undefined;
useSettings.subscribe((current, previous) => {
  if (!useWave.getState().active || !isWaveContext() || useWave.getState().status === 'loading') return;
  if (current.waveMood === previous.waveMood && current.waveDiscovery === previous.waveDiscovery &&
      current.waveBlocked === previous.waveBlocked && current.sources === previous.sources) return;
  clearTimeout(settingsTimer);
  const session = generation;
  settingsTimer = setTimeout(() => {
    if (session === generation) void rerollWave();
  }, 650);
});
