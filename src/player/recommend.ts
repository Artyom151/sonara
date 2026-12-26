import { usePreferences, preference, previousPickState, rememberPicks, localDayKey } from './preferences';
import { useEffect, useState } from 'react';
import type { Track } from '../core/types';
import { useSettings } from '../store/settings';
import { isBlocked } from './waveMood';
import { useLibrary } from '../store/library';
import { collect } from './similar';
import { dedupeKey, features, makeCtx, mix, selectDailyPicks, titleKey, type Profile } from './taste';

/**
 * Daily-fresh "For you" picks built strictly from the listener's taste profile
 * (chosen artists, liked tracks, and recent listening). Never falls back to unrelated
 * charts, and strictly deduplicates by both recording key and normalized track title
 * across the current list and prior days.
 */
const CACHE_KEY = 'sonara.picks.v5';

const signature = (likes: Track[]) => likes.slice(0, 12).map((t) => t.key).join('|');

export async function recommendFromLikes(likes: Track[], recent: Track[], dislikes: string[], count = 16, day = localDayKey()): Promise<Track[]> {
  if (!likes.length && !recent.length) return [];
  const artistsPicked = usePreferences.getState().artists;
  const { sources, waveBlocked } = useSettings.getState();
  const allowed = (t: Track) => !dislikes.includes(t.key) && sources[t.source] !== false && !isBlocked(t, waveBlocked);
  likes = likes.filter(allowed);
  recent = recent.filter(allowed);
  if (!likes.length && !recent.length) return [];

  const profile: Profile = {};
  likes.slice(0, 40).forEach((t, i) => mix(profile, features(t), preference(t, artistsPicked) / (1 + i * 0.08)));
  recent.slice(0, 20).forEach((t) => mix(profile, features(t), 0.35));

  // Anchors: spread across favourite & liked artists so one artist does not dominate.
  const anchors: Track[] = [];
  const artists = new Set<string>();
  for (const t of [...likes, ...recent].sort((a, b) => preference(b, artistsPicked) - preference(a, artistsPicked))) {
    const a = t.artist.toLowerCase().trim();
    if (!a || artists.has(a)) continue;
    artists.add(a);
    anchors.push(t);
    if (anchors.length >= 6) break;
  }
  const candidates = await collect(anchors, profile);
  const filteredCandidates = candidates.filter(
    ({ track }) => sources[track.source] !== false && !isBlocked(track, waveBlocked),
  );

  const known = [...likes, ...recent.slice(0, 30)];
  const blockedKeys = new Set([...likes.map((t) => t.key), ...dislikes, ...recent.slice(0, 30).map((t) => t.key), ...known.map(dedupeKey)]);
  const blockedTitles = new Set(known.map(titleKey).filter(Boolean));
  const prev = previousPickState(day);
  const ctx = makeCtx(anchors, profile);

  return selectDailyPicks(filteredCandidates, ctx, blockedKeys, blockedTitles, prev.keys, prev.titles, count);
}

/** Daily-cached personal picks: refreshes automatically each calendar day or when taste changes. */
export function usePersonalPicks() {
  const likes = useLibrary((s) => s.likes);
  const recent = useLibrary((s) => s.recent);
  const dislikes = useLibrary((s) => s.dislikes);
  const sources = useSettings((s) => s.sources);
  const blocked = useSettings((s) => s.waveBlocked);
  const seeds = usePreferences((s) => s.seeds);
  const artists = usePreferences((s) => s.artists);
  const hasTaste = seeds.length > 0 || likes.length > 0 || recent.length > 0;
  const day = localDayKey();
  const [nonce, setNonce] = useState(0);
  const sig = JSON.stringify([day, artists, signature(likes), signature(recent), dislikes, sources, blocked]);
  const [state, setState] = useState<{ tracks: Track[]; loading: boolean }>(() => {
    try {
      const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
      if (c && c.sig === sig && c.day === day && Array.isArray(c.tracks)) return { tracks: c.tracks, loading: false };
    } catch {
      /* no cache */
    }
    return { tracks: [], loading: hasTaste };
  });

  useEffect(() => {
    if (!hasTaste) return setState({ tracks: [], loading: false });
    if (nonce === 0) {
      try {
        const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
        if (c?.tracks?.length && c.sig === sig && c.day === day) return setState({ tracks: c.tracks, loading: false });
      } catch {
        /* refetch */
      }
    }
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    recommendFromLikes([...seeds, ...likes], recent, dislikes, 16, day)
      .then((tracks) => {
        if (!alive) return;
        rememberPicks(tracks, day);
        setState({ tracks, loading: false });
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({ sig, day, at: Date.now(), tracks: tracks.map((t) => ({ ...t, sc: undefined })) }));
        } catch {
          /* ignore */
        }
      })
      .catch(() => {
        if (alive) setState({ tracks: [], loading: false });
      });
    return () => {
      alive = false;
    };
  }, [sig, day, hasTaste, nonce]);

  return { ...state, hasTaste, personal: state.tracks.length > 0, reload: () => setNonce((n) => n + 1) };
}
