import { useEffect, useState } from 'react';
import type { HomeData } from '../../core/types';
import { startWave, useWave } from '../../player/wave';
import { usePlayer } from '../../store/player';
import { useUi } from '../../store/ui';
import { imageColors, playerBackdrop } from '../../theme/color';
import { Art } from '../components/controls';
import { useT } from '../i18n';
import { IconGrab, IconPause, IconPlay } from '../icons';
import { WaveOrb } from './WaveOrb';

const cssVar = (name: string) => getComputedStyle(document.body).getPropertyValue(name).trim();

/** Converts any hex colour to a neutral gray so the orb matches the graphite theme. */
const toGray = (hex: string) => {
  const m = hex.replace('#', '').trim();
  if (!/^[0-9a-f]{3,8}$/i.test(m)) return hex;
  const full = m.length === 3 ? m.replace(/./g, '$&$&') : m.slice(0, 6);
  const n = parseInt(full, 16);
  const l = Math.min(255, Math.max(0, Math.round(0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255))));
  return `#${((1 << 24) | (l << 16) | (l << 8) | l).toString(16).slice(1)}`;
};

/** Neutral graphite palette for the orb: artwork colours re-toned to grayscale, then the accent palette. */
export function useWaveColors() {
  const artwork = usePlayer((s) => s.queue[s.index]?.artwork);
  const [colors, setColors] = useState<string[]>(['#f2f2f2', '#a8a8a8', '#5c5c5c', '#d0d0d0']);
  useEffect(() => {
    let alive = true;
    (async () => {
      const list: string[] = [];
      if (artwork) {
        for (const c of (await imageColors(artwork)).slice(0, 3)) {
          const p = playerBackdrop([c]);
          list.push(toGray(p.card), toGray(p.top));
        }
      }
      for (const v of ['--accent', '--accent-tertiary', '--accent-strong', '--accent-secondary']) {
        const x = cssVar(v);
        if (/^#[0-9a-f]{6}$/i.test(x)) list.push(toGray(x));
      }
      if (alive && list.length >= 4) setColors(list.slice(0, 4));
    })();
    return () => {
      alive = false;
    };
  }, [artwork]);
  return colors;
}

export function useWavePlaying() {
  const playing = usePlayer((s) => s.playing);
  const inWave = usePlayer((s) => s.context.id === 'wave');
  return { inWave, playing: inWave && playing };
}

export function toggleWave(label: string) {
  const p = usePlayer.getState();
  if (useWave.getState().active && p.context.id === 'wave' && p.queue.length) return p.patch({ playing: !p.playing });
  startWave(undefined, label);
}

export function WaveHero({ data }: { data?: HomeData }) {
  const t = useT();
  const colors = useWaveColors();
  const { playing } = useWavePlaying();
  const label = useWave((s) => (s.active ? s.label : ''));
  const push = useUi((s) => s.push);

  const chips = [
    data?.picks.length && {
      title: t('forYou'),
      sub: [...new Set(data.picks.map((p) => p.artist))].slice(0, 2).join(', '),
      arts: data.picks.slice(0, 2).map((p) => p.artwork),
      onClick: () => startWave({ kind: 'tracks', tracks: data.picks, title: t('forYou') }),
    },
    data?.trending.length && {
      title: t('trends'),
      sub: data.trending.slice(0, 3).map((g) => g.title).join(', '),
      arts: data.trending.slice(0, 2).map((g) => g.artwork),
      onClick: () => startWave({ kind: 'genre', urn: data.trending[0].urn, title: data.trending[0].title }),
    },
  ].filter(Boolean) as { title: string; sub: string; arts: (string | undefined)[]; onClick: () => void }[];

  return (
    <section className="wave">
      <WaveOrb colors={colors} active={playing} size={0.5} />
      <div className="wave-center">
        <button className="wave-title" onClick={() => toggleWave(t('wave'))}>
          {playing ? <IconPause size={30} /> : <IconPlay size={30} />}
          <span>{t('wave')}</span>
        </button>
        {label && <div className="wave-label">{label}</div>}
        <button className="wave-tune glass glass-press" onClick={() => push({ name: 'wave' })}>
          <IconGrab size={16} />
          <span>{t('tune')}</span>
        </button>
      </div>
      <div className="wave-chips">
        {chips.map((c) => (
          <button key={c.title} className="wave-chip glass glass-press" onClick={c.onClick}>
            <span className="wave-chip-arts">
              {c.arts.map((a, i) => (
                <span key={i}>
                  <Art src={a} seed={`${c.title}${i}`} />
                </span>
              ))}
            </span>
            <span className="wave-chip-text">
              <b>{c.title}</b>
              <small>{c.sub}</small>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
