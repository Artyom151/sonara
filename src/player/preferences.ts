import { create } from 'zustand';
import type { Track } from '../core/types';
import { dedupeKey } from './taste';

function read(key: string): string[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(data) ? data.filter(x => typeof x === 'string') : [];
  } catch { return []; }
}

function save(key: string, values: string[]) {
  try { localStorage.setItem(key, JSON.stringify(values)); } catch { /* private browsing */ }
}

function savedSeeds(): Track[] {
  try {
    const tracks = JSON.parse(localStorage.getItem('pulse.seeds') ?? '[]');
    return Array.isArray(tracks) ? tracks.filter(t => t?.artist && t?.key && t?.title) : [];
  } catch { return []; }
}
export const usePreferences = create(() => ({ artists: read('pulse.artists'), seeds: savedSeeds() }));
export function chooseArtists(artists: string[], pool: Track[]) {
  save('pulse.artists', artists);
  const seeds = pool.filter(t => artists.includes(t.artist)).map(({sc,...track})=>track);
  try {localStorage.setItem('pulse.seeds',JSON.stringify(seeds))} catch {}
  usePreferences.setState({ artists, seeds });
}
export function previousPicks() {
  return new Set(read('pulse.history'));
}
export function rememberPicks(tracks: Track[]) {
  const keys = [...new Set([...tracks.map(dedupeKey), ...previousPicks()])];
  save('pulse.history', keys.slice(0, 150));
}
export function preference(track: Track, artists: string[]) {
  return artists.some(a => a.toLowerCase() === track.artist.toLowerCase()) ? 2 : 1;
}
