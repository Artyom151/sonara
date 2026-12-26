import { create } from 'zustand';
import type { Track } from '../core/types';
import { dedupeKey, titleKey } from './taste';

interface PickHistoryEntry {
  key: string;
  title: string;
  day: string;
}

const HISTORY_V2_KEY = 'pulse.history.v2';
const HISTORY_MAX_ENTRIES = 320;
const HISTORY_MAX_DAYS = 14;

export function localDayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function read(key: string): string[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(data) ? data.filter(x => typeof x === 'string') : [];
  } catch { return []; }
}

function save(key: string, values: string[]) {
  try { localStorage.setItem(key, JSON.stringify(values)); } catch { /* private browsing */ }
}

function readHistory(): PickHistoryEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_V2_KEY) ?? '[]');
    if (Array.isArray(raw)) {
      return raw.filter(
        (x): x is PickHistoryEntry =>
          typeof x?.key === 'string' && typeof x?.title === 'string' && typeof x?.day === 'string',
      );
    }
  } catch { /* ignore */ }
  return [];
}

function savedSeeds(): Track[] {
  try {
    const tracks = JSON.parse(localStorage.getItem('pulse.seeds') ?? '[]');
    return Array.isArray(tracks) ? tracks.filter(t => t?.artist && t?.key && t?.title) : [];
  } catch { return []; }
}

export const usePreferences = create(() => ({ artists: read('pulse.artists'), seeds: savedSeeds() }));

export function chooseArtists(artists: string[], pool: Track[]) {
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const name of artists) {
    const trimmed = name.trim();
    const key = trimmed.toLowerCase();
    if (!trimmed || seen.has(key)) continue;
    seen.add(key);
    clean.push(trimmed);
  }
  save('pulse.artists', clean);
  const seeds = pool.filter((t) => seen.has(t.artist.trim().toLowerCase())).map(({ sc, ...track }) => track);
  try { localStorage.setItem('pulse.seeds', JSON.stringify(seeds)); } catch {}
  usePreferences.setState({ artists: clean, seeds });
}

export function previousPicks(today?: string) {
  const state = previousPickState(today);
  return state.keys;
}

/** Returns normalized recording keys and titles shown on earlier days (excludes `today` so same-day cache stays consistent). */
export function previousPickState(today?: string): { keys: Set<string>; titles: Set<string> } {
  const legacy = read('pulse.history');
  const entries = readHistory();
  const keys = new Set<string>(legacy);
  const titles = new Set<string>();
  for (const entry of entries) {
    if (today && entry.day === today) continue;
    keys.add(entry.key);
    if (entry.title) titles.add(entry.title);
  }
  return { keys, titles };
}

export function rememberPicks(tracks: Track[], day = localDayKey()) {
  if (!tracks.length) return;
  const fresh: PickHistoryEntry[] = tracks.map((t) => ({
    key: dedupeKey(t),
    title: titleKey(t),
    day,
  }));
  const seen = new Set<string>();
  const cutoff = new Date(`${day}T00:00:00`);
  cutoff.setDate(cutoff.getDate() - HISTORY_MAX_DAYS);
  const minDay = localDayKey(cutoff);
  const merged: PickHistoryEntry[] = [];
  for (const entry of [...fresh, ...readHistory()]) {
    if (entry.day < minDay) continue;
    const id = `${entry.day}:${entry.key}`;
    if (seen.has(id)) continue;
    seen.add(id);
    merged.push(entry);
    if (merged.length >= HISTORY_MAX_ENTRIES) break;
  }
  try { localStorage.setItem(HISTORY_V2_KEY, JSON.stringify(merged)); } catch { /* private browsing */ }
  const keys = [...new Set([...fresh.map((e) => e.key), ...read('pulse.history')])];
  save('pulse.history', keys.slice(0, 150));
}

export function preference(track: Track, artists: string[]) {
  return artists.some(a => a.toLowerCase() === track.artist.toLowerCase()) ? 2 : 1;
}
