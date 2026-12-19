import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { Track } from '../../core/types';
import { setVolume, togglePlay } from '../../player/engine';
import { useLibrary } from '../../store/library';
import { usePlayer } from '../../store/player';
import { useSettings } from '../../store/settings';
import { useUi } from '../../store/ui';
import { useT } from '../i18n';
import {
  IconBackward,
  IconChevronDown,
  IconForward,
  IconHeart,
  IconPause,
  IconPlay,
  IconQueue,
  IconQuote,
  IconShuffle,
  IconSpeaker,
  IconSpeakerLow,
} from '../icons';
import { Art, Marquee, Slider } from './controls';
import { Scrubber } from '../player/Scrubber';
import { IslandUpdate } from './UpdateNotice';
import { usePendingUpdate } from '../../platform/updates';
import { useAudioDevice, type AudioDevice } from '../../platform/audioDevices';
import { BatteryRing, HeadphoneArt } from './HeadphoneArt';
import { IslandChips, IslandNoticeView } from './IslandNotice';
import { useIslandNotice } from '../../store/islandNotice';
import { EqBars } from './TrackRow';
import { RepeatControl } from './RepeatControl';

const spring = { type: 'spring', stiffness: 420, damping: 32, mass: 0.9 } as const;

export function IslandPlayer({ desktop = false }: { desktop?: boolean }) {
  const t = useT();
  const track = usePlayer((s) => s.queue[s.index]);
  const playing = usePlayer((s) => s.playing);
  const loading = usePlayer((s) => s.loading);
  const expanded = usePlayer((s) => s.expanded);
  const [open, setOpen] = useState(false);
  const liked = useLibrary((s) => !!track && s.likes.some((item) => item.key === track.key));

  // Update: shown until tapped away, or for 10 s when ignored (then only in Settings this session).
  const update = usePendingUpdate();
  const [seen, setSeen] = useState<string | null>(null);
  const showUpdate = !!update && seen !== update.version;
  useEffect(() => {
    if (!update || open) return;
    const t = setTimeout(() => setSeen(update.version), 10_000);
    return () => clearTimeout(t);
  }, [update, open]);

  // Headphones connected: the island grows into an iOS-style card for a few seconds, over
  // everything (even the full-screen player), then shrinks back to the track.
  const device = useAudioDevice((s) => s.current);
  useEffect(() => {
    if (!device) return;
    setOpen(false);
    const t = setTimeout(() => useAudioDevice.getState().dismiss(), 4500);
    return () => clearTimeout(t);
  }, [device?.at]);

  // Short banners (no connection, similar tracks added…) take the island for a moment.
  const notice = useIslandNotice((s) => s.current);
  const mode = device ? 'device' : expanded ? null : notice ? 'notice' : showUpdate ? 'update' : track ? 'player' : null;
  // One element for every state, so the island morphs between them (layout spring) like iOS.
  if (!mode) return null;

  const openPlayer = () => (setOpen(false), usePlayer.getState().setExpanded(true));
  const radius = mode === 'player' && !desktop ? (open ? 28 : 999) : mode === 'device' ? (desktop ? 26 : 32) : open && mode !== 'notice' ? (desktop ? 28 : 34) : desktop ? 17 : 22;
  const closeUpdate = () => (setOpen(false), update && setSeen(update.version));

  return (
    <>
      <AnimatePresence>
        {open && mode !== 'device' && mode !== 'notice' && (
          <motion.div
            className="island-scrim"
            initial={{ backgroundColor: 'rgba(0,0,0,0)' }}
            animate={{ backgroundColor: 'rgba(0,0,0,0.25)' }}
            exit={{ backgroundColor: 'rgba(0,0,0,0)' }}
            onClick={mode === 'update' ? closeUpdate : () => setOpen(false)}
          />
        )}
      </AnimatePresence>
      <motion.div
        className={`island is-${mode} ${open && mode !== 'device' && mode !== 'notice' ? 'open' : ''} ${desktop ? 'desk' : ''}`}
        transition={spring}
        style={{ borderRadius: radius }}
        onClick={() => {
          switch (mode) {
            case 'device':
              return useAudioDevice.getState().dismiss();
            case 'notice':
              return useIslandNotice.getState().clear();
            default:
              if (!open) setOpen(true);
          }
        }}
      >
        {mode === 'device' && device ? (
          <IslandDevice key={`device-${device.at}`} device={device} desktop={desktop} />
        ) : mode === 'notice' && notice ? (
          <IslandNoticeView notice={notice} />
        ) : mode === 'update' && update ? (
          <IslandUpdate info={update} open={open} />
        ) : track ? (
          <>
          {!open && !desktop ? (
            <MobileIsland track={track} playing={playing} onExpand={() => setOpen(true)} />
          ) : !open ? (
            <motion.div key="compact" className="island-compact" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <button className="island-track-trigger" aria-expanded={false} onClick={(event) => {
                event.stopPropagation();
                setOpen(true);
              }}>
                <span className="island-art small"><Art src={track.artwork} seed={track.key} /></span>
                <span className="island-meta">
                  <span className="island-title">{track.title}</span>
                  <span className="island-artist">{track.artist}</span>
                </span>
              </button>
              <IslandChips />
              <button className="island-quick-play" aria-label={playing ? t('pause') : t('play')} onClick={(event) => {
                event.stopPropagation();
                togglePlay();
              }}>
                {loading && playing ? <span className="spinner" /> : playing ? <IconPause size={18} /> : <IconPlay size={18} />}
              </button>
            </motion.div>
          ) : (
            <motion.div key="expanded" className="island-expanded" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.08 } }}>
              {desktop && <div className="island-backdrop" aria-hidden>
                <Art src={track.artworkLarge ?? track.artwork} seed={track.key} />
              </div>}
              <div className="island-head">
                <button className="island-track-trigger" onClick={openPlayer}>
                  <span className="island-art"><Art src={track.artwork} seed={track.key} /></span>
                  <span className="island-meta">
                    <Marquee className="island-title" text={track.title} />
                    <span className="island-artist">{track.artist}</span>
                  </span>
                </button>
                <button className="island-collapse" aria-label={t('close')} onClick={(event) => {
                  event.stopPropagation();
                  setOpen(false);
                }}><IconChevronDown size={20} /></button>
              </div>
              <Scrubber />
              <div className="island-controls">
                {desktop ? <ShuffleButton /> : (
                  <button aria-label={t('like')} aria-pressed={liked} onClick={() => useLibrary.getState().toggleLike(track)}>
                    <IconHeart size={20} filled={liked} />
                  </button>
                )}
                <button aria-label={t('previous')} onClick={() => usePlayer.getState().prev()}>
                  <IconBackward size={26} />
                </button>
                <button className="island-play" aria-label={playing ? t('pause') : t('play')} onClick={togglePlay}>
                  {loading && playing ? <span className="spinner" /> : playing ? <IconPause size={26} /> : <IconPlay size={26} />}
                </button>
                <button aria-label={t('nextTrack')} onClick={() => usePlayer.getState().next()}>
                  <IconForward size={26} />
                </button>
                {desktop ? <RepeatButton /> : (
                  <button aria-label={t('queue')} onClick={(event) => {
                    event.stopPropagation();
                    setOpen(false);
                    useUi.getState().open({ type: 'queue' });
                  }}><IconQueue size={20} /></button>
                )}
              </div>
              {desktop && <div className="island-bottom"><IslandExtras /><IslandVolume /></div>}
            </motion.div>
          )}
          </>
        ) : null}
      </motion.div>
    </>
  );
}

function MobileIsland({ track, playing, onExpand }: {
  track: Track;
  playing: boolean;
  onExpand: () => void;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelHold = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => cancelHold, []);
  return (
    <button
      className="island-compact island-track-trigger island-capsule"
      aria-label={`${track.title} · ${track.artist}`}
      aria-expanded={false}
      onClick={(event) => {
        event.stopPropagation();
        onExpand();
      }}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        cancelHold();
        timer.current = setTimeout(onExpand, 420);
      }}
      onPointerUp={cancelHold}
      onPointerCancel={cancelHold}
      onPointerLeave={cancelHold}
      onContextMenu={(event) => event.preventDefault()}
    >
      <span className="island-art small"><Art src={track.artwork} seed={track.key} /></span>
      <span className="island-signal" aria-hidden="true"><EqBars paused={!playing} /></span>
    </button>
  );
}

/** The official photo of the model, or our drawing when there is none or it does not load. */
function DevicePicture({ device, size }: { device: AudioDevice; size: number }) {
  const [failed, setFailed] = useState(false);
  if (!device.image || failed) return <HeadphoneArt model={device.model} size={size} />;
  return <img className="island-device-photo" src={device.image} alt="" width={size} height={size} draggable={false} onError={() => setFailed(true)} />;
}

/** "Connected" card: the headphones' picture springs in, name, battery ring on the right. */
function IslandDevice({ device, desktop }: { device: AudioDevice; desktop: boolean }) {
  const t = useT();
  return (
    <motion.div className="island-device" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.1, duration: 0.2 } }}>
      <motion.div
        className="island-device-art"
        initial={{ scale: 0.4, rotate: -16, opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 15, delay: 0.14 }}
      >
        <DevicePicture device={device} size={desktop ? 36 : 46} />
      </motion.div>
      <div className="island-device-text">
        <small>{t('headphonesConnected')}</small>
        <b>{device.name}</b>
      </div>
      <AnimatePresence>
        {device.battery != null && (
          <motion.div className="island-device-battery" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 20, delay: 0.18 }}>
            <BatteryRing level={device.battery} size={desktop ? 30 : 36} />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function ShuffleButton() {
  const t = useT();
  const shuffle = usePlayer((s) => s.shuffle);
  return (
    <button className={`island-small ${shuffle ? 'on' : ''}`} aria-label={t('shuffle')} onClick={() => usePlayer.getState().toggleShuffle()}>
      <IconShuffle size={18} />
    </button>
  );
}

function RepeatButton() {
  return <RepeatControl className="island-small" size={18} />;
}

/** Desktop: like, lyrics and queue next to the title (the player bar is hidden in island mode). */
function IslandExtras() {
  const t = useT();
  const track = usePlayer((s) => s.queue[s.index]);
  const liked = useLibrary((s) => (track ? s.likes.some((x) => x.key === track.key) : false));
  if (!track) return null;
  return (
    <div className="island-extras">
      <button className={`island-small ${liked ? 'liked' : ''}`} aria-label={t('like')} onClick={() => useLibrary.getState().toggleLike(track)}>
        <IconHeart size={18} filled={liked} />
      </button>
      <button
        className="island-small"
        aria-label={t('lyrics')}
        onClick={() => {
          useSettings.getState().set({ lyricsPanel: true });
          usePlayer.getState().setExpanded(true);
        }}
      >
        <IconQuote size={18} />
      </button>
      <button className="island-small" aria-label={t('queue')} onClick={() => useUi.getState().open({ type: 'queue' })}>
        <IconQueue size={18} />
      </button>
    </div>
  );
}

function IslandVolume() {
  const t = useT();
  const volume = usePlayer((s) => s.volume);
  return (
    <div className="island-volume">
      <Slider
        value={volume}
        onChange={setVolume}
        left={
          <button className="island-small" aria-label={t('volume')} onClick={() => setVolume(volume > 0 ? 0 : 1)}>
            {volume < 0.4 ? <IconSpeakerLow size={16} /> : <IconSpeaker size={16} />}
          </button>
        }
      />
    </div>
  );
}
