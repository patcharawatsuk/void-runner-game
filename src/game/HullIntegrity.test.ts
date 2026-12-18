import test from 'node:test';
import assert from 'node:assert/strict';
import { HullIntegrity } from './HullIntegrity.ts';

test('shots cost 20, contact costs 40, repeated damage is blocked for one active second', () => {
  const hull = new HullIntegrity();
  assert.equal(hull.damage(20), true);
  assert.equal(hull.value, 80);
  assert.equal(hull.damage(40), false);
  hull.update(0.9);
  assert.equal(hull.damage(20), false);
  hull.update(0.11);
  assert.equal(hull.damage(40), true);
  assert.equal(hull.value, 40);
  hull.update(10);
  assert.equal(hull.value, 40);
  assert.equal(hull.damage(40), true);
  assert.equal(hull.value, 0);
  hull.update(2);
  assert.equal(hull.damage(20), false);
  hull.reset();
  assert.equal(hull.value, 100);
  assert.equal(hull.damage(20), true);
});

test('five separated shots end a round; hull never goes below zero', () => {
  const hull = new HullIntegrity();
  for (let shot = 0; shot < 5; shot++) {
    hull.update(1);
    assert.equal(hull.damage(20), true);
    assert.equal(hull.value, 100 - (shot + 1) * 20);
  }
  hull.reset();
  for (let hit = 0; hit < 3; hit++) { hull.update(1); hull.damage(40); }
  assert.equal(hull.value, 0);
});

test('zero time and invalid inputs cannot expire immunity or repair the hull', () => {
  const hull = new HullIntegrity();
  for (const amount of [0, -20, NaN, Infinity]) assert.equal(hull.damage(amount), false);
  hull.damage(20);
  for (const dt of [0, -1, NaN, Infinity]) hull.update(dt);
  assert.equal(hull.invulnerable, true);
  assert.equal(hull.value, 80);
});
