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
    const timer = setTimeout(onDone, reduce ? 400 : 2050);
    return () => clearTimeout(timer);
  }, [onDone, reduce]);

  return (
    <motion.button
      type="button"
      className="splash"
      aria-label={ru ? 'Пропустить заставку Sonara' : 'Skip Sonara intro'}
      exit={{ opacity: 0 }}
      transition={{ duration: reduce ? 0.1 : 0.24 }}
      onClick={onDone}
    >
      {!reduce && (
        <span className="splash-signal" aria-hidden="true">
          {Array.from({ length: 65 }, (_, i) => {
            const distance = Math.abs(i - 32);
            const amplitude = Math.sin(distance * 0.31) ** 2 * Math.cos(distance * 0.12) ** 2;
            return (
              <span
                key={i}
                style={{ height: `${6 + amplitude * 94}%`, animationDelay: `${distance * 15}ms` }}
              />
            );
          })}
        </span>
      )}
      <span className="splash-brand" aria-hidden="true" data-motion={!reduce}>
        <span className="splash-mark" />
        <span className="splash-name">sonara</span>
      </span>
    </motion.button>
  );
}
