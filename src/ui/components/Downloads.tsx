import { usePlayer } from '../../store/player';
import { LibraryArtwork } from './LibraryArtwork';
import { useState } from 'react';
import { readRecordings } from '../../core/import-file';
import { norm, scoreCandidate } from '../../core/match';
import { useSettings } from '../../store/settings';
import { api } from '../../core';
import type { Track } from '../../core/types';
import { cancelDownloads, clearDownloads, download, useOffline } from '../../player/offline';
import { useLibrary } from '../../store/library';
import { useUi } from '../../store/ui';
import { useLang, useT } from '../i18n';
import { IconCheck, IconDownload, IconPlay } from '../icons';
import { NavBar } from '../screens/Detail';
import { Alert, Field } from './controls';
import { toast } from './Toast';
import { TrackList } from './TrackRow';

/** Downloaded / queued counts for a set of tracks. */
function useDownloadState(tracks: Track[]) {
  return useOffline((s) => {
    let done = 0;
    let queued = 0;
    const q = new Set(s.queue.map((j) => j.track.key));
    for (const t of tracks) {
      if (s.items[t.key]) done++;
      else if (q.has(t.key)) queued++;
    }
    return `${done}/${queued}`;
  });
}

/** Hero button of a playlist / Liked Songs: download every track, shows progress and the result. */
export function DownloadAllButton({ tracks }: { tracks: Track[] }) {
  const t = useT();
  const [done, queued] = useDownloadState(tracks).split('/').map(Number);
  const all = tracks.length > 0 && done === tracks.length;
  const busy = queued > 0;
  return (
    <button
      className="btn tonal"
      disabled={!tracks.length}
      aria-label={t('downloadAll')}
      onClick={() => {
        if (busy) return cancelDownloads();
        const n = download(tracks);
        toast(n ? `${t('downloadQueued')}: ${n}` : t('allDownloaded'));
      }}
    >
      {all ? <IconCheck size={18} /> : <IconDownload size={18} filled={busy} />}
      <span>{busy ? `${done}/${tracks.length}` : all ? t('downloaded') : t('download')}</span>
    </button>
  );
}

/** Library screen with every downloaded track (plays offline). */
export function DownloadsScreen() {
  const t = useT();
  const open = useUi((s) => s.open);
  const items = useOffline((s) => s.items);
  const queue = useOffline((s) => s.queue);
  const tracks = Object.values(items)
    .sort((a, b) => b.at - a.at)
    .map((e) => e.track);
  const size = Object.values(items).reduce((n, e) => n + e.size, 0);
  return (
    <div className="screen collection-page downloads-page">
      <NavBar title={t('downloads')} />
      <div className="dl-hero collection-header">
        <LibraryArtwork tracks={tracks} kind="downloads" />
        <div className="dl-meta">
          <h1>{t('downloads')}</h1>
          <p>
            {tracks.length} {t('tracks')} · {(size / 1024 / 1024).toFixed(0)} MB
          </p>
          {queue.length > 0 && (
            <div className="dl-progress" aria-label={`${Math.round(queue[0].progress * 100)}%`}>
              <i style={{ width: `${Math.round(queue[0].progress * 100)}%` }} />
            </div>
          )}
          {queue.length > 0 && (
            <small>
              {t('downloading')} {queue.length}: {queue[0].track.title}
            </small>
          )}
          <div className="dl-actions">
            {tracks.length > 0 && <button className="btn primary" onClick={() => usePlayer.getState().playQueue(tracks, 0, { title: t('downloads'), id: 'downloads' })}>
              <IconPlay size={16} /> {t('play')}
            </button>}
            {queue.length > 0 && (
              <button className="btn tonal small" onClick={cancelDownloads}>
                {t('cancelDownloads')}
              </button>
            )}
            {tracks.length > 0 && (
              <button
                className="btn tonal small dl-clear"
                onClick={() =>
            open({
              type: 'confirm',
              title: t('clearDownloads'),
              message: `${tracks.length} ${t('tracks')} · ${(size / 1024 / 1024).toFixed(0)} MB`,
              action: t('delete'),
              destructive: true,
              onConfirm: () => void clearDownloads().catch(() => toast(t('loadingError'))),
            })
          }
        >
          {t('clearDownloads')}
        </button>
            )}
          </div>
        </div>
      </div>
      {tracks.length ? <div className="picks-grid"><TrackList tracks={tracks} context={{ title: t('downloads'), id: 'downloads' }} meta="duration" /></div> : <div className="empty">{t('downloadsEmpty')}</div>}
    </div>
  );
}

/** Import a playlist or album from a link into a new local playlist. */
export function ImportSheet() {
  const t = useT();
  const ru = useLang() === 'ru';
  const close = useUi((s) => s.close);
  const push = useUi((s) => s.push);
  const [url, setUrl] = useState('');
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const submit = async () => {
    if ((!url.trim() && !file) || busy) return;
    if (!file && /^https?:\/\/open\.spotify\.com\//i.test(url.trim())) {
      setStatus(ru ? 'Для Spotify выбери CSV или JSON с треками из экспорта аккаунта.' : 'For Spotify, choose a track CSV or JSON from your account export.');
      return;
    }
    setBusy(true);
    setStatus('');
    try {
      let title: string;
      let description = '';
      let tracks: Track[];
      let total: number;
      if (file) {
        title = file.name.replace(/\.(csv|json)$/i, '');
        if (file.size > 5_000_000) throw new Error('File exceeds 5 MB');
        const requested = readRecordings(await file.text());
        if (!requested.length) throw new Error('No track rows');
        total = requested.length;
        const found: Track[] = [];
        const seen = new Set<string>();
        const { sources, region, youtubeApiKey } = useSettings.getState();
        for (let start = 0; start < requested.length; start += 4) {
          const batch = requested.slice(start, start + 4);
          const matches = await Promise.all(batch.map(async (entry) => {
            try {
              const result = await api.search(`${entry.artist} ${entry.title}`, 'all', { sources, region, youtubeApiKey });
              const target: Track = { ...entry, key: '', id: '', source: 'deezer' };
              return result.tracks.flatMap((track) => {
                const score = scoreCandidate(target, track);
                const sameTitle = norm(track.title) === norm(entry.title);
                const sameArtist = norm(track.artist) === norm(entry.artist);
                return score && (entry.duration || (sameTitle && sameArtist)) ? [score] : [];
              }).sort((a, b) => b.score - a.score)[0]?.track;
            } catch {
              return undefined;
            }
          }));
          for (const track of matches) {
            if (track && !seen.has(track.key)) { seen.add(track.key); found.push(track); }
          }
          setStatus(`${Math.min(start + batch.length, total)}/${total}`);
        }
        tracks = found;
      } else {
        const playlist = await api.importLink(url.trim());
        title = playlist.title;
        description = playlist.subtitle ?? '';
        tracks = playlist.tracks ?? [];
        total = playlist.trackCount;
      }
      if (!tracks.length) throw new Error('No tracks matched');
      const local = useLibrary.getState().createPlaylist(title || t('importPlaylist'), description, tracks);
      close();
      toast(`${t('imported')}: ${tracks.length}/${total}`);
      push({ name: 'local', id: local.id });
    } catch (error) {
      console.warn('[import]', error instanceof Error ? error.name : 'Import error');
      setStatus(file ? (ru ? 'Проверь формат файла и доступность треков в каталоге Sonara.' : 'Check the file format and track availability in Sonara.') : t('importFailed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Alert open title={ru ? 'Импорт музыки' : 'Import music'} onClose={busy ? () => {} : close} actions={[
      { label: t('cancel'), onPress: close, disabled: busy },
      { label: busy ? '…' : t('importAction'), primary: true, onPress: submit, disabled: (!url.trim() && !file) || busy },
    ]}>
      <p className="import-providers">SoundCloud · {ru ? 'Яндекс Музыка' : 'Yandex Music'} · YouTube · Deezer</p>
      <Field placeholder="https://" value={url} onChange={(e) => { setUrl(e.target.value); setFile(undefined); }} inputMode="url" disabled={busy} />
      <label className="import-file import-file-picker">
        <span>Spotify · {ru ? 'Выбрать CSV или JSON' : 'Choose CSV or JSON'}</span>
        <input type="file" accept=".csv,.json" disabled={busy} onChange={(e) => {
          setFile(e.target.files?.[0]);
          e.currentTarget.value = '';
          setUrl('');
        }} />
        {file && <small>{file.name}</small>}
      </label>
      {status && <p role="status" className="import-providers">{status}</p>}
    </Alert>
  );
}
