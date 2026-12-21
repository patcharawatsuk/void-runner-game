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
  private cursor = 0;
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.reset();
  }

  burst(position: THREE.Vector3, crash = false, tint?: THREE.ColorRepresentation): void {
    if (this.disposed) return;
    const color = new THREE.Color(tint ?? (crash ? 0xff8050 : 0xc7ff5e));
    const count = crash ? 42 : 24;
    for (let n = 0; n < count; n++) {
      const index = this.cursor++ % this.count;
      const offset = index * 3;
      this.positions.set([position.x, position.y, position.z], offset);
      for (let axis = 0; axis < 3; axis++) this.velocities[offset + axis] = (Math.random() - 0.5) * (crash ? 10 : 7);
      this.colors.set([color.r, color.g, color.b], offset);
      this.life[index] = 0.35 + Math.random() * 0.5;
    }
    this.geometry.getAttribute('color').needsUpdate = true;
  }

  update(dt: number): void {
    for (let i = 0; i < this.count; i++) {
      const life = this.life[i] ?? 0;
      if (life <= 0) continue;
      this.life[i] = life - dt;
      for (let axis = 0; axis < 3; axis++) {
        const offset = i * 3 + axis;
        this.positions[offset] = (this.positions[offset] ?? 0) + (this.velocities[offset] ?? 0) * dt;
        this.colors[offset] = (this.colors[offset] ?? 0) * Math.exp(-dt * 2);
      }
      if ((this.life[i] ?? 0) <= 0) this.positions[i * 3 + 2] = 1000;
    }
    this.geometry.getAttribute('position').needsUpdate = true;
    this.geometry.getAttribute('color').needsUpdate = true;
  }

  reset(): void {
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
