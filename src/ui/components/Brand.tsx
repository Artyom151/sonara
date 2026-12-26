import { motion, useReducedMotion } from 'motion/react';
import { useEffect } from 'react';
import { useSettings } from '../../store/settings';
import { useLang } from '../i18n';

export function Logo({ size = 40, rounded = true }: { size?: number; rounded?: boolean }) {
  return <img className="sonara-logo" src={rounded ? '/logo.svg' : '/mark.svg'} alt="Sonara" width={size} height={size} />;
}

export function Splash({ onDone }: { onDone: () => void }) {
  const reducedBySystem = useReducedMotion();
  const reducedInApp = useSettings((s) => s.reduceMotion);
  const reduce = reducedBySystem || reducedInApp;
  const ru = useLang() === 'ru';

  useEffect(() => {
    const timer = setTimeout(onDone, reduce ? 420 : 2400);
    return () => clearTimeout(timer);
  }, [onDone, reduce]);

  return (
    <motion.button
      type="button"
      className="splash"
      aria-label={ru ? 'Пропустить заставку Sonara' : 'Skip Sonara intro'}
      initial={{ opacity: 1 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.035, filter: 'blur(6px)' }}
      transition={{ duration: reduce ? 0.14 : 0.34, ease: [0.22, 1, 0.36, 1] }}
      onClick={onDone}
    >
      {!reduce && (
        <>
          <span className="splash-grain" aria-hidden="true" />
          <span className="splash-orbit splash-orbit-outer" aria-hidden="true" />
          <span className="splash-orbit splash-orbit-mid" aria-hidden="true" />
          <span className="splash-star-halo" aria-hidden="true" />
          <span className="splash-ripple" aria-hidden="true" />
          <span className="splash-signal" aria-hidden="true">
            {Array.from({ length: 65 }, (_, i) => {
              const distance = Math.abs(i - 32);
              const env = Math.exp(-((distance - 17) ** 2) / 110);
              const wave = 0.24 + 0.76 * Math.abs(Math.sin(i * 0.48) * Math.cos(distance * 0.14));
              return (
                <span
                  key={i}
                  style={{ height: `${Math.round(10 + env * wave * 90)}%`, animationDelay: `${distance * 14}ms` }}
                />
              );
            })}
          </span>
        </>
      )}
      <span className="splash-center" aria-hidden="true">
        <span className="splash-brand" data-motion={!reduce}>
          <span className="splash-mark-wrap">
            <span className="splash-mark-glow" />
            <span className="splash-mark" />
          </span>
          <span className="splash-name">sonara</span>
        </span>
        <span className="splash-track" data-motion={!reduce}><i /></span>
      </span>
    </motion.button>
  );
}
