import { dedupeKey, titleKey } from '../../player/taste';
import { isBlocked } from '../../player/waveMood';
import { HomeOverview } from './Mobile';
import { api } from '../../core';
import type { HomeData, Playlist, Track, TrendingGenre } from '../../core/types';
import { useLibrary } from '../../store/library';
import { useSettings } from '../../store/settings';
import { useUi } from '../../store/ui';
import { Art } from '../components/controls';
import { MixCover, hashIndex } from '../components/MixCover';
import { TrackList } from '../components/TrackRow';
import { compact, useT } from '../i18n';
import { IconHeart, IconPlay } from '../icons';
import { useAsync } from '../useAsync';
import { usePersonalPicks } from '../../player/recommend';
import { playPlaylist } from '../components/Featured';

export function TrendTile({ g }: { g: TrendingGenre }) {
  const push = useUi((s) => s.push);
  return (
    <button className="trend-tile" onClick={() => push({ name: 'genre', urn: g.urn, title: g.title, artwork: g.artwork })}>
      <div className="trend-art">
        <Art src={g.artwork} seed={g.title} />
        <span className="trend-badge glass">
          <IconHeart size={8} filled />
          <span>{compact(g.likes)}</span>
        </span>
      </div>
      <div className="trend-label">{g.title}</div>
    </button>
  );
}

export function MixCard({ p }: { p: Playlist }) {
  const t = useT();
  const push = useUi((s) => s.push);
  const playMix = (e: React.MouseEvent) => {
    e.stopPropagation();
    void playPlaylist(p);
  };
  return (
    <button className="mix-card" onClick={() => push({ name: 'playlist', source: p.source as 'soundcloud', id: p.id, title: p.title, artwork: p.artwork, preview: p })}>
      <MixCover className="mix-bg" index={hashIndex(p.key)} />
      <div className="mix-text">
        <h3>{p.title}</h3>
        <p>
          {p.trackCount} {t('tracks')}
        </p>
      </div>
      <span className="mix-play" role="button" onClick={playMix}>
        <IconPlay size={18} />
      </span>
    </button>
  );
}

function SectionHead({ title, onAll }: { title: string; onAll?: () => void }) {
  const t = useT();
  return (
    <div className="section-head">
      <h2>{title}</h2>
      {onAll && (
        <button className="see-all" onClick={onAll}>
          {t('seeAll')}
        </button>
      )}
    </div>
  );
}

export function useHome() {
  const sources = useSettings((s) => s.sources);
  const key = useSettings((s) => s.youtubeApiKey);
  return useAsync<HomeData>(`home:${sources.soundcloud}:${sources.youtube}:${sources.deezer ?? true}:${!!key}`, () => api.home());
}

const unique = (tracks: Track[]) => {
  const seenKeys = new Set<string>();
  const seenTitles = new Set<string>();
  return tracks.filter((x) => {
    const dk = dedupeKey(x);
    const tk = titleKey(x);
    if (seenKeys.has(x.key) || seenKeys.has(dk) || (tk && seenTitles.has(tk))) return false;
    seenKeys.add(x.key);
    seenKeys.add(dk);
    if (tk) seenTitles.add(tk);
    return true;
  });
};

export function Home() {
  const t = useT();
  const push = useUi((s) => s.push);
  const { data, error, reload } = useHome();
  const personal = usePersonalPicks();
  const dislikes = useLibrary((s) => s.dislikes);
  const sources = useSettings((s) => s.sources);
  const blocked = useSettings(s=>s.waveBlocked);
  const visible = (tracks: Track[]) => unique(tracks).filter((track) => !isBlocked(track,blocked) && !dislikes.includes(track.key) && sources[track.source] !== false);
  const recent = useLibrary(s=>s.recent);
  const used = new Set(recent.slice(0, 30).map(dedupeKey));
  const usedTitles = new Set(recent.slice(0, 30).map(titleKey).filter(Boolean));
  function reserve(tracks: Track[], count: number) {
    const rows = visible(tracks)
      .filter((tr) => !used.has(dedupeKey(tr)) && !(titleKey(tr) && usedTitles.has(titleKey(tr))))
      .slice(0, count);
    rows.forEach((tr) => {
      used.add(dedupeKey(tr));
      const tk = titleKey(tr);
      if (tk) usedTitles.add(tk);
    });
    return rows;
  }
  const picks = reserve(personal.tracks, 16);

  return (
    <div className="screen sonara-page home-page">
      <HomeOverview
        picks={picks}
        hasTaste={personal.hasTaste}
        loading={personal.loading}
        error={!!error}
        reload={() => {
          reload();
          personal.reload();
        }}
      />
      {data && (
        <>
          {data.trending.length > 0 && (
            <section className="section" style={{ marginTop: 8 }}>
              <SectionHead title={t('trendingNow')} onAll={() => push({ name: 'all', kind: 'trending' })} />
              <div className="hscroll">
                {data.trending.map((g) => (
                  <TrendTile key={g.urn} g={g} />
                ))}
              </div>
            </section>
          )}
          {!!data.yandex?.length && (
            <section className="section">
              <SectionHead title={t('yandexLibrary')} />
              <div className="hscroll">
                {data.yandex.map((p) => (
                  <button
                    key={p.key}
                    style={{ width: 130, textAlign: 'left' }}
                    onClick={() => push({ name: 'playlist', source: 'yandex', id: p.id, title: p.title, artwork: p.artwork, preview: p })}
                  >
                    <div style={{ width: 130, height: 130, borderRadius: 14, overflow: 'hidden', background: 'var(--surface-2)' }}>
                      <Art src={p.artwork} seed={p.key} className="cover-img" />
                    </div>
                    <div className="track-title" style={{ marginTop: 6 }}>{p.title}</div>
                    <div className="track-sub">
                      {p.trackCount} {t('tracks')}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
