import * as THREE from 'three';

const CAPACITY = 192;
const SEED = 0x6d2b79f5;
const LIFETIME = 5;

/** Decorative, world-space dust. Update only during play; reset on menu/restart. */
export class NebulaDust {
  private readonly positions = new Float32Array(CAPACITY * 3);
  private readonly velocities = new Float32Array(CAPACITY * 3);
  private readonly ages = new Float32Array(CAPACITY);
  private readonly opacity = new Float32Array(CAPACITY);
  private readonly sizes = new Float32Array(CAPACITY);
  private readonly colors = new Float32Array(CAPACITY * 3);
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly positionAttribute = new THREE.InstancedBufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage);
  private readonly opacityAttribute = new THREE.InstancedBufferAttribute(this.opacity, 1).setUsage(THREE.DynamicDrawUsage);
  private readonly material: THREE.ShaderMaterial;
  private readonly mesh: THREE.Mesh;
  private readonly reducedMotion: boolean;
  private randomState = SEED;
  private untilPatch = 0.8;
  private active = 0;
  private disposed = false;

  constructor(scene: THREE.Scene, reducedMotion: boolean) {
    this.reducedMotion = reducedMotion;
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute([
      -0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0,
    ], 3));
    this.geometry.setAttribute('dustPosition', this.positionAttribute);
    this.geometry.setAttribute('dustOpacity', this.opacityAttribute);
    this.geometry.setAttribute('dustSize', new THREE.InstancedBufferAttribute(this.sizes, 1));
    this.geometry.setAttribute('dustColor', new THREE.InstancedBufferAttribute(this.colors, 3));
    this.geometry.instanceCount = CAPACITY;
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      toneMapped: false,
      uniforms: { closeFade: { value: reducedMotion ? 20 : 8 } },
      vertexShader: `
        attribute vec3 dustPosition;
        attribute float dustOpacity;
        attribute float dustSize;
        attribute vec3 dustColor;
        uniform float closeFade;
        varying vec2 vDustUv;
        varying vec3 vDustColor;
        varying float vDustOpacity;
        void main() {
          vec4 center = modelViewMatrix * vec4(dustPosition, 1.0);
          vDustUv = position.xy * 2.0;
          vDustColor = dustColor;
          vDustOpacity = dustOpacity * smoothstep(3.0, closeFade, -center.z);
          center.xy += position.xy * dustSize;
          gl_Position = projectionMatrix * center;
        }
      `,
      fragmentShader: `
        varying vec2 vDustUv;
        varying vec3 vDustColor;
        varying float vDustOpacity;
        void main() {
          float radius = dot(vDustUv, vDustUv);
          float soft = exp(-3.0 * radius) * (1.0 - smoothstep(0.45, 1.0, radius));
          float wisps = 0.88 + 0.12 * sin(vDustUv.x * 7.0 + sin(vDustUv.y * 5.0));
          float alpha = vDustOpacity * soft * wisps;
          if (alpha < 0.001) discard;
          gl_FragColor = vec4(vDustColor, alpha);
          #include <colorspace_fragment>
        }
      `,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'nebula-dust';
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.reset();
  }

  /** Invalid dt/player inputs are ignored; stalls are capped at 100 ms, visual speed at 1000. */
  update(dt: number, speed: number, player: THREE.Vector3): void {
    if (this.disposed || !Number.isFinite(dt) || dt <= 0
      || !Number.isFinite(player.x) || !Number.isFinite(player.y) || !Number.isFinite(player.z)) return;
    const hadActive = this.active > 0;
    const elapsed = Math.min(dt, 0.1);
    const flightSpeed = Number.isFinite(speed) ? Math.min(1000, Math.max(0, speed)) : 0;
    // Short bounded steps keep fast-moving dust inside the ship's influence long enough to react.
    const steps = Math.ceil(elapsed * 120);
    const step = elapsed / steps;
    for (let n = 0; n < steps; n++) {
      this.untilPatch -= step;
      if (this.untilPatch <= 0) {
        this.spawnPatch(flightSpeed, player);
        this.untilPatch = 8 + this.random() * 4;
      }
      if (this.active > 0) this.advance(step, flightSpeed, player);
    }
    this.mesh.visible = this.active > 0;
    if (hadActive || this.active > 0) {
      this.positionAttribute.needsUpdate = true;
      this.opacityAttribute.needsUpdate = true;
    }
  }

  /** Clear the pool and replay the early first pocket without touching gameplay randomness. */
  reset(): void {
    if (this.disposed) return;
    this.randomState = SEED;
    this.untilPatch = 0.8;
    this.active = 0;
    this.ages.fill(-1);
    this.opacity.fill(0);
    this.positions.fill(0);
    this.velocities.fill(0);
    this.positionAttribute.needsUpdate = true;
    this.opacityAttribute.needsUpdate = true;
    this.mesh.visible = false;
  }

  dispose(): void {
    if (this.disposed) return;
    this.reset();
    this.disposed = true;
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }

  private random(): number {
    let state = this.randomState;
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    this.randomState = state >>> 0;
    return this.randomState / 4294967296;
  }

  private spawnPatch(speed: number, player: THREE.Vector3): void {
    const count = this.reducedMotion ? 72 : 144;
    const centerX = player.x + (this.random() - 0.5) * 4;
    const centerY = player.y + (this.random() - 0.5) * 3;
    const centerZ = player.z - 30 - Math.min(speed * 0.65, 90);
    for (let i = 0; i < count; i++) {
      const offset = i * 3;
      const angle = this.random() * Math.PI * 2;
      const radius = Math.sqrt(this.random());
      this.positions[offset] = centerX + Math.cos(angle) * radius * 10;
      this.positions[offset + 1] = centerY + Math.sin(angle) * radius * 6;
      this.positions[offset + 2] = centerZ + (this.random() - 0.5) * 24;
      this.velocities[offset] = (this.random() - 0.5) * 0.25;
      this.velocities[offset + 1] = (this.random() - 0.5) * 0.2;
      this.velocities[offset + 2] = 0;
      this.ages[i] = 0;
      this.opacity[i] = 0;
      this.sizes[i] = 0.7 + this.random() * 1.8;
      const tint = this.random();
      this.colors[offset] = 0.22 + tint * 0.12;
      this.colors[offset + 1] = 0.34 - tint * 0.08;
      this.colors[offset + 2] = 0.42;
    }
    this.active = count;
    this.geometry.getAttribute('dustSize').needsUpdate = true;
    this.geometry.getAttribute('dustColor').needsUpdate = true;
  }

  private advance(dt: number, speed: number, player: THREE.Vector3): void {
    const drag = Math.exp(-dt * 1.8);
    const strength = this.reducedMotion ? 0.35 : 1;
    let active = 0;
    for (let i = 0; i < CAPACITY; i++) {
      if (this.ages[i]! < 0) continue;
      const age = this.ages[i]! + dt;
      const offset = i * 3;
      let dx = this.positions[offset]! - player.x;
      let dy = this.positions[offset + 1]! - player.y;
      const dz = this.positions[offset + 2]! - player.z;
      const nearEnd = this.reducedMotion ? -1 : 10;
      if (age >= LIFETIME || dz >= nearEnd) {
        this.ages[i] = -1;
        this.opacity[i] = 0;
        continue;
      }
      this.ages[i] = age;
      active++;
      let radius = Math.hypot(dx, dy);
      if (radius < 4.5 && dz > -12 && dz < 8) {
        // A deterministic direction also clears particles exactly on the ship's centerline.
        if (radius < 0.001) {
          dx = i % 2 === 0 ? 1 : -1;
          dy = 0;
          radius = 1;
        }
        const influence = (1 - radius / 4.5) ** 2 * Math.max(0, 1 - Math.abs(dz + 2) / 10);
        const push = influence * strength * dt;
        this.velocities[offset] = this.velocities[offset]! + (dx * 28 - dy * 4) / radius * push;
        this.velocities[offset + 1] = this.velocities[offset + 1]! + (dy * 28 + dx * 4) / radius * push;
        this.velocities[offset + 2] = this.velocities[offset + 2]! + 9 * push;
      }
      this.velocities[offset] = this.velocities[offset]! * drag;
      this.velocities[offset + 1] = this.velocities[offset + 1]! * drag;
      this.velocities[offset + 2] = this.velocities[offset + 2]! * drag;
      this.positions[offset] = this.positions[offset]! + this.velocities[offset]! * dt;
      this.positions[offset + 1] = this.positions[offset + 1]! + this.velocities[offset + 1]! * dt;
      this.positions[offset + 2] = this.positions[offset + 2]! + (speed + this.velocities[offset + 2]!) * dt;
      const nearFade = THREE.MathUtils.clamp((nearEnd - (this.positions[offset + 2]! - player.z)) / 7, 0, 1);
      const fade = Math.min(1, age / 0.6, (LIFETIME - age) / 0.8) * nearFade;
      this.opacity[i] = fade * (this.reducedMotion ? 0.065 : 0.12);
    }
    this.active = active;
  }
}
