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
    const timer = setTimeout(onDone, reduce ? 400 : 2450);
    return () => clearTimeout(timer);
  }, [onDone, reduce]);

  return (
    <motion.button
      type="button"
      className="splash"
      aria-label={ru ? 'Пропустить заставку Sonara' : 'Skip Sonara intro'}
      exit={{ opacity: 0 }}
      transition={{ duration: reduce ? 0.1 : 0.36 }}
      onClick={onDone}
    >
      {!reduce && <div className="splash-field" aria-hidden="true">
        <span className="splash-halo" />
        <span className="splash-ring" />
        <span className="splash-ring splash-ring-echo" />
        <span className="splash-sweep" />
      </div>}
      <motion.span
        className="splash-brand"
        aria-hidden="true"
        initial={reduce ? false : { opacity: 0, scale: 0.9, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
      >
        <Logo rounded={false} size={86} />
        <motion.span
          initial={reduce ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: reduce ? 0 : 0.31, duration: 0.55 }}
        >sonara</motion.span>
      </motion.span>
    </motion.button>
  );
}
