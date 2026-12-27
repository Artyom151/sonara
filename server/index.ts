/**
 * Sonara local API server (Hono). Used by the web build and during development.
 * Android and desktop builds run the same core in-process with a native fetch.
 *
 *   GET /api/home            trending genres, mixes, picks, YouTube trending
 *   GET /api/genre?urn=      SoundCloud "trending by genre" playlist
 *   GET /api/playlist?source=&id=
 *   GET /api/search?q=&source=all|soundcloud|youtube|deezer
 *   GET /api/artist?source=&name=&id=   artist page: popular tracks, albums, related artists
 *   GET /api/related?track=  (JSON-encoded track)
 *   GET /api/stream?track=   -> { url, kind }
 *   GET /api/yt/stream/:id   proxied YouTube audio (Range supported)
 *   GET /api/tag?tag=        popular SoundCloud tracks for a genre / tag
 *   GET /api/lyrics?track=
 *   GET /api/likers?track=
 *   GET /api/client-id?refresh=1
 */
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createCoreApi } from '../src/core/api';
import type { ApiOptions, Playlist, Source, Track } from '../src/core/types';
import * as deezer from 'deezer-api-ts';
import YouTubeMusicModule from 'youtube-music-ts-api';

// CommonJS build: the class is on `.default` when imported from ESM.
const YouTubeMusic = ((YouTubeMusicModule as any).default ?? YouTubeMusicModule) as typeof YouTubeMusicModule;

// Server-only catalog credentials can be supplied through .env.
try {
  process.loadEnvFile();
} catch {
  /* no .env */
}
const api = createCoreApi((url, init) => fetch(url, init), undefined, {
  yandex: () => process.env.YANDEX_MUSIC_TOKEN || undefined,
  soundcloudImport: () => process.env.SOUNDCLOUD_IMPORT_ACCESS_TOKEN?.trim() || undefined,
});

// Deezer catalogue through deezer-api-ts (search, artists, albums).
api.dz.lib = {
  searchTracks: (q) => deezer.searchTracks(q),
  searchArtists: (q) => deezer.searchArtists(q),
  searchAlbums: (q) => deezer.searchAlbums(q),
  searchPlaylists: (q) => deezer.searchPlaylists(q),
  getArtist: (id) => deezer.getArtist(id),
  getArtistAlbums: (id) => deezer.getArtistAlbums(id),
  getAlbum: (id) => deezer.getAlbum(id),
};

// YouTube Music playlists / albums through youtube-music-ts-api (guest access); audio still
// comes from youtubei.js (stream URLs) and is proxied by /api/yt/stream.
const ytMusic = new YouTubeMusic().guest().catch(() => null);
const ytThumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
async function ytMusicPlaylist(id: string): Promise<Playlist | null> {
  const ytm = await ytMusic;
  if (!ytm) return null;
  try {
    const isAlbum = id.startsWith('MPREb');
    const p: any = isAlbum ? await ytm.getAlbum(id) : await ytm.getPlaylist(id);
    const tracks: Track[] = (p.tracks ?? [])
      .filter((t: any) => t.id)
      .map((t: any) => ({
        key: `youtube:${t.id}`,
        id: t.id,
        source: 'youtube' as const,
        title: t.title ?? '',
        artist: (t.artists ?? []).map((a: any) => a.name).filter(Boolean).join(', '),
        artwork: t.thumbnails?.[0]?.url ?? `https://i.ytimg.com/vi/${t.id}/mqdefault.jpg`,
        artworkLarge: t.thumbnails?.at(-1)?.url ?? ytThumb(t.id),
        duration: Math.round((t.durationMillis ?? 0) / 1000),
        url: `https://music.youtube.com/watch?v=${t.id}`,
      }));
    if (!tracks.length) return null;
    return { key: `youtube:${id}`, id, source: 'youtube', title: p.name ?? p.title ?? 'YouTube Music', subtitle: p.description, artwork: tracks[0].artworkLarge, trackCount: tracks.length, tracks };
  } catch {
    return null;
  }
}
const app = new Hono();

// Browsers may call the API only from the dev server and the origins listed in SONARA_ORIGINS
// (comma-separated, e.g. a separately hosted web build). Same-origin requests need no CORS.
const allowedOrigins = new Set(
  ['http://localhost:5173', 'http://127.0.0.1:5173', ...(process.env.SONARA_ORIGINS ?? '').split(',').map((o) => o.trim())].filter(Boolean),
);
app.use('/api/*', cors({ origin: (origin) => (allowedOrigins.has(origin) ? origin : ''), exposeHeaders: ['Content-Range'] }));

const opts = (c: Context): ApiOptions => ({
  youtubeApiKey: c.req.header('x-yt-key') || undefined,
  region: c.req.header('x-region') || undefined,
  sources: {
    soundcloud: c.req.header('x-src-sc') !== '0',
    youtube: c.req.header('x-src-yt') !== '0',
    deezer: c.req.header('x-src-dz') !== '0',
  },
});

const track = (c: Context): Track => JSON.parse(c.req.query('track') ?? '{}');

const handle = (fn: (c: Context) => Promise<unknown>) => async (c: Context) => {
  try {
    return c.json(await fn(c));
  } catch (e) {
    console.error(e);
    return c.json({ error: (e as Error).message }, 502);
  }
};

app.get('/api/health', (c) => c.json({ ok: true, name: 'sonara' }));
app.get('/api/home', handle((c) => api.home(opts(c))));
app.get('/api/genre', handle((c) => api.genre(c.req.query('urn')!)));
app.get(
  '/api/playlist',
  handle(async (c) => {
    const source = c.req.query('source') as Source;
    const id = c.req.query('id')!;
    if (source === 'youtube') {
      const viaYtm = await ytMusicPlaylist(id);
      if (viaYtm) return viaYtm;
    }
    return api.playlist(source, id);
  }),
);
app.get(
  '/api/artists',
  handle((c) => api.artistDirectory(c.req.query('q') ?? '', Math.max(0, Number.parseInt(c.req.query('offset') ?? '0', 10) || 0), opts(c))),
);
app.get(
  '/api/artist',
  handle((c) => api.artist({ source: c.req.query('source') as Source, name: c.req.query('name') ?? '', id: c.req.query('id') || undefined })),
);
app.get(
  '/api/search',
  handle((c) => api.search(c.req.query('q') ?? '', (c.req.query('source') as Source | 'all') ?? 'all', { ...opts(c), signal: c.req.raw.signal })),
);
app.get('/api/import', handle((c) => api.importLink(c.req.query('url') ?? '')));
app.get('/api/related', handle((c) => api.related(track(c))));
app.get('/api/tag', handle((c) => api.tagTracks(c.req.query('tag') ?? '')));
app.get('/api/lyrics', handle((c) => api.lyrics(track(c))));
app.get('/api/likers', handle((c) => api.likers(track(c))));
app.get('/api/client-id', handle(async (c) => ({ clientId: await api.clientId(c.req.query('refresh') === '1') })));
app.get(
  '/api/stream',
  handle(async (c) => {
    const t = track(c);
    // googlevideo URLs are bound to the requesting client, so YouTube audio is proxied.
    if (t.source === 'youtube') return { url: `/api/yt/stream/${t.id}`, kind: 'progressive' };
    // Deezer: a SoundCloud or YouTube copy (core/match.ts) or its preview; a YouTube copy is proxied.
    if (t.source === 'deezer') {
      const s = await api.stream(t);
      const m = /googlevideo\.com/.test(s.url) ? await api.match(t) : null;
      return m?.source === 'youtube' ? { url: `/api/yt/stream/${m.id}`, kind: 'progressive' } : s;
    }
    // Yandex CDN refuses browser origins: proxy the file.
    if (t.source === 'yandex') {
      const s = await api.stream(t);
      return { ...s, url: `/api/ym/stream?u=${encodeURIComponent(s.url)}` };
    }
    return api.stream(t);
  }),
);

app.get('/api/ym/stream', async (c) => {
  const u = c.req.query('u') ?? '';
  let host = '';
  try {
    host = new URL(u).hostname;
  } catch {
    /* invalid */
  }
  if (!host.endsWith('.yandex.net') || new URL(u).protocol !== 'https:') return c.text('not allowed', 403);
  const range = c.req.header('range');
  const upstream = await fetch(u, { headers: range ? { Range: range } : {} });
  const out = new Headers({ 'content-type': 'audio/mpeg', 'accept-ranges': 'bytes' });
  for (const h of ['content-length', 'content-range']) {
    const v = upstream.headers.get(h);
    if (v) out.set(h, v);
  }
  return new Response(upstream.body, { status: upstream.status, headers: out });
});

const ytUrls = new Map<string, { url: string; mime?: string; at: number }>();
app.get('/api/yt/stream/:id', async (c) => {
  const id = c.req.param('id');
  let entry = ytUrls.get(id);
  if (!entry || Date.now() - entry.at > 60 * 60 * 1000) {
    try {
      const s = await api.stream({ key: `youtube:${id}`, id, source: 'youtube', title: '', artist: '', duration: 0 });
      entry = { url: s.url, mime: s.mime, at: Date.now() };
      ytUrls.set(id, entry);
      // Bound the cache: drop the oldest entry (Map keeps insertion order).
      if (ytUrls.size > 500) ytUrls.delete(ytUrls.keys().next().value!);
    } catch (e) {
      return c.text((e as Error).message, 502);
    }
  }
  const headers: Record<string, string> = {};
  const range = c.req.header('range');
  if (range) headers.Range = range;
  const upstream = await fetch(entry.url, { headers });
  if (upstream.status === 403) ytUrls.delete(id);
  const out = new Headers();
  for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
    const v = upstream.headers.get(h);
    if (v) out.set(h, v);
  }
  if (!out.has('accept-ranges')) out.set('accept-ranges', 'bytes');
  return new Response(upstream.body, { status: upstream.status, headers: out });
});

// Serve the built web app when it exists (pnpm build && pnpm start).
const dist = resolve(import.meta.dirname, '../dist');
if (existsSync(dist)) {
  app.use('/*', serveStatic({ root: dist }));
  app.get('*', serveStatic({ path: resolve(dist, 'index.html') }));
}

const port = Number(process.env.PORT ?? 8787);
const hostname = process.env.HOST ?? '127.0.0.1';
const server = serve({ fetch: app.fetch, port, hostname }, (i) => console.log(`Sonara server on http://${i.address}:${i.port}`));

// A second `pnpm dev` (or a leftover one) keeps using the server that already runs instead of failing.
server.on('error', async (e: NodeJS.ErrnoException) => {
  if (e.code !== 'EADDRINUSE') throw e;
  const ours = await fetch(`http://${hostname}:${port}/api/health`)
    .then((r) => r.json())
    .then((j: { name?: string }) => j.name === 'sonara')
    .catch(() => false);
  if (!ours) {
    console.error(`Port ${port} is taken by another program. Set PORT to use another one.`);
    process.exit(1);
  }
  console.log(`Sonara server already runs on port ${port}: using it.`);
  setInterval(() => {}, 1 << 30);
});
