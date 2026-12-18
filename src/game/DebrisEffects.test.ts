import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DebrisEffects } from './DebrisEffects.ts';

test('debris travels with cleared obstacles, fades and reuses its bounded pool', () => {
  const scene = new THREE.Scene();
  const effects = new DebrisEffects(scene);
  const root = scene.getObjectByName('obstacle-debris')!;
  const pool = [...root.children];
  const origin = new THREE.Vector3(1, 2, -30);
  effects.burst(origin, { kind: 'asteroid', scale: 1 });
  const fragment = root.children.find(child => child.visible && child instanceof THREE.Mesh) as THREE.Mesh;
  assert.ok(fragment);
  effects.update(0, 30);
  assert.deepEqual(fragment.position, origin);
  effects.update(0.1, 30);
  assert.ok(fragment.position.z > -28);
  effects.update(3, 30);
  assert.equal(root.children.some(child => child.visible), false);
  for (let i = 0; i < 30; i++) effects.burst(origin, { kind: 'ice', scale: 1.6 });
  assert.deepEqual(root.children, pool);
  effects.reset();
  assert.equal(root.children.some(child => child.visible), false);
  effects.dispose();
  effects.dispose();
  assert.equal(scene.children.length, 0);
});

test('ice uses pale smooth shards while rocks use rough earthy fragments', () => {
  const scene = new THREE.Scene();
  const effects = new DebrisEffects(scene, true);
  const root = scene.getObjectByName('obstacle-debris')!;
  effects.burst(new THREE.Vector3(), { kind: 'ice', scale: 1 });
  const ice = root.children.find(child => child.visible && child instanceof THREE.Mesh) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  assert.ok(ice.material.color.b > ice.material.color.r);
  const iceRoughness = ice.material.roughness;
  effects.reset();
  effects.burst(new THREE.Vector3(), { kind: 'asteroid', scale: 1 });
  const rock = root.children.find(child => child.visible && child instanceof THREE.Mesh) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  assert.ok(rock.material.color.r > rock.material.color.b);
  assert.ok(rock.material.roughness > iceRoughness);
  effects.dispose();
});
