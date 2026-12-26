import { usePreferences, preference, previousPicks, rememberPicks } from './preferences';
import { useEffect, useState } from 'react';
import type { Track } from '../core/types';
import { useSettings } from '../store/settings';
import { isBlocked } from './waveMood';
import { useLibrary } from '../store/library';
import { collect } from './similar';
import { dedupeKey, features, makeCtx, mix, pick, strongTasteMatch, type Profile } from './taste';

/**
 * "Picks for you" from the user's own taste: a style profile built from liked
 * tracks (recent likes weigh more) and recent listening, matched against related
 * tracks of the latest likes and the charts of their dominant genres.
 */
const CACHE_KEY = 'sonara.picks.v4';
const TTL = 6 * 60 * 60 * 1000;

const signature = (likes: Track[]) => likes.slice(0, 12).map((t) => t.key).join('|');

export async function recommendFromLikes(likes: Track[], recent: Track[], dislikes: string[], count = 16): Promise<Track[]> {
  if (!likes.length && !recent.length) return [];
  const artistsPicked = usePreferences.getState().artists;
  const { sources, waveBlocked } = useSettings.getState();
  const allowed = (t: Track) => !dislikes.includes(t.key) && sources[t.source] !== false && !isBlocked(t, waveBlocked);
  likes = likes.filter(allowed);
  recent = recent.filter(allowed);
  const profile: Profile = {};
  likes.slice(0, 40).forEach((t, i) => mix(profile, features(t), preference(t, artistsPicked) / (1 + i * 0.08)));
  recent.slice(0, 20).forEach((t) => mix(profile, features(t), 0.35));

  // Anchors: the latest likes, spread over different artists so one favourite does not own the list.
  const anchors: Track[] = [];
  const artists = new Set<string>();
  for (const t of [...likes, ...recent].sort((a,b) => preference(b, artistsPicked) - preference(a, artistsPicked))) {
    const a = t.artist.toLowerCase().trim();
    if (artists.has(a)) continue;
    artists.add(a);
    anchors.push(t);
    if (anchors.length >= 6) break;
  }
  const candidates = await collect(anchors, profile);

  const exclude = new Set([...likes.map((t) => t.key), ...dislikes, ...recent.slice(0, 30).map((t) => t.key)]);
  const ctx = makeCtx(anchors, profile);
  const recordings = new Set([...likes, ...recent.slice(0, 30)].map(dedupeKey));
  const history = previousPicks();
  const pool = candidates.filter(({ track, ...candidate }) =>
    sources[track.source] !== false && !isBlocked(track, waveBlocked) &&
    !exclude.has(track.key) && !recordings.has(dedupeKey(track)) &&
    strongTasteMatch({ track, ...candidate }, ctx));

  return pick(pool.filter(c => !history.has(dedupeKey(c.track))), ctx, count).map((c) => c.track);
}

/** Personal picks, cached per like-set for a few hours. */
export function usePersonalPicks() {
  const likes = useLibrary((s) => s.likes);
  const recent = useLibrary((s) => s.recent);
  const dislikes = useLibrary((s) => s.dislikes);
  const sources = useSettings((s) => s.sources);
  const blocked = useSettings((s) => s.waveBlocked);
  const seeds = usePreferences(s=>s.seeds);
  const hasTaste = seeds.length > 0 || likes.length > 0 || recent.length > 0;
  const artists = usePreferences(s => s.artists);
  const sig = JSON.stringify([artists, signature(likes), signature(recent), dislikes, sources, blocked]);
  const [state, setState] = useState<{ tracks: Track[]; loading: boolean }>(() => {
    try {
      const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
      if (c && c.sig === sig && Date.now() - c.at < TTL) return { tracks: c.tracks, loading: false };
    } catch {
      /* no cache */
    }
    return { tracks: [], loading: hasTaste };
  });

  useEffect(() => {
    if (!hasTaste) return setState({ tracks: [], loading: false });
    try {
      const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
      if (c?.tracks?.length && c.sig === sig && Date.now() - c.at < TTL) return setState({ tracks: c.tracks, loading: false });
    } catch {
      /* refetch */
    }
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    recommendFromLikes([...seeds,...likes], recent, dislikes).then((tracks) => {
      if (!alive) return;
      rememberPicks(tracks);
      setState({ tracks, loading: false });
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ sig, at: Date.now(), tracks: tracks.map((t) => ({ ...t, sc: undefined })) }));
      } catch {
        /* ignore */
      }
    }).catch(() => { if (alive) setState({ tracks: [], loading: false }); });
    return () => {
      alive = false;
    };
  }, [sig]);

  return { ...state, personal: state.tracks.length > 0 };
}
