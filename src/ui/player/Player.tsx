import downloadIcon from '../../../assets/download.png?no-inline';
import lyricsIcon from '../../../assets/lyrics.png?no-inline';
import commentsIcon from '../../../assets/message-text-2(2).png?no-inline';
import equalizerIcon from '../../../assets/setting.png?no-inline';
import shareIcon from '../../../assets/share.png?no-inline';
import { animate, AnimatePresence, motion, useDragControls, useMotionValue, type PanInfo } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { CommentsPanel, useComments } from '../account/Comments';
import { goToArtist } from '../artists';
import type { Lyrics, Track } from '../../core/types';
import { setVolume, togglePlay } from '../../player/engine';
import { download, useOffline } from '../../player/offline';
import { likePulse } from '../../player/likePulse';
import { useLibrary } from '../../store/library';
import { usePlayer } from '../../store/player';
import { useUi } from '../../store/ui';
import { imageColors, playerBackdrop } from '../../theme/color';
import { shareTrack } from '../components/actions';
import { CastButton } from '../components/CastButton';
import { RepeatControl } from '../components/RepeatControl';
import { Art, Marquee, Segmented, Slider } from '../components/controls';
import { SpeedControl } from '../components/SpeedControl';
import { SourceMark } from '../components/TrackRow';
import { fmtTime, useT, useLang } from '../i18n';
import { haptic, hapticThrottle } from '../haptics';
import {
  IconBackward,
  IconBan,
  IconChevronDown,
  IconDownload,
  IconForward,
  IconHeart,
  IconMore,
  IconPause,
  IconPlay,
  IconPlus,
  IconQueue,
  IconShuffle,
  IconSpeaker,
  IconSpeakerLow,
} from '../icons';
import { useDesktop } from '../useMedia';
import { LikedBy } from './LikedBy';
import { LyricsView, useLyrics } from './Lyrics';
import { Scrubber } from './Scrubber';

type View = 'cover' | 'lyrics';
type Panel = 'queue' | 'about' | 'lyrics';

export function usePlayerColors(track?: Track) {
  const [colors, setColors] = useState(() => playerBackdrop([]));
  useEffect(() => {
    let alive = true;
    void imageColors(track?.artwork).then((c) => alive && setColors(playerBackdrop(c)));
    return () => {
      alive = false;
    };
  }, [track?.artwork]);
  return colors;
}

/** The tracks after the current one; a tap jumps there. The full editor is the queue sheet. */
function UpNext() {
  const t = useT();
  const queue = usePlayer((s) => s.queue);
  const index = usePlayer((s) => s.index);
  const open = useUi((s) => s.open);
  const next = queue.slice(index + 1, index + 30);
  return (
    <div className="pl-upnext">
      {queue[index] && <div className="pl-upnext-row pulse-current"><Art src={queue[index].artwork} seed={queue[index].key}/><span><b>{queue[index].title}</b><small>{queue[index].artist}</small></span></div>}
      {next.length ? (
        next.map((x, i) => (
          <button key={`${x.key}-${i}`} className="pl-upnext-row" onClick={() => usePlayer.getState().jump(index + 1 + i)}>
            <Art src={x.artwork} seed={x.key} />
            <span>
              <b>{x.title}</b>
              <small>{x.artist}</small>
            </span>
            <em>{fmtTime(x.duration)}</em>
          </button>
        ))
      ) : (
        <p className="pl-empty">{t('queueEmpty')}</p>
      )}
      <button className="pl-link" onClick={() => open({ type: 'queue' })}>
        {t('openQueue')}
      </button>
    </div>
  );
}

function About({ track }: { track: Track }) {
  const t = useT();
  const context = usePlayer((s) => s.context);
  return (
    <div className="pl-about">
      <dl>
        <dt>{t('playingFrom')}</dt>
        <dd>{context.title || t('playlistOfTheDay')}</dd>
        <dt>{t('source')}</dt>
        <dd>
          <SourceMark source={track.source} /> {track.source}
        </dd>
        <dt>{t('length')}</dt>
        <dd>{fmtTime(track.duration)}</dd>
      </dl>
      <LikedBy track={track} />
    </div>
  );
}

function PanelBody({ panel, track, lyrics }: { panel: Panel; track: Track; lyrics: Lyrics | null | undefined }) {
  switch (panel) {
    case 'queue':
      return <UpNext />;
    case 'about':
      return <About track={track} />;
    case 'lyrics':
      return <LyricsView lyrics={lyrics} className="pl-lyrics" />;
  }
}

export function LikeButton({ track, className }: { track: Track; className: string }) {
  const t = useT();
  const liked = useLibrary((s) => s.likes.some((x) => x.key === track.key));
  return (
    <button
      className={`${className} ${liked ? 'liked' : ''}`}
      data-haptic="custom"
      aria-label={t('like')}
      aria-pressed={liked}
      onClick={() => {
        haptic(liked ? 'unlike' : 'like');
        useLibrary.getState().toggleLike(track);
      }}
    >
      <IconHeart size={19} filled={liked} />
    </button>
  );
}

/** Dislike, add to a playlist and Cast: in the cover rail on desktop, in the action row on phones. */
function TrackActions({ track, className }: { track: Track; className: string }) {
  const t = useT();
  const open = useUi((s) => s.open);
  const disliked = useLibrary((s) => s.dislikes.includes(track.key));
  return (
    <>
      <button
        className={`${className} ${disliked ? 'on' : ''}`}
        data-haptic="custom"
        aria-label={t('dislike')}
        onClick={() => {
          haptic(disliked ? 'tap' : 'warning');
          useLibrary.getState().toggleDislike(track);
          if (!disliked) usePlayer.getState().next();
        }}
      >
        <IconBan size={18} />
      </button>
      <button className={className} aria-label={t('addToPlaylist')} onClick={() => open({ type: 'addToPlaylist', tracks: [track] })}>
        <IconPlus size={18} />
      </button>
      <CastButton className={className} size={18} />
    </>
  );
}

function CommentsView() {
  const t = useT();
  const track = usePlayer((s) => s.queue[s.index]);
  const { items } = useComments(track?.key);
  return (
    <div className="pl-comments">
      <header className="pl-comments-head">
        <h3>{t('comments')}</h3>
        <span>{items.length}</span>
      </header>
      <CommentsPanel />
    </div>
  );
}

/** iOS 26 style volume: a vertical capsule that fills from the bottom; drag up or down. */
function VolumePill() {
  const t = useT();
  const volume = usePlayer((s) => s.volume);
  const box = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const lastVol = useRef(volume);
  const set = (clientY: number) => {
    const r = box.current!.getBoundingClientRect();
    const next = Math.min(1, Math.max(0, 1 - (clientY - r.top) / r.height));
    if ((next <= 0 && lastVol.current > 0) || (next >= 1 && lastVol.current < 1)) haptic('snap');
    else if (Math.abs(next - lastVol.current) >= 0.04) hapticThrottle('selection', 45, 'vol-pill');
    lastVol.current = next;
    setVolume(next);
  };
  return (
    <div
      ref={box}
      className={`pl-vol ${active ? 'active' : ''}`}
      data-haptic="custom"
      role="slider"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={t('volume')}
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={volume}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        setActive(true);
        set(e.clientY);
      }}
      onPointerMove={(e) => active && set(e.clientY)}
      onPointerUp={() => setActive(false)}
      onPointerCancel={() => setActive(false)}
      onKeyDown={(e) => {
        switch (e.key) {
          case 'ArrowUp':
            return setVolume(Math.min(1, volume + 0.05));
          case 'ArrowDown':
            return setVolume(Math.max(0, volume - 0.05));
        }
      }}
    >
      <div className="pl-vol-bar">
        <div className="pl-vol-fill" style={{ height: `${volume * 100}%` }} />
        <span className="pl-vol-icon">{volume < 0.4 ? <IconSpeakerLow size={16} /> : <IconSpeaker size={16} />}</span>
      </div>
    </div>
  );
}

interface StageProps {
  track: Track;
  lyrics: Lyrics | null | undefined;
  view: View;
  onSwipeDown?: (e: React.PointerEvent) => void;
}

function Stage({ track, lyrics, view, onSwipeDown }: StageProps) {
  const playing = usePlayer((s) => s.playing);
  const lastTap = useRef(0);
  const rate = usePlayer((s) => s.rate);
  const x = useMotionValue(0);
  const gesture = useRef<{ x: number; y: number; axis: 'x' | 'y' | null } | null>(null);
  const art = track.artworkLarge ?? track.artwork;

  const likeOnDoubleTap = () => {
    const now = performance.now();
    if (now - lastTap.current > 320) return void (lastTap.current = now);
    lastTap.current = 0;
    likePulse.at = now;
    const liked = useLibrary.getState().likes.some((x) => x.key === track.key);
    haptic(liked ? 'unlike' : 'like');
    useLibrary.getState().toggleLike(track);
  };

  const body = (() => {
    switch (view) {
      case 'lyrics':
        return <LyricsView lyrics={lyrics} className="pl-lyrics big" />;
      case 'cover':
        return null;
    }
  })();

  return (
    <div className={`pl-stage ${playing ? '' : 'paused'} view-${view}`}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={track.key}
          className="pl-art"
          initial={{ opacity: 0, scale: 1.04 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35 }}
          style={{ x }}
          // The first 10 px decide: sideways switches the track, down closes the player, no move is a tap.
          onPointerDown={(e) => {
            gesture.current = { x: e.clientX, y: e.clientY, axis: null };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const g = gesture.current;
            if (!g) return;
            const dx = e.clientX - g.x;
            const dy = e.clientY - g.y;
            if (!g.axis) {
              if (Math.hypot(dx, dy) < 10) return;
              g.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
            }
            if (g.axis === 'y') {
              gesture.current = null;
              e.currentTarget.releasePointerCapture(e.pointerId);
              if (dy > 0) onSwipeDown?.(e);
              return;
            }
            if (view === 'cover') x.set(dx * 0.6);
          }}
          onPointerUp={(e) => {
            const g = gesture.current;
            gesture.current = null;
            if (!g) return;
            if (!g.axis) return likeOnDoubleTap();
            const dx = e.clientX - g.x;
            if (view === 'cover' && dx < -80) {
              haptic('playback');
              usePlayer.getState().next();
            }
            if (view === 'cover' && dx > 80) {
              haptic('playback');
              usePlayer.getState().prev();
            }
            void animate(x, 0, { type: 'spring', stiffness: 400, damping: 34 });
          }}
          onPointerCancel={() => {
            gesture.current = null;
            void animate(x, 0, { type: 'spring', stiffness: 400, damping: 34 });
          }}
        >
          <Art src={art} seed={track.key} />
        </motion.div>
      </AnimatePresence>
      {body && <div className={view === 'lyrics' ? 'pl-overlay pl-lyrics-overlay' : 'pl-overlay'}>{body}</div>}
      {view === 'cover' && (
        <>
          {onSwipeDown && <>
            <div className="pl-speed"><SpeedControl rate={rate} /></div>
            <VolumePill />
          </>}
        </>
      )}
    </div>
  );
}

export function PlaybackControls() {
  const t = useT();
  const playing = usePlayer((s) => s.playing);
  const loading = usePlayer((s) => s.loading);
  const shuffle = usePlayer((s) => s.shuffle);
  return (
    <div className="pl-transport">
      <button className={`pl-btn ${shuffle ? 'on' : ''}`} aria-label={t('shuffle')} aria-pressed={shuffle} onClick={() => usePlayer.getState().toggleShuffle()}>
        <IconShuffle size={19} />
      </button>
      <button className="pl-btn big" aria-label="Previous" onClick={() => usePlayer.getState().prev()}>
        <IconBackward size={24} />
      </button>
      <button className="pl-play glass-press" aria-label={playing ? 'Pause' : 'Play'} onClick={togglePlay}>
        {loading && playing ? <span className="spinner dark" /> : playing ? <IconPause size={24} /> : <IconPlay size={24} />}
      </button>
      <button className="pl-btn big" aria-label="Next" onClick={() => usePlayer.getState().next()}>
        <IconForward size={24} />
      </button>
      <RepeatControl className="pl-btn" />
    </div>
  );
}

export function Volume() {
  const t = useT();
  const volume = usePlayer((s) => s.volume);
  return (
    <div className="pl-volume">
      <Slider
        value={volume}
        onChange={setVolume}
        left={
          <button className="pl-btn small" aria-label={t('volume')} onClick={() => setVolume(volume > 0 ? 0 : 1)}>
            {volume < 0.4 ? <IconSpeakerLow size={16} /> : <IconSpeaker size={16} />}
          </button>
        }
      />
    </div>
  );
}

export function DownloadTrack({ track, icon }: { track: Track; icon?: string }) {
  const t = useT();
  const downloaded = useOffline((s) => !!s.items[track.key]);
  const pending = useOffline((s) => s.queue.some((item) => item.track.key === track.key));
  const failed = useOffline((s) => s.failed.includes(track.key));
  const label = downloaded ? t('downloads') : failed ? t('retry') : t('download');
  return (
    <button className="icon-button" aria-label={label} title={label} aria-pressed={downloaded} disabled={pending || downloaded} onClick={() => download([track])}>
      {pending ? <span className="spinner" /> : icon ? <PlayerActionIcon src={icon} /> : <IconDownload size={19} filled={downloaded} />}
    </button>
  );
}

function PlayerActionIcon({ src }: { src: string }) {
  return <img className="player-action-icon" src={src} width={21} height={21} alt="" draggable={false} />;
}

/** The full-screen player: a cover-first layout after the desktop reference, adapted to phones. */
export function Player() {
  const t = useT();
  const expanded = usePlayer((s) => s.expanded);
  const track = usePlayer((s) => s.queue[s.index]);
  const context = usePlayer((s) => s.context);
  const desktop = useDesktop();
  const open = useUi((s) => s.open);
  const [view, setView] = useState<View>('cover');
  const [desktopPanel, setDesktopPanel] = useState<Panel | 'comments'>('queue');
  const rate = usePlayer((s) => s.rate);
  const ru = useLang() === 'ru';
  const { items: comments } = useComments(expanded ? track?.key : undefined);
  const lyrics = useLyrics(expanded ? track : undefined);
  const colors = usePlayerColors(track);
  const close = () => usePlayer.getState().setExpanded(false);

  // Swipe down to close, but only from empty areas: seeking, the cover swipe and scrolling stay free.
  const dragControls = useDragControls();
  const startDrag = (e: React.PointerEvent) => {
    if (desktop || (e.target as HTMLElement).closest('.progress, button, input, .pl-stage, .slider, .speed')) return;
    dragControls.start(e);
  };
  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y > 140 || info.velocity.y > 700) {
      haptic('snap');
      close();
    }
  };

  const showComments = () => open({ type: 'comments' });
  const commentsButton = (
    <button className="pl-btn comment-btn" aria-label={t('comments')} onClick={showComments}>
      <PlayerActionIcon src={commentsIcon} />
      {comments.length > 0 && <i className="badge">{comments.length > 99 ? '99+' : comments.length}</i>}
    </button>
  );
  const more = (e: React.MouseEvent<HTMLButtonElement>) => track && open({ type: 'track', track, anchor: e.currentTarget.getBoundingClientRect() });

  return (
    <AnimatePresence>
      {expanded && track && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={ru ? 'Сейчас играет' : 'Now playing'}
          className={`fullplayer ${desktop ? "desktop-fullplayer" : "phone-player"}`}
          style={{ '--p-accent': colors.accent, '--p-deep': colors.deep } as React.CSSProperties}
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ duration: 0.27, ease: 'easeOut' }}
          drag={desktop ? false : 'y'}
          dragListener={false}
          dragControls={dragControls}
          onPointerDown={startDrag}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0, bottom: 0.7 }}
          onDragEnd={onDragEnd}
        >
          <header className="pl-top" data-tauri-drag-region>
            <button className="pl-btn" onClick={close} aria-label={t('close')}>
              <IconChevronDown size={20} />
            </button>
            <div className="now-playing">
              <strong>{ru ? 'Сейчас играет' : 'Now playing'}</strong>
              {context.title && <small>{context.title}</small>}
            </div>
            <button className="pl-btn" aria-label="More" onClick={more}>
              <IconMore size={18} />
            </button>
          </header>

          {desktop ? (
            <div className="desktop-player-layout">
              <section className="desktop-player-deck">
                <Stage track={track} view="cover" lyrics={lyrics} />
                <header className="desktop-player-track">
                  <div className="pl-title">
                    <h1>{track.title}</h1>
                    <button className="pl-sub link" onClick={(event) => goToArtist(track, event.currentTarget.getBoundingClientRect())}>{track.artist}</button>
                  </div>
                  <LikeButton track={track} className="pl-btn" />
                </header>
                <footer className="pl-bar desktop-player-transport">
                  <Scrubber />
                  <PlaybackControls />
                  <div className="desktop-player-levels">
                    <SpeedControl rate={rate} />
                    <Volume />
                  </div>
                </footer>
                <div className="desktop-player-actions">
                  <TrackActions track={track} className="icon-button" />
                  <button className="icon-button" aria-label={t('equalizer')} onClick={() => open({ type: 'equalizer' })}><PlayerActionIcon src={equalizerIcon} /></button>
                  <DownloadTrack track={track} icon={downloadIcon} />
                  <button className="icon-button" aria-label={t('share')} onClick={() => shareTrack(track, t('copied'))}><PlayerActionIcon src={shareIcon} /></button>
                </div>
              </section>

              <section className="desktop-player-details">
                <div className="desktop-player-panel">
                  <Segmented value={desktopPanel} onChange={(v) => { haptic('selection'); setDesktopPanel(v); }} options={[
                    { value: 'queue', label: t('queue') },
                    { value: 'lyrics', label: t('lyrics') },
                    { value: 'comments', label: `${t('comments')}${comments.length ? ` · ${comments.length}` : ''}` },
                    { value: 'about', label: t('aboutTrack') },
                  ]} />
                  <div className="desktop-player-panel-content" key={desktopPanel}>
                    {desktopPanel === 'comments' ? <CommentsView /> : <PanelBody panel={desktopPanel} track={track} lyrics={lyrics} />}
                  </div>
                </div>
              </section>
            </div>
          ) : (
            <>
              <Stage track={track} lyrics={lyrics} view={view} onSwipeDown={(event) => dragControls.start(event)} />
              <div className="pl-meta">
                <div className="pl-title">
                  <Marquee text={track.title} />
                  <button className="pl-sub link" onClick={(event) => goToArtist(track, event.currentTarget.getBoundingClientRect())}>{track.artist}</button>
                </div>
                <LikeButton track={track} className="pl-btn" />
              </div>
              <footer className="pl-bar">
                <Scrubber />
                <PlaybackControls />
                <div className="player-tools">
                  <button className="icon-button" aria-label={t('queue')} onClick={() => open({ type: 'queue' })}><IconQueue size={19} /></button>
                  <button className="icon-button" aria-label={t('equalizer')} onClick={() => open({ type: 'equalizer' })}><PlayerActionIcon src={equalizerIcon} /></button>
                  <DownloadTrack track={track} icon={downloadIcon} />
                  <button className="icon-button" aria-label={t('lyrics')} aria-pressed={view === 'lyrics'} onClick={() => { haptic('selection'); setView(view === 'lyrics' ? 'cover' : 'lyrics'); }}><PlayerActionIcon src={lyricsIcon} /></button>
                  {commentsButton}
                  <button className="icon-button" aria-label={t('share')} onClick={() => { haptic('success'); shareTrack(track, t('copied')); }}><PlayerActionIcon src={shareIcon} /></button>
                </div>
              </footer>
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
