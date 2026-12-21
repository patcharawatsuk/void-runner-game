import test from 'node:test';
import assert from 'node:assert/strict';
import { FrameLoop } from './FrameLoop.ts';

function setup() {
  const pending = new Map<number, (time: number) => void>();
  const deltas: number[] = [];
  let nextId = 0;
  const loop = new FrameLoop(dt => deltas.push(dt), callback => {
    const id = nextId++;
    pending.set(id, callback);
    return id;
  }, id => { pending.delete(id); });
  const tick = (time: number) => {
    assert.equal(pending.size, 1);
    const [id, callback] = pending.entries().next().value!;
    pending.delete(id);
    callback(time);
  };
  return { loop, pending, deltas, tick };
}

test('paused frames stop completely, resize invalidates once, and resume resets the clock', () => {
  const { loop, pending, deltas, tick } = setup();
  loop.setRunning(true);
  loop.setRunning(true);
  tick(0);
  tick(16);
  tick(1016);
  assert.deepEqual(deltas, [0, 0.016, 0.05]);
  loop.setRunning(false);
  assert.equal(pending.size, 0);
  loop.invalidate();
  loop.invalidate();
  tick(5000);
  assert.equal(pending.size, 0);
  assert.equal(deltas.at(-1), 0);
  loop.setRunning(true);
  tick(10000);
  assert.equal(deltas.at(-1), 0);
  loop.dispose();
  assert.equal(pending.size, 0);
});

test('hidden tabs cancel RAF, reject invalidations and restore only one frame while paused', () => {
  const { loop, pending, deltas, tick } = setup();
  loop.setRunning(true);
  tick(100);
  loop.setVisible(false);
  loop.invalidate();
  assert.equal(pending.size, 0);
  loop.setVisible(true);
  tick(50000);
  assert.equal(deltas.at(-1), 0);
  loop.setVisible(false);
  loop.setRunning(false);
  loop.setVisible(true);
  loop.setVisible(true);
  tick(100000);
  assert.equal(pending.size, 0);
  loop.dispose();
  loop.setVisible(false);
  loop.setVisible(true);
  loop.setRunning(true);
  loop.invalidate();
  assert.equal(pending.size, 0);
});
