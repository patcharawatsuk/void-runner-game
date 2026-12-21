import * as THREE from 'three';

export class Particles {
  private readonly count = 240;
  private readonly positions = new Float32Array(this.count * 3);
  private readonly colors = new Float32Array(this.count * 3);
  private readonly velocities = new Float32Array(this.count * 3);
  private readonly life = new Float32Array(this.count);
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material = new THREE.PointsMaterial({ size: 0.15, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  private readonly points: THREE.Points;
  private readonly color = new THREE.Color();
  private active = 0;
  private cursor = 0;
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.reset();
  }

  burst(position: THREE.Vector3, crash = false, tint?: THREE.ColorRepresentation): void {
    if (this.disposed) return;
    const color = this.color.set(tint ?? (crash ? 0xff8050 : 0xc7ff5e));
    const count = crash ? 42 : 24;
    for (let n = 0; n < count; n++) {
      const index = this.cursor++ % this.count;
      const offset = index * 3;
      if (this.life[index]! <= 0) this.active++;
      this.positions[offset] = position.x;
      this.positions[offset + 1] = position.y;
      this.positions[offset + 2] = position.z;
      for (let axis = 0; axis < 3; axis++) this.velocities[offset + axis] = (Math.random() - 0.5) * (crash ? 10 : 7);
      color.toArray(this.colors, offset);
      this.life[index] = 0.35 + Math.random() * 0.5;
    }
    this.points.visible = true;
    this.geometry.getAttribute('position').needsUpdate = true;
    this.geometry.getAttribute('color').needsUpdate = true;
  }

  update(dt: number): void {
    if (this.disposed || this.active === 0 || !Number.isFinite(dt) || dt <= 0) return;
    const fade = Math.exp(-dt * 2);
    for (let i = 0; i < this.count; i++) {
      const life = this.life[i] ?? 0;
      if (life <= 0) continue;
      this.life[i] = life - dt;
      for (let axis = 0; axis < 3; axis++) {
        const offset = i * 3 + axis;
        this.positions[offset] = (this.positions[offset] ?? 0) + (this.velocities[offset] ?? 0) * dt;
        this.colors[offset] = (this.colors[offset] ?? 0) * fade;
      }
      if ((this.life[i] ?? 0) <= 0) {
        this.positions[i * 3 + 2] = 1000;
        this.active--;
      }
    }
    this.points.visible = this.active > 0;
    this.geometry.getAttribute('position').needsUpdate = true;
    this.geometry.getAttribute('color').needsUpdate = true;
  }

  reset(): void {
    this.active = 0;
    this.cursor = 0;
    this.points.visible = false;
    this.life.fill(0);
    this.positions.fill(1000);
    this.geometry.getAttribute('position').needsUpdate = true;
  }

  dispose(): void {
    this.disposed = true;
    this.points.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
