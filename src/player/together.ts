import { create } from 'zustand';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../account/remote';
import type { Track } from '../core/types';
import { usePlayer } from '../store/player';
import { seek, setRate } from './engine';
import { hasCastOutput } from './cast';

/**
 * Listen together: the host's player is the source. Its state (track, position, paused or playing)
 * goes to a Supabase Realtime broadcast channel named after the room code; guests follow it. Guests
 * do not send anything, so the host always decides what plays. Needs Realtime enabled in the project;
 * no database table is used.
 */
export type Role = 'host' | 'guest';

interface StateMsg {
  track: Track | null;
  position: number;
  playing: boolean;
  /** Host-local ordering for compatibility with clients that use timestamps. */
  sentAt: number;
  sequence?: number;
  rate?: number;
}

interface TogetherState {
  role: Role | null;
  code: string | null;
  start: (role: Role, code?: string) => Promise<void>;
  leave: () => void;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
const channelName = (code: string) => `sonara-together-${code}`;

let channel: RealtimeChannel | null = null;
let stopHost: (() => void) | null = null;

/** Host: send the state now and after every change, plus a heartbeat while playing. */
function hostLoop(ch: RealtimeChannel) {
  let sequence = 0;
  let last: StateMsg;
  let lastSent = 0;
  const snapshot = () => {
    const s = usePlayer.getState();
    return { track: s.current() ?? null, position: s.position, playing: s.playing, rate: hasCastOutput() ? 1 : s.rate };
  };
  const send = () => {
    last = { ...snapshot(), sentAt: Date.now(), sequence: ++sequence };
    lastSent = performance.now();
    void ch.send({ type: 'broadcast', event: 'state', payload: last });
  };
  send();
  const unsub = usePlayer.subscribe((s, previous) => {
    const now = snapshot();
    const expected = last.position + (last.playing ? (performance.now() - lastSent) / 1000 * (last.rate ?? 1) : 0);
    if (now.track?.key !== last.track?.key || now.playing !== last.playing || now.rate !== last.rate ||
        s.restart !== previous.restart || Math.abs(now.position - expected) > 2) send();
  });
  const beat = setInterval(() => {
    if (usePlayer.getState().playing) send();
  }, 5000);
  return () => {
    unsub();
    clearInterval(beat);
  };
}

/** Guest: apply the host's state. A different track replaces the queue; the position is corrected when it drifts. */
function apply(m: StateMsg) {
  if (!m.track) {
    usePlayer.getState().patch({ playing: false });
    return;
  }
  if (!Number.isFinite(m.position)) return;
  const target = Math.max(0, m.position);
  if (typeof m.rate === 'number') setRate(m.rate);
  const s = usePlayer.getState();
  if (s.queue[s.index]?.key !== m.track.key) {
    s.playQueue([m.track], 0, { id: 'together', title: 'Listen together' }, { playing: m.playing, position: target });
    return;
  }
  if (Math.abs(s.position - target) > 1.5) seek(target);
  if (s.playing !== m.playing) s.patch({ playing: m.playing });
}

export const useTogether = create<TogetherState>()((set, get) => ({
  role: null,
  code: null,
  async start(role, code) {
    if (!supabase) throw new Error('offline');
    get().leave();
    const room = role === 'host' ? newCode() : (code ?? '').trim().toUpperCase();
    if (!room) throw new Error('no-code');
    const ch = supabase.channel(channelName(room), { config: { broadcast: { self: false } } });
    channel = ch;
    let lastSequence = -Infinity;
    if (role === 'guest') ch.on('broadcast', { event: 'state' }, ({ payload }) => {
      if (channel !== ch) return;
      const message = payload as StateMsg;
      const order = message?.sequence ?? message?.sentAt;
      if (!Number.isFinite(order) || order <= lastSequence) return;
      lastSequence = order;
      apply(message);
    });
    await new Promise<void>((resolve, reject) => {
      ch.subscribe((status) => {
        if (status === 'SUBSCRIBED') resolve();
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') reject(new Error(status));
      });
    }).catch((error) => {
      if (channel === ch) get().leave();
      throw error;
    });
    if (channel !== ch) return;
    if (role === 'host') stopHost = hostLoop(ch);
    set({ role, code: room });
  },
  leave() {
    stopHost?.();
    stopHost = null;
    if (channel && supabase) void supabase.removeChannel(channel);
    channel = null;
    set({ role: null, code: null });
  },
}));
