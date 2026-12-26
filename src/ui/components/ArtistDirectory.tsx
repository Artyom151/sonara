import { useEffect, useRef, useState } from 'react';
import { api, type ArtistRef } from '../../core';
import { useSettings } from '../../store/settings';
import { useUi } from '../../store/ui';
import { useLang, useT } from '../i18n';
import { IconCheck } from '../icons';
import { useDesktop } from '../useMedia';
import { Art } from './controls';

export type Portrait = ArtistRef & { picture?: string };

export function ArtistDirectory({
  query,
  local = [],
  selected,
  select,
  compact = false,
  remote = true,
  loadingName,
}: {
  query: string;
  local?: Portrait[];
  selected?: string[];
  select?: (a: Portrait) => void;
  compact?: boolean;
  remote?: boolean;
  loadingName?: string | null;
}) {
  const sources = useSettings((s) => s.sources);
  const enabled = remote && (sources.deezer !== false || sources.soundcloud);
  const ru = useLang() === 'ru';
  const t = useT();
  const desktop = useDesktop();
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<Portrait[]>([]);
  const [status, setStatus] = useState<'loading' | 'more' | 'done' | 'error'>(enabled ? 'loading' : 'done');
  const [attempt, retry] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => {
    if (!enabled) {
      setStatus('done');
      return;
    }
    let active = true;
    setStatus('loading');
    const timer = setTimeout(() => {
      api
        .artistDirectory(query, offset)
        .then((page) => {
          if (!active) return;
          const next = Array.isArray(page?.artists) ? page.artists : [];
          setRows((old) => (offset ? [...old, ...next] : next));
          setStatus(page?.more ? 'more' : 'done');
        })
        .catch(() => {
          if (active) setStatus('error');
        })
        .finally(() => {
          if (active) inFlight.current = false;
        });
    }, query ? 260 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, offset, attempt, enabled, sources.deezer, sources.soundcloud]);

  const unique = new Map<string, Portrait>();
  for (const a of [...local, ...(enabled ? rows : [])]) {
    const key = a.name.trim().toLowerCase();
    if (!key) continue;
    const prev = unique.get(key);
    if (!prev || (!prev.picture && a.picture)) unique.set(key, a);
  }
  const artists = [...unique.values()];
  const compactLimit = desktop ? 12 : 8;
  const limited = compact && !expanded && artists.length > compactLimit;

  return (
    <section className="artist-directory">
      <div className="artist-grid">
        {(limited ? artists.slice(0, compactLimit) : artists).map((a) => {
          const on = selected?.some((name) => name.trim().toLowerCase() === a.name.trim().toLowerCase());
          const busy = loadingName === a.name;
          return (
            <button
              key={`${a.source}:${a.id ?? a.name}`}
              aria-pressed={on}
              disabled={busy}
              onClick={() =>
                select
                  ? select(a)
                  : useUi.getState().push({ name: 'artist', artistName: a.name, id: a.id, source: a.source })
              }
            >
              <span>
                <Art src={a.picture} seed={a.name} />
                {busy ? (
                  <i className="artist-busy"><span className="spinner dark" /></i>
                ) : (
                  on && <i><IconCheck size={17} /></i>
                )}
              </span>
              <b>{a.name}</b>
            </button>
          );
        })}
      </div>
      {enabled && status === 'loading' && <span className="spinner" />}
      {enabled && status === 'error' && !artists.length && (
        <button className="filter-chip" onClick={() => retry((x) => x + 1)}>
          {t('retry')}
        </button>
      )}
      {!artists.length && (!enabled || status === 'done') && <p className="page-state">{t('noResults')}</p>}
      {(limited || (enabled && status === 'more')) && (
        <button
          className="filter-chip"
          onClick={() => {
            if (limited) return setExpanded(true);
            if (inFlight.current) return;
            inFlight.current = true;
            setOffset((n) => n + 24);
          }}
        >
          {ru ? 'Показать ещё' : 'Show more'}
        </button>
      )}
    </section>
  );
}
