import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ObstacleManager } from './ObstacleManager.ts';

test('mobile enlarges hazard visuals 30% without changing targeting, positions or core size', t => {
  const scene = new THREE.Scene();
  const manager = new ObstacleManager(scene);
  t.after(() => manager.dispose());
  manager.update(0.01, 0, null);
  const root = scene.getObjectByName('pooled-obstacles')!;
  const active = root.children.filter(item => item.visible);
  const scales = active.map(item => item.scale.x);
  const positions = active.map(item => item.position.clone());
  const hit = new THREE.Vector3();
  const bounds = new THREE.Box3();
  const query = () => {
    const results: unknown[] = [];
    for (const item of active) {
      for (let offset = -2; offset <= 2; offset += 0.25) {
        const origin = new THREE.Vector3(item.position.x + offset, item.position.y, 0);
        const aimed = manager.aimAt(origin, hit);
        results.push(aimed ? hit.toArray().map(value => Math.round(value * 1e8)) : null);
        bounds.setFromCenterAndSize(new THREE.Vector3(origin.x, origin.y, item.position.z), new THREE.Vector3(0.1, 0.1, 0.1));
        results.push(manager.targetIn(bounds, hit) ? hit.toArray() : null);
      }
    }
    return results;
  };
  const before = query();
  manager.setMobileVisuals(true);
  active.forEach((item, index) => {
    assert.ok(Math.abs(item.scale.x - scales[index]! * (item.name === 'core' ? 1 : 1.3)) < 1e-10);
    assert.deepEqual(item.position, positions[index]);
  });
  assert.deepEqual(query(), before);
  manager.setMobileVisuals(true);
  manager.setMobileVisuals(false);
  active.forEach((item, index) => assert.equal(item.scale.x, scales[index]));
});

test('field and reset spawns retain mobile presentation without changing collision results', t => {
  t.mock.method(Math, 'random', () => 0.4);
  const scenes = [new THREE.Scene(), new THREE.Scene()];
  const managers = scenes.map(scene => new ObstacleManager(scene));
  t.after(() => managers.forEach(manager => manager.dispose()));
  managers[1]!.setMobileVisuals(true);
  const player = new THREE.Vector3();
  for (const manager of managers) {
    manager.reset();
    manager.update(0.01, 0, player);
    manager.setEncounter('field', 0, 'scatter', 0.42);
    manager.update(3, 0, player);
  }
  const objects = scenes.map(scene => scene.getObjectByName('pooled-obstacles')!.children.filter(item => item.visible));
  objects[0]!.forEach((item, index) => {
    const enlarged = objects[1]![index]!;
    assert.equal(enlarged.name, item.name);
    assert.ok(Math.abs(enlarged.scale.x - item.scale.x * (item.name === 'core' ? 1 : 1.3)) < 1e-10);
  });
  for (let frame = 0; frame < 100; frame++) {
    const normal = managers[0]!.update(0.05, 30, player);
    const mobile = managers[1]!.update(0.05, 30, player);
    assert.equal(mobile.crashed, normal.crashed);
    assert.equal(mobile.nearMisses, normal.nearMisses);
    assert.deepEqual(mobile.pickups, normal.pickups);
  }
});
