import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { throttledStorage } from './throttledStorage';
import type { Track } from '../core/types';

export type Repeat = 'off' | 'all' | 'one';

const NEXT_REPEAT: Record<Repeat, Repeat> = { off: 'all', all: 'one', one: 'off' };

export interface QueueContext {
  title: string;
  /** e.g. `genre:techno`, `playlist:<id>`, `likes` */
  id?: string;
}

interface PlayerState {
  queue: Track[];
  /** Original order, kept to restore after shuffle is turned off. */
  baseQueue: Track[];
  index: number;
  context: QueueContext;
  playing: boolean;
  loading: boolean;
  position: number;
  restart: number;
  duration: number;
  buffered: number;
  shuffle: boolean;
  repeat: Repeat;
  volume: number;
  /** Playback speed, 0.5 to 1.5; pitch follows the speed (like a record), see engine setRate. */
  rate: number;
  error: string | null;
  expanded: boolean;
  lastRemoved: { track: Track; index: number; baseIndex?: number } | null;
  current: () => Track | undefined;
  playQueue: (tracks: Track[], index?: number, context?: QueueContext, start?: { playing: boolean; position: number }) => void;
  playNext: (t: Track) => void;
  addToQueue: (t: Track[]) => void;
  removeAt: (i: number) => void;
  moveAt: (from: number, to: number) => void;
  undoRemove: () => void;
  jump: (i: number) => void;
  next: (auto?: boolean) => void;
  prev: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setExpanded: (v: boolean) => void;
  patch: (p: Partial<PlayerState>) => void;
}

const shuffled = <T,>(list: T[], keepFirst?: T) => {
  const rest = [...list];
  const keepIndex = keepFirst === undefined ? -1 : rest.indexOf(keepFirst);
  if (keepIndex >= 0) rest.splice(keepIndex, 1);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return keepFirst ? [keepFirst, ...rest] : rest;
};

const findTrack = (queue: Track[], track: Track | undefined) => {
  const identity = track ? queue.indexOf(track) : -1;
  return identity >= 0 ? identity : queue.findIndex((item) => item.key === track?.key);
};

let snapshot: { queue: Track[]; base: Track[]; from: number; tracks: Track[]; ordered: Track[] } | undefined;

function queueWindow(queue: Track[], base: Track[], from: number) {
  if (snapshot?.queue === queue && snapshot.base === base && snapshot.from === from) return snapshot;
  const tracks = queue.slice(from, from + 200);
  const copies = new Map<Track, number>();
  for (const track of tracks) copies.set(track, (copies.get(track) ?? 0) + 1);
  const exact = base.map((track) => {
    const count = copies.get(track) ?? 0;
    if (count > 0) copies.set(track, count - 1);
    return count > 0;
  });
  // Persisted arrays are deserialized independently, so match their remaining copies by key.
  const remaining = new Map<string, number>();
  for (const [track, count] of copies) remaining.set(track.key, (remaining.get(track.key) ?? 0) + count);
  const ordered = base.filter((track, index) => {
    if (exact[index]) return true;
    const count = remaining.get(track.key) ?? 0;
    if (count > 0) remaining.set(track.key, count - 1);
    return count > 0;
  });
  snapshot = { queue, base, from, tracks, ordered };
  return snapshot;
}

export const usePlayer = create<PlayerState>()(
  persist(
    (set, get) => ({
      queue: [],
      baseQueue: [],
      index: 0,
      context: { title: 'Playlist of the Day' },
      playing: false,
      loading: false,
      position: 0,
      restart: 0,
      duration: 0,
      buffered: 0,
      shuffle: false,
      repeat: 'off',
      volume: 1,
      rate: 1,
      error: null,
      expanded: false,
      lastRemoved: null,
      current: () => get().queue[get().index],
      playQueue: (tracks, index = 0, context, initial) => {
        const { shuffle, restart } = get();
        const start = tracks[index];
        const queue = shuffle ? shuffled(tracks, start) : tracks;
        set({
          baseQueue: tracks,
          queue,
          index: shuffle ? 0 : index,
          context: context ?? get().context,
          playing: tracks.length > 0 && (initial?.playing ?? true),
          position: initial?.position ?? 0,
          restart: restart + 1,
          error: null,
          lastRemoved: null,
        });
      },
      playNext: (t) =>
        set((s) => {
          if (!s.queue.length) return { queue: [t], baseQueue: [t], index: 0, playing: true };
          const queue = [...s.queue];
          queue.splice(s.index + 1, 0, t);
          const baseQueue = [...s.baseQueue];
          const baseIndex = findTrack(baseQueue, s.queue[s.index]);
          baseQueue.splice(baseIndex < 0 ? baseQueue.length : baseIndex + 1, 0, t);
          return { queue, baseQueue };
        }),
      addToQueue: (ts) =>
        set((s) =>
          s.queue.length
            ? { queue: [...s.queue, ...ts], baseQueue: [...s.baseQueue, ...ts] }
            : { queue: ts, baseQueue: ts, index: 0, playing: true },
        ),
      removeAt: (i) =>
        set((s) => {
          if (i <= s.index || i >= s.queue.length) return s;
          const queue = s.queue.filter((_, j) => j !== i);
          const track = s.queue[i];
          const baseQueue = [...s.baseQueue];
          const baseIndex = findTrack(baseQueue, track);
          if (baseIndex >= 0) baseQueue.splice(baseIndex, 1);
          return { queue, baseQueue, lastRemoved: { track, index: i, baseIndex } };
        }),
      moveAt: (from, to) =>
        set((s) => {
          if (from <= s.index || to <= s.index || from >= s.queue.length || to >= s.queue.length || from === to) return s;
          const queue = [...s.queue];
          const [track] = queue.splice(from, 1);
          queue.splice(to, 0, track);
          const baseQueue = [...s.baseQueue];
          const baseFrom = findTrack(baseQueue, track);
          const baseTo = findTrack(baseQueue, s.queue[to]);
          if (baseFrom >= 0 && baseTo >= 0) {
            baseQueue.splice(baseFrom, 1);
            const anchor = findTrack(baseQueue, s.queue[to]);
            baseQueue.splice(anchor + Number(from < to), 0, track);
          }
          return { queue, baseQueue };
        }),
      undoRemove: () =>
        set((s) => {
          if (!s.lastRemoved) return s;
          const queue = [...s.queue];
          queue.splice(Math.min(Math.max(s.index + 1, s.lastRemoved.index), queue.length), 0, s.lastRemoved.track);
          const baseQueue = [...s.baseQueue];
          const baseIndex = s.lastRemoved.baseIndex ?? s.lastRemoved.index;
          baseQueue.splice(baseIndex < 0 ? baseQueue.length : baseIndex, 0, s.lastRemoved.track);
          return { queue, baseQueue, lastRemoved: null };
        }),
      jump: (i) => set((s) => i >= 0 && i < s.queue.length
        ? { index: i, playing: true, position: 0, error: null, restart: s.restart + 1 } : s),
      next: (auto = false) => {
        const { index, queue, repeat, restart } = get();
        if (auto && repeat === 'one') return set({ position: 0, playing: true, restart: restart + 1 });
        if (index + 1 < queue.length) return set({ index: index + 1, position: 0, playing: true, error: null, restart: restart + Number(queue[index + 1].key === queue[index]?.key) });
        if (repeat === 'all' && queue.length) return set({ index: 0, position: 0, playing: true, error: null, restart: restart + Number(queue[0].key === queue[index]?.key) });
        if (!auto) return;
        set({ playing: false });
      },
      prev: () => {
        const { index, position, restart, queue } = get();
        if (position > 3 || index === 0) return set({ position: 0, restart: restart + 1, error: null });
        set({ index: index - 1, position: 0, playing: true, error: null, restart: restart + Number(queue[index - 1]?.key === queue[index]?.key) });
      },
      toggleShuffle: () =>
        set((s) => {
          const cur = s.queue[s.index];
          if (!s.shuffle) {
            const queue = shuffled(s.queue, cur);
            return { shuffle: true, queue, index: 0 };
          }
          const queue = s.baseQueue.length ? s.baseQueue : s.queue;
          return { shuffle: false, queue, index: Math.max(0, findTrack(queue, cur)) };
        }),
      cycleRepeat: () => set((s) => ({ repeat: NEXT_REPEAT[s.repeat] })),
      setExpanded: (expanded) => set({ expanded }),
      patch: (p) => set(p),
    }),
    {
      name: 'sonara.player',
      storage: throttledStorage(3000),
      merge: (saved, current) => {
        const restored = { ...current, ...(saved as Partial<PlayerState>) };
        if (restored.index < 0 || restored.index >= restored.queue.length) {
          return { ...restored, index: Math.max(0, restored.queue.length - 1), position: 0 };
        }
        return restored;
      },
      partialize: (s) => {
        const from = Math.max(0, s.index - 100);
        const { tracks, ordered } = queueWindow(s.queue, s.baseQueue, from);
        return {
          queue: tracks,
          baseQueue: ordered,
          index: s.index - from,
          context: s.context,
          shuffle: s.shuffle,
          repeat: s.repeat,
          volume: s.volume,
          rate: s.rate,
          position: s.position,
        };
      },
    },
  ),
);
