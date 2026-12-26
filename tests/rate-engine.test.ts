import assert from 'node:assert/strict';
import test from 'node:test';

class FakeParam {
  value = 1;
  events: Array<[string, ...number[]]> = [];
  setValueAtTime(v: number, t: number) {
    this.value = v;
    this.events.push(['set', v, t]);
  }
  linearRampToValueAtTime(v: number, t: number) {
    this.value = v;
    this.events.push(['ramp', v, t]);
  }
  setTargetAtTime(v: number, t: number, tc: number) {
    this.value = v;
    this.events.push(['target', v, t, tc]);
  }
  cancelScheduledValues(t: number) {
    this.events.push(['cancel', t]);
  }
}

class FakeNode {
  connected = true;
  connect() {
    return this;
  }
  disconnect() {
    this.connected = false;
  }
}

class FakeGainNode extends FakeNode {
  gain = new FakeParam();
}

class FakeSourceNode extends FakeNode {
  buffer: unknown = null;
  playbackRate = new FakeParam();
  onended: (() => void) | null = null;
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  stopCalls = 0;
  start(_when = 0, offset = 0) {
    this.startedAt = offset;
  }
  stop(when?: number) {
    this.stopCalls++;
    this.stoppedAt = when ?? -1;
  }
}

const createdSources: FakeSourceNode[] = [];
const createdGains: FakeGainNode[] = [];
let fakeNow = 0;

class FakeAudioContext {
  state = 'running';
  destination = new FakeNode();
  get currentTime() {
    return fakeNow;
  }
  resume() {
    return Promise.resolve();
  }
  createGain() {
    const g = new FakeGainNode();
    createdGains.push(g);
    return g;
  }
  createBufferSource() {
    const s = new FakeSourceNode();
    createdSources.push(s);
    return s;
  }
  async decodeAudioData() {
    return { duration: 120 };
  }
}

// Install minimal browser globals before importing rateEngine
(globalThis as unknown as { AudioContext: typeof FakeAudioContext }).AudioContext = FakeAudioContext;
(globalThis as unknown as { Audio: new () => unknown }).Audio = class {
  crossOrigin = '';
  addEventListener() {}
};
(globalThis as unknown as { window: Record<string, unknown> }).window = {
  addEventListener() {},
  removeEventListener() {},
};
Object.defineProperty(globalThis, 'navigator', {
  value: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' },
  configurable: true,
});

test('rateEngine ramps playbackRate in place with micro-fades and keeps clock continuous', async () => {
  const rateEngine = await import('../src/player/rateEngine.ts');
  const blob = { arrayBuffer: async () => new ArrayBuffer(8) } as Blob;
  await rateEngine.load('track:1', blob, () => true);

  fakeNow = 10;
  rateEngine.setVolume(0.8);
  rateEngine.setRate(1);
  rateEngine.play(5);

  assert.equal(createdSources.length, 1);
  const src = createdSources[0];
  assert.equal(src.startedAt, 5);
  // Start fade-in ramps from 0 -> 1 over 10 ms
  const srcGain = createdGains.at(-1)!;
  assert.deepEqual(srcGain.gain.events[0], ['set', 0, 10]);
  assert.equal(srcGain.gain.events[1][0], 'ramp');
  assert.equal(srcGain.gain.events[1][1], 1);

  // Advance 4 s at 1x -> position = 9 s
  fakeNow = 14;
  assert.equal(rateEngine.position(), 9);

  // Drag rate through multiple steps: must NOT stop or spawn new AudioBufferSourceNode
  rateEngine.setRate(1.25);
  assert.equal(createdSources.length, 1);
  assert.equal(src.stopCalls, 0);
  assert.ok(src.playbackRate.events.some(([kind, v]) => kind === 'target' && v === 1.25));

  // Advance 4 s at 1.25x -> +5 s => position = 14 s
  fakeNow = 18;
  assert.equal(rateEngine.position(), 14);

  rateEngine.setRate(0.75);
  assert.equal(createdSources.length, 1);
  assert.equal(src.stopCalls, 0);

  // Advance 4 s at 0.75x -> +3 s => position = 17 s
  fakeNow = 22;
  assert.equal(rateEngine.position(), 17);

  // Pause applies short fade-out instead of instantaneous hard cut
  const pausedAt = rateEngine.pause();
  assert.equal(pausedAt, 17);
  assert.equal(src.stopCalls, 1);
  assert.ok(src.stoppedAt! > fakeNow);

  // Clean up stop timer
  rateEngine.stop();
});

test('rateEngine setVolume uses setTargetAtTime smoothly', async () => {
  const rateEngine = await import('../src/player/rateEngine.ts');
  const outGain = createdGains[0];
  const before = outGain.gain.events.length;
  rateEngine.setVolume(0.4);
  const added = outGain.gain.events.slice(before);
  assert.ok(added.some(([kind, v]) => kind === 'target' && v === 0.4));
});
