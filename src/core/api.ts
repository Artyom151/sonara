import { LruMap } from '../lib/lru';
import { fetchLyrics } from './lyrics';
import { SoundCloud, type KeyValueStore } from './soundcloud';
import type { ApiOptions, ArtistPage, ArtistRef, Fetcher, HomeData, Playlist, SearchResult, SonaraApi, Source, StreamInfo, Track } from './types';
import { YouTube } from './youtube';
import { Deezer } from './deezer';
import { RecordingMatcher } from './match';
import { YandexMusic } from './yandex';

/** Optional catalog credentials. */
export interface SourceTokens {
  soundcloudImport?: () => string | undefined;
  /** Full tracks and search: the listener token on native platforms or a server credential on web. */
  yandex?: () => string | undefined;
  /** The listener's own token only (their personal library). */
  yandexOwn?: () => string | undefined;
}

const settle = async <T>(p: Promise<T>, fallback: T): Promise<T> => {
  try {
    return await p;
  } catch (e) {
    console.warn('[sonara]', e);
    return fallback;
  }
};

async function withCatalogDeadline<T>(request: Promise<T>, ms = 8000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      request,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Music catalog request timed out')), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Interleave two lists so mixed results feel balanced. */
const interleave = <T>(a: T[], b: T[]) => {
  const out: T[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i]) out.push(a[i]);
    if (b[i]) out.push(b[i]);
  }
  return out;
};

/**
 * The whole music backend, written against a plain `fetch`. It runs inside the
 * local Node server (web/dev) and directly in the app on Android and desktop,
 * where a native, CORS-free fetch is injected.
 */
export function createCoreApi(
  fetcher: Fetcher,
  store?: KeyValueStore,
  tokens: SourceTokens = {},
): SonaraApi & { sc: SoundCloud; yt: YouTube; dz: Deezer; ym: YandexMusic; matcher: RecordingMatcher; match: (t: Track) => Promise<Track | null> } {
  const sc = new SoundCloud(fetcher, store, tokens.soundcloudImport);
  // Warm up in the background: the public client_id is ready before the first search.
  void sc.clientId().catch(() => {});
  const yt = new YouTube(fetcher);
  const dz = new Deezer(fetcher);
  // .env ships placeholders ("your_…"): those count as unset.
  const real = (get?: () => string | undefined) => () => {
    const v = get?.()?.trim();
    return v && !v.startsWith('your_') ? v : undefined;
  };
  const ym = new YandexMusic(fetcher, real(tokens.yandex));
  // The personal Yandex library (likes, own playlists on Home) uses only the listener's own token,
  // never the one built into the app: a built-in token would show its owner's library to everyone.
  const ymOwn = new YandexMusic(fetcher, real(tokens.yandexOwn));
  const matcher = new RecordingMatcher(yt, sc);

  /** Yandex plays only from Yandex: the full file with a music token + Plus, otherwise its preview. */
  const yandexStream = async (t: Track): Promise<StreamInfo> => (await settle(ym.full(t.id), null)) ?? ym.preview(t.id);

  const importLink = async (raw: string): Promise<Playlist> => {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Unsupported link');
    const host = url.hostname.toLowerCase();
    const path = url.pathname;
    const single = (track: Track): Playlist => ({
      key: track.key, id: track.id, source: track.source, title: track.title,
      subtitle: track.artist, artwork: track.artwork, trackCount: 1, tracks: [track],
    });
    const yandexImport = ymOwn.hasToken ? ymOwn : ym;
    if (/^music\.yandex\.(ru|com|by|kz|uz|kg|am)$/.test(host)) {
      const track = path.match(/^\/(?:album\/(\d+)\/)?track\/(\d+)\/?$/);
      if (track) return single(await yandexImport.track(track[1] ? `${track[2]}:${track[1]}` : track[2]));
      const playlist = path.match(/^\/users\/([^/]+)\/playlists\/(\d+)\/?$/);
      if (playlist) return yandexImport.playlist(`${decodeURIComponent(playlist[1])}:${playlist[2]}`);
      const album = path.match(/^\/album\/(\d+)\/?$/);
      if (album) return yandexImport.playlist(`album:${album[1]}`);
    }
    const list = url.searchParams.get('list');
    if ((host === 'youtu.be' || /^(?:www\.|music\.|m\.)?youtube\.com$/.test(host)) && list && /^[\w-]+$/.test(list)) return yt.playlist(list);
    if (host === 'soundcloud.com' || host === 'www.soundcloud.com' || host === 'm.soundcloud.com') {
      const permalink = new URL(path, 'https://soundcloud.com');
      return path.includes('/sets/') ? sc.playlistByUrl(permalink.href) : single(await sc.trackByUrl(permalink.href));
    }
    if (host === 'deezer.com' || host === 'www.deezer.com') {
      const playlist = path.match(/^\/(?:[a-z]{2}\/)?playlist\/(\d+)\/?$/);
      if (playlist) return dz.playlist(playlist[1]);
    }
    throw new Error('Unsupported link');
  };

  /**
   * Stream links are reused while valid (googlevideo links carry `expire`): replaying a track or
   * the prefetched next track starts at once instead of re-resolving (and minting a token).
   */
  const streamFor = (t: Track) => {
    switch (t.source) {
      case 'youtube':
        return yt.stream(t.id);
      case 'deezer':
        return catalogueStream(t);
      case 'yandex':
        return yandexStream(t);
      default:
        return sc.stream(t);
    }
  };
  const playlistFor = (source: Source, id: string) => {
    switch (source) {
      case 'youtube':
        return yt.playlist(id);
      case 'deezer':
        return dz.playlist(id);
      case 'yandex':
        return ym.playlist(id);
      default:
        return sc.playlist(id);
    }
  };
  const relatedFor = (t: Track) => {
    switch (t.source) {
      case 'youtube':
        return yt.related(t.id);
      case 'deezer':
        return dz.related(t);
      case 'yandex':
        return ym.related(t.id);
      default:
        return sc.related(t.id);
    }
  };

  const streamCache = new LruMap<string, { s: StreamInfo; until: number }>(60);
  const cachedStream = async (t: Track): Promise<StreamInfo> => {
    const hit = streamCache.get(t.key);
    if (hit && hit.until > Date.now()) return hit.s;
    const s = await streamFor(t);
    const expire = Number(s.url.match(/[?&]expire=(\d+)/)?.[1]) * 1000;
    // Without an expiry: 10 minutes (SoundCloud / Yandex links are short-lived too).
    streamCache.set(t.key, { s, until: expire ? expire - 10 * 60_000 : Date.now() + 10 * 60_000 });
    return s;
  };

  /** Deezer: the same recording on YouTube or SoundCloud, else Deezer's own preview. */
  const catalogueStream = async (t: Track): Promise<StreamInfo> => {
    // Best copy first; one can still refuse to stream (region-blocked SoundCloud), then the next.
    for (const m of await matcher.candidates(t)) {
      try {
        const s = await (m.source === 'youtube' ? yt.stream(m.id) : sc.stream(m));
        // SoundCloud answers label tracks with a 30-second preview: not a full copy.
        if (s.preview || /\/preview\//.test(s.url)) throw new Error('only a preview');
        return s;
      } catch (e) {
        console.warn(`[match] ${m.source} copy unplayable, trying the next: ${t.title}`, e);
        matcher.drop(t, m);
      }
    }
    if (t.preview) return { url: t.preview, kind: 'progressive', mime: 'audio/mpeg', preview: true };
    throw new Error('No full recording of this track was found');
  };
  const lyricsCache = new LruMap<string, Promise<any>>(40);

  return {
    sc,
    yt,
    dz,
    ym,
    matcher,
    match: (t) => matcher.find(t),
    clientId: (refresh) => sc.clientId(refresh),

    async home(opts: ApiOptions = {}): Promise<HomeData> {
      const useSc = opts.sources?.soundcloud ?? true;
      const useYt = opts.sources?.youtube ?? true;
      const useDz = opts.sources?.deezer ?? true;
      const useYm = (opts.sources?.yandex ?? true) && ymOwn.hasToken;
      const [scHome, youtube, deezer, yandex] = await Promise.all([
        useSc ? settle(withCatalogDeadline(sc.home()), { trending: [], mixes: [] }) : { trending: [], mixes: [] },
        useYt ? settle(withCatalogDeadline(yt.trending(opts.youtubeApiKey, opts.region)), []) : [],
        useDz ? settle(withCatalogDeadline(dz.chart()), []) : [],
        useYm ? settle(withCatalogDeadline(Promise.all([ymOwn.likes(), settle(ymOwn.myPlaylists(), [])])
          .then(([likes, playlists]) => [likes, ...playlists])), []) : [],
      ]);
      let picks: Track[] = [];
      if (useSc && scHome.trending[0]) {
        const top = await settle(withCatalogDeadline(sc.systemPlaylist(scHome.trending[0].urn), 4000), null);
        picks = top?.tracks?.slice(0, 12) ?? [];
      }
      return { ...scHome, picks, youtube, deezer, yandex };
    },

    genre: (urn) => sc.systemPlaylist(urn),

    playlist: (source: Source, id: string) => playlistFor(source, id),

    importLink: (url) => importLink(url),
    forgetStream: (key) => void streamCache.delete(key),

    async search(q, source, opts = {}): Promise<SearchResult> {
      const useSc = (source === 'all' || source === 'soundcloud') && (opts.sources?.soundcloud ?? true);
      const useYt = (source === 'all' || source === 'youtube') && (opts.sources?.youtube ?? true);
      const useDz = (source === 'all' || source === 'deezer') && (opts.sources?.deezer ?? true);
      const useYm = (source === 'all' || source === 'yandex') && (opts.sources?.yandex ?? true);
      opts.signal?.throwIfAborted();
      const controller = new AbortController();
      const { signal } = controller;
      const requests = [
        useSc && (() => sc.search(q, undefined, signal)),
        useSc && (() => sc.searchPlaylists(q, undefined, signal)),
        useYt && (() => yt.search(q, opts.youtubeApiKey, signal)),
        useYt && (() => yt.searchPlaylists(q, signal)),
        useDz && (() => dz.search(q, signal)),
        useDz && (() => dz.searchPlaylists(q, signal)),
        useYm && (() => ym.search(q, signal)),
        useDz && (() => dz.searchAlbums(q, signal)),
        useDz && (() => dz.searchArtists(q, signal)),
      ] as const;
      const cancel = () => controller.abort(opts.signal?.reason);
      opts.signal?.addEventListener('abort', cancel, { once: true });
      const timer = setTimeout(() => controller.abort(new Error('Music catalog request timed out')), 8000);
      let notifyAbort: (() => void) | undefined;
      const cancelled = new Promise<void>((resolve) => {
        notifyAbort = () => resolve();
        signal.addEventListener('abort', notifyAbort, { once: true });
      });
      const run = async <T>(request: false | (() => Promise<T[]>)) =>
        request ? Promise.race([request(), cancelled.then(() => { throw signal.reason; })]) : [];
      const [st, sp, yv, yp, dt, dp, ymt, albums, artists] = await Promise.allSettled([
        run(requests[0]), run(requests[1]),
        run(requests[2]), run(requests[3]),
        run(requests[4]), run(requests[5]),
        run(requests[6]), run(requests[7]),
        run(requests[8]),
      ]).finally(() => {
        clearTimeout(timer);
        opts.signal?.removeEventListener('abort', cancel);
        if (notifyAbort) signal.removeEventListener('abort', notifyAbort);
      });
      opts.signal?.throwIfAborted();
      const results = [st, sp, yv, yp, dt, dp, ymt, albums, artists];
      const firstError = results.find((result) => result.status === 'rejected');
      const anyAvailable = results.some((result, index) => requests[index] && result.status === 'fulfilled');
      const error = !anyAvailable && firstError ? String(firstError.reason?.message ?? firstError.reason) : undefined;
      const value = <T>(result: PromiseSettledResult<T[]>) => result.status === 'fulfilled' ? result.value : [];
      return {
        tracks: interleave(interleave(interleave(value(st), value(yv)), value(dt)), value(ymt)),
        playlists: interleave(interleave(value(sp), value(yp)), value(dp)),
        albums: value(albums),
        artists: value(artists),
        ...(error ? { catalogError: error } : {}),
      };
    },

    tagTracks: (tag) => settle(sc.tagTracks(tag), []),

    related: (t) => relatedFor(t),

    stream: (t) => cachedStream(t),

    likers: async (t) => (t.source === 'soundcloud' ? settle(sc.likers(t.id), []) : []),

    artistDirectory: async (query, offset, opts = {}) => {
      const q = query.trim();
      const useDz = opts.sources?.deezer ?? true;
      const useSc = opts.sources?.soundcloud ?? true;
      const [dzRes, scRes] = await Promise.all([
        useDz ? settle(withCatalogDeadline(dz.directory(q, offset)), { artists: [], more: false }) : { artists: [], more: false },
        q && useSc ? settle(withCatalogDeadline(sc.searchUsers(q, offset, 12)), { artists: [], more: false }) : { artists: [], more: false },
      ]);
      let merged: (ArtistRef & { picture?: string })[] = interleave(dzRes.artists, scRes.artists);
      let more = dzRes.more || scRes.more;
      // When browsing without a query and Deezer chart is disabled/unavailable, surface SoundCloud creators.
      if (!q && !merged.length && useSc && offset === 0) {
        const tracks = await settle(withCatalogDeadline(sc.tagTracks('all-music', 30)), []);
        merged = tracks
          .filter((t) => t.artist)
          .map((t) => ({ id: t.artistId, name: t.artist, picture: t.artistPicture || t.artwork, source: 'soundcloud' as const }));
        more = false;
      }
      const unique = new Map<string, ArtistRef & { picture?: string }>();
      for (const a of merged) {
        const k = a.name.trim().toLowerCase();
        if (!k) continue;
        const prev = unique.get(k);
        if (!prev || (!prev.picture && a.picture)) unique.set(k, a);
      }
      return { artists: [...unique.values()], more };
    },
    async artist(ref: ArtistRef): Promise<ArtistPage> {
      // Native pages when the id is known; otherwise Deezer has the best "popular tracks" data.
      if (ref.source === 'deezer' && ref.id) return dz.artist(ref.id);
      if (ref.source === 'soundcloud' && ref.id) return sc.artist(ref.id);
      const dzId = await settle(dz.findArtist(ref.name), null);
      if (dzId) return dz.artist(dzId);
      if (ref.source === 'soundcloud') {
        const scId = await settle(sc.findArtist(ref.name), null);
        if (scId) return sc.artist(scId);
      }
      const want = ref.name.toLowerCase();
      const found = await settle(yt.search(ref.name), []);
      const top = found.filter((t) => t.artist.toLowerCase().includes(want) || t.title.toLowerCase().includes(want));
      return { key: `youtube:artist:${ref.name}`, source: 'youtube', id: ref.name, name: ref.name, picture: top[0]?.artworkLarge, top: top.length ? top : found, albums: [], related: [] };
    },

    lyrics(t) {
      if (!lyricsCache.has(t.key)) lyricsCache.set(t.key, settle(fetchLyrics(fetcher, t), null));
      return lyricsCache.get(t.key)!;
    },
  };
}
