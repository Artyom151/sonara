import { togglePlay } from '../../player/engine';
import { useLibrary } from '../../store/library';
import { usePlayer } from '../../store/player';
import { useT } from '../i18n';
import { IconHeart, IconPause, IconPlay } from '../icons';
import { useDesktop } from '../useMedia';
import { navigation, NavigationItem } from './Navigation';
import { Art } from './controls';

function PanelArtwork({ src, trackKey }: { src?: string; trackKey?: string }) {
  if (!src) return null;
  return <div className="dock-artwork" aria-hidden="true"><Art src={src} seed={trackKey} /></div>;
}

function MiniProgress() {
  const progress = usePlayer((s) => s.duration > 0 ? Math.min(1, s.position / s.duration) : 0);
  return <span className="mini-line" aria-hidden><i style={{ transform: `scaleX(${progress})` }} /></span>;
}

export function MiniPlayer({ textured = false }: { textured?: boolean }) {
  const t = useT();
  const track = usePlayer((s) => s.queue[s.index]);
  const playing = usePlayer((s) => s.playing);
  const loading = usePlayer((s) => s.loading);
  const liked = useLibrary((s) => s.likes.some((item) => item.key === track?.key));
  const toggleLike = useLibrary((s) => s.toggleLike);
  if (!track) return null;
  return (
    <div className="mini-player">
      {textured && <PanelArtwork src={track.artwork} trackKey={track.key} />}
      <button className="mini-open" onClick={() => usePlayer.getState().setExpanded(true)}>
        <Art src={track.artwork} seed={track.key} />
        <span><b>{track.title}</b><small>{track.artist}</small></span>
      </button>
      {textured && (
        <button className="icon-button" aria-label={t('like')} aria-pressed={liked} onClick={() => toggleLike(track)}>
          <IconHeart size={20} filled={liked} />
        </button>
      )}
      <button className="icon-button mini-play" aria-label={playing ? t('pause') : t('play')} onClick={togglePlay}>
        {loading && playing ? <span className="spinner" /> : playing ? <IconPause size={20} /> : <IconPlay size={20} />}
      </button>
      <MiniProgress />
    </div>
  );
}

export function BottomNavigation() {
  const track = usePlayer((s) => s.queue[s.index]);
  const desktop = useDesktop();
  return (
    <nav className="bottom-navigation">
      <PanelArtwork src={track?.artwork} trackKey={track?.key} />
      {navigation.map((item) => <NavigationItem mobile={!desktop} showLabel={desktop} key={item.id} {...item} />)}
    </nav>
  );
}

export function Dock({ showMini = true }: { showMini?: boolean }) {
  return <footer className="bottom-dock">{showMini && <MiniPlayer textured />}<BottomNavigation /></footer>;
}
