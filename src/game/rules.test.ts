import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { clampAxis, multiplierFor, readBest, speedAtTime } from './rules.ts';
import { Exploration } from './Exploration.ts';
import { ObjectSpawner } from './ObjectSpawner.ts';
import { HorizonTransit } from './HorizonTransit.ts';
import { FriendlyVisitors } from './FriendlyVisitors.ts';

test('black hole pulls nearby ships, storm takes eight active seconds, exits to another region', (context) => {
  context.mock.method(Math, 'random', () => 0.5);
  const transit = new HorizonTransit();
  const player = new THREE.Vector3(1, 0, 0);
  transit.update(18, 28, player, 3, 24);
  assert.equal(transit.phase, 'APPROACH');
  transit.position.set(0, 0, -6);
  transit.update(0.01, 28, player, 3, 24);
  assert.ok(transit.pull.x < 0);
  transit.position.z = -4;
  assert.equal(transit.update(0.01, 28, player, 3, 24).entered, true);
  assert.equal(transit.phase, 'STORM');
  transit.update(7, 28, player, 3, 24);
  assert.equal(transit.update(0, 28, player, 3, 24).destination, null);
  assert.equal(transit.progress, 7 / 8);
  const result = transit.update(1, 28, player, 3, 24);
  assert.notEqual(result.destination, 3);
  assert.ok(result.destination !== null && result.destination >= 0 && result.destination < 24);
  assert.equal(transit.phase, 'EXIT');
  transit.update(2, 28, player, 3, 24);
  assert.equal(transit.phase, 'DORMANT');
  transit.reset();
  assert.equal(transit.progress, 0);
});

test('black hole can be avoided outside its capture radius', (context) => {
  context.mock.method(Math, 'random', () => 0.5);
  const transit = new HorizonTransit();
  const player = new THREE.Vector3(7, 4, 0);
  transit.update(18, 28, player, 0, 24);
  transit.position.z = -2;
  assert.equal(transit.update(0.01, 28, player, 0, 24).entered, false);
  transit.position.z = 19;
  transit.update(0.01, 28, player, 0, 24);
  assert.equal(transit.phase, 'DORMANT');
});

test('friendly visitor announces a fixed lane, collides, and respects phase-through', () => {
  const scene = new THREE.Scene();
  const visitors = new FriendlyVisitors(scene);
  const player = new THREE.Vector3();
  assert.equal(visitors.update(9, 30, player, false), false);
  assert.equal(visitors.approaching, false);
  visitors.update(1, 30, player, false);
  assert.equal(visitors.approaching, true);
  const craft = scene.getObjectByName('friendly-visitor');
  assert.ok(craft);
  const lane = craft.position.x;
  player.x = 6;
  assert.equal(visitors.update(4, 30, player, false), false);
  assert.equal(craft.position.x, lane);
  visitors.reset();
  player.x = 0;
  visitors.update(10, 30, player, false);
  assert.equal(visitors.update(4, 30, player, false), true);
  visitors.reset();
  visitors.update(10, 30, player, false);
  assert.equal(visitors.update(4, 30, player, true), false);
  visitors.reset();
  assert.equal(visitors.approaching, false);
  visitors.dispose();
  visitors.dispose();
  assert.equal(scene.children.length, 0);
});
import { ObstacleManager } from './ObstacleManager.ts';

test('pooled cylinders enforce cooldown, use swept bounds, and reset without new meshes', () => {
  const scene = new THREE.Scene();
  const spawner = new ObjectSpawner(scene);
  const origin = new THREE.Vector3();
  assert.equal(spawner.spawn(origin), true);
  assert.equal(spawner.spawn(origin), false);
  spawner.update(0.05, 5, bounds => {
    assert.ok(bounds.min.z < -10);
    return true;
  });
  assert.equal(scene.children.filter(object => object.visible).length, 0);
  spawner.update(0.07, 0, () => false);
  assert.equal(spawner.spawn(origin), true);
  spawner.reset();
  assert.equal(scene.children.length, 32);
  assert.equal(scene.children.filter(object => object.visible).length, 0);
  assert.equal(spawner.spawn(origin), true);
  spawner.dispose();
  assert.equal(scene.children.length, 0);
});

test('clearance removes closest inert debris once, preserving energy cores', (context) => {
  context.mock.method(Math, 'random', () => 0.5);
  const { manager, player, root } = fixture();
  manager.update(4, 0, player);
  const rocks = root.children.filter(child => child.visible && child.name === 'asteroid');
  assert.ok(rocks.length >= 2);
  root.children.forEach(child => { child.position.x = 50; });
  rocks[0]!.position.set(0, 0, -10);
  rocks[1]!.position.set(0, 0, -20);
  const core = root.children.find(child => child.visible && child.name === 'core');
  assert.ok(core);
  core.position.set(0, 0, -5);
  const bounds = new THREE.Box3(new THREE.Vector3(-2, -2, -25), new THREE.Vector3(2, 2, 0));
  const position = new THREE.Vector3();
  assert.equal(manager.targetIn(bounds, position), true);
  assert.equal(position.z, -10);
  assert.equal(rocks[0]!.visible, true);
  assert.equal(manager.clearOverlapping(bounds, position), true);
  assert.equal(position.z, -10);
  assert.equal(rocks[0]!.visible, false);
  assert.equal(core.visible, true);
  assert.equal(manager.clearOverlapping(bounds, position), true);
  assert.equal(position.z, -20);
  assert.equal(manager.clearOverlapping(bounds, position), false);
  manager.dispose();
});

test('natural ice and comet nuclei collide and clear, but comet tails are harmless', (context) => {
  let roll = 0.9;
  context.mock.method(Math, 'random', () => roll);
  const { manager, player, root } = fixture();
  manager.update(3, 0, player);
  const ice = root.children.find(child => child.visible && child.name === 'ice');
  assert.ok(ice);
  for (const child of root.children) child.position.x = 50;
  ice.position.set(0, 0, -3);
  assert.equal(manager.update(0.1, 60, player).crashed, true);
  const hit = new THREE.Vector3();
  const wide = new THREE.Box3(new THREE.Vector3(-2, -2, -10), new THREE.Vector3(2, 2, 10));
  const impact = { kind: 'asteroid' as 'asteroid' | 'ice' | 'comet', scale: 0 };
  assert.equal(manager.clearOverlapping(wide, hit, impact), true);
  assert.equal(impact.kind, 'ice');
  assert.equal(impact.scale, ice.scale.x);
  assert.equal(ice.visible, false);

  manager.reset();
  roll = 0.01;
  manager.update(3, 0, player);
  const comet = root.children.find(child => child.visible && child.name === 'comet');
  assert.ok(comet);
  for (const child of root.children) child.position.x = 50;
  comet.position.set(0, 0, 4);
  const tailOnly = new THREE.Box3(new THREE.Vector3(-0.2, -0.2, -0.2), new THREE.Vector3(0.2, 0.2, 0.2));
  assert.equal(manager.update(0.01, 0, player).crashed, false);
  assert.equal(manager.clearOverlapping(tailOnly, hit), false);
  assert.equal(comet.visible, true);
  assert.equal(manager.clearOverlapping(wide, hit, impact), true);
  assert.equal(impact.kind, 'comet');
  assert.equal(impact.scale, comet.scale.x);
  assert.equal(comet.visible, false);
  manager.dispose();
});

test('reticle follows nearest solid in forward lane, ignoring cores and cleared objects', (context) => {
  context.mock.method(Math, 'random', () => 0.5);
  const { manager, player, root } = fixture();
  manager.update(4, 0, player);
  root.children.forEach(child => { child.position.x = 50; });
  const rocks = root.children.filter(child => child.visible && child.name === 'asteroid');
  assert.ok(rocks.length >= 2);
  rocks[0]!.position.set(0, 0, -10);
  rocks[1]!.position.set(0, 0, -25);
  const target = new THREE.Vector3();
  assert.equal(manager.aimAt(player, target), true);
  assert.ok(target.z > -12 && target.z < -8);
  const box = new THREE.Box3(new THREE.Vector3(-2, -2, -12), new THREE.Vector3(2, 2, -8));
  manager.clearOverlapping(box, target);
  assert.equal(manager.aimAt(player, target), true);
  assert.ok(target.z < -23);
  player.x = 7;
  assert.equal(manager.aimAt(player, target), false);
  manager.dispose();
});

test('warp spends collected energy once and splits expiration frame precisely', () => {
  const system = new Exploration();
  assert.equal(system.startWarp(), false);
  system.collect();
  assert.equal(system.startWarp(), false);
  system.collect();
  assert.equal(system.startWarp(), true);
  assert.equal(system.energy, 0);
  assert.equal(system.startWarp(), false);
  assert.equal(system.step(2.99).normalSeconds, 0);
  const end = system.step(0.05);
  assert.ok(Math.abs(end.warpSeconds - 0.01) < 1e-10);
  assert.ok(Math.abs(end.normalSeconds - 0.04) < 1e-10);
  assert.equal(system.warping, false);
  for (let i = 0; i < 6; i++) system.collect();
  assert.equal(system.energy, 100);
  system.startWarp();
  assert.equal(system.energy, 50);
  system.reset();
  assert.equal(system.energy, 0);
  assert.equal(system.warping, false);
});

test('phasing bypasses hazards without deleting them and collision returns afterward', () => {
  const { manager, player, root } = fixture();
  manager.update(3, 0, player);
  const hazard = root.children.find(child => child.visible && child.name !== 'core');
  assert.ok(hazard);
  for (const child of root.children) child.position.x = 50;
  hazard.position.set(0, 0, 0);
  assert.equal(manager.update(0.1, 0, player, true).crashed, false);
  assert.equal(hazard.visible, true);
  assert.equal(manager.update(0.1, 0, player).crashed, true);
  manager.dispose();
});
import { formatLightYears, formatWarpSpeed, journeyAt, JOURNEY_ZONES, ZONE_SECONDS } from './journey.ts';

test('cosmic distance stays continuous at region boundaries and cycle wrap', () => {
  for (let stage = 1; stage <= JOURNEY_ZONES.length * 2; stage++) {
    const boundary = stage * ZONE_SECONDS;
    const before = journeyAt(boundary - 0.000001);
    const after = journeyAt(boundary);
    assert.equal(after.index, stage % JOURNEY_ZONES.length);
    assert.ok(after.distanceLy >= before.distanceLy);
    const precision = Math.max(1, after.distanceLy) * Number.EPSILON * 4;
    assert.ok(after.distanceLy - before.distanceLy < before.speedLy * 0.000002 + precision);
  }
  assert.equal(journeyAt(-1).distanceLy, 0);
  assert.equal(journeyAt(Number.NaN).distanceLy, 0);
  assert.equal(journeyAt(0).distanceLy, 0);
  const andromeda = JOURNEY_ZONES.findIndex(zone => zone.name === 'ANDROMEDA');
  assert.ok(andromeda >= 0);
  assert.equal(journeyAt(andromeda * ZONE_SECONDS).distanceLy, JOURNEY_ZONES[andromeda]!.startLy);
});

test('warp telemetry preserves small solar distances and matches distance derivative', () => {
  const sample = journeyAt(3);
  assert.ok(formatLightYears(sample.distanceLy).startsWith('0.000'));
  assert.notEqual(formatWarpSpeed(sample.speedLy), '0');
  const delta = journeyAt(4).distanceLy - sample.distanceLy;
  assert.ok(Math.abs(delta - sample.speedLy) < 1e-12);
  assert.equal(formatLightYears(2537000), '2,537,000.00');
});

test('steering clamps both edges, difficulty and multiplier cap', () => {
  assert.equal(clampAxis(20, 7), 7);
  assert.equal(clampAxis(-20, 4), -4);
  assert.equal(clampAxis(2, 7), 2);
  assert.equal(speedAtTime(-10), 28);
  assert.ok(speedAtTime(60) > speedAtTime(0));
  assert.equal(speedAtTime(10000), 105);
  assert.equal(multiplierFor(4), 1);
  assert.equal(multiplierFor(5), 2);
  assert.equal(multiplierFor(500), 8);
});

test('best score tolerates missing, corrupted and blocked storage', () => {
  for (const value of [null, 'NaN', '-10', '2.4', 'Infinity']) {
    assert.equal(readBest({ getItem: () => value }), 0);
  }
  assert.equal(readBest({ getItem: () => '12345' }), 12345);
  assert.equal(readBest({ getItem: () => { throw new Error('blocked'); } }), 0);
});

function fixture() {
  const scene = new THREE.Scene();
  const manager = new ObstacleManager(scene);
  const player = new THREE.Vector3();
  const root = scene.getObjectByName('pooled-obstacles');
  assert.ok(root);
  return { manager, player, root };
}

test('launch grace period, pooled reset, and menu-to-flight transition are safe', () => {
  const { manager, player, root } = fixture();
  manager.update(1, 28, null);
  assert.ok(root.children.some(child => child.visible));
  assert.equal(manager.update(0.5, 28, player).crashed, false);
  assert.equal(root.children.filter(child => child.visible).length, 0);
  manager.update(1.4, 28, player);
  assert.equal(root.children.filter(child => child.visible).length, 0);
  manager.update(1, 28, player);
  assert.ok(root.children.some(child => child.visible));
  const poolSize = root.children.length;
  manager.reset();
  assert.equal(root.children.length, poolSize);
  assert.equal(root.children.filter(child => child.visible).length, 0);
  manager.dispose();
  assert.equal(root.parent, null);
});

test('swept collision catches a hazard passing entirely through the player', () => {
  const { manager, player, root } = fixture();
  manager.update(3, 0, player);
  const hazard = root.children.find(child => child.visible && child.name !== 'core');
  assert.ok(hazard);
  for (const child of root.children) child.position.x = 50;
  hazard.position.set(0, 0, -3);
  assert.equal(manager.update(0.1, 100, player).crashed, true);
  manager.dispose();
});

test('energy is collected once and generous pickup radius does not cause a crash', (context) => {
  context.mock.method(Math, 'random', () => 0.5);
  const { manager, player, root } = fixture();
  let core: THREE.Object3D | undefined;
  for (let i = 0; i < 100 && !core; i++) {
    manager.update(1, 0, player);
    core = root.children.find(child => child.name === 'core' && child.visible);
  }
  assert.ok(core);
  for (const child of root.children) child.position.x = 50;
  core.position.set(1.1, 0, -3);
  const result = manager.update(0.1, 60, player, true);
  assert.equal(result.crashed, false);
  assert.equal(result.pickups.length, 1);
  assert.equal(core.visible, false);
  assert.equal(manager.update(0.1, 60, player).pickups.length, 0);
  manager.dispose();
});
