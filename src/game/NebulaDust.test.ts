import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { NebulaDust } from './NebulaDust.ts';

function setup(reducedMotion = false) {
  const scene = new THREE.Scene();
  const dust = new NebulaDust(scene, reducedMotion);
  const mesh = scene.getObjectByName('nebula-dust') as THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  const positions = mesh.geometry.getAttribute('dustPosition').array as Float32Array;
  const opacity = mesh.geometry.getAttribute('dustOpacity').array as Float32Array;
  return { scene, dust, mesh, positions, opacity };
}

function advance(dust: NebulaDust, seconds: number, speed = 28, player = new THREE.Vector3()) {
  for (let frame = 0; frame < Math.round(seconds * 60); frame++) dust.update(1 / 60, speed, player);
}

test('quiet gaps skip GPU uploads without delaying the next dust pocket', () => {
  const { dust, mesh } = setup();
  const position = mesh.geometry.getAttribute('dustPosition') as THREE.InstancedBufferAttribute;
  const opacity = mesh.geometry.getAttribute('dustOpacity') as THREE.InstancedBufferAttribute;
  const initialPosition = position.version;
  const initialOpacity = opacity.version;
  advance(dust, 0.5);
  assert.equal(position.version, initialPosition);
  assert.equal(opacity.version, initialOpacity);
  advance(dust, 1);
  assert.equal(mesh.visible, true);
  assert.ok(position.version > initialPosition);
  advance(dust, 5);
  const expiredPosition = position.version;
  const expiredOpacity = opacity.version;
  advance(dust, 0.5);
  assert.equal(position.version, expiredPosition);
  assert.equal(opacity.version, expiredOpacity);
  dust.dispose();
});

test('first pocket is early, later pockets leave quiet gaps and reuse bounded buffers', () => {
  const { dust, mesh, positions, opacity } = setup();
  assert.equal(mesh.visible, false);
  advance(dust, 1.5);
  assert.ok(opacity.some(value => value > 0));
  assert.ok(positions.some(value => value < -10));
  advance(dust, 5);
  assert.equal(mesh.visible, false);
  assert.ok(opacity.every(value => value === 0));
  let pockets = 1;
  let previouslyVisible = false;
  for (let frame = 0; frame < 60 * 60; frame++) {
    dust.update(1 / 60, 28, new THREE.Vector3());
    if (mesh.visible && !previouslyVisible) pockets++;
    previouslyVisible = mesh.visible;
  }
  assert.ok(pockets >= 5 && pockets <= 10);
  assert.equal(mesh.geometry.getAttribute('dustPosition').array, positions);
  assert.equal(mesh.geometry.getAttribute('dustOpacity').array, opacity);
  assert.ok(mesh.geometry.instanceCount <= 192);
  dust.dispose();
});

test('speed advances dust toward camera and nearby player creates a localized persistent wake', () => {
  const near = setup();
  const far = setup();
  const fast = setup();
  const player = new THREE.Vector3();
  for (const system of [near, far, fast]) {
    advance(system.dust, 1);
    system.positions.set([1, 0, -2], 0);
    system.positions.set([12, 0, -2], 3);
  }
  const distantPlayer = new THREE.Vector3(100, 100, 0);
  for (let i = 0; i < 12; i++) {
    near.dust.update(1 / 60, 0, player);
    far.dust.update(1 / 60, 0, distantPlayer);
    fast.dust.update(1 / 60, 20, distantPlayer);
  }
  assert.ok(near.positions[0]! > far.positions[0]! + 0.15);
  assert.ok(near.positions[2]! > far.positions[2]!);
  assert.equal(near.positions[3], far.positions[3]);
  assert.ok(Math.abs(fast.positions[2]! - far.positions[2]! - 4) < 0.0001);
  const before = near.positions[0]!;
  near.dust.update(1 / 60, 0, distantPlayer);
  assert.ok(near.positions[0]! > before);
  for (const system of [near, far, fast]) system.dust.dispose();
});

test('reduced motion lowers density/opacity and clears dust before it passes the ship', () => {
  const normal = setup();
  const reduced = setup(true);
  advance(normal.dust, 1.5, 0);
  advance(reduced.dust, 1.5, 0);
  assert.ok(reduced.opacity.filter(value => value > 0).length < normal.opacity.filter(value => value > 0).length);
  assert.ok(Math.max(...reduced.opacity) < Math.max(...normal.opacity));
  for (const system of [normal, reduced]) {
    system.positions.set([1, 0, 0], 0);
    system.dust.update(1 / 60, 0, new THREE.Vector3());
  }
  assert.equal(reduced.opacity[0], 0);
  assert.ok(normal.opacity[0]! > 0);
  assert.ok(reduced.mesh.material.uniforms.closeFade!.value > normal.mesh.material.uniforms.closeFade!.value);
  normal.dust.dispose();
  reduced.dust.dispose();
});

test('invalid inputs are inert, invalid speed stops travel, and huge dt is bounded', () => {
  const system = setup();
  advance(system.dust, 1);
  const before = system.positions.slice();
  const player = new THREE.Vector3();
  for (const dt of [0, -1, NaN, Infinity]) system.dust.update(dt, 28, player);
  system.dust.update(1 / 60, 28, new THREE.Vector3(NaN, 0, 0));
  assert.deepEqual(system.positions, before);
  const stopped = setup();
  advance(stopped.dust, 1);
  system.dust.update(1 / 60, NaN, player);
  stopped.dust.update(1 / 60, 0, player);
  assert.deepEqual(system.positions, stopped.positions);
  system.dust.update(Number.MAX_VALUE, 28, player);
  stopped.dust.update(0.1, 28, player);
  assert.deepEqual(system.positions, stopped.positions);
  system.dust.update(0.1, Number.MAX_VALUE, player);
  assert.ok(system.positions.every(Number.isFinite));
  assert.ok(system.opacity.every(Number.isFinite));
  system.dust.dispose();
  stopped.dust.dispose();
});

test('reset clears and replays dust without consuming gameplay random numbers', context => {
  const { dust, mesh, positions, opacity } = setup();
  context.mock.method(Math, 'random', () => { throw new Error('Unexpected gameplay RNG use'); });
  advance(dust, 1.5);
  const before = positions.slice();
  const beforeOpacity = opacity.slice();
  dust.reset();
  assert.equal(mesh.visible, false);
  assert.ok(opacity.every(value => value === 0));
  advance(dust, 1.5);
  assert.deepEqual(positions, before);
  assert.deepEqual(opacity, beforeOpacity);
  dust.dispose();
});

test('dispose releases owned resources once, detaches and makes update/reset inert', () => {
  const { scene, dust, mesh, positions } = setup();
  const unrelated = new THREE.Group();
  scene.add(unrelated);
  let geometryDisposals = 0;
  let materialDisposals = 0;
  mesh.geometry.addEventListener('dispose', () => geometryDisposals++);
  mesh.material.addEventListener('dispose', () => materialDisposals++);
  advance(dust, 1);
  dust.dispose();
  const after = positions.slice();
  dust.dispose();
  dust.reset();
  advance(dust, 15);
  assert.deepEqual(scene.children, [unrelated]);
  assert.equal(geometryDisposals, 1);
  assert.equal(materialDisposals, 1);
  assert.deepEqual(positions, after);
  assert.equal(mesh.visible, false);
});
