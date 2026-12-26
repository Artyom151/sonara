import assert from 'node:assert/strict';
import { test } from 'node:test';

(globalThis as any).location ??= { href: 'http://localhost/' };
const { CHUNK, downloadRanged, looksLikeAudio } = await import('../src/player/fetchAudio');

const blob = (bytes: number[] | string) => new Blob([typeof bytes === 'string' ? bytes : new Uint8Array(bytes)]);

test('downloads are kept only when they are real audio files', async () => {
  assert.ok(await looksLikeAudio(blob('ID3\x04\x00\x00\x00\x00\x00\x00\x00\x00')), 'mp3 with tags');
  assert.ok(await looksLikeAudio(blob([0xff, 0xfb, 0x90, 0x64, 0, 0, 0, 0, 0, 0, 0, 0])), 'mp3 frame');
  assert.ok(await looksLikeAudio(blob([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0])), 'webm');
  assert.ok(await looksLikeAudio(blob('\x00\x00\x00\x18ftypdash')), 'm4a');
  assert.ok(await looksLikeAudio(blob('OggS\x00\x02\x00\x00\x00\x00\x00\x00')), 'ogg');
  // What a text-decoded binary or an error page looks like:
  assert.equal(await looksLikeAudio(blob('<!DOCTYPE html><html>')), false);
  assert.equal(await looksLikeAudio(blob('{"error":"forbidden"}')), false);
  assert.equal(await looksLikeAudio(blob('��ID3')), false, 'bytes mangled by a text decoder');
});

test('ranged audio accepts contiguous slices and rejects a full response in a later range', async () => {
  const url = 'https://example.test/fixture';
  const first = () => new Response(new Uint8Array(CHUNK), {
    status: 206,
    headers: { 'Content-Range': `bytes 0-${CHUNK - 1}/${CHUNK + 4}` },
  });
  const result = await downloadRanged(url, async (_, options) => {
    if (new Headers(options?.headers).get('Range')?.startsWith('bytes=0-')) return first();
    return new Response(new Uint8Array(4), {
      status: 206,
      headers: { 'Content-Range': `bytes ${CHUNK}-${CHUNK + 3}/${CHUNK + 4}` },
    });
  });
  assert.deepEqual(result.map((part) => part.byteLength), [CHUNK, 4]);

  await assert.rejects(downloadRanged(url, async (_, options) => {
    if (new Headers(options?.headers).get('Range')?.startsWith('bytes=0-')) return first();
    return new Response(new Uint8Array(CHUNK + 4));
  }), /Invalid HTTP 200 response/);
});
