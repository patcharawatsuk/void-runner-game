import * as THREE from 'three';

export type DebrisKind = 'asteroid' | 'ice' | 'comet' | 'metal';
export interface DebrisImpact { kind: DebrisKind; scale: number; destroyed?: boolean; health?: number; maxHealth?: number; canSplit?: boolean; fragments?: THREE.Vector3[] }

export class DebrisEffects {
  private readonly root = new THREE.Group();
  private readonly geometry = new THREE.TetrahedronGeometry(1);
  private readonly texture: THREE.DataTexture;
  private readonly fragments: { mesh: THREE.Mesh<THREE.TetrahedronGeometry, THREE.MeshStandardMaterial>; velocity: THREE.Vector3; spin: THREE.Vector3; life: number; duration: number; size: number }[] = [];
  private readonly clouds: { sprite: THREE.Sprite; velocity: THREE.Vector3; life: number; duration: number; size: number }[] = [];
  private cursor = 0;
  private cloudCursor = 0;
  private seed = 731;
  private disposed = false;
  private readonly reducedMotion: boolean;

  constructor(scene: THREE.Scene, reducedMotion = false) {
    this.reducedMotion = reducedMotion;
    this.root.name = 'obstacle-debris';
    const pixels = new Uint8Array(32 * 32 * 4);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const radius = Math.hypot((x - 15.5) / 15.5, (y - 15.5) / 15.5);
        const offset = (y * 32 + x) * 4;
        pixels.set([255, 255, 255, Math.round(Math.max(0, 1 - radius) ** 2 * 255)], offset);
      }
    }
    this.texture = new THREE.DataTexture(pixels, 32, 32);
    this.texture.needsUpdate = true;
    for (let i = 0; i < 96; i++) {
      const mesh = new THREE.Mesh(this.geometry, new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, flatShading: true }));
      mesh.visible = false;
      this.root.add(mesh);
      this.fragments.push({ mesh, velocity: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0, duration: 1, size: 1 });
    }
    for (let i = 0; i < 24; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texture, transparent: true, depthWrite: false }));
      sprite.visible = false;
      this.root.add(sprite);
      this.clouds.push({ sprite, velocity: new THREE.Vector3(), life: 0, duration: 1, size: 1 });
    }
    scene.add(this.root);
  }

  private random(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  burst(position: THREE.Vector3, impact: DebrisImpact): void {
    if (this.disposed) return;
    const icy = impact.kind === 'ice';
    const metal = impact.kind === 'metal';
    const size = Number.isFinite(impact.scale) ? THREE.MathUtils.clamp(impact.scale, 0.3, 3) : 1;
    const color = metal ? 0xa9bed1 : icy ? 0xb5e8f5 : impact.kind === 'comet' ? 0x8babb6 : 0x9b8772;
    const damaged = impact.destroyed === false && impact.health !== undefined;
    const healthFraction = impact.health !== undefined && impact.maxHealth
      ? Math.max(0, Math.min(1, impact.health / impact.maxHealth))
      : 0;
    const damageRatio = 1 - healthFraction;
    const fragmentCount = this.reducedMotion ? 10 : damaged ? Math.round(5 + damageRatio * 9) : 22;
    const sizeMultiplier = damaged ? 0.35 + damageRatio * 0.25 : 1;
    if (impact.fragments?.length) {
      for (const point of impact.fragments) {
        const fragment = this.fragments[this.cursor++ % this.fragments.length]!;
        fragment.duration = fragment.life = 1.1 + this.random() * 0.7;
        fragment.size = Math.max(0.3, size) * (0.18 + this.random() * 0.12);
        fragment.mesh.position.copy(point);
        fragment.mesh.scale.setScalar(fragment.size);
        fragment.mesh.rotation.set(this.random() * 6, this.random() * 6, this.random() * 6);
        fragment.mesh.material.color.setHex(color);
        fragment.mesh.material.roughness = metal ? 0.35 : icy ? 0.2 : 0.95;
        fragment.mesh.material.metalness = metal ? 0.8 : 0;
        fragment.mesh.material.opacity = 1;
        fragment.mesh.visible = true;
        fragment.velocity.set(this.random() - 0.5, this.random() - 0.5, this.random() - 0.5).normalize().multiplyScalar(1.2 + this.random() * 2.5);
        fragment.spin.set(this.random() - 0.5, this.random() - 0.5, this.random() - 0.5).multiplyScalar(7);
      }
    } else {
      for (let i = 0; i < fragmentCount; i++) {
        const fragment = this.fragments[this.cursor++ % this.fragments.length]!;
        fragment.duration = fragment.life = 0.85 + this.random() * 0.9;
        fragment.size = size * sizeMultiplier * (0.06 + this.random() ** 2 * (damaged ? 0.18 : 0.3));
        fragment.mesh.position.copy(position);
        fragment.mesh.scale.set(fragment.size, fragment.size * (icy ? 0.3 : 0.7), fragment.size * 1.4);
        fragment.mesh.material.color.setHex(color).multiplyScalar(0.65 + this.random() * 0.5);
        fragment.mesh.material.roughness = metal ? 0.35 : icy ? 0.2 : 0.95;
        fragment.mesh.material.metalness = metal ? 0.8 : 0;
        fragment.mesh.material.opacity = 1;
        fragment.mesh.visible = true;
        fragment.velocity.set(this.random() - 0.5, this.random() - 0.5, this.random() - 0.5).normalize().multiplyScalar((damaged ? 1.2 : 2) + this.random() * (damaged ? 2.5 : 7) * (this.reducedMotion ? 0.5 : 1));
        fragment.spin.set(this.random() - 0.5, this.random() - 0.5, this.random() - 0.5).multiplyScalar(10);
      }
    }
    for (let i = 0; i < (this.reducedMotion ? 2 : 4); i++) {
      const cloud = this.clouds[this.cloudCursor++ % this.clouds.length]!;
      cloud.duration = cloud.life = 0.7 + this.random() * 0.6;
      cloud.size = size * (1.6 + this.random());
      cloud.sprite.position.copy(position);
      cloud.sprite.scale.setScalar(cloud.size);
      cloud.sprite.material.color.setHex(color);
      cloud.sprite.material.opacity = 0.32;
      cloud.sprite.material.rotation = this.random() * Math.PI * 2;
      cloud.sprite.visible = true;
      cloud.velocity.set(this.random() - 0.5, this.random() - 0.5, this.random() - 0.5).multiplyScalar(2);
    }
  }

  update(dt: number, speed: number): void {
    if (this.disposed || !Number.isFinite(dt) || dt <= 0) return;
    const travel = (Number.isFinite(speed) ? Math.max(0, speed) : 0) * dt;
    for (const fragment of this.fragments) {
      if (fragment.life <= 0) continue;
      fragment.life = Math.max(0, fragment.life - dt);
      fragment.mesh.visible = fragment.life > 0;
      fragment.mesh.position.addScaledVector(fragment.velocity, dt);
      fragment.mesh.position.z += travel;
      fragment.mesh.rotation.x += fragment.spin.x * dt;
      fragment.mesh.rotation.y += fragment.spin.y * dt;
      fragment.mesh.rotation.z += fragment.spin.z * dt;
      fragment.mesh.material.opacity = Math.min(1, fragment.life / 0.4);
    }
    for (const cloud of this.clouds) {
      if (cloud.life <= 0) continue;
      cloud.life = Math.max(0, cloud.life - dt);
      cloud.sprite.visible = cloud.life > 0;
      cloud.sprite.position.addScaledVector(cloud.velocity, dt);
      cloud.sprite.position.z += travel;
      const age = 1 - cloud.life / cloud.duration;
      cloud.sprite.scale.setScalar(cloud.size * (1 + age * 2));
      cloud.sprite.material.opacity = 0.32 * (1 - age) ** 2;
    }
  }

  reset(): void {
    for (const fragment of this.fragments) { fragment.life = 0; fragment.mesh.visible = false; }
    for (const cloud of this.clouds) { cloud.life = 0; cloud.sprite.visible = false; }
    this.cursor = this.cloudCursor = 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.removeFromParent();
    this.geometry.dispose();
    this.texture.dispose();
    for (const fragment of this.fragments) fragment.mesh.material.dispose();
    for (const cloud of this.clouds) cloud.sprite.material.dispose();
    this.root.clear();
  }
}
