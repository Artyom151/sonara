import { usePlayer } from '../../store/player';
import { useUi } from '../../store/ui';
import { Art } from '../components/controls';
import { goToArtist } from '../artists';
import { useLang, useT } from '../i18n';
import { IconMore, IconQueue, IconQuote, IconSliders } from '../icons';
import { LikeButton, PlaybackControls, Volume, DownloadTrack } from '../player/Player';
import { Scrubber } from '../player/Scrubber';

export function PlayerBar() {
  const track = usePlayer((s) => s.queue[s.index]);
  const ru = useLang() === 'ru';
  const t = useT();
  const open = useUi((s) => s.open);
  return (
    <aside className="desktop-player" aria-label={ru ? 'Сейчас играет' : 'Now playing'}>
      {track ? (
        <>
          <div className="desktop-track">
            <button onClick={() => usePlayer.getState().setExpanded(true)} aria-label={t('playerCover')}>
              <Art src={track.artwork} seed={track.key} />
            </button>
            <div><b>{track.title}</b><button className="link" onClick={(event) => goToArtist(track, event.currentTarget.getBoundingClientRect())}>{track.artist}</button></div>
            <LikeButton track={track} className="icon-button" />
          </div>
          <Scrubber />
          <PlaybackControls />
          <div className="player-tools">
            <button className="icon-button" aria-label={t('queue')} onClick={() => open({ type: 'queue' })}><IconQueue size={19} /></button>
            <button className="icon-button" aria-label={t('equalizer')} onClick={() => open({ type: 'equalizer' })}><IconSliders size={19} /></button>
            <DownloadTrack track={track} />
            <button className="icon-button" aria-label={t('lyrics')} onClick={() => open({ type: 'lyrics' })}><IconQuote size={18} /></button>
            <button className="icon-button" aria-label={ru ? 'Ещё' : 'More'} onClick={(e) => open({ type: 'track', track, anchor: e.currentTarget.getBoundingClientRect() })}><IconMore size={18} /></button>
          </div>
          <Volume />
        </>
      ) : <p className="player-idle">{ru ? 'Выберите трек, чтобы начать слушать' : 'Choose a track to start listening'}</p>}
    </aside>
  );
}
