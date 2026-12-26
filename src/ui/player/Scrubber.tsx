import { useRef, useState, type PointerEvent } from 'react';
import { seek } from '../../player/engine';
import { usePlayer } from '../../store/player';
import { haptic, hapticThrottle } from '../haptics';
import { fmtTime, useLang } from '../i18n';

export function Scrubber({ compact }: { compact?: boolean }) {
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const ru = useLang() === 'ru';
  const pointer = useRef<number | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const pos = Math.min(duration, Math.max(0, drag ?? position));
  const pct = duration > 0 ? pos / duration : 0;
  const timeAt = (event: PointerEvent<HTMLInputElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(1, (event.clientX - left) / width)) * duration;
  };
  const cancel = () => {
    pointer.current = null;
    setDrag(null);
  };
  return (
    <div className="progress">
      <div className="progress-control">
        <span aria-hidden><i style={{ transform: `scaleX(${pct})` }} /></span>
        <input
          type="range"
          min={0}
          max={duration || 1}
          step={0.1}
          value={pos}
          disabled={!duration}
          aria-label={ru ? 'Позиция воспроизведения' : 'Playback position'}
          aria-valuetext={fmtTime(pos)}
          data-haptic="custom"
          onPointerDown={(event) => {
            if (event.button !== 0 || !duration) return;
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.focus();
            event.currentTarget.setPointerCapture(event.pointerId);
            pointer.current = event.pointerId;
            haptic('tap');
            setDrag(timeAt(event));
          }}
          onPointerMove={(event) => {
            if (pointer.current !== event.pointerId) return;
            setDrag(timeAt(event));
            hapticThrottle('selection', 60, 'scrubber');
          }}
          onPointerUp={(event) => {
            if (pointer.current !== event.pointerId) return;
            haptic('snap');
            seek(timeAt(event));
            cancel();
          }}
          onPointerCancel={cancel}
          onLostPointerCapture={cancel}
          onChange={(event) => {
            if (pointer.current === null) seek(event.currentTarget.valueAsNumber);
          }}
        />
      </div>
      {!compact && <div className="progress-times"><span>{fmtTime(pos)}</span><span>{fmtTime(duration)}</span></div>}
    </div>
  );
}

export function TimeCode() {
  const position = usePlayer((s) => Math.floor(s.position));
  const duration = usePlayer((s) => Math.floor(s.duration));
  return <span className="timecode">{fmtTime(position)} <i>/</i> {fmtTime(duration)}</span>;
}
