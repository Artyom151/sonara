import { useId } from 'react';

/** Generated flowing-ribbon artwork for mix cards (like the concept's red / blue waves). */
const PALETTES = [
  ['#4a4b50', '#1a1b1e', '#77787d'],
  ['#56575c', '#222327', '#8a8b90'],
  ['#3d3e43', '#141518', '#696a6f'],
  ['#606167', '#28292d', '#96979c'],
  ['#44454a', '#1c1d20', '#7c7d82'],
  ['#505156', '#202124', '#88898e'],
  ['#37383c', '#111214', '#626367'],
  ['#686970', '#2c2d31', '#a0a1a6'],
];

export const coverPalette = (i: number) => PALETTES[((i % PALETTES.length) + PALETTES.length) % PALETTES.length];

export const hashIndex = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) >>> 0;
  return h % PALETTES.length;
};

export function MixCover({ index, className }: { index: number; className?: string }) {
  const [a, b, c] = coverPalette(index);
  const id = `mx-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg className={className} viewBox="0 0 220 92" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
        <linearGradient id={`${id}-rib`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={b} stopOpacity="0.9" />
          <stop offset="0.5" stopColor={c} stopOpacity="0.55" />
          <stop offset="1" stopColor={b} stopOpacity="0.95" />
        </linearGradient>
      </defs>
      <rect width="220" height="92" fill={`url(#${id}-bg)`} />
      {Array.from({ length: 9 }, (_, i) => {
        const x = 60 + i * 20;
        return (
          <path
            key={i}
            d={`M ${x} -10 C ${x + 30} 20, ${x - 30} 60, ${x + 10} 110 L ${x + 26} 110 C ${x - 12} 60, ${x + 46} 20, ${x + 16} -10 Z`}
            fill={`url(#${id}-rib)`}
            opacity={0.35 + (i % 3) * 0.2}
          />
        );
      })}
    </svg>
  );
}

/** A local playlist's cover: the user's photo when set, otherwise the generated one. */
export function PlaylistCover({ p, className }: { p: { cover: number; image?: string; title?: string }; className?: string }) {
  if (p.image) return <img className={className} src={p.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />;
  return <MixCover index={p.cover} className={className} />;
}
