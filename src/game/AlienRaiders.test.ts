import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AlienRaiders } from './AlienRaiders.ts';
import { ObjectSpawner } from './ObjectSpawner.ts';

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
    update(6);
    update(2);
  assert.equal(craft.position.z, -24);
    assert.equal(lane.visible, false);
    assert.equal(marker.visible, false);
  };
  return { scene, raiders, craft, lane, marker, root, bolts, player, update, hold };
}

test('edge formations and tracking drift stay reachable by straight counterfire', context => {
  const { scene, raiders, root, player } = setup(context);
  const spawner = new ObjectSpawner(scene);
  context.after(() => spawner.dispose());
  const crafts = root.children.filter(child => /^alien-raider(?:-\d+)?$/.test(child.name));
  const hitPosition = new THREE.Vector3();
  const aim = new THREE.Vector3();
  for (let encounter = 0; encounter < 5; encounter++) {
    player.set(encounter % 2 ? -7 : 7, encounter % 2 ? 4 : -4, 0);
    raiders.update(encounter === 0 ? 6 : 7, 43, player, false);
    assert.equal(crafts.filter(craft => craft.visible).length, encounter + 1);
    for (let frame = 0; frame < 120; frame++) {
      for (const craft of crafts.filter(craft => craft.visible)) {
        assert.ok(Math.abs(craft.position.x) <= 7, 'formation must not escape horizontal firing lanes');
        assert.ok(Math.abs(craft.position.y) <= 4, 'formation must not escape vertical firing lanes');
      }
      raiders.update(1 / 60, 43, player, false);
    }
    for (const craft of crafts.filter(craft => craft.visible)) {
      if (!craft.visible) continue;
      player.set(craft.position.x, craft.position.y, 0);
      assert.equal(raiders.aimAt(player, aim), true);
      // Use real straight projectiles, without expanding their hitboxes or adding homing.
      let attempts = 0;
      while (craft.visible && attempts++ < 20) {
        assert.equal(spawner.spawn(player), true);
        spawner.update(1, 0, bounds => {
          if (!raiders.targetIn(bounds, hitPosition)) return false;
          assert.ok(raiders.hit());
          return true;
        });
      }
      assert.equal(craft.visible, false, 'edge craft can be destroyed from a legal player position');
    }
  }
});

test('early approach warns, fires six fixed-lane shots at held-fire cadence, then rests before retargeting', context => {
  const { raiders, craft, lane, marker, bolts, player, update } = setup(context);
  update(5.5);
  assert.equal(raiders.approaching, false);
  update(0.5);
  assert.equal(raiders.approaching, true);
  assert.equal(craft.position.z, -110);
  update(2);
  assert.equal(craft.position.z, -24);
  assert.equal(lane.visible, false);
  assert.equal(marker.visible, false);
  const locked = marker.position.clone();
  player.x = 4;
  assert.equal(update(0.99).fired, false);
  assert.deepEqual(marker.position, locked);
  assert.equal(craft.position.x, 0);
  assert.equal(update(0.01).fired, true);
  assert.equal(lane.visible, false);
  const first = bolts.find(item => item.visible)!;
  const initial = first.position.clone();
  assert.equal(update(0.5).fired, true);
  assert.equal(bolts.filter(item => item.visible).length, 5);
  assert.ok(Math.abs(first.position.distanceTo(initial) - 9) < 1e-8);
  assert.equal(craft.position.x, 0, 'saucer freezes for the entire burst');
  assert.equal(update(0.1).fired, true);
  assert.equal(bolts.filter(item => item.visible).length, 6);
  assert.ok(bolts.filter(item => item.visible).every(item => item.position.x === 0));
  assert.equal(update(1.59).fired, false, 'recovery contains no new shots');
  assert.equal(update(0.01).fired, false);
  assert.equal(lane.visible, false);
  assert.equal(marker.visible, false);
  assert.equal(marker.position.x, 4, 'next burst locks the updated target without showing a trajectory');
  assert.equal(update(0.99).fired, false);
  const next = update(0.01);
  assert.equal(next.fired, true);
  assert.equal(next.shotHit, false, 'moving away from the announced lane dodges the burst');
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
  update(1.6);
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
  update(6);
  assert.equal(craft.position.z, -110);
  assert.equal(update(2).collided, true);
  assert.equal(craft.visible, false);
});

test('counterfire queries are non-damaging, repeated hits destroy only the targeted craft', context => {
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
  assert.equal(raiders.hit(), null);
  for (let hit = 0; hit < 4; hit++) {
    assert.equal(raiders.targetIn(bounds, position), true);
    const result = raiders.hit();
    assert.ok(result);
    assert.equal(result.destroyed, hit === 3);
  }
  assert.equal(raiders.hit(), null);
  assert.equal(raiders.targetIn(bounds, position), false);
  assert.equal(raiders.aimAt(new THREE.Vector3(), position), false);
  assert.equal(raiders.approaching, true, 'outgoing bolts remain after the ship is destroyed');
  assert.ok(bolts.some(bolt => bolt.visible));
  update(4);
  assert.equal(bolts.some(bolt => bolt.visible), true, 'outgoing bolts keep flying after their source is destroyed');
  assert.ok(raiders.approaching);
});

test('blocked encounters count down without spawning and resume promptly without a backlog', context => {
  const { raiders, craft, root, player } = setup(context);
  raiders.update(4, 43, player, false, false);
  assert.equal(craft.visible, false);
  raiders.update(1.9, 43, player, false);
  assert.equal(craft.visible, false);
  raiders.update(0.1, 43, player, false);
  assert.equal(craft.visible, true);
  raiders.escape();
  for (let frame = 0; frame < 600; frame++) raiders.update(0.05, 43, player, false, false);
  assert.equal(raiders.approaching, false);
  for (const dt of [0, -1, NaN, Infinity]) raiders.update(dt, 43, player, false);
  assert.equal(craft.visible, false);
  raiders.update(0.01, 43, player, false);
  assert.equal(root.children.filter(child => /^alien-raider(?:-\d+)?$/.test(child.name) && child.visible).length, 2);
  assert.equal(craft.visible, true);
  raiders.reset();
  raiders.update(5.9, 43, player, false);
  assert.equal(craft.visible, false);
  raiders.update(0.1, 43, player, false);
  assert.equal(craft.visible, true);
});

test('zero warp slices are inert; active warp clears shots once and counts cooldown without spawning', context => {
  const { update, raiders, craft, bolts } = setup(context);
  update(6);
  assert.equal(craft.visible, true);
  assert.deepEqual(update(0, true), quiet);
  assert.equal(craft.visible, true);
  update(3);
  assert.ok(bolts.some(bolt => bolt.visible));
  for (let frame = 0; frame < 60; frame++) assert.deepEqual(update(0.05, true), quiet);
  assert.equal(raiders.approaching, false);
  assert.ok(bolts.every(bolt => !bolt.visible));
  update(6.9);
  assert.equal(craft.visible, false);
  update(0.1);
  assert.equal(craft.visible, true);
  raiders.escape();
  update(100, true);
  assert.equal(craft.visible, false);
  update(0.01);
  assert.equal(craft.visible, true);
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
    assert.ok(bolts.filter(bolt => bolt.visible).length <= 24);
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
  update(5.9);
  assert.equal(craft.visible, false);
  update(0.1);
  assert.equal(craft.visible, true);
  raiders.update(Number.MAX_VALUE, Infinity, player, false);
  assert.ok(craft.position.toArray().every(Number.isFinite));
  assert.ok(bolts.every(bolt => bolt.position.toArray().every(Number.isFinite)));
});

test('burst timing is frame-independent and zero-time updates do not fire extra shots', context => {
  const coarse = setup(context);
  const fine = setup(context);
  coarse.hold();
  fine.hold();
  coarse.player.x = fine.player.x = 4;
  coarse.update(1.6);
  for (let i = 0; i < 160; i++) fine.update(0.01);
  const coarseBolts = coarse.bolts.filter(bolt => bolt.visible);
  const fineBolts = fine.bolts.filter(bolt => bolt.visible);
  assert.equal(coarseBolts.length, 6);
  assert.equal(fineBolts.length, 6);
  for (let i = 0; i < 6; i++) assert.ok(coarseBolts[i]!.position.distanceTo(fineBolts[i]!.position) < 1e-8);
  const positions = fineBolts.map(bolt => bolt.position.clone());
  for (let i = 0; i < 10; i++) assert.deepEqual(fine.update(0), quiet);
  assert.deepEqual(fineBolts.map(bolt => bolt.position), positions);
  fine.raiders.reset();
  fine.hold();
  fine.update(1);
  assert.equal(fine.bolts.filter(bolt => bolt.visible).length, 1, 'retry starts a fresh burst, not leftover shots');
});

test('held player fire stops a bursting raider, clearing its entire volley exactly once', context => {
  const { scene, raiders, hold, update, player, craft, bolts } = setup(context);
  const spawner = new ObjectSpawner(scene);
  context.after(() => spawner.dispose());
  hold();
  update(1.24);
  assert.equal(bolts.filter(bolt => bolt.visible).length, 3);
  let hits = 0;
  let defeated = 0;
  const target = new THREE.Vector3();
  for (let i = 0; i < 100; i++) {
    spawner.spawn(player);
    spawner.update(0.02, 0, bounds => {
      if (!raiders.targetIn(bounds, target)) return false;
      hits++;
      if (raiders.hit()) defeated++;
      return true;
    });
    update(0.02);
  }
  assert.equal(hits, 3);
  assert.equal(defeated, 1);
  assert.equal(raiders.hullRemaining, 0);
  assert.equal(craft.visible, false);
  assert.equal(raiders.approaching, false);
  assert.ok(bolts.every(bolt => !bolt.visible));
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
  assert.equal(raiders.hit(), null);
  assert.equal(raiders.targetIn(new THREE.Box3(), new THREE.Vector3()), false);
  assert.deepEqual(scene.children, [unrelated]);
  assert.equal(releases.size, resources.size);
  assert.ok([...releases.values()].every(count => count === 1));
});

test('ships move independently and destroying one preserves the others and their fired bolts', context => {
  const { scene, raiders, player, update, bolts } = setup(context);
  player.z = 1000;
  update(6);
  update(2);
  const crafts = Array.from({ length: 5 }, (_, index) => scene.getObjectByName(index === 0 ? 'alien-raider' : `alien-raider-${index}`)!);
  const active = crafts.filter(craft => craft.visible);
  assert.equal(active.length, 3);
  const initial = active.map(craft => craft.position.clone());
  assert.ok(new Set(initial.map(position => position.x.toFixed(2))).size > 1);
  update(1);
  const activeBolts = bolts.filter(bolt => bolt.visible);
  assert.ok(activeBolts.length > 1);
  const projectileMeshes = activeBolts[0]!.children.filter(child => child instanceof THREE.Mesh);
  assert.ok(projectileMeshes.some(child => child.name === 'alien-bolt-hull'));
  assert.ok(projectileMeshes.some(child => child.name.endsWith('wing')));
  assert.ok(new Set(activeBolts.map(bolt => ((bolt.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.getHex())).size > 1);
  const bolt = activeBolts[0]!;
  const boltPosition = bolt.position.clone();
  const target = new THREE.Vector3();
  const killCraft = active[1]!;
  for (let hit = 0; hit < 4; hit++) {
    const bounds = new THREE.Box3().setFromCenterAndSize(killCraft.position, new THREE.Vector3(3, 3, 3));
    assert.equal(raiders.targetIn(bounds, target), true);
    assert.deepEqual(target, killCraft.position);
    const result = raiders.hit();
    assert.ok(result);
    assert.equal(result.destroyed, hit === 3);
    if (result.destroyed) {
      assert.notEqual(raiders.targetIn(bounds, target), true);
    } else {
      assert.equal(raiders.targetIn(bounds, target), true);
    }
  }
  assert.equal(killCraft.visible, false);
  assert.equal(active[0]!.visible, true);
  assert.equal(active[2]!.visible, true);
  assert.equal(bolt.visible, true);
  assert.ok(Math.abs(active[0]!.position.x - active[2]!.position.x) > 1);
  update(0.1);
  assert.notDeepEqual(bolt.position, boltPosition);
});

test('encounter groups begin with multiple ships, stay within five and rotate through distinct craft looks', context => {
  const { scene, raiders, player, update } = setup(context);
  player.z = 1000;
  const crafts = Array.from({ length: 5 }, (_, index) => scene.getObjectByName(index === 0 ? 'alien-raider' : `alien-raider-${index}`)!);
  const counts: number[] = [];
  for (let encounter = 0; encounter < 5; encounter++) {
    update(encounter === 0 ? 6 : 28.2);
    const count = crafts.filter(craft => craft.visible).length;
    counts.push(count);
    assert.ok(count >= 1 && count <= 5);
    assert.equal(raiders.hullRemaining, raiders.maxHull);
    update(2);
  }
  assert.deepEqual(counts, [3, 4, 5, 1, 2]);
  const looks = crafts.map(craft => {
    const hull = craft.children.find(child => child instanceof THREE.Mesh)! as THREE.Mesh;
    return [
      (hull.material as THREE.MeshStandardMaterial).color.getHex(),
      hull.scale.y,
      hull.scale.z,
    ].join(':');
  });
  assert.equal(new Set(looks).size, 5, 'each craft has a distinct hull palette or silhouette');
});
