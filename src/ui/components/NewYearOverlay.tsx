import icon2026 from '../../../assets/2026.png?no-inline';
import { useSettings } from '../../store/settings';

const FLAKES = Array.from({ length: 28 }, (_, i) => {
  const layer = i % 3 === 0 ? 'lg' : i % 2 === 0 ? 'md' : 'sm';
  // Deterministic distribution so snowfall feels organic without flicker on re-render.
  const left = ((i * 37 + 11) % 97) + 1.5;
  const dur = layer === 'lg' ? 12 + (i % 5) * 1.4 : layer === 'md' ? 16 + (i % 6) * 1.6 : 21 + (i % 5) * 2.1;
  const delay = -((i * 2.3) % dur);
  const drift = ((i % 5) - 2) * 18;
  return { i, layer, left, dur, delay, drift };
});

const BULB_COUNT = 16;
const BULBS = Array.from({ length: BULB_COUNT }, (_, i) => {
  const x = ((i + 0.5) / BULB_COUNT) * 100;
  // Matches the gentle SVG scalloped wire wave (viewBox height 26px).
  const y = 10 + (i % 2 === 0 ? -3 : 6);
  return {
    i,
    left: `${x.toFixed(2)}%`,
    top: `${y}px`,
    delay: `${-((i * 0.73) % 4).toFixed(2)}s`,
    tone: i % 2 === 0 ? 'ice' : 'warm',
  };
});

export function SnowflakeGlyph({ size = 16 }: { size?: number }) {
  return (
    <span
      className="ny-glyph"
      style={{
        width: size,
        height: size,
        WebkitMaskImage: `url(${JSON.stringify(icon2026)})`,
        maskImage: `url(${JSON.stringify(icon2026)})`,
      }}
      aria-hidden="true"
    />
  );
}

/** Subtle monochrome-harmonious New Year layer: delicate garland with round HTML bulbs, frost rim, and GPU snowfall. */
export function NewYearOverlay() {
  const enabled = useSettings((s) => s.newYearMode);
  if (!enabled) return null;

  const wirePath =
    'M0,2 Q62.5,22 125,8 T250,8 T375,8 T500,8 T625,8 T750,8 T875,8 T1000,2';

  return (
    <div className="ny-layer" aria-hidden="true">
      <div className="ny-frost-glow" />
      <div className="ny-garland">
        <svg className="ny-wire-svg" viewBox="0 0 1000 26" preserveAspectRatio="none">
          <path className="ny-wire" d={wirePath} fill="none" strokeWidth="1" />
        </svg>
        {BULBS.map((b) => (
          <span
            key={b.i}
            className={`ny-bulb ${b.tone}`}
            style={{ left: b.left, top: b.top, animationDelay: b.delay }}
          />
        ))}
      </div>
      <div className="ny-snow">
        {FLAKES.map((f) => (
          <span
            key={f.i}
            className={`ny-flake ny-${f.layer}`}
            style={
              {
                left: `${f.left}%`,
                animationDuration: `${f.dur}s`,
                animationDelay: `${f.delay}s`,
                '--ny-drift': `${f.drift}px`,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
    </div>
  );
}
