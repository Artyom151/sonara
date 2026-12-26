import { useDesktop } from '../useMedia';
import type { Track } from '../../core/types';
import { useLibrary } from '../../store/library';
import { usePlayer } from '../../store/player';

import { useUi } from '../../store/ui';
import { PulseHeader, useArtistPool } from './Pulse';
import { Art } from '../components/controls';
import { TrackList } from '../components/TrackRow';
import { toggleWave, useWavePlaying } from '../desktop/WaveHero';
import { useLang, useT } from '../i18n';
import { IconArrowRight, IconPause, IconPlay } from '../icons';


function WaveCard({ suggestions }: { suggestions: Track[] }) {
  const ru = useLang() === 'ru';
  const t = useT();
  const pool = useArtistPool(suggestions).slice(0,8);
  const { playing } = useWavePlaying();
  const title = ru ? 'Моя волна' : 'My wave';
  return (
    <section className="wave-card">
      <button className="wave-card-details" onClick={() => useUi.getState().push({ name: 'wave' })}>
        <strong>{title}</strong>

      </button>
      <div className="pulse-orbit">
        {!pool.length && <div className="pulse-empty" aria-hidden="true"/>}
        {pool.map((track,i)=>{
          const angle=2*Math.PI*i/pool.length;
          return <button key={track.key} aria-label={track.artist} style={{left:50+38*Math.sin(angle)+'%',top:50-38*Math.cos(angle)+'%'}} onClick={()=>useUi.getState().push({name:'preferences'})}><Art src={track.artwork} seed={track.artist}/></button>
        })}
      <button className="wave-hero-play" aria-label={`${title} · ${playing ? t('pause') : t('play')}`} onClick={() => toggleWave(title)}>
        {playing ? <IconPause size={29} /> : <IconPlay size={29} />}

      </button></div>
    </section>
  );
}

export function TrackCard({ track, play }: { track: Track; play: () => void }) {
  return (
    <button className="track-card" onClick={play}>
      <Art src={track.artwork ?? track.artworkLarge} seed={track.key} />
      <b>{track.title}</b><small>{track.artist}</small>
    </button>
  );
}

export function HomeOverview({ picks, chart, loading, error, reload }: { picks: Track[]; chart: Track[]; loading: boolean; error: boolean; reload: () => void }) {
  const t = useT();
  const ru = useLang() === 'ru';
  const desktop = useDesktop();
  const recent = useLibrary((s) => s.recent);
  const hour = new Date().getHours();
  const greeting = ru
    ? hour < 6 || hour >= 23 ? 'Доброй ночи' : hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер'
    : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const resume = ru ? 'Слушали недавно' : 'Continue listening';
  const tracks = picks.length ? picks : chart;
  const section = chart.length ? t('trendingNow') : t('forYou');
  return (
    <div className="home-overview">
      <div className="home-hero">
        <PulseHeader/>
        <h1>{greeting}</h1>
        <WaveCard suggestions={tracks}/>
      </div>
      {!!recent.length && <section>
        <header className="content-heading"><h2>{resume}</h2><button className="icon-button" aria-label={t('recentlyPlayed')} onClick={() => useUi.getState().push({ name: 'recent' })}><IconArrowRight size={19} /></button></header>
        <div className="continue-list">{recent.slice(0, 12).map((track, i) => <TrackCard key={track.key} track={track} play={() => usePlayer.getState().playQueue(recent, i, { title: resume, id: 'recent' })} />)}</div>
      </section>}
      <section>
        <header className="content-heading"><h2>{section}</h2>{picks.length > 0 && <button className="icon-button" aria-label={t('seeAll')} onClick={() => useUi.getState().push({ name: 'all', kind: 'picks' })}><IconArrowRight size={19} /></button>}</header>
        {tracks.length > 0 ? <TrackList tracks={tracks.slice(0, desktop ? 8 : 4)} context={{ title: section, id: chart.length ? 'charts' : 'picks' }} /> : loading ? (
          <div className="loading-rows" aria-busy="true"><i /><i /><i /></div>
        ) : <div className="page-state"><p>{error ? t('loadingError') : t('noResults')}</p><button className="filter-chip" onClick={reload}>{t('retry')}</button></div>}
      </section>
    </div>
  );
}
