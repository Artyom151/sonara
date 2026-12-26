import { useStats } from '../../store/stats';
import { TrackList } from '../components/TrackRow';
import { PulseHeader } from './Pulse';
import { useState, type ReactNode } from 'react';
import { useOffline } from '../../player/offline';
import { useLibrary } from '../../store/library';
import { useUi } from '../../store/ui';
import { Art } from '../components/controls';
import { useLibraryLabel } from '../components/Navigation';
import { PlaylistCover } from '../components/MixCover';
import { useLang, useT } from '../i18n';
import { IconQueue, IconChevronRight, IconDownload, IconHeart, IconLink, IconPlus, IconSearch } from '../icons';
import { ArtistDirectory } from '../components/ArtistDirectory';
import { usePreferences } from '../../player/preferences';

export function LibraryRow({ art, title, sub, onClick, action }: { art: ReactNode; title: string; sub?: string; onClick: () => void; action?: ReactNode }) {
  return (
    <div className="library-row">
      <button onClick={onClick}><span className="library-cover">{art}</span><span className="library-meta"><b>{title}</b>{sub && <small>{sub}</small>}</span>{!action && <IconChevronRight size={16} />}</button>
      {action}
    </div>
  );
}

export function Likes() {
  const t = useT();
  const ru = useLang() === 'ru';
  const title = useLibraryLabel();
  const plays = useStats(s=>s.timedPlays);
  const counts = new Map<string,number>();
  for(const {track} of plays) counts.set(track.key,(counts.get(track.key)??0)+1);
  const repeated = [...new Map(plays.map(p=>[p.track.key,p.track])).values()].filter(t=>counts.get(t.key)!>1).sort((a,b)=>counts.get(b.key)!-counts.get(a.key)!).slice(0,8);
  const likes = useLibrary((s) => s.likes);
  const playlists = useLibrary((s) => s.playlists);
  const saved = useLibrary((s) => s.savedPlaylists);
  const downloads = useOffline((s) => Object.keys(s.items).length);
  const push = useUi((s) => s.push);
  const open = useUi((s) => s.open);
  const tab = useUi((s) => s.libraryTab);
  const [query, setQuery] = useState('');
  const [showFilter, setShowFilter] = useState(false);
  const [sort, setSort] = useState(false);
  const match = (name: string) => name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const ordered = <Item,>(items: Item[], name: (item: Item) => string) => {
    const filtered = items.filter((item) => match(name(item)));
    return sort ? filtered.sort((a, b) => name(a).localeCompare(name(b))) : filtered;
  };
  const labels = [['playlists', t('playlists')], ['albums', ru ? 'Альбомы' : 'Albums'], ['artists', ru ? 'Артисты' : 'Artists']] as const;
  const local = tab === 'playlists' ? ordered(playlists, (p) => p.title) : [];
  const remote = ordered(saved.filter((p) => p.source !== 'local' && p.id.startsWith('album:') === (tab === 'albums')), (p) => p.title);
  const seeds = usePreferences((s) => s.seeds);
  const artistMap = new Map<string, typeof likes[number]>();
  for (const track of [...seeds, ...likes]) {
    const key = track.artist.trim().toLowerCase();
    if (!key) continue;
    const prev = artistMap.get(key);
    if (!prev || (!prev.artistPicture && track.artistPicture)) artistMap.set(key, track);
  }
  const artists = tab === 'artists' ? ordered([...artistMap.values()], (track) => track.artist) : [];
  return (
    <div className="screen sonara-page library-page"><PulseHeader/>
      <header className="page-toolbar">
        <h1>{title}</h1>
        <div className="toolbar-actions">
          <button className="icon-button" aria-label={t('search')} aria-expanded={showFilter} onClick={() => { setShowFilter(!showFilter); setQuery(''); }}><IconSearch size={20} /></button>
          <button className="icon-button" aria-label={t('importPlaylist')} onClick={() => open({ type: 'import' })}><IconLink size={20} /></button>
          <button className="icon-button" aria-label={t('newPlaylist')} onClick={() => open({ type: 'createPlaylist' })}><IconPlus size={23} /></button>
        </div>
      </header>
      <div className="filter-list">
        {labels.map(([value, label]) => <button key={value} className="filter-chip" aria-pressed={tab === value} onClick={() => useUi.setState({ libraryTab: value })}>{label}</button>)}
      </div>
      {showFilter && <div className="library-filter">
        <input autoFocus aria-label={t('search')} placeholder={t('search')} value={query} onChange={(event) => setQuery(event.target.value)} />
        <button className="filter-chip" aria-pressed={sort} onClick={() => setSort(!sort)}>{ru ? 'По названию' : 'By name'}</button>
      </div>}
      <section className="library-rows">
        {tab === 'playlists' && <>
          {match(t('likedSongs')) && <LibraryRow art={<span className="library-glyph"><IconHeart size={23} filled /></span>} title={t('likedSongs')} sub={`${likes.length} ${t('tracks')}`} onClick={() => push({ name: 'liked' })} />}
          {match(t('downloads')) && <LibraryRow art={<span className="library-glyph"><IconDownload size={22} /></span>} title={t('downloads')} sub={`${downloads} ${t('tracks')}`} onClick={() => push({ name: 'downloads' })} />}
          {match(t('recentlyPlayed')) && <LibraryRow art={<span className="library-glyph"><IconQueue size={22}/></span>} title={t('recentlyPlayed')} onClick={()=>push({name:'recent'})}/>}
          {local.map((p) => <LibraryRow key={p.id} art={<PlaylistCover p={p} />} title={p.title} sub={`${p.tracks.length} ${t('tracks')}`} onClick={() => push({ name: 'local', id: p.id })} />)}
        </>}
        {tab !== 'artists' && remote.map((p) => <LibraryRow key={p.key} art={<Art src={p.artwork} seed={p.key} />} title={p.title} sub={p.subtitle || `${p.trackCount} ${t('tracks')}`} onClick={() => { if (p.source !== 'local') push({ name: 'playlist', source: p.source, id: p.id, title: p.title, artwork: p.artwork, preview: p }); }} />)}
        {tab==='artists'&&<ArtistDirectory key={query} query={query.trim()} local={artists.map(t=>({name:t.artist,id:t.artistId,source:t.source,picture:t.artistPicture||t.artwork}))}/>}
        {tab === 'albums' && !remote.length && <p className="page-state">{query ? t('noResults') : (ru ? 'Нет сохранённых альбомов' : 'No saved albums')}</p>}
      </section>
      {tab==='playlists' && !query && repeated.length>0 && <section><h2>{ru?'На повторе':'On repeat'}</h2><div className="picks-grid"><TrackList tracks={repeated} context={{title:ru?'На повторе':'On repeat'}}/></div></section>}
    </div>
  );
}
