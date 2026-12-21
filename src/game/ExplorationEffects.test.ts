import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ExplorationEffects } from './ExplorationEffects.ts';

function setup(reducedMotion = false, context?: { after: (callback: () => void) => void }) {
  const scene = new THREE.Scene();
  const effects = new ExplorationEffects(scene, reducedMotion);
  context?.after(() => effects.dispose());
  const warp = scene.children[0]!.children[0]!;
  return { scene, effects, warp };
}

test('warp visual surrounds the ship with animated energy rings and speed streaks', context => {
  const { effects, warp } = setup(false, context);
  const position = new THREE.Vector3(3, -2, 1);
  effects.update(0.2, true, position);
  assert.equal(warp.visible, true);
  assert.deepEqual(warp.position, position);
  assert.ok(warp.children.filter(child => child.name.startsWith('warp-energy-ring-') && child.visible).length >= 1);
  const rings = warp.children.filter(child => child instanceof THREE.Mesh && child.scale.x > 1.9);
  assert.ok(rings.length >= 1);
  effects.update(0, false, position);
  assert.equal(warp.visible, false);
});

test('warp creates a brief expanding sonic-boom cone and shock ring', context => {
  const { effects, warp } = setup(false, context);
  effects.update(0, true, new THREE.Vector3());
  const boom = warp.getObjectByName('warp-sonic-boom') as THREE.Mesh;
  const edge = warp.getObjectByName('warp-sonic-boom-edge') as THREE.Mesh;
  assert.ok(boom && edge);
  assert.equal(boom.visible, true);
  assert.equal(edge.visible, true);
  assert.equal((boom.material as THREE.MeshBasicMaterial).color.getHex(), 0x83b7c8);
  const initialScale = edge.scale.x;
  effects.update(0.3, true, new THREE.Vector3());
  assert.ok(edge.scale.x > initialScale);
  assert.ok((edge.material as THREE.MeshBasicMaterial).opacity > 0);
  effects.update(0.4, true, new THREE.Vector3());
  assert.equal(boom.visible, false);
  assert.equal(edge.visible, false);
});

test('reduced-motion warp keeps a static shield without animated lines', context => {
  const { effects, warp } = setup(true, context);
  effects.update(0.5, true, new THREE.Vector3());
  assert.equal(warp.visible, true);
  assert.equal(warp.children.filter(child => child instanceof THREE.LineSegments && child.visible).length, 0);
  assert.equal(warp.children.filter(child => child.name === 'warp-shield' || child.name === 'warp-inner-shield').length, 2);
});

test('reset hides all warp visuals and dispose detaches the effect root', context => {
  const { scene, effects, warp } = setup(false, context);
  effects.update(0.5, true, new THREE.Vector3());
  effects.reset();
  assert.equal(warp.visible, false);
  assert.ok(warp.children.every(child => !child.visible));
  effects.dispose();
  assert.equal(scene.children.length, 0);
  effects.update(1, true, new THREE.Vector3());
  assert.equal(warp.visible, false);
});
