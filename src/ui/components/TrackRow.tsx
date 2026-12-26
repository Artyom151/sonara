import { useEffect, useRef } from 'react';
import { useOffline } from '../../player/offline';
import { SourceIcon } from '../sources';
import type { Track } from '../../core/types';
import { useLibrary } from '../../store/library';
import { usePlayer, type QueueContext } from '../../store/player';
import { useUi } from '../../store/ui';
import { compact, fmtTime } from '../i18n';
import { IconMore, IconDownload } from '../icons';
import { Art } from './controls';
import { haptic } from '../haptics';

export function EqBars({ paused }: { paused?: boolean }) {
  return (
    <span className={`eq-bars ${paused ? 'paused' : ''}`}>
      <i />
      <i />
      <i />
    </span>
  );
}

/** Small mark on rows of downloaded tracks. */
function OfflineMark({ k }: { k: string }) {
  const on = useOffline((s) => !!s.items[k]);
  return on ? <IconDownload size={12} filled style={{ color: 'var(--accent)' }} /> : null;
}

export function SourceMark({ source }: { source: Track['source'] }) {
  return <SourceIcon source={source} />;
}

export function TrackRow({
  track,
  list,
  index,
  context,
  numbered,
  playlistId,
  meta,
}: {
  track: Track;
  list: Track[];
  index: number;
  context: QueueContext;
  numbered?: boolean;
  playlistId?: string;
  meta?: 'duration' | 'plays';
}) {
  const current = usePlayer((s) => s.queue[s.index]?.key);
  const playing = usePlayer((s) => s.playing);
  const disliked = useLibrary((s) => s.dislikes.includes(track.key));
  const open = useUi((s) => s.open);
  const isCurrent = current === track.key;
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const start = useRef<{ id: number; x: number; y: number } | null>(null);
  const cancelHold = () => {
    if (holdTimer.current !== null) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    start.current = null;
  };

  useEffect(() => cancelHold, []);
  const openHeld = () => {
    const alreadyOpened = held.current;
    cancelHold();
    if (alreadyOpened) return;
    held.current = true;
    haptic('longPress');
    open({ type: 'track', track, playlistId });
  };

  const activate = () => {
    haptic(isCurrent ? 'tap' : 'playback');
    if (isCurrent) usePlayer.getState().setExpanded(true);
    else usePlayer.getState().playQueue(list, index, context);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      data-haptic="custom"
      className={`track-row ${isCurrent ? 'playing' : ''} ${disliked ? 'disliked' : ''}`}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        cancelHold();
        held.current = false;
        if (event.pointerType === 'mouse') return;
        start.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        holdTimer.current = setTimeout(openHeld, 520);
      }}
      onPointerMove={(event) => {
        const point = start.current;
        if (point?.id === event.pointerId && Math.hypot(event.clientX - point.x, event.clientY - point.y) > 10) cancelHold();
      }}
      onPointerUp={cancelHold}
      onPointerLeave={cancelHold}
      onPointerCancel={cancelHold}
      onClick={() => {
        if (held.current) {
          return;
        }
        activate();
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        activate();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openHeld();
      }}
    >
      {numbered && <span className="track-index">{index + 1}</span>}
      <div className="track-art">
        <Art src={track.artwork} seed={track.key} />
        {isCurrent && (
          <div className="eq">
            <EqBars paused={!playing} />
          </div>
        )}
      </div>
      <div className="track-meta">
        <div className="track-title">{track.title}</div>
        <div className="track-sub">
          <SourceMark source={track.source} />
          <OfflineMark k={track.key} />
          <span>{track.artist}</span>
          {meta === 'duration' && track.duration > 0 && <span>· {fmtTime(track.duration)}</span>}
          {meta === 'plays' && track.plays && <span>· ▶ {compact(track.plays)}</span>}
        </div>
      </div>
      <button
        className="row-btn"
        aria-label="More"
        onClick={(e) => {
          e.stopPropagation();
          if (e.detail !== 0 && held.current) return;
          cancelHold();
          open({ type: 'track', track, playlistId, anchor: e.currentTarget.getBoundingClientRect() });
        }}
      >
        <IconMore size={20} />
      </button>
    </div>
  );
}

export function TrackList({ tracks, context, numbered, playlistId, meta }: { tracks: Track[]; context: QueueContext; numbered?: boolean; playlistId?: string; meta?: 'duration' | 'plays' }) {
  return (
    <div className={tracks.length > 40 ? "long-track-list" : undefined}>
      {tracks.map((t, i) => (
        <TrackRow key={`${t.key}-${i}`} track={t} list={tracks} index={i} context={context} numbered={numbered} playlistId={playlistId} meta={meta} />
      ))}
    </div>
  );
}
