import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import { JSDOM } from 'jsdom';
import type { Track } from '../src/core/types';

const dom = new JSDOM('', { url: 'http://sonara.test' });
const { window } = dom;
mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });

class TestAudio extends EventTarget {
  private position = 0;
  readonly seeks: number[] = [];
  get currentTime() { return this.position; }
  set currentTime(position: number) {
    this.position = position;
    this.seeks.push(position);
  }

  readyState = 1;
  paused = true;
  src = '';

  play() {
    this.paused = false;
    this.dispatchEvent(new Event('playing'));
    return Promise.resolve();
  }

  pause() { this.paused = true; }
  removeAttribute(name: string) { if (name === 'src') this.src = ''; }
}

Object.assign(globalThis, {
  window,
  document: window.document,
  location: window.location,
  localStorage: window.localStorage,
  Audio: TestAudio,
  indexedDB: {
    open() {
      const request = {
        onsuccess: () => {},
        result: {
          transaction() {
            const transaction = { oncomplete: () => {}, objectStore: () => ({ getAll: () => ({ result: [] }) }) };
            queueMicrotask(() => transaction.oncomplete());
            return transaction;
          },
        },
      };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  },
});

const { api } = await import('../src/core');
const { usePlayer } = await import('../src/store/player');
const { useSettings } = await import('../src/store/settings');
const { seek } = await import('../src/player/engine');
const { audio } = await import('../src/player/element');
useSettings.setState({ autoplay: false });
api.stream = async (track) => ({ url: `https://sonara.test/${track.id}`, kind: 'progressive' });

const a: Track = { key: 'soundcloud:a', id: 'a', source: 'soundcloud', title: 'A', artist: 'Test', duration: 300 };
const b: Track = { ...a, key: 'soundcloud:b', id: 'b', title: 'B', duration: 100 };
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
const mockAudio = audio as unknown as TestAudio;

after(() => {
  mock.timers.reset();
  dom.window.close();
});

test('returning to a paused track reloads the audio element for the current selection', async () => {
  usePlayer.getState().playQueue([a]);
  await settle();
  assert.equal(audio.paused, false);

  usePlayer.getState().playQueue([b], 0, undefined, { playing: false, position: 12 });
  assert.equal(usePlayer.getState().duration, 100);
  assert.equal(usePlayer.getState().position, 12);
  usePlayer.getState().playQueue([a], 0, undefined, { playing: false, position: 21 });
  usePlayer.getState().patch({ playing: true });
  await settle();

  assert.equal(audio.paused, false);
  assert.equal(audio.currentTime, 21);
});

test('replacing the queue with the same track applies the requested pause', async () => {
  usePlayer.getState().playQueue([a]);
  await settle();
  assert.equal(audio.paused, false);

  usePlayer.getState().playQueue([a], 0, undefined, { playing: false, position: 12 });
  assert.equal(audio.paused, true);
  assert.equal(audio.currentTime, 12);
});

test('metadata applies only the latest pending seek', async () => {
  usePlayer.getState().playQueue([b]);
  await settle();
  mockAudio.readyState = 0;
  mockAudio.seeks.length = 0;
  seek(25);
  seek(42);
  mockAudio.readyState = 1;
  mockAudio.dispatchEvent(new Event('loadedmetadata'));
  assert.equal(audio.currentTime, 42);
  assert.deepEqual(mockAudio.seeks, [42]);
});

test('offline download rejects a catalog preview before opening its media URL', async () => {
  const { download, useOffline } = await import('../src/player/offline');
  const stream = api.stream;
  const fetch = mock.method(globalThis, 'fetch', () => Promise.reject(new Error('Unexpected media request')));
  api.stream = async () => ({ url: 'https://sonara.test/preview', kind: 'progressive', preview: true });
  try {
    assert.equal(download([a]), 1);
    await settle();
    assert.deepEqual(useOffline.getState().failed, [a.key]);
    assert.deepEqual(useOffline.getState().queue, []);
    assert.equal(fetch.mock.callCount(), 0);
  } finally {
    api.stream = stream;
    fetch.mock.restore();
  }
});
