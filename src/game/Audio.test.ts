import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { Audio } from './Audio.ts';

class FakeParam {
  value = 0;
  events: { method: string; value: number; time: number }[] = [];
  setValueAtTime(value: number, time: number) { this.record('set', value, time); }
  setTargetAtTime(value: number, time: number) { this.record('target', value, time); }
  linearRampToValueAtTime(value: number, time: number) { this.record('linear', value, time); }
  exponentialRampToValueAtTime(value: number, time: number) {
    assert.ok(value > 0);
    this.record('exponential', value, time);
  }
  private record(method: string, value: number, time: number) {
    this.value = value;
    this.events.push({ method, value, time });
  }
}

class FakeNode {
  gain = new FakeParam();
  frequency = new FakeParam();
  Q = new FakeParam();
  threshold = new FakeParam();
  knee = new FakeParam();
  ratio = new FakeParam();
  attack = new FakeParam();
  release = new FakeParam();
  type = '';
  buffer: unknown = null;
  connections: FakeNode[] = [];
  disconnected = false;
  started: number | undefined;
  stops: number[] = [];
  onended: (() => void) | null = null;
  connect(node: FakeNode) { this.connections.push(node); return node; }
  disconnect() { this.disconnected = true; }
  start(time = 0) { this.started = time; }
  stop(time = 0) { this.stops.push(time); }
  end() { this.onended?.(); }
}

class FakeContext {
  currentTime = 10;
  sampleRate = 48000;
  destination = new FakeNode();
  nodes: FakeNode[] = [];
  sources: FakeNode[] = [];
  closed = false;
  createGain() { return this.node(); }
  createDynamicsCompressor() { return this.node(); }
  createBiquadFilter() { return this.node(); }
  createOscillator() { const node = this.node(); this.sources.push(node); return node; }
  createBufferSource() { return this.createOscillator(); }
  createBuffer(_channels: number, length: number) {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
  async resume() {}
  async suspend() {}
  async close() { this.closed = true; }
  private node() { const node = new FakeNode(); this.nodes.push(node); return node; }
}

function setup(t: TestContext, stored?: string) {
  const values = new Map(stored === undefined ? [] : [['voidrunner.volume', stored]]);
  const storage = {
    getItem(key: string) { return values.get(key) ?? null; },
    setItem(key: string, value: string) { values.set(key, value); },
  };
  const contexts: FakeContext[] = [];
  const descriptors = ['AudioContext', 'localStorage'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  Object.defineProperty(globalThis, 'AudioContext', {
    configurable: true,
    value: class extends FakeContext {
      constructor() { super(); contexts.push(this); }
    },
  });
  t.after(() => {
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  return { values, storage, contexts };
}

test('boosted output retains volume preferences and routes mixed audio through compression', async t => {
  const { values, contexts } = setup(t);
  const audio = new Audio();
  assert.equal(audio.volume, 1);
  await audio.unlock();
  assert.equal(contexts[0].nodes[0].gain.value, 0.65);
  const compressor = contexts[0].nodes[1];
  assert.deepEqual(contexts[0].nodes[0].connections, [compressor]);
  assert.deepEqual(compressor.connections, [contexts[0].destination]);
  assert.ok(compressor.ratio.value >= 10);
  audio.setVolume(0.4);
  assert.equal(audio.volume, 0.4);
  assert.equal(contexts[0].nodes[0].gain.value, 0.26);
  assert.equal(values.get('voidrunner.volume'), '0.4');
  const restored = new Audio();
  assert.equal(restored.volume, 0.4);
  await restored.unlock();
  assert.equal(contexts[1].nodes[0].gain.value, 0.26);
  audio.dispose();
  assert.equal(compressor.disconnected, true);
  restored.dispose();
});

test('clamps input, ignores NaN, and validates persisted values', t => {
  const { values } = setup(t);
  const audio = new Audio();
  for (const [value, expected] of [[-0.2, 0], [1.2, 1], [-Infinity, 0], [Infinity, 1], [0, 0]]) {
    audio.setVolume(value);
    assert.equal(audio.volume, expected);
    assert.equal(new Audio().volume, expected);
  }
  audio.setVolume(0.6);
  audio.setVolume(NaN);
  assert.equal(audio.volume, 0.6);
  assert.equal(new Audio().volume, 0.6);
  for (const invalid of ['', ' ', 'oops', 'NaN', 'Infinity']) {
    values.set('voidrunner.volume', invalid);
    assert.equal(new Audio().volume, 1);
  }
  values.set('voidrunner.volume', '-2');
  assert.equal(new Audio().volume, 0);
  values.set('voidrunner.volume', '2');
  assert.equal(new Audio().volume, 1);
});

test('mute before unlock and volume changes while muted preserve chosen volume', async t => {
  const { contexts } = setup(t, '0.8');
  const audio = new Audio();
  assert.equal(audio.toggle(), true);
  await audio.unlock();
  const master = contexts[0].nodes[0];
  assert.equal(master.gain.value, 0);
  audio.setVolume(0.3);
  assert.equal(master.gain.value, 0);
  assert.equal(audio.volume, 0.3);
  assert.equal(audio.muted, true);
  assert.equal(audio.toggle(), false);
  assert.equal(master.gain.value, 0.195);
  audio.toggle();
  audio.toggle();
  assert.equal(audio.volume, 0.3);
  audio.setVolume(0);
  audio.toggle();
  audio.toggle();
  assert.equal(master.gain.value, 0);
  audio.dispose();
});

test('blocked storage getters, reads, and writes leave audio usable', async t => {
  const { storage } = setup(t);
  storage.getItem = () => { throw new Error('blocked'); };
  storage.setItem = () => { throw new Error('quota'); };
  const audio = new Audio();
  assert.equal(audio.volume, 1);
  audio.setVolume(0.2);
  assert.equal(audio.volume, 0.2);
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new Error('denied'); },
  });
  const blocked = new Audio();
  blocked.setVolume(0.7);
  await blocked.unlock();
  assert.equal(blocked.volume, 0.7);
  blocked.dispose();
});

test('crash layers thump, filtered crunch and resonances, stops thrust, and cleans up', async t => {
  const { contexts } = setup(t);
  const audio = new Audio();
  await audio.unlock();
  const context = contexts[0];
  audio.thrust(true);
  const engineGain = context.nodes[2];
  assert.equal(engineGain.gain.value, 0.12);
  const firstEffect = context.nodes.length;
  audio.crash();
  assert.equal(engineGain.gain.value, 0);
  const sources = context.sources.slice(1);
  assert.equal(sources.length, 4);
  assert.ok(sources.some(source => source.buffer !== null));
  assert.ok(context.nodes.slice(firstEffect).some(node => node.type === 'bandpass'));
  assert.ok(sources.some(source => source.frequency.events[0]?.value === 105));
  for (const source of sources) {
    assert.equal(source.started, context.currentTime);
    assert.ok(source.stops[0] > context.currentTime && source.stops[0] <= context.currentTime + 0.6);
    source.end();
    assert.equal(source.onended, null);
  }
  assert.ok(context.nodes.slice(firstEffect).every(node => node.disconnected));
  audio.dispose();
});

test('material shatters are distinct, preserve thrust, and every effect has bounded cleanup', async t => {
  const { contexts } = setup(t);
  const audio = new Audio();
  await audio.unlock();
  const context = contexts[0];
  const signatures: string[] = [];
  audio.thrust(true);
  const playEffects = [
    () => audio.shatter('asteroid'),
    () => audio.shatter('ice'),
    () => audio.shatter('comet'),
    () => audio.shatter('metal'),
    () => audio.pickup(2),
    () => audio.warp(),
    () => audio.impact(),
    () => audio.alienFire(),
  ];
  for (const play of playEffects) {
    const firstNode = context.nodes.length;
    const firstSource = context.sources.length;
    play();
    const sources = context.sources.slice(firstSource);
    signatures.push(JSON.stringify(sources.map(source => [source.frequency.events, source.stops])));
    assert.equal(context.nodes[2].gain.value, 0.12);
    for (const source of sources) {
      assert.ok(source.stops[0] > context.currentTime && source.stops[0] <= context.currentTime + 0.8);
      source.end();
    }
    assert.ok(context.nodes.slice(firstNode).every(node => node.disconnected));
  }
  assert.equal(new Set(signatures).size, playEffects.length);
  audio.dispose();
});

test('firing plays a short pulse through master volume without stopping thrust and cleans up', async t => {
  const { contexts } = setup(t);
  const audio = new Audio();
  assert.doesNotThrow(() => audio.fire());
  await audio.unlock();
  audio.thrust(true);
  audio.setVolume(0.4);
  const context = contexts[0];
  const master = context.nodes[0];
  for (const muted of [false, true]) {
    if (muted) audio.toggle();
    const firstNode = context.nodes.length;
    const firstSource = context.sources.length;
    audio.fire();
    const sources = context.sources.slice(firstSource);
    assert.ok(sources.length > 0);
    assert.equal(master.gain.value, muted ? 0 : 0.26);
    assert.equal(context.nodes[2].gain.value, 0.12);
    for (const source of sources) {
      assert.equal(source.started, context.currentTime);
      assert.ok(source.stops[0] > context.currentTime && source.stops[0] <= context.currentTime + 0.2);
      assert.ok(source.connections[0].connections.includes(master));
      source.end();
    }
    assert.ok(context.nodes.slice(firstNode).every(node => node.disconnected));
  }
  audio.dispose();
});

test('dispose stops active effects, disconnects all nodes, and permits safe reuse', async t => {
  const { contexts } = setup(t);
  const audio = new Audio();
  audio.crash();
  audio.shatter('ice');
  audio.dispose();
  audio.setVolume(0.4);
  await audio.unlock();
  audio.crash();
  audio.pickup(1);
  audio.shatter('comet');
  const context = contexts[0];
  audio.dispose();
  audio.dispose();
  assert.equal(context.closed, true);
  assert.ok(context.nodes.every(node => node.disconnected));
  assert.ok(context.sources.every(source => source.stops.at(-1) === 0));
  assert.ok(context.sources.every(source => source.onended === null));
  await audio.unlock();
  assert.equal(contexts[1].nodes[0].gain.value, 0.26);
  audio.dispose();
});
