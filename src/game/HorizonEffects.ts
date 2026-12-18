import * as THREE from 'three';

export type HorizonVisualPhase = 'DORMANT' | 'APPROACH' | 'STORM' | 'EXIT';

const TAU = Math.PI * 2;
const UV_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const ACCRETION_FRAGMENT = /* glsl */ `
  uniform float time;
  uniform float strength;
  varying vec2 vUv;
  void main() {
    float swirl = vUv.x * 6.2831853 - time * 0.28;
    float bands = 0.5 + 0.5 * sin(swirl * 5.0 + sin(vUv.y * 6.2831853) * 2.0);
    float filament = pow(0.5 + 0.5 * sin(swirl * 11.0 + vUv.y * 18.0), 4.0);
    vec3 warm = mix(vec3(0.42, 0.065, 0.008), vec3(1.15, 0.53, 0.13), bands);
    gl_FragColor = vec4((warm + filament * vec3(0.24, 0.10, 0.025)) * strength, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
const GAS_FRAGMENT = /* glsl */ `
  uniform float time;
  uniform float strength;
  varying vec2 vUv;
  void main() {
    // Integer angular frequencies keep the cylinder's UV seam continuous.
    float angle = vUv.x * 6.2831853;
    float twist = angle * 3.0 + vUv.y * 17.0 - time * 0.12;
    float gas = 0.5 + 0.5 * sin(twist + sin(angle * 5.0 - vUv.y * 11.0) * 0.8);
    float threads = pow(0.5 + 0.5 * sin(angle * 9.0 + vUv.y * 32.0 - time * 0.2), 6.0);
    vec3 color = mix(vec3(0.006, 0.008, 0.026), vec3(0.065, 0.012, 0.12), gas);
    color += threads * vec3(0.008, 0.025, 0.07);
    gl_FragColor = vec4(color * strength, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
const APERTURE_FRAGMENT = /* glsl */ `
  uniform float strength;
  varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float edge = 1.0 - smoothstep(0.70, 1.0, r);
    float core = 1.0 - smoothstep(0.0, 0.65, r);
    vec3 color = mix(vec3(0.22, 0.53, 0.68), vec3(1.25, 1.18, 1.02), core);
    gl_FragColor = vec4(color, edge * strength);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Local, decorative effects only; the owner retains gameplay, fog, and lighting. */
export class HorizonEffects {
  private readonly root = new THREE.Group();
  private readonly approach = new THREE.Group();
  private readonly storm = new THREE.Group();
  private readonly exit = new THREE.Group();
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly materials = new Set<THREE.Material>();
  private readonly rings: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly bolts: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>[] = [];
  private readonly accretion: THREE.ShaderMaterial;
  private readonly gas: THREE.ShaderMaterial;
  private readonly aperture: THREE.ShaderMaterial;
  private readonly stormRim: THREE.MeshBasicMaterial;
  private readonly exitRim: THREE.MeshBasicMaterial;
  private readonly reducedMotion: boolean;
  private phase: HorizonVisualPhase = 'DORMANT';
  private time = 0;
  private disposed = false;

  constructor(scene: THREE.Scene, reducedMotion: boolean) {
    this.reducedMotion = reducedMotion;
    this.root.name = 'HorizonEffects';
    this.approach.name = 'HorizonApproach';
    this.storm.name = 'HorizonStorm';
    this.exit.name = 'HorizonExit';
    this.root.add(this.approach, this.storm, this.exit);

    const thinTorus = this.geometry(new THREE.TorusGeometry(1, 0.012, 6, 96));
    const disk = this.geometry(new THREE.CircleGeometry(1, 64));
    const dark = this.material(new THREE.MeshBasicMaterial({ color: 0x010106 }));
    const hole = new THREE.Mesh(this.geometry(new THREE.SphereGeometry(1.65, 32, 20)), dark);
    this.approach.add(hole);
    this.accretion = this.shader(ACCRETION_FRAGMENT);
    const flow = new THREE.Mesh(this.geometry(new THREE.TorusGeometry(2.05, 0.29, 12, 96)), this.accretion);
    flow.rotation.x = 0.68;
    flow.rotation.y = -0.16;
    this.approach.add(flow);
    const cyan = this.glow(0x65dfff, reducedMotion ? 0.18 : 0.55);
    const rim = new THREE.Mesh(thinTorus, cyan);
    rim.scale.setScalar(1.72);
    rim.position.z = 0.15;
    this.approach.add(rim);

    this.gas = this.shader(GAS_FRAGMENT);
    this.gas.side = THREE.BackSide;
    // Opaque walls replace the distant scenery without a fullscreen overlay.
    const walls = new THREE.Mesh(this.geometry(new THREE.CylinderGeometry(1, 1, 150, 64, 1, true)), this.gas);
    walls.scale.set(24, 1, 17);
    walls.rotation.x = Math.PI / 2;
    walls.position.z = -75;
    this.storm.add(walls);
    const backdrop = new THREE.Mesh(disk, dark);
    backdrop.scale.set(24, 17, 1);
    backdrop.position.z = -150;
    this.storm.add(backdrop);

    this.stormRim = this.glow(0x7860db, reducedMotion ? 0.09 : 0.32);
    for (let i = 0; i < 15; i++) {
      const ring = new THREE.Mesh(thinTorus, this.stormRim);
      ring.position.z = -7 - i * 10;
      ring.scale.set(14, 10, 1);
      ring.rotation.z = i * 0.23;
      this.rings.push(ring);
      this.storm.add(ring);
    }

    // One reusable, deterministic polyline; all segments stay beyond |x| = 10.
    const points = new Float32Array(13 * 3);
    for (let i = 0; i < 13; i++) {
      points[i * 3] = Math.sin(i * 2.7) * 0.65;
      points[i * 3 + 1] = Math.sin(i * 1.9) * 1.2 + (i / 12 - 0.5) * 6;
      points[i * 3 + 2] = -i * 2;
    }
    const boltGeometry = this.geometry(new THREE.BufferGeometry());
    boltGeometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
    boltGeometry.computeBoundingSphere();
    for (let i = 0; i < 6; i++) {
      const material = this.material(new THREE.LineBasicMaterial({
        color: 0x829acb,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      const bolt = new THREE.Line(boltGeometry, material);
      bolt.position.set((i % 2 === 0 ? 1 : -1) * (11 + i % 3), 0, -5 - i * 22);
      this.bolts.push(bolt);
      this.storm.add(bolt);
    }

    this.aperture = this.shader(APERTURE_FRAGMENT);
    this.aperture.transparent = true;
    this.aperture.depthWrite = false;
    this.exit.add(new THREE.Mesh(disk, this.aperture));
    this.exitRim = this.glow(0xb4ecff, reducedMotion ? 0.15 : 0.38);
    const exitRing = new THREE.Mesh(thinTorus, this.exitRim);
    exitRing.scale.setScalar(0.88);
    exitRing.position.z = 0.02;
    this.exit.add(exitRing);

    scene.add(this.root);
    this.reset();
  }

  update(dt: number, phase: HorizonVisualPhase, position: THREE.Vector3, progress: number): void {
    if (this.disposed) return;
    if (phase === 'DORMANT') {
      this.reset();
      return;
    }
    if (phase !== this.phase) {
      this.reset();
      this.phase = phase;
    }
    const p = Number.isFinite(progress) ? THREE.MathUtils.clamp(progress, 0, 1) : 0;
    const elapsed = Number.isFinite(dt) ? THREE.MathUtils.clamp(dt, 0, 0.1) : 0;
    if (!this.reducedMotion) this.time = (this.time + elapsed) % (TAU / 0.28);
    this.root.visible = true;
    this.approach.visible = phase === 'APPROACH';
    this.storm.visible = phase === 'STORM';
    this.exit.visible = phase === 'EXIT';

    if (phase === 'APPROACH') {
      this.approach.position.set(
        Number.isFinite(position.x) ? position.x : 0,
        Number.isFinite(position.y) ? position.y : 0,
        Number.isFinite(position.z) ? position.z : -140,
      );
      // Fade before the portal reaches the camera rather than filling its near plane.
      const proximity = 1 - THREE.MathUtils.smoothstep(this.approach.position.z, 5, 12);
      this.approach.scale.setScalar(proximity);
      this.approach.visible = proximity > 0;
      this.accretion.uniforms.time!.value = this.time;
      this.accretion.uniforms.strength!.value = this.reducedMotion ? 0.3 : 1;
    } else if (phase === 'STORM') {
      const seconds = p * 8;
      const envelope = THREE.MathUtils.smoothstep(seconds, 0, 0.6)
        * (1 - THREE.MathUtils.smoothstep(seconds, 7.3, 8));
      this.gas.uniforms.time!.value = this.reducedMotion ? 0 : seconds;
      this.gas.uniforms.strength!.value = this.reducedMotion ? 0.35 : 0.55 + envelope * 0.45;
      this.stormRim.opacity = this.reducedMotion ? 0.09 : 0.12 + envelope * 0.2;
      for (let i = 0; i < this.rings.length; i++) {
        const ring = this.rings[i]!;
        ring.rotation.z = i * 0.23 + (this.reducedMotion ? 0 : seconds * 0.09);
      }
      for (let i = 0; i < this.bolts.length; i++) {
        const bolt = this.bolts[i]!;
        // Each bolt has one two-second, zero-slope fade in/out; never flicker.
        const age = seconds - (0.3 + i * 1.05);
        const active = !this.reducedMotion && age > 0 && age < 2;
        bolt.visible = active;
        bolt.material.opacity = active ? 0.32 * Math.sin(Math.PI * age / 2) ** 2 * envelope : 0;
      }
    } else if (phase === 'EXIT') {
      this.exit.position.set(0, 0, this.reducedMotion ? -50 : -60 + p * 35);
      this.exit.scale.setScalar(this.reducedMotion ? 3.2 : 2.4 + p * 3.1);
      const fade = THREE.MathUtils.smoothstep(p, 0, 0.2)
        * (1 - THREE.MathUtils.smoothstep(p, 0.8, 1));
      this.aperture.uniforms.strength!.value = this.reducedMotion ? 0.28 : fade * 0.78;
      this.exitRim.opacity = this.reducedMotion ? 0.15 : fade * 0.38;
    }
  }

  reset(): void {
    this.phase = 'DORMANT';
    this.time = 0;
    this.root.visible = false;
    this.approach.visible = false;
    this.storm.visible = false;
    this.exit.visible = false;
    this.approach.position.set(0, 0, -140);
    this.approach.scale.setScalar(1);
    this.exit.position.set(0, 0, -60);
    this.exit.scale.setScalar(1);
    this.accretion.uniforms.time!.value = 0;
    this.accretion.uniforms.strength!.value = this.reducedMotion ? 0.3 : 1;
    this.gas.uniforms.time!.value = 0;
    this.gas.uniforms.strength!.value = this.reducedMotion ? 0.35 : 0.55;
    this.aperture.uniforms.strength!.value = 0;
    this.stormRim.opacity = this.reducedMotion ? 0.09 : 0.12;
    this.exitRim.opacity = 0;
    for (let i = 0; i < this.rings.length; i++) this.rings[i]!.rotation.z = i * 0.23;
    for (const bolt of this.bolts) {
      bolt.visible = false;
      bolt.material.opacity = 0;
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
    this.rings.length = 0;
    this.bolts.length = 0;
    this.approach.clear();
    this.storm.clear();
    this.exit.clear();
    this.root.clear();
  }

  private geometry<G extends THREE.BufferGeometry>(geometry: G): G {
    this.geometries.add(geometry);
    return geometry;
  }

  private material<M extends THREE.Material>(material: M): M {
    this.materials.add(material);
    return material;
  }

  private shader(fragmentShader: string): THREE.ShaderMaterial {
    return this.material(new THREE.ShaderMaterial({
      vertexShader: UV_VERTEX,
      fragmentShader,
      uniforms: { time: { value: 0 }, strength: { value: 1 } },
      toneMapped: true,
    }));
  }

  private glow(color: number, opacity: number): THREE.MeshBasicMaterial {
    return this.material(new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
  }
}
