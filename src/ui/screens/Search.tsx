import { ArtistDirectory, type Portrait } from '../components/ArtistDirectory';
import { PulseHeader } from './Pulse';
import { useEffect, useState } from 'react';
import { api } from '../../core';
import type { Playlist, SearchResult, Source } from '../../core/types';
import { useLibrary } from '../../store/library';
import { useUi } from '../../store/ui';
import { Art, Segmented } from '../components/controls';
import { TrackList } from '../components/TrackRow';
import { useT, useLang } from '../i18n';
import { IconClose, IconSearch } from '../icons';
import { SOURCE_ORDER, SOURCES, SourceIcon } from '../sources';
import { useDesktop } from '../useMedia';
import { useHome } from './Home';
import { LibraryRow } from './Likes';

const YT_PLAYLIST = /[?&]list=([\w-]+)/;
const SC_URL = /soundcloud\.com\/[^/]+\/sets\/|soundcloud\.com\/discover\/sets\//;

export function Search() {
  const ru = useLang() === 'ru';
  const t = useT();
  const desktop = useDesktop();
  const [kind, setKind] = useState('all');
  const [q, setQ] = useState('');
  const [source, setSource] = useState<'all' | Source>('all');
  const [result, setResult] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, retry] = useState(0);
  const recent = useLibrary((s) => s.recentSearches);
  const push = useUi((s) => s.push);
  const home = useHome();
  const query = q.trim();
  const playlist = (p: Playlist) => {
    if (p.source !== 'local') push({ name: 'playlist', source: p.source, id: p.id, title: p.title, artwork: p.artwork, preview: p });
  };

  useEffect(() => {
    setKind('all');
    setResult(null);
    setError(null);
    setLoading(!!query);
    if (!query) return;
    let active = true;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const videoList = query.match(YT_PLAYLIST);
        if (videoList || SC_URL.test(query)) {
          const p = videoList ? await api.playlist('youtube', videoList[1]) : await api.importLink(query);
          if (active) setResult({ tracks: [], playlists: [p] });
        } else {
          const response = await api.search(query, source, { signal: controller.signal });
          if (response.catalogError) throw new Error(response.catalogError);
          if (active) setResult(response);
        }
      } catch (e) {
        if (active) setError(e instanceof Error && /TOKEN/.test(e.message) ? t('sourceNeedsToken') : t('loadingError'));
      } finally {
        if (active) setLoading(false);
      }
    }, 350);
    return () => { active = false; controller.abort(); window.clearTimeout(timer); };
  }, [query, source, attempt, ru]);

  const commit = () => { if (query) useLibrary.getState().pushSearch(query); };
  const trending = home.data?.picks.length ? home.data.picks : [...(home.data?.deezer ?? []), ...(home.data?.youtube ?? [])];
  const genres = ru ? [['Рэп', 'Rap'], ['Хип-хоп', 'Hip-hop'], ['Электроника', 'Electronic'], ['Поп', 'Pop'], ['Рок', 'Rock'], ['Фонк', 'Phonk']] : [['Rap', 'Rap'], ['Hip-hop', 'Hip-hop'], ['Electronic', 'Electronic'], ['Pop', 'Pop'], ['Rock', 'Rock'], ['Phonk', 'Phonk']];
  const releaseRows = (items: Playlist[], title: string) => items.length > 0 && <section>
    <h2>{title}</h2>
    <div className="release-grid">
      {items.map((p) => <LibraryRow key={p.key} title={p.title} sub={p.subtitle} art={<Art src={p.artwork} seed={p.key} />} onClick={() => playlist(p)} />)}
    </div>
  </section>;
  const localArtists: Portrait[] = result ? [
    ...(result.artists ?? []),
    ...result.tracks
      .filter((tr) => tr.artist && (result.tracks.length < 6 || tr.artist.toLowerCase().includes(query.toLowerCase())))
      .map((tr): Portrait => ({ source: tr.source, id: tr.artistId, name: tr.artist, picture: tr.artistPicture || tr.artwork })),
  ] : [];
  return (
    <div className="screen sonara-page catalog-search"><PulseHeader />
      <h1>{t('search')}</h1>
      <form className="catalog-field" role="search" onSubmit={(event) => {
        event.preventDefault();
        commit();
        document.getElementById('catalog-search')?.blur();
      }}>
        <IconSearch size={19} />
        <input id="catalog-search" aria-label={t('search')} value={q} placeholder={ru ? 'Треки, артисты, альбомы' : 'Tracks, artists, albums'} onChange={(e) => setQ(e.target.value)} enterKeyHint="search" />
        {q && <button className="icon-button" type="button" onClick={() => setQ('')} aria-label={t('clear')}><IconClose size={16} /></button>}
      </form>
      {query ? <>
        <Segmented value={source} onChange={setSource} className="catalog-sources" options={[
          { value: 'all', label: t('all') },
          ...SOURCE_ORDER.map((id) => ({ value: id, title: SOURCES[id].name, label: <SourceIcon source={id} size={19} /> })),
        ]} />
        {loading && <div className="loading-rows" aria-busy="true"><i /><i /><i /></div>}
        {error && <div className="page-state" role="alert"><p>{error}</p><button className="filter-chip" onClick={() => retry(attempt + 1)}>{t('retry')}</button></div>}
        {result && <div className="catalog-results" onClick={commit}>
          <div className="filter-list pulse-types">
            {Object.entries({ all: t('all'), tracks: t('songs'), albums: ru ? 'Альбомы' : 'Albums', artists: ru ? 'Артисты' : 'Artists', playlists: t('playlists') }).map(([id, label]) =>
              <button key={id} className="filter-chip" aria-pressed={kind === id} onClick={() => setKind(id)}>{label}</button>)}
          </div>
          {kind !== 'all' && kind !== 'artists' && !result[kind as 'tracks' | 'artists' | 'albums' | 'playlists']?.length && <p className="page-state">{t('noResults')}</p>}
          {(kind === 'artists' || kind === 'all') && <section><h2>{ru ? 'Артисты' : 'Artists'}</h2>
            <ArtistDirectory
              key={`${source}:${query}`}
              query={query}
              compact={kind === 'all'}
              remote={source === 'all' || source === 'deezer' || source === 'soundcloud'}
              local={localArtists}
            />
          </section>}
          {(kind === 'tracks' || kind === 'all') && !!result.tracks.length && <section><h2>{t('songs')}</h2><div className="picks-grid"><TrackList tracks={result.tracks} context={{ title: query }} meta="duration" /></div></section>}
          {(kind === 'albums' || kind === 'all') && releaseRows(result.albums ?? [], ru ? 'Альбомы' : 'Albums')}
          {(kind === 'playlists' || kind === 'all') && releaseRows(result.playlists, t('playlists'))}
          {kind === 'all' && !(result.tracks.length || result.playlists.length || result.albums?.length || localArtists.length) && <p className="page-state">{t('noResults')}</p>}
        </div>}
      </> : <>
        <section><h2>{ru ? 'Артисты' : 'Artists'}</h2><ArtistDirectory query="" compact /></section>
        <section>
          <h2>{ru ? 'Актуальное' : 'Trending'}</h2>
          {trending.length ? <div className="picks-grid"><TrackList tracks={trending.slice(0, desktop ? 8 : 4)} context={{ title: t('trendingNow') }} /></div> : home.loading ? (
            <div className="loading-rows" aria-busy="true"><i /><i /><i /><i /></div>
          ) : <p className="page-state">{home.error ? t('loadingError') : t('noResults')}</p>}
        </section>
        <section><h2>{ru ? 'Жанры' : 'Genres'}</h2><div className="filter-list">{genres.map(([label, genre]) => <button key={genre} className="filter-chip" onClick={() => setQ(genre)}>{label}</button>)}</div></section>
        {!!recent.length && <section>
          <header className="content-heading"><h2>{t('recentSearches')}</h2><button onClick={() => useLibrary.getState().clearSearches()}>{t('clear')}</button></header>
          <div className="filter-list">{recent.map((term) => <button className="filter-chip" key={term} onClick={() => setQ(term)}>{term}</button>)}</div>
        </section>}
      </>}
    </div>
  );
}
