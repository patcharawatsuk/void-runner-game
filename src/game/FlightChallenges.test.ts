import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SkillCombo } from './SkillCombo.ts';
import { EncounterDirector } from './EncounterDirector.ts';
import { ObstacleManager, ObstacleUpdate } from './ObstacleManager.ts';
import { AlienRaiders } from './AlienRaiders.ts';
import { HorizonTransit } from './HorizonTransit.ts';
import { FLIGHT_SCORE_KEY, readBest } from './rules.ts';
import { FIELD_PATTERNS, fieldRow } from './FieldPatterns.ts';
import type { DebrisImpact } from './DebrisEffects.ts';

test('combo rewards skill separately, caps per-action bonus, and preserves run records after damage', () => {
  const combo = new SkillCombo();
  assert.equal(combo.record(), 0);
  combo.update(4.9);
  assert.equal(combo.record(), 0);
  assert.equal(combo.record(), 25);
  for (let i = 0; i < 20; i++) assert.ok(combo.record() <= 100);
  const earned = combo.totalBonus;
  combo.break();
  assert.equal(combo.count, 0);
  assert.equal(combo.best, 23);
  assert.equal(combo.totalBonus, earned);
  assert.equal(combo.record(), 0);
  combo.reset();
  assert.equal(combo.best, 0);
  assert.equal(combo.totalBonus, 0);
});

test('combo expires at five active seconds, never during recovery, pause or invalid time', () => {
  const combo = new SkillCombo();
  combo.record();
  combo.update(50, true);
  combo.update(0);
  combo.update(NaN);
  combo.update(-1);
  assert.equal(combo.remaining, 5);
  combo.update(5);
  assert.equal(combo.count, 0);
  assert.equal(combo.record(), 0);
  assert.equal(combo.count, 1);
});

test('director waits for existing encounters and hazards, drains field rows before rewarding once', () => {
  const director = new EncounterDirector(() => 0);
  director.update(8, true, true);
  assert.equal(director.phase, 'CRUISE');
  director.update(0.1, false, true);
  assert.equal(director.phase, 'WARNING');
  assert.equal(director.corridorX, -5);
  director.update(4, false, true);
  assert.equal(director.phase, 'WARNING');
  director.update(0.1, false, false);
  assert.equal(director.phase, 'FIELD');
  assert.equal(director.update(10, false, true).completed, false);
  assert.equal(director.phase, 'CLEARING');
  director.update(20, false, true);
  assert.equal(director.completed, 0);
  assert.deepEqual(director.update(0.1, false, false), { completed: true, clean: true });
  assert.equal(director.completed, 1);
  assert.equal(director.cleanCompleted, 1);
  assert.equal(director.resting, true);
  assert.equal(director.update(6, false, false).completed, false);
  assert.equal(director.phase, 'CRUISE');
  director.reset();
  assert.equal(director.completed, 0);
  assert.equal(director.remaining, 8);
});

test('damage or warp forfeits only perfect-field reward; paused time never advances phases', () => {
  const director = new EncounterDirector(() => 0.99);
  director.update(8, false, false);
  assert.equal(director.corridorX, 5);
  director.update(0, false, false);
  director.update(Infinity, false, false);
  assert.equal(director.remaining, 4);
  director.update(4, false, false);
  director.forfeitClean();
  director.update(10, false, false);
  assert.deepEqual(director.update(0.1, false, false), { completed: true, clean: false });
  assert.equal(director.cleanCompleted, 0);
  assert.equal(director.completed, 1);
});

function fixture() {
  const scene = new THREE.Scene();
  const manager = new ObstacleManager(scene);
  const player = new THREE.Vector3();
  manager.update(0.01, 0, player);
  const root = scene.getObjectByName('pooled-obstacles')!;
  return { scene, manager, player, root };
}

test('reusable collision outputs keep warp and normal pickups independent and clear stale results', () => {
  const { manager, player, root } = fixture();
  const phased = new ObstacleUpdate();
  const normal = new ObstacleUpdate();
  manager.setEncounter('recovery', 0);
  manager.update(2.3, 0, player);
  const core = root.children.find(child => child.visible && child.name === 'core')!;
  core.position.copy(player);
  assert.equal(manager.update(0.01, 0, player, true, true, phased), phased);
  assert.equal(phased.pickups.length, 1);
  const pickup = phased.pickups[0]!;
  manager.update(0, 0, player, false, true, normal);
  assert.equal(normal.pickups.length, 0);
  assert.equal(phased.pickups[0], pickup);
  manager.update(1.8, 0, player, false, true, normal);
  root.children.find(child => child.visible && child.name === 'core')!.position.copy(player);
  manager.update(0.01, 0, player, true, true, phased);
  assert.equal(phased.pickups[0], pickup, 'reuse the pickup vector, not a new snapshot');
  phased.crashed = true;
  phased.nearMisses = 5;
  manager.update(0, 0, player, true, true, phased);
  assert.equal(phased.pickups.length, 0);
  assert.equal(phased.crashed, false);
  assert.equal(phased.nearMisses, 0);
  manager.dispose();
});

test('core magnet gently pulls nearby energy and collects once at normal and warp speeds', () => {
  const { manager, player, root } = fixture();
  try {
    manager.setEncounter('recovery', 0);
    manager.update(2.3, 0, player);
    manager.setEncounter('clearing', 0);
    const core = root.children.find(child => child.visible && child.name === 'core')!;
    for (const speed of [30, 75, 105, 262.5]) {
      manager.setEncounter('recovery', 0);
      manager.update(2, 0, player);
      manager.setEncounter('clearing', 0);
      const target = speed === 30 ? core : root.children.find(child => child.visible && child.name === 'core')!;
      for (const other of root.children) if (other !== target) other.position.x = 100;
      target.position.set(2.6, 0, -9);
      const output = new ObstacleUpdate();
      manager.update(1 / 60, speed, player, speed === 75, true, output);
      assert.equal(output.pickups.length, 0);
      assert.ok(target.position.x > 1.35 && target.position.x < 2.6, 'approach visibly instead of teleporting');
      let pickups = 0;
      for (let frame = 0; frame < 60; frame++) {
        manager.update(1 / 60, speed, player, speed === 75, true, output);
        pickups += output.pickups.length;
      }
      assert.equal(pickups, 1);
      assert.equal(target.visible, false);
    }
  } finally { manager.dispose(); }
});

test('core magnet leaves distant cores and hazards alone and freezes with paused time', () => {
  const { manager, player, root } = fixture();
  try {
    manager.setEncounter('recovery', 0);
    manager.update(2.3, 0, player);
    manager.setEncounter('clearing', 0);
    const core = root.children.find(child => child.visible && child.name === 'core')!;
    for (const [x, y, z] of [[3.1, 0, -5], [2.2, 2.2, -5], [2, 0, -11], [2, 0, 2]]) {
      core.position.set(x!, y!, z!);
      manager.update(0.05, 0, player);
      assert.deepEqual(core.position.toArray(), [x, y, z]);
    }
    core.position.set(2, 0, -5);
    manager.update(0, 30, player);
    assert.deepEqual(core.position.toArray(), [2, 0, -5]);
    manager.setEncounter('field', 0);
    manager.update(3, 0, player);
    manager.setEncounter('clearing', 0);
    const hazard = root.children.find(child => child.visible && child.name !== 'core')!;
    hazard.position.set(2, 0, -5);
    manager.update(0.05, 0, player);
    assert.deepEqual(hazard.position.toArray(), [2, 0, -5]);
  } finally { manager.dispose(); }
});

test('core magnet is timestep independent and swept pickups survive long frames', () => {
  const { manager, player, root } = fixture();
  try {
    manager.setEncounter('recovery', 0);
    manager.update(2.3, 0, player);
    manager.setEncounter('clearing', 0);
    const core = root.children.find(child => child.visible && child.name === 'core')!;
    core.position.set(2.8, 0, -9);
    manager.update(0.1, 30, player);
    const coarse = core.position.clone();
    core.position.set(2.8, 0, -9);
    for (let frame = 0; frame < 10; frame++) manager.update(0.01, 30, player);
    assert.ok(core.position.distanceTo(coarse) < 1e-10);
    core.position.set(2.6, 0, -9);
    assert.equal(manager.update(0.5, 75, player, true).pickups.length, 1);
    assert.equal(core.visible, false);
  } finally { manager.dispose(); }
});

test('every field pattern reuses the pool, reserves a core path and drains before recovery', () => {
  const { manager, player, root } = fixture();
  for (const pattern of FIELD_PATTERNS) {
    manager.reset();
    manager.update(0.01, 0, player);
    manager.setEncounter('field', -5, pattern, 0.4);
    manager.update(3, 0, player);
    const hazards = root.children.filter(child => child.visible && child.name !== 'core');
    const cores = root.children.filter(child => child.visible && child.name === 'core');
    assert.ok(hazards.length >= 3);
    assert.equal(cores.length, 1);
    for (const hazard of hazards) {
      assert.ok(hazard.position.distanceTo(cores[0]!.position) >= hazard.scale.x + 1.25);
      assert.ok(hazard.position.z >= -140 && hazard.position.z <= -80);
    }
    const size = root.children.length;
    const active = hazards.length + 1;
    manager.setEncounter('clearing', -5, pattern, 0.4);
    manager.update(1, 0, player);
    assert.equal(root.children.filter(child => child.visible).length, active);
    manager.update(5, 100, player, true);
    assert.equal(manager.hazardsRemain, false);
    manager.setEncounter('recovery', -5, pattern, 0.4);
    manager.update(0.3, 0, player);
    assert.equal(manager.hazardsRemain, false);
    assert.ok(root.children.some(child => child.visible && child.name === 'core'));
    assert.equal(root.children.length, size);
  }
  manager.reset();
  assert.equal(root.children.some(child => child.visible), false);
  manager.dispose();
});

test('energy cores render layered halos and rotating orbital details', context => {
  const scene = new THREE.Scene();
  const manager = new ObstacleManager(scene);
  context.after(() => manager.dispose());
  manager.update(0.1, 0, null);
  const root = scene.getObjectByName('pooled-obstacles')!;
  const core = root.children.find(child => child.visible && child.name === 'core')!;
  assert.ok(core.getObjectByName('core-energy-halo'));
  assert.ok(core.getObjectByName('core-energy-orbit'));
  assert.ok(core.getObjectByName('core-energy-sparkle'));
  const halo = core.getObjectByName('core-energy-halo')!;
  const rotation = halo.rotation.z;
  manager.update(0.1, 0, null);
  assert.notEqual(halo.rotation.z, rotation);
});

test('field shuffle visits every pattern before repeating and never repeats at bag boundaries', () => {
  for (const random of [() => 0, () => 0.99, () => 0.5]) {
    const director = new EncounterDirector(random);
    const patterns: string[] = [];
    for (let i = 0; i < 24; i++) {
      director.update(30, false, false);
      assert.equal(director.phase, 'WARNING');
      patterns.push(director.pattern);
      director.update(4, false, false);
      director.update(10, false, false);
      director.update(0.1, false, false);
      director.update(6, false, false);
    }
    for (let i = 1; i < patterns.length; i++) assert.notEqual(patterns[i], patterns[i - 1]);
    for (let i = 0; i < patterns.length; i += FIELD_PATTERNS.length) assert.equal(new Set(patterns.slice(i, i + FIELD_PATTERNS.length)).size, FIELD_PATTERNS.length);
    director.reset();
    director.update(8, false, false);
    assert.equal(director.pattern, patterns[0]);
  }
});

test('patterns differ in material and navigation while preserving reachable open routes', () => {
  const layouts = new Set<string>();
  const kinds = new Set<string>();
  let giantCount = 0;
  let minimumDepthSpan = Infinity;
  for (const pattern of FIELD_PATTERNS) {
    for (const origin of [-5, 0, 5]) {
      for (const seed of [0, 0.25, 0.99]) {
        let previous = fieldRow(pattern, 0, origin, seed).core;
        for (let i = 0; i < 16; i++) {
          const row = fieldRow(pattern, i, origin, seed);
          assert.ok(Math.abs(row.core.x) <= 7 && Math.abs(row.core.y) <= 4);
          assert.ok(Math.hypot(row.core.x - previous.x, row.core.y - previous.y) <= 2.01);
          assert.ok(row.hazards.length >= 3 && row.hazards.length <= 10);
          const depths = row.hazards.map(hazard => hazard.depth);
          minimumDepthSpan = Math.min(minimumDepthSpan, Math.max(...depths) - Math.min(...depths));
          for (const hazard of row.hazards) {
            if ((hazard.kind === 'asteroid' || hazard.kind === 'ice') && hazard.scale >= 1.8) giantCount++;
            assert.ok(Math.hypot(hazard.x - row.core.x, hazard.y - row.core.y) >= hazard.scale + 1.25);
            assert.ok(Math.abs(hazard.x) <= 6.5 && Math.abs(hazard.y) <= 3.5);
            kinds.add(hazard.kind);
          }
          previous = row.core;
        }
      }
    }
    layouts.add(JSON.stringify(fieldRow(pattern, 2, 0, 0.4)));
  }
  assert.equal(layouts.size, FIELD_PATTERNS.length);
  assert.ok(giantCount > 0, 'seeded layouts include some giant rock and ice hazards');
  assert.ok(minimumDepthSpan >= 32, 'obstacles within each wave are spread across distinct depth planes');
  assert.deepEqual([...kinds].sort(), ['asteroid', 'astronaut-equipment', 'collision-debris', 'comet', 'ice', 'metallic-asteroid', 'meteoroid', 'micro-debris', 'ring-debris', 'rocket-stage', 'satellite', 'solar-crystal', 'space-mine', 'wreckage']);
});

test('each theme gets new seeded positions, depths, cadence and routes instead of an eight-row loop', context => {
  const seeds = [0.04, 0.19, 0.43, 0.71, 0.96];
  const random = context.mock.method(Math, 'random', () => { throw new Error('layout must not consume visual randomness'); });
  for (const pattern of FIELD_PATTERNS) {
    const layouts = seeds.map(seed => Array.from({ length: 10 }, (_, i) => fieldRow(pattern, i, 0, seed)));
    assert.equal(new Set(layouts.map(rows => JSON.stringify(rows.map(row => row.core)))).size, seeds.length);
    assert.equal(new Set(layouts.map(rows => JSON.stringify(rows.map(row => row.hazards)))).size, seeds.length);
    for (let s = 0; s < seeds.length; s++) {
      const rows = layouts[s]!;
      assert.deepEqual(fieldRow(pattern, 3, 0, seeds[s]!), rows[3]);
      assert.notDeepEqual(rows[0]!.core, rows[8]!.core, 'route must not wrap after eight rows');
      assert.ok(new Set(rows.map(row => row.hazards.length)).size > 1, 'density changes within an encounter');
      assert.ok(Math.max(...rows.map(row => row.interval)) - Math.min(...rows.map(row => row.interval)) > 0.2);
      for (const row of rows) {
        assert.ok(row.interval >= 1.25 && row.interval <= 1.95);
        assert.ok(new Set(row.hazards.map(hazard => hazard.depth)).size > 1);
        for (let i = 0; i < row.hazards.length; i++) {
          const a = row.hazards[i]!;
          assert.ok(Math.abs(a.depth) <= 32);
          for (const b of row.hazards.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.scale + b.scale + 0.15);
        }
      }
    }
  }
  assert.equal(random.mock.callCount(), 0);
});

test('following core routes clears every pattern at low and maximum speed without fire or warp', () => {
  const { manager, player, root } = fixture();
  for (const pattern of FIELD_PATTERNS) {
    for (const { speed, seed } of [
      { speed: 28, seed: 0 }, { speed: 28, seed: 0.3 }, { speed: 28, seed: 0.99 },
      { speed: 105, seed: 0 }, { speed: 105, seed: 0.3 }, { speed: 105, seed: 0.99 },
    ]) {
      manager.reset();
      player.set(0, 0, 0);
      manager.update(0.01, 0, player);
      manager.setEncounter('warning', 0, pattern, seed);
      manager.update(3, 0, player);
      manager.setEncounter('field', 0, pattern, seed);
      let collected = 0;
      for (let frame = 0; frame < 1000; frame++) {
        if (frame === 600) manager.setEncounter('clearing', 0, pattern, seed);
        const core = root.children.filter(child => child.visible && child.name === 'core' && child.position.z < 2)
          .sort((a, b) => b.position.z - a.position.z)[0];
        if (core) {
          player.x += THREE.MathUtils.clamp(core.position.x - player.x, -11 / 60, 11 / 60);
          player.y += THREE.MathUtils.clamp(core.position.y - player.y, -9 / 60, 9 / 60);
        }
        const result = manager.update(1 / 60, speed, player);
        assert.equal(result.crashed, false, `${pattern} at ${speed}, seed ${seed}, frame ${frame}`);
        collected += result.pickups.length;
      }
      assert.ok(collected >= 6, `${pattern} route must be collectible`);
      assert.equal(manager.hazardsRemain, false);
    }
  }
  manager.dispose();
});

test('field spawning applies generated depth offsets and the seeded interval between groups', () => {
  const { manager, player, root } = fixture();
  manager.setEncounter('warning', 0);
  manager.update(3, 0, player);
  manager.setEncounter('field', 0, 'salvage', 0.71);
  manager.update(0.2, 0, player);
  const row = fieldRow('salvage', 0, 0, 0.71);
  const hazards = root.children.filter(child => child.visible && child.name !== 'core');
  assert.equal(hazards.length, row.hazards.length);
  for (const planned of row.hazards) {
    assert.ok(hazards.some(item => item.name === planned.kind && item.position.x === planned.x && item.position.y === planned.y && item.position.z === -110 + planned.depth));
  }
  const snapshot = hazards.map(item => item.position.clone());
  manager.update(0, 0, player);
  assert.deepEqual(hazards.map(item => item.position), snapshot);
  manager.update(row.interval - 0.01, 0, player);
  assert.equal(root.children.filter(child => child.visible && child.name === 'core').length, 1);
  manager.update(0.02, 0, player);
  assert.equal(root.children.filter(child => child.visible && child.name === 'core').length, 2);
  manager.dispose();
});

test('long updates do not stack field rows and retry restarts the route without new meshes', () => {
  const { manager, player, root } = fixture();
  const objects = [...root.children];
  manager.setEncounter('field', -5, 'salvage', 0.2);
  manager.update(30, 0, player);
  assert.equal(root.children.filter(child => child.visible && child.name === 'core').length, 1);
  const firstRow = root.children.filter(child => child.visible).map(child => [child.name, child.position.toArray()]);
  manager.reset();
  manager.update(0.01, 0, player);
  manager.setEncounter('field', -5, 'salvage', 0.2);
  manager.update(3, 0, player);
  assert.deepEqual(root.children.filter(child => child.visible).map(child => [child.name, child.position.toArray()]), firstRow);
  assert.deepEqual(root.children, objects);
  manager.dispose();
});

test('rocks and ice have size-based health, progressive visible cracks and persist until final hit', context => {
  let roll = 0.4;
  context.mock.method(Math, 'random', () => roll);
  const { manager, player, root } = fixture();
  manager.update(0.3, 0, player);
  const bounds = new THREE.Box3(new THREE.Vector3(-4, -4, -12), new THREE.Vector3(4, 4, 0));
  const hit = new THREE.Vector3();
  for (let index = 0; index < 2; index++) {
    const kind = index === 0 ? 'asteroid' : 'ice';
    manager.reset();
    if (kind === 'ice') roll = 0.99;
    manager.update(0.01, 0, player);
    manager.update(3, 0, player);
    const rock = root.children.find(child => child.visible && child.name === kind)!;
    assert.ok(rock);
    rock.position.set(0, 0, -10);
    const maxHealth = rock.userData.maxHealth;
    assert.equal(maxHealth, Math.max(1, Math.min(5, Math.ceil(rock.scale.x * 3))));
    for (let strike = 1; strike < maxHealth; strike++) {
      const impact: DebrisImpact = { kind: 'asteroid', scale: 1 };
      assert.equal(manager.clearOverlapping(bounds, hit, impact), true);
      assert.equal(impact.destroyed, false);
      assert.equal(impact.health, maxHealth - strike);
      assert.equal(rock.visible, true);
      const expectedStages = Math.min(3, Math.ceil(strike / maxHealth * 3));
      assert.equal(rock.children.filter(child => child.name.includes('-crack-') && child.visible).length, expectedStages);
    }
    const impact: DebrisImpact = { kind: 'asteroid', scale: 1 };
    assert.equal(manager.clearOverlapping(bounds, hit, impact), true);
    assert.equal(impact.destroyed, true);
    assert.equal(rock.visible, false);
    roll = 0.9;
    manager.reset();
    manager.update(0.3, 0, player);
  }
  manager.dispose();
});

test('giant asteroids and ice split into four independently targetable shards', () => {
  const { manager, player } = fixture();
  const pool = (manager as unknown as { pool: { kind: string; active: boolean; canSplit: boolean; health: number; maxHealth: number; radius: number; scale: number; object: THREE.Group; solid: THREE.Mesh; damageStages: THREE.LineSegments[] }[] }).pool;
  const bounds = new THREE.Box3(new THREE.Vector3(-10, -10, -14), new THREE.Vector3(10, 10, 0));
  const hit = new THREE.Vector3();
  for (const kind of ['asteroid', 'ice']) {
    manager.reset();
    const giant = pool.find(item => item.kind === kind && !item.active)!;
    giant.active = true;
    giant.canSplit = true;
    giant.health = giant.maxHealth = 5;
    giant.radius = 2.2;
    giant.scale = 2.2;
    giant.object.visible = true;
    giant.object.position.set(0, 0, -10);
    giant.object.scale.setScalar(2.2);
    giant.solid.rotation.set(0, 0, 0);
    for (const item of pool) if (item !== giant) item.object.position.x = 100;
    for (let strike = 1; strike < 5; strike++) assert.equal(manager.clearOverlapping(bounds, hit), true);
    const impact: DebrisImpact = { kind: kind === 'ice' ? 'ice' : 'asteroid', scale: giant.scale };
    assert.equal(manager.clearOverlapping(bounds, hit, impact), true);
    assert.equal(impact.destroyed, true);
    assert.equal(impact.fragments?.length, 4);
    assert.equal(giant.object.visible, false);
    const shards = pool.filter(item => item.active && item.object.userData.isSplitFragment === true);
    assert.equal(shards.length, 4);
    for (const shard of shards) {
      const shardBounds = new THREE.Box3().setFromCenterAndSize(shard.object.position, new THREE.Vector3(1, 1, 2));
      assert.equal(manager.targetIn(shardBounds, hit), true);
      assert.equal(manager.clearOverlapping(shardBounds, hit), true);
    }
  }
  manager.dispose();
});

test('satellites and wreckage spawn in normal flight, can be aimed at and cleared, and respect warp', context => {
  const { manager, player, root } = fixture();
  let roll = 0.73;
  context.mock.method(Math, 'random', () => roll);
  for (const kind of ['satellite', 'wreckage']) {
    manager.reset();
    manager.update(3, 0, player);
    const item = root.children.find(child => child.visible && child.name === kind)!;
    assert.ok(item);
    for (const child of root.children) child.position.x = 50;
    manager.setEncounter('clearing', 0);
    item.position.set(0, 0, -10);
    const target = new THREE.Vector3();
    assert.equal(manager.aimAt(player, target), true);
    const impact: DebrisImpact = { kind: 'asteroid', scale: 0 };
    const bounds = new THREE.Box3(new THREE.Vector3(-2, -2, -12), new THREE.Vector3(2, 2, -8));
    assert.equal(manager.targetIn(bounds, target), true);
    assert.equal(manager.clearOverlapping(bounds, target, impact), true);
    assert.equal(impact.kind, 'metal');
    assert.equal(manager.clearOverlapping(bounds, target), false);
    manager.reset();
    manager.update(3, 0, player);
    const contact = root.children.find(child => child.visible && child.name === kind)!;
    for (const child of root.children) child.position.x = 50;
    contact.position.set(0, 0, 0);
    manager.setEncounter('clearing', 0);
    assert.equal(manager.update(0.1, 0, player, true).crashed, false);
    assert.equal(manager.update(0.1, 0, player).crashed, true);
    roll = 0.82;
  }
  manager.dispose();
});

test('near misses score once after safely passing, never on collisions, warp or immunity', context => {
  context.mock.method(Math, 'random', () => 0.4);
  for (const protection of ['none', 'warp', 'immunity', 'collision']) {
    const { manager, player, root } = fixture();
    manager.update(3, 0, player);
    const rock = root.children.find(child => child.visible && child.name === 'asteroid')!;
    for (const child of root.children) child.position.x = 50;
    rock.position.set(protection === 'collision' ? 0 : 1.6, 0, -3);
    manager.setEncounter('clearing', 0);
    const result = manager.update(0.1, 60, player, protection === 'warp', protection !== 'immunity');
    assert.equal(result.nearMisses, protection === 'none' ? 1 : 0);
    assert.equal(result.crashed, protection === 'collision');
    assert.equal(manager.update(0.1, 0, player).nearMisses, 0);
    manager.dispose();
  }
});

test('a protected close pass cannot become a near miss after immunity ends', context => {
  context.mock.method(Math, 'random', () => 0.4);
  const { manager, player, root } = fixture();
  manager.update(3, 0, player);
  const rock = root.children.find(child => child.visible && child.name === 'asteroid')!;
  for (const child of root.children) child.position.x = 50;
  manager.setEncounter('clearing', 0);
  rock.position.set(1.6, 0, -1);
  assert.equal(manager.update(0.1, 10, player, true).nearMisses, 0);
  assert.equal(manager.update(0.3, 10, player).nearMisses, 0);
  manager.dispose();
});

test('director gates prevent fresh aliens and horizons without removing existing threats', () => {
  const scene = new THREE.Scene();
  const alien = new AlienRaiders(scene);
  const horizon = new HorizonTransit();
  const player = new THREE.Vector3();
  alien.update(30, 28, player, false, false);
  horizon.update(30, 28, player, 0, 24, false);
  assert.equal(alien.approaching, false);
  assert.equal(horizon.phase, 'DORMANT');
  alien.update(10, 28, player, false);
  assert.equal(alien.approaching, true);
  alien.update(1, 28, player, false, false);
  assert.equal(alien.approaching, true);
  alien.update(100, 28, player, false, false);
  assert.equal(alien.approaching, false);
  horizon.update(18, 28, player, 0, 24);
  assert.equal(horizon.phase, 'APPROACH');
  const previousZ = horizon.position.z;
  horizon.update(1, 28, player, 0, 24, false);
  assert.ok(horizon.position.z > previousZ);
  alien.dispose();
});

test('raiders become ready during a full field and recovery but never interrupt them', () => {
  const scene = new THREE.Scene();
  const alien = new AlienRaiders(scene);
  const director = new EncounterDirector(() => 0.5);
  const player = new THREE.Vector3();
  try {
    alien.escape();
    director.update(8, false, false);
    assert.equal(director.phase, 'WARNING');
    let returnedToCruise = false;
    for (let frame = 0; frame < 500; frame++) {
      director.update(0.05, alien.approaching, false);
      alien.update(0.05, 43, player, false, !director.exclusive);
      if (director.phase === 'CRUISE') {
        assert.equal(alien.approaching, true, 'ready raiders arrive as recovery ends, not another cooldown later');
        returnedToCruise = true;
        break;
      }
      assert.equal(alien.approaching, false, 'no spawn during warning, field, clearing or recovery');
    }
    assert.ok(returnedToCruise);
  } finally { alien.dispose(); }
});

test('first raider gets a turn before the first field and the director waits for its volley', () => {
  const scene = new THREE.Scene();
  const alien = new AlienRaiders(scene);
  const director = new EncounterDirector(() => 0.5);
  const player = new THREE.Vector3();
  for (let i = 0; i < 180; i++) {
    director.update(0.05, alien.approaching, false);
    alien.update(0.05, 43, player, false, !director.exclusive);
  }
  assert.equal(alien.approaching, true);
  assert.equal(director.phase, 'CRUISE');
  assert.ok(scene.getObjectByName('alien-raiders')!.children.some(child => child.name === 'raider-bolt' && child.visible));
  alien.escape();
  director.update(0.05, alien.approaching, false);
  assert.equal(director.phase, 'WARNING');
  alien.dispose();
});

test('score v2 is isolated from legacy records and handles blocked storage', () => {
  const storage = new Map([['voidrunner.best', '90000'], [FLIGHT_SCORE_KEY, '1200']]);
  assert.equal(readBest({ getItem: key => storage.get(key) ?? null }, FLIGHT_SCORE_KEY), 1200);
  storage.delete(FLIGHT_SCORE_KEY);
  assert.equal(readBest({ getItem: key => storage.get(key) ?? null }, FLIGHT_SCORE_KEY), 0);
  assert.equal(storage.get('voidrunner.best'), '90000');
  assert.equal(readBest({ getItem: () => { throw new Error('blocked'); } }, FLIGHT_SCORE_KEY), 0);
});
