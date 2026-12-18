import * as THREE from 'three';

export class ExplorationEffects {
  private readonly root = new THREE.Group();
  private readonly warp = new THREE.Group();
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly materials = new Set<THREE.Material>();
  private readonly pulses: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly reducedMotion: boolean;
  private warpTime = 0;
  private disposed = false;

  constructor(scene: THREE.Scene, reducedMotion: boolean) {
    this.reducedMotion = reducedMotion;
    const shield = this.mesh(new THREE.SphereGeometry(2.3, 24, 16), this.glow(0.045));
    shield.scale.set(1, 0.8, 1.3);
    this.warp.add(shield);
    this.warp.add(this.mesh(new THREE.TorusGeometry(2.3, 0.035, 8, 64), this.glow(0.24)));
    const pulseGeometry = new THREE.TorusGeometry(1, 0.018, 8, 64);
    for (let index = 0; index < 3; index++) {
      const pulse = this.mesh(pulseGeometry, this.glow(0));
      this.pulses.push(pulse);
      this.warp.add(pulse);
    }

    this.root.add(this.warp);
    scene.add(this.root);
    this.reset();
  }

  update(dt: number, warpActive: boolean, playerPosition: THREE.Vector3): void {
    if (this.disposed) return;
    this.warp.visible = warpActive;
    this.warp.position.copy(playerPosition);
    if (!warpActive) {
      this.warpTime = 0;
      return;
    }
    const elapsed = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    if (!this.reducedMotion) this.warpTime = (this.warpTime + elapsed) % 2.4;
    for (let index = 0; index < this.pulses.length; index++) {
      const pulse = this.pulses[index];
      if (!pulse) continue;
      pulse.visible = !this.reducedMotion;
      if (this.reducedMotion) continue;
      const phase = (this.warpTime / 2.4 + index / this.pulses.length) % 1;
      pulse.scale.setScalar(2.3 + phase * 5);
      pulse.position.z = -phase * 10;
      pulse.material.opacity = 0.18 * Math.sin(Math.PI * phase) ** 2;
    }
  }

  reset(): void {
    this.warpTime = 0;
    this.warp.visible = false;
    this.warp.position.set(0, 0, 0);
    for (const pulse of this.pulses) {
      pulse.visible = false;
      pulse.position.set(0, 0, 0);
      pulse.scale.setScalar(1);
      pulse.material.opacity = 0;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.reset();
    this.disposed = true;
    this.root.removeFromParent();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.geometries.clear();
    this.materials.clear();
  }

  private mesh<G extends THREE.BufferGeometry, M extends THREE.Material>(geometry: G, material: M): THREE.Mesh<G, M> {
    this.geometries.add(geometry);
    this.materials.add(material);
    return new THREE.Mesh(geometry, material);
  }

  private glow(opacity: number): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      color: 0x69e9ff,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }
}
