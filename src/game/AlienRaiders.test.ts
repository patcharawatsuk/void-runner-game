import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AlienRaiders } from './AlienRaiders.ts';

const quiet = { collided: false, shotHit: false, fired: false };

function setup(context: { after: (callback: () => void) => void }) {
  const scene = new THREE.Scene();
  const raiders = new AlienRaiders(scene);
  context.after(() => raiders.dispose());
  const craft = scene.getObjectByName('alien-raider')!;
  const lane = scene.getObjectByName('raider-warning-lane')!;
  const marker = scene.getObjectByName('raider-warning-target')!;
  const root = scene.getObjectByName('alien-raiders')!;
  const bolts = root.children.filter(child => child.name === 'raider-bolt');
  const player = new THREE.Vector3();
  const update = (dt: number, warping = false) => raiders.update(dt, 43, player, warping);
  const hold = () => {
    update(10);
    update(2);
    assert.equal(craft.position.z, -24);
    assert.equal(lane.visible, true);
  };
  return { scene, raiders, craft, lane, marker, root, bolts, player, update, hold };
}

test('ten-second approach holds ahead, warns for a second and fires slow fixed-lane bolts', context => {
  const { raiders, craft, lane, marker, bolts, player, update } = setup(context);
  update(9.5);
  assert.equal(raiders.approaching, false);
  update(0.5);
  assert.equal(raiders.approaching, true);
  assert.equal(craft.position.z, -110);
  update(2);
  assert.equal(craft.position.z, -24);
  assert.equal(lane.visible, true);
  const locked = marker.position.clone();
  player.x = 4;
  assert.equal(update(0.99).fired, false);
  assert.deepEqual(marker.position, locked);
  assert.equal(craft.position.x, 0, 'saucer freezes while warning to preserve its lane');
  assert.equal(update(0.01).fired, true);
  assert.equal(lane.visible, false);
  const bolt = bolts.find(item => item.visible)!;
  assert.ok(bolt);
  const initial = bolt.position.clone();
  update(0.5);
  assert.ok(Math.abs(bolt.position.distanceTo(initial) - 9) < 1e-8);
  assert.equal(bolt.position.x, 0);
  assert.ok(craft.position.x > 0 && craft.position.x <= 0.325);
  assert.equal(update(1).shotHit, false, 'moving away from the announced lane dodges the shot');
  assert.equal(bolt.position.x, 0, 'projectiles never home');
  assert.equal(update(1.1).fired, true, 'a second attack has its own warning and interval');
});

test('long step sweeps bolts through a stationary player before lifetime recycling', context => {
  const { hold, update, bolts } = setup(context);
  hold();
  update(1);
  assert.equal(bolts.filter(bolt => bolt.visible).length, 1);
  const result = update(5);
  assert.equal(result.shotHit, true);
  assert.equal(result.collided, false);
});

test('a shot emitted within a long update moves only for the remaining time', context => {
  const { hold, update, bolts } = setup(context);
  hold();
  const result = update(1.5);
  assert.equal(result.fired, true);
  assert.equal(result.shotHit, false);
  const bolt = bolts.find(item => item.visible)!;
  assert.ok(Math.abs(bolt.position.z - (-24 + 1.35 + 9)) < 1e-8);
});

test('relative bullet sweep catches a player crossing between disjoint endpoints', context => {
  const { hold, update, player, bolts } = setup(context);
  hold();
  update(1);
  player.set(-4, 0, 0);
  update(0.1);
  const bolt = bolts.find(item => item.visible)!;
  // During this next second the bolt reaches z=0 at t=0.5 while the player crosses x=0.
  bolt.position.set(0, 0, -9);
  player.set(4, 0, 0);
  assert.equal(update(1).shotHit, true);
  assert.equal(bolt.visible, false);
});

test('hull sweep catches a moving player and deactivates exactly once', context => {
  const { hold, update, player, craft, raiders } = setup(context);
  hold();
  player.set(-5, 0, -24);
  update(0.01);
  player.x = 5;
  assert.equal(update(0.2).collided, true);
  assert.equal(craft.visible, false);
  assert.equal(raiders.approaching, false);
  assert.equal(raiders.hit(), false);
  player.x = -5;
  assert.equal(update(1).collided, false);
  update(14.9);
  assert.equal(craft.visible, false, 'collision starts a fresh sixteen-second cooldown');
  update(0.1);
  assert.equal(craft.visible, true);
});

test('moving hull sweeps the player even when both endpoint poses are clear', context => {
  const { update, player, craft } = setup(context);
  player.z = -60;
  update(10);
  assert.equal(craft.position.z, -110);
  assert.equal(update(2).collided, true);
  assert.equal(craft.visible, false);
});

test('counterfire queries are non-damaging, three hits destroy once and clear all shots', context => {
  const { hold, update, raiders, craft, bolts } = setup(context);
  hold();
  update(1);
  assert.ok(bolts.some(bolt => bolt.visible));
  const bounds = new THREE.Box3(new THREE.Vector3(-2, -2, -100), new THREE.Vector3(2, 2, 0));
  const original = bounds.clone();
  const position = new THREE.Vector3();
  for (let i = 0; i < 10; i++) assert.equal(raiders.targetIn(bounds, position), true);
  assert.deepEqual(bounds, original);
  assert.deepEqual(position, craft.position, 'center z is comparable with obstacle center z');
  assert.equal(raiders.aimAt(new THREE.Vector3(), position), true);
  assert.equal(position.z, -22.5);
  position.set(1, 2, 3);
  assert.equal(raiders.aimAt(new THREE.Vector3(5, 0, 0), position), false);
  assert.deepEqual(position, new THREE.Vector3(1, 2, 3));
  assert.equal(raiders.aimAt(new THREE.Vector3(0, 0, -100), position), false);
  assert.equal(raiders.hit(), false);
  assert.equal(raiders.hit(), false);
  assert.equal(raiders.hit(), true);
  assert.equal(raiders.hit(), false);
  assert.equal(raiders.targetIn(bounds, position), false);
  assert.equal(raiders.aimAt(new THREE.Vector3(), position), false);
  assert.equal(raiders.approaching, false);
  assert.ok(bolts.every(bolt => !bolt.visible));
  assert.deepEqual(update(15.9), quiet);
  assert.equal(craft.visible, false);
  update(0.1);
  assert.equal(craft.visible, true);
});

test('zero-duration warp slices are inert; escape clears shots and warp freezes cooldown', context => {
  const { hold, update, raiders, craft, lane, bolts } = setup(context);
  hold();
  assert.deepEqual(update(0, true), quiet);
  assert.equal(craft.visible, true);
  assert.equal(lane.visible, true);
  update(1);
  assert.ok(bolts.some(bolt => bolt.visible));
  raiders.escape();
  assert.equal(raiders.approaching, false);
  assert.equal(craft.visible, false);
  assert.ok(bolts.every(bolt => !bolt.visible));
  for (let i = 0; i < 5; i++) assert.deepEqual(update(100, true), quiet);
  update(15.9);
  assert.equal(craft.visible, false);
  update(0.1);
  assert.equal(craft.visible, true);
  update(2);
  update(1);
  assert.ok(bolts.some(bolt => bolt.visible));
  assert.deepEqual(update(0.01, true), quiet);
  assert.equal(raiders.approaching, false);
  assert.ok(bolts.every(bolt => !bolt.visible));
});

test('encounters eventually depart; remaining bolts keep approaching true and pools stay bounded', context => {
  const { hold, raiders, root, craft, bolts, player, update } = setup(context);
  const children = [...root.children];
  const meshes: THREE.Object3D[] = [];
  root.traverse(object => { if (object instanceof THREE.Mesh) meshes.push(object); });
  hold();
  player.x = 50;
  for (let frame = 0; frame < 15 * 60; frame++) {
    if (frame === 12 * 60) player.y = 100;
    update(1 / 60);
    assert.ok(bolts.filter(bolt => bolt.visible).length <= 8);
  }
  assert.equal(craft.visible, false);
  assert.equal(raiders.approaching, true, 'last bolt outlives departure');
  update(4);
  assert.equal(raiders.approaching, false);
  update(13);
  assert.equal(craft.visible, true);
  assert.deepEqual(root.children, children);
  const after: THREE.Object3D[] = [];
  root.traverse(object => { if (object instanceof THREE.Mesh) after.push(object); });
  assert.deepEqual(after, meshes);
});

test('invalid deltas are inert, reset replays the initial wait, and huge finite steps stay bounded', context => {
  const { hold, update, raiders, craft, player, bolts } = setup(context);
  hold();
  const position = craft.position.clone();
  for (const dt of [0, -1, NaN, Infinity]) {
    assert.deepEqual(update(dt), quiet);
    assert.deepEqual(update(dt, true), quiet);
  }
  assert.deepEqual(craft.position, position);
  assert.equal(craft.visible, true);
  player.x = NaN;
  assert.deepEqual(update(1), quiet);
  player.x = 0;
  raiders.reset();
  raiders.reset();
  assert.equal(raiders.approaching, false);
  assert.ok(bolts.every(bolt => !bolt.visible));
  update(9.9);
  assert.equal(craft.visible, false);
  update(0.1);
  assert.equal(craft.visible, true);
  raiders.update(Number.MAX_VALUE, Infinity, player, false);
  assert.ok(craft.position.toArray().every(Number.isFinite));
  assert.ok(bolts.every(bolt => bolt.position.toArray().every(Number.isFinite)));
});

test('dispose detaches only owned objects, releases shared resources once and is terminal', context => {
  const { scene, raiders, root, update, hold } = setup(context);
  const unrelated = new THREE.Group();
  scene.add(unrelated);
  const resources = new Set<THREE.BufferGeometry | THREE.Material>();
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    resources.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) resources.add(material);
  });
  const releases = new Map<object, number>();
  for (const resource of resources) resource.addEventListener('dispose', () => releases.set(resource, (releases.get(resource) ?? 0) + 1));
  hold();
  update(1);
  raiders.dispose();
  raiders.dispose();
  raiders.reset();
  raiders.escape();
  assert.deepEqual(update(100), quiet);
  assert.equal(raiders.approaching, false);
  assert.equal(raiders.hit(), false);
  assert.equal(raiders.targetIn(new THREE.Box3(), new THREE.Vector3()), false);
  assert.deepEqual(scene.children, [unrelated]);
  assert.equal(releases.size, resources.size);
  assert.ok([...releases.values()].every(count => count === 1));
});
