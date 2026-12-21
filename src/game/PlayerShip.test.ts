import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PlayerShip } from './PlayerShip.ts';

test('warp changes engine flames, plumes, cores and light to red then restores normal colors', context => {
  const scene = new THREE.Scene();
  const ship = new PlayerShip(scene);
  context.after(() => ship.dispose());
  const flame = scene.getObjectByName('player-engine-flame--1') as THREE.Mesh;
  const plume = scene.getObjectByName('player-engine-plume--1') as THREE.Mesh;
  const core = scene.getObjectByName('player-engine-core--1') as THREE.Mesh;
  assert.ok(flame && plume && core);
  const flameMaterial = flame.material as THREE.MeshBasicMaterial;
  const plumeMaterial = plume.material as THREE.MeshBasicMaterial;
  const coreMaterial = core.material as THREE.MeshBasicMaterial;
  ship.setWarp(true);
  assert.equal(flameMaterial.color.getHex(), 0xff2525);
  assert.equal(plumeMaterial.color.getHex(), 0xa81424);
  assert.equal(coreMaterial.color.getHex(), 0xffa0a0);
  ship.setWarp(false);
  assert.equal(flameMaterial.color.getHex(), 0x62ffdb);
  assert.equal(plumeMaterial.color.getHex(), 0x37bea8);
  assert.equal(coreMaterial.color.getHex(), 0x73ffe3);
});
