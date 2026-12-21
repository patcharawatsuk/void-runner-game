import * as THREE from 'three';

export class ExplorationEffects {
  private readonly root = new THREE.Group();
  private readonly warp = new THREE.Group();
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly materials = new Set<THREE.Material>();
  private readonly pulses: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly shockwave: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>;
  private readonly shockwaveEdge: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  private readonly streaks: THREE.LineSegments;
  private readonly reducedMotion: boolean;
  private warpTime = 0;
  private warpAge = 0;
  private warpJustStarted = false;
  private disposed = false;

  constructor(scene: THREE.Scene, reducedMotion: boolean) {
    this.reducedMotion = reducedMotion;
    const shield = this.mesh(new THREE.SphereGeometry(2.3, 32, 20), this.glow(0.035, 0x50eaff));
    shield.name = 'warp-shield';
    shield.scale.set(1, 0.82, 1.4);
    this.warp.add(shield);
    const innerShield = this.mesh(new THREE.SphereGeometry(1.9, 24, 16), this.glow(0.035, 0x6680ff));
    innerShield.name = 'warp-inner-shield';
    innerShield.scale.set(1, 0.9, 1.7);
    this.warp.add(innerShield);
    const ringGeometry = new THREE.TorusGeometry(1, 0.025, 8, 72);
    for (let index = 0; index < 4; index++) {
      const ring = this.mesh(ringGeometry, this.glow(0, index % 2 ? 0x75a9ff : 0x69f5ff));
      ring.name = `warp-energy-ring-${index}`;
      ring.rotation.x = index % 2 ? 0.28 : 0;
      this.pulses.push(ring);
      this.warp.add(ring);
    }
    const boomMaterial = this.glow(0, 0x83b7c8);
    const boomGeometry = new THREE.ConeGeometry(1, 1, 64, 1, true);
    boomGeometry.rotateX(Math.PI / 2);
    this.shockwave = this.mesh(boomGeometry, boomMaterial);
    this.shockwave.name = 'warp-sonic-boom';
    this.shockwave.material.side = THREE.DoubleSide;
    this.shockwave.visible = false;
    const boomEdgeGeometry = new THREE.TorusGeometry(1, 0.045, 8, 64);
    this.shockwaveEdge = this.mesh(boomEdgeGeometry, this.glow(0, 0xa8d2dc));
    this.shockwaveEdge.name = 'warp-sonic-boom-edge';
    this.shockwaveEdge.rotation.x = 0;
    this.shockwaveEdge.visible = false;
    this.warp.add(this.shockwave, this.shockwaveEdge);
    const streakGeometry = new THREE.BufferGeometry();
    const streakPositions = new Float32Array(48 * 2 * 3);
    streakGeometry.setAttribute('position', new THREE.BufferAttribute(streakPositions, 3));
    const streakMaterial = new THREE.LineBasicMaterial({ color: 0x78edff, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false });
    this.geometries.add(streakGeometry);
    this.materials.add(streakMaterial);
    this.streaks = new THREE.LineSegments(streakGeometry, streakMaterial);
    this.streaks.name = 'warp-speed-streaks';
    this.streaks.visible = false;
    this.warp.add(this.streaks);

    this.root.add(this.warp);
    scene.add(this.root);
    this.reset();
  }

  update(dt: number, warpActive: boolean, playerPosition: THREE.Vector3): void {
    if (this.disposed) return;
    this.warp.visible = warpActive;
    this.warp.position.copy(playerPosition);
    const elapsed = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    if (!warpActive) {
      this.warpJustStarted = false;
      this.warpTime = 0;
      this.warpAge = 0;
      this.shockwave.visible = this.shockwaveEdge.visible = false;
      for (const effect of this.pulses) effect.material.opacity = 0;
      this.streaks.visible = false;
      return;
    }
    if (!this.warpJustStarted) {
      this.warpTime = 0;
      this.warpAge = 0;
      this.warpJustStarted = true;
    }
    this.warpAge += elapsed;
    if (!this.reducedMotion && this.warpAge < 0.6) {
      const phase = Math.max(0.04, Math.min(1, this.warpAge / 0.6));
      const radius = 2 + phase * 11;
      const strength = Math.sin(Math.PI * phase) ** 1.4;
      this.shockwave.visible = this.shockwaveEdge.visible = strength > 0.005;
      this.shockwave.scale.set(radius, radius, 3.2);
      this.shockwave.position.z = 0.3;
      this.shockwave.material.opacity = strength * 0.09;
      this.shockwaveEdge.scale.setScalar(radius);
      this.shockwaveEdge.position.z = 0.3;
      this.shockwaveEdge.material.opacity = strength * 0.28;
    } else {
      this.shockwave.visible = this.shockwaveEdge.visible = false;
    }
    if (!this.reducedMotion) this.warpTime = (this.warpTime + elapsed) % 2.4;
    for (let index = 0; index < this.pulses.length; index++) {
      const pulse = this.pulses[index];
      if (!pulse) continue;
      pulse.visible = !this.reducedMotion;
      if (this.reducedMotion) continue;
      const phase = (this.warpTime / 2.4 + index / this.pulses.length) % 1;
      pulse.scale.set(1.9 + phase * 3.7, 1.9 + phase * 3.7, 0.8 + phase * 0.18);
      pulse.position.z = -phase * 7;
      pulse.material.opacity = 0.34 * Math.sin(Math.PI * phase) ** 2;
    }
    const streakPositions = this.streaks.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let index = 0; index < 48; index++) {
      const angle = index * 2.399963 + this.warpTime * 0.7;
      const radius = 2.8 + (index % 5) * 0.28;
      const length = 1.4 + ((index * 7) % 9) * 0.24;
      streakPositions.setXYZ(index * 2, Math.cos(angle) * radius, Math.sin(angle) * radius * 0.75, 0.8 + (index % 4) * 0.25);
      streakPositions.setXYZ(index * 2 + 1, Math.cos(angle) * (radius + 0.25), Math.sin(angle) * (radius + 0.25) * 0.75, -length);
    }
    streakPositions.needsUpdate = true;
    this.streaks.visible = !this.reducedMotion;
  }

  reset(): void {
    this.warpTime = 0;
    this.warpAge = 0;
    this.warpJustStarted = false;
    this.warp.visible = false;
    this.warp.position.set(0, 0, 0);
    for (const child of this.warp.children) child.visible = false;
    for (const pulse of this.pulses) {
      pulse.visible = false;
      pulse.position.set(0, 0, 0);
      pulse.scale.setScalar(1);
      pulse.material.opacity = 0;
    }
    this.streaks.visible = false;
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

  private glow(opacity: number, color = 0x69e9ff): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }
}
