import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { flightView } from './FlightView.ts';

function camera(touch: boolean, aspect: number) {
  const view = flightView(touch, aspect);
  const camera = new THREE.PerspectiveCamera(view.fov, aspect, 0.1, 400);
  camera.position.set(0, view.height, view.depth);
  camera.lookAt(0, 0, -12);
  camera.updateMatrixWorld();
  return camera;
}

test('mobile framing enlarges central ship and approaching objects without cropping flight bounds', () => {
  for (const [width, height] of [[667,320],[844,390],[1024,768],[390,844]]) {
    const aspect = width! / height!;
    const mobile = camera(true, aspect);
    for (const x of [-7.6,7.6]) for (const y of [-4.6,4.6]) {
      const projected = new THREE.Vector3(x,y,0).project(mobile);
      assert.ok(Math.abs(projected.x)<1 && Math.abs(projected.y)<1, `${width}x${height}: ${projected.toArray()}`);
    }
    if (aspect>2) {
      const desktop = camera(false, aspect);
      for (const z of [0,-24,-90]) {
        const size = (c: THREE.Camera) => new THREE.Vector3(1,0,z).project(c).x;
        assert.ok(size(mobile)>size(desktop)*1.1);
      }
    }
  }
});
