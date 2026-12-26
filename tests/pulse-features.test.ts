import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createCoreApi } from '../src/core/api';
import { detectRegionFromEnv, normalizeRegionCode, REGIONAL_ARTISTS } from '../src/player/geoArtists';
import { chooseArtists, usePreferences } from '../src/player/preferences';
import { features, makeCtx, mix, selectDailyPicks, titleKey, type Candidate, type Profile } from '../src/player/taste';
import { clampUiScale } from '../src/store/settings';
import { haptic, hapticThrottle, type HapticKind } from '../src/ui/haptics';

const origNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const origWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');

after(() => {
  if (origNavigator) Object.defineProperty(globalThis, 'navigator', origNavigator);
  else delete (globalThis as Record<string, unknown>).navigator;
  if (origWindow) Object.defineProperty(globalThis, 'window', origWindow);
  else delete (globalThis as Record<string, unknown>).window;
});

test('haptic emits distinct vibration patterns for every HapticKind on coarse pointers', () => {
  const calls: (number | number[])[] = [];
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { vibrate: (pattern: number | number[]) => (calls.push(pattern), true) },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { matchMedia: () => ({ matches: true }) },
  });

  const kinds: HapticKind[] = [
    'tap', 'playback', 'selection', 'toggle', 'like', 'unlike', 'success', 'warning', 'error', 'snap', 'longPress',
  ];
  for (const kind of kinds) haptic(kind);
  assert.equal(calls.length, kinds.length);
  const serialized = new Set(calls.map((c) => JSON.stringify(c)));
  assert.equal(serialized.size, kinds.length, 'each haptic kind has its own pattern');

  // Fine pointers (desktop mice) must not buzz.
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { matchMedia: () => ({ matches: false }) },
  });
  haptic('playback');
  assert.equal(calls.length, kinds.length);
});

test('hapticThrottle suppresses rapid repeats within the cooldown window', async () => {
  let count = 0;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { vibrate: () => (++count, true) },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { matchMedia: () => ({ matches: true }) },
  });

  assert.equal(hapticThrottle('selection', 60, 'test-slider'), true);
  assert.equal(hapticThrottle('selection', 60, 'test-slider'), false);
  await new Promise((r) => setTimeout(r, 70));
  assert.equal(hapticThrottle('selection', 60, 'test-slider'), true);
  assert.equal(count, 2);
});

test('artistDirectory merges Deezer + SoundCloud search results, dedupes keeping pictures, and falls back to SoundCloud tags', async () => {
  const storeValues = new Map<string, string>([
    ['sc.client_id', 'test-client-id-123456789012345678'],
    ['sc.client_id.at', String(Date.now())],
  ]);
  const store = {
    get: (k: string) => storeValues.get(k) ?? null,
    set: (k: string, v: string) => void storeValues.set(k, v),
  };
  const jsonResponse = (body: unknown) =>
    new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

  const fetcher = async (url: string) => {
    if (url.includes('api.deezer.com/search/artist')) {
      return jsonResponse({
        data: [
          { id: 101, name: 'madk1d', picture_medium: 'https://img.example/dz-madk1d.jpg' },
          { id: 102, name: 'Friend', picture_medium: 'https://img.example/friend.jpg' },
        ],
        next: null,
      });
    }
    if (url.includes('/search/users')) {
      return jsonResponse({
        collection: [
          { id: 201, username: 'MadK1d', avatar_url: 'https://img.example/sc-large.jpg' },
          { id: 202, username: 'darkprince', avatar_url: 'https://img.example/dark-large.jpg' },
        ],
        next_href: 'https://api-v2.soundcloud.com/next',
      });
    }
    if (url.includes('/search/tracks')) {
      return jsonResponse({
        collection: [
          {
            id: 901,
            title: 'echo',
            duration: 140000,
            user: { id: 301, username: 'SoundCloud Creator', avatar_url: 'https://img.example/sc-creator-large.jpg' },
            artwork_url: 'https://img.example/track-large.jpg',
          },
        ],
      });
    }
    return jsonResponse({ data: [], collection: [] });
  };

  const api = createCoreApi(fetcher, store);
  const searched = await api.artistDirectory('madk1d', 0, { sources: { deezer: true, soundcloud: true } });
  assert.deepEqual(
    searched.artists.map((a) => a.name.toLowerCase()),
    ['madk1d', 'friend', 'darkprince'],
  );
  assert.equal(searched.more, true);

  const browseScOnly = await api.artistDirectory('', 0, { sources: { deezer: false, soundcloud: true } });
  assert.equal(browseScOnly.artists.length, 1);
  assert.equal(browseScOnly.artists[0].name, 'SoundCloud Creator');
  assert.equal(browseScOnly.artists[0].source, 'soundcloud');
  assert.ok(browseScOnly.artists[0].picture);
});

test('chooseArtists matches artist names case-insensitively and stores unique preferences', () => {
  chooseArtists(
    ['madk1d', 'MADK1D', 'Daft Punk'],
    [
      { key: 'sc:1', id: '1', source: 'soundcloud', title: 'Track 1', artist: 'MadK1d', duration: 180 },
      { key: 'dz:2', id: '2', source: 'deezer', title: 'One More Time', artist: 'daft punk', duration: 320 },
    ],
  );
  const state = usePreferences.getState();
  assert.deepEqual(state.artists, ['madk1d', 'Daft Punk']);
  assert.equal(state.seeds.length, 2);
});

test('clampUiScale clamps, snaps to 0.05 steps, and safely defaults non-finite values to 1', () => {
  assert.equal(clampUiScale(Number.NaN), 1);
  assert.equal(clampUiScale(undefined as unknown as number), 1);
  assert.equal(clampUiScale(0.2), 0.8);
  assert.equal(clampUiScale(2.5), 1.3);
  assert.equal(clampUiScale(1.13), 1.15);
  assert.equal(clampUiScale(1), 1);
});

test('titleKey collapses version tags and feat suffixes across artists', () => {
  const mk = (title: string) => ({ key: title, id: title, source: 'soundcloud' as const, title, artist: 'A', duration: 180 });
  assert.equal(titleKey(mk('Night Drive')), 'night drive');
  assert.equal(titleKey(mk('Night Drive (Official Video)')), 'night drive');
  assert.equal(titleKey(mk('night-drive [feat. Guest]')), 'night drive');
});

test('selectDailyPicks enforces taste matching, daily non-repetition, and unique normalized titles', () => {
  const seed = {
    key: 'sc:seed', id: 'seed', source: 'soundcloud' as const,
    title: 'Seed Track', artist: 'madk1d', genre: 'phonk', tags: ['phonk', 'drift'], duration: 180,
  };
  const profile: Profile = {};
  mix(profile, features(seed), 1);
  const ctx = makeCtx([seed], profile);

  const cand = (id: string, title: string, artist: string, genre: string, tags: string[], votes = 1, related = 0.8): Candidate => ({
    track: { key: `sc:${id}`, id, source: 'soundcloud', title, artist, genre, tags, duration: 180 },
    votes,
    related,
    via: votes ? [seed.title] : [],
  });

  const pool: Candidate[] = [
    cand('old', 'Yesterday Hit', 'darkprince', 'phonk', ['phonk', 'drift'], 2, 0.9),
    cand('fresh1', 'Midnight Drift', 'saluki', 'phonk', ['phonk', 'drift'], 2, 0.85),
    cand('dupTitle', 'Midnight Drift (Official Video)', 'Other Artist', 'phonk', ['phonk', 'drift'], 2, 0.82),
    cand('fresh2', 'Shadow Pulse', 'bladee', 'phonk', ['phonk'], 2, 0.8),
    cand('junkChart', 'Random Pop Chart', 'Unrelated Star', 'country', ['country'], 0, 0),
  ];

  // Yesterday's key/title excluded when unseen taste-matched tracks exist; duplicate titles dropped; unrelated charts dropped.
  const first = selectDailyPicks(pool, ctx, new Set(), new Set(), new Set(['darkprince|yesterday hit']), new Set(['yesterday hit']), 2);
  assert.deepEqual(first.map((t) => t.id), ['fresh1', 'fresh2']);

  // Duplicate titles must never appear together even when backfilling.
  const backfill = selectDailyPicks(pool, ctx, new Set(), new Set(), new Set(['darkprince|yesterday hit']), new Set(['yesterday hit']), 4);
  assert.deepEqual(backfill.map((t) => t.id), ['fresh1', 'fresh2', 'old']);
});

test('detectRegionFromEnv and normalizeRegionCode infer country codes and map RU artists', () => {
  assert.equal(normalizeRegionCode('ru'), 'RU');
  assert.equal(normalizeRegionCode('  ua '), 'UA');
  assert.equal(normalizeRegionCode('ZZ'), 'GLOBAL');
  assert.equal(normalizeRegionCode(null), 'GLOBAL');

  assert.equal(detectRegionFromEnv('Europe/Moscow', 'en-US'), 'RU');
  assert.equal(detectRegionFromEnv('UTC', 'ru-RU'), 'RU');
  assert.equal(detectRegionFromEnv('Europe/Kyiv', 'en-US'), 'UA');
  assert.equal(detectRegionFromEnv('Asia/Almaty', 'ru-KZ'), 'KZ');
  assert.equal(detectRegionFromEnv('Europe/Minsk', 'ru-BY'), 'BY');
  assert.equal(detectRegionFromEnv('America/New_York', 'en-US'), 'US');
  assert.equal(detectRegionFromEnv('UTC', 'en'), 'GLOBAL');

  assert.ok(REGIONAL_ARTISTS.RU.includes('madk1d'));
  assert.ok(REGIONAL_ARTISTS.RU.includes('SALUKI'));
  assert.ok(REGIONAL_ARTISTS.RU.includes('OG Buda'));
  assert.ok(REGIONAL_ARTISTS.BY.includes('MACAN'));
  assert.ok(!REGIONAL_ARTISTS.BY.includes('macan'));
});
