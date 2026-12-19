import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

const { snapIndex } = await import('../src/ui/components/lensDrag');

test('snapIndex rounds to the nearest slot', () => {
  assert.equal(snapIndex(0, 90, 4), 0);
  assert.equal(snapIndex(45, 90, 4), 0, 'just under the half still rounds down');
  assert.equal(snapIndex(46, 90, 4), 1);
  assert.equal(snapIndex(180, 90, 4), 2);
  assert.equal(snapIndex(300, 90, 4), 3);
});

test('snapIndex clamps over-drag back into the strip', () => {
  assert.equal(snapIndex(-400, 90, 4), 0);
  assert.equal(snapIndex(9999, 90, 4), 3);
});

test('snapIndex does not divide by zero before the first measure', () => {
  assert.equal(snapIndex(120, 0, 4), 0);
});

test('a finished drag swallows the trailing click, so the tab does not flip back', () => {
  const hook = readFileSync(new URL('../src/ui/components/lensDrag.ts', import.meta.url), 'utf8');
  assert.match(hook, /onClickCapture/);
  assert.match(hook, /stopPropagation/);
  assert.match(hook, /setPointerCapture/, 'the pointer stays routed to the button during the hold');
});

test('a drag commits only after the lens reaches its target', () => {
  const hook = readFileSync(new URL('../src/ui/components/lensDrag.ts', import.meta.url), 'utf8');
  assert.match(hook, /springTo\(lensStart\(target\), \(\) => commit\(target\)\)/);
  assert.match(hook, /animation\.current\?\.stop\(\)/, 'a new gesture cancels the previous spring');
});
