import * as THREE from 'three';
import { clampAxis, FLIGHT_BOUNDS } from './rules';

export class PlayerShip {
  readonly group = new THREE.Group();
  private readonly target = new THREE.Vector2();
  private readonly flames: THREE.Mesh[] = [];
  private readonly plumes: THREE.Mesh[] = [];
  private readonly engineCores: THREE.Mesh[] = [];
  private readonly exhaust = new THREE.Group();
  private readonly engineLight = new THREE.PointLight(0x58ffcb, 9, 7);
  private readonly normalEngineColor = new THREE.Color(0x62ffdb);
  private readonly warpEngineColor = new THREE.Color(0xff2525);
  private clock = 0;
  private warping = false;

  constructor(scene: THREE.Scene) {
    const hull = new THREE.MeshStandardMaterial({ color: 0x647c86, metalness: 0.8, roughness: 0.32, flatShading: true });
    const dark = new THREE.MeshStandardMaterial({ color: 0x111d2a, metalness: 0.75, roughness: 0.4 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xb8d3cc, metalness: 0.65, roughness: 0.25 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x55eac7, emissive: 0x0a8e83, emissiveIntensity: 0.65, metalness: 0.9, roughness: 0.1 });
    const neon = new THREE.MeshBasicMaterial({ color: 0xbaff80 });
    const cyan = new THREE.MeshBasicMaterial({ color: 0x73ffe3 });
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.73, 4.3, 4), hull);
    body.rotation.x = -Math.PI / 2;
    body.rotation.z = Math.PI / 4;
    body.scale.x = 0.85;
    this.group.add(body);
    const keel = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.28, 2.8), dark);
    keel.position.set(0, -0.2, 0.2);
    this.group.add(keel);
    const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.5, 6, 4), glass);
    cockpit.scale.set(0.68, 0.65, 1.9);
    cockpit.position.set(0, 0.38, -0.35);
    this.group.add(cockpit);
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(1, 2.7, 3), hull);
      wing.rotation.x = -Math.PI / 2;
      wing.rotation.z = side * 0.3;
      wing.scale.set(1.3, 1, 0.11);
      wing.position.set(side * 1.18, -0.13, 0.65);
      this.group.add(wing);
      const spar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 2.8), trim);
      spar.position.set(side * 1.9, -0.05, 0.9);
      this.group.add(spar);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 1.9), neon);
      edge.position.set(side * 1.99, 0.045, 0.55);
      this.group.add(edge);
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.29, 1.4, 8), dark);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(side * 0.78, -0.05, 1.3);
      this.group.add(pod);
      const nozzle = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.07, 6, 12), trim);
      nozzle.position.set(side * 0.78, -0.05, 2.0);
      this.group.add(nozzle);
      const core = new THREE.Mesh(new THREE.CircleGeometry(0.2, 12), cyan);
      core.name = `player-engine-core-${side}`;
      core.position.set(side * 0.78, -0.05, 2.04);
      this.group.add(core);
      this.engineCores.push(core);
      const flameMaterial = new THREE.MeshBasicMaterial({ color: 0x62ffdb, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.21, 2.4, 8, 1, true), flameMaterial);
      flame.name = `player-engine-flame-${side}`;
      flame.rotation.x = Math.PI / 2;
      flame.position.set(side * 0.78, -0.05, 3.15);
      this.exhaust.add(flame);
      this.flames.push(flame);
      const plumeMaterial = new THREE.MeshBasicMaterial({ color: 0x37bea8, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const plume = new THREE.Mesh(new THREE.ConeGeometry(0.35, 3.3, 8, 1, true), plumeMaterial);
      plume.name = `player-engine-plume-${side}`;
      plume.rotation.x = Math.PI / 2;
      plume.position.set(side * 0.78, -0.05, 3.45);
      this.exhaust.add(plume);
      this.plumes.push(plume);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.85, 1.0), hull);
      fin.position.set(side * 0.72, 0.47, 1.2);
      fin.rotation.z = side * -0.25;
      this.group.add(fin);
    }
    this.engineLight.position.set(0, 0, 2.6);
    this.group.add(this.engineLight, this.exhaust);
    scene.add(this.group);
    this.reset();
  }

  reset(): void {
    this.target.set(0, 0);
    this.group.position.set(0, 0, 0);
    this.group.rotation.set(0, 0, 0);
    this.group.scale.setScalar(0.58);
    this.group.visible = true;
    this.setWarp(false);
  }

  setWarp(active: boolean): void {
    this.warping = active;
    const color = active ? this.warpEngineColor : this.normalEngineColor;
    for (const flame of this.flames) {
      (flame.material as THREE.MeshBasicMaterial).color.copy(color);
      (flame.material as THREE.MeshBasicMaterial).opacity = active ? 0.92 : 0.65;
    }
    for (const plume of this.plumes) {
      (plume.material as THREE.MeshBasicMaterial).color.set(active ? 0xa81424 : 0x37bea8);
      (plume.material as THREE.MeshBasicMaterial).opacity = active ? 0.42 : 0.12;
    }
    for (const core of this.engineCores) (core.material as THREE.MeshBasicMaterial).color.set(active ? 0xffa0a0 : 0x73ffe3);
    this.engineLight.color.set(active ? 0xff2929 : 0x58ffcb);
    this.engineLight.intensity = active ? 18 : 9;
  }

  steer(x: number, y: number, dt: number): void {
    const normalization = Math.max(1, Math.hypot(x, y));
    this.target.x = clampAxis(this.target.x + x / normalization * dt * 11, FLIGHT_BOUNDS.x);
    this.target.y = clampAxis(this.target.y + y / normalization * dt * 9, FLIGHT_BOUNDS.y);
  }

  stopSteering(): void {
    this.target.set(this.group.position.x, this.group.position.y);
  }

  pointAt(x: number, y: number): void {
    this.target.set(clampAxis(x, FLIGHT_BOUNDS.x), clampAxis(y, FLIGHT_BOUNDS.y));
  }

  drag(dx: number, dy: number): void {
    this.target.x = clampAxis(this.target.x + dx, FLIGHT_BOUNDS.x);
    this.target.y = clampAxis(this.target.y + dy, FLIGHT_BOUNDS.y);
  }

  update(dt: number, preview: boolean, mobile: boolean): void {
    this.clock += dt;
    if (preview) {
      this.group.scale.setScalar(mobile ? 0.78 : 1.27);
      this.group.position.set(mobile ? 2.2 : 4.5, mobile ? -0.4 : 2.1 + Math.sin(this.clock * 0.7) * 0.22, 0);
      this.group.rotation.set(0.29 + Math.sin(this.clock * 0.4) * 0.04, -0.55, -0.19);
    } else {
      const dx = this.target.x - this.group.position.x;
      const dy = this.target.y - this.group.position.y;
      this.group.position.x = THREE.MathUtils.damp(this.group.position.x, this.target.x, 12, dt);
      this.group.position.y = THREE.MathUtils.damp(this.group.position.y, this.target.y, 12, dt);
      this.group.rotation.z = THREE.MathUtils.damp(this.group.rotation.z, -dx * 0.24, 7, dt);
      this.group.rotation.x = THREE.MathUtils.damp(this.group.rotation.x, dy * 0.13 + 0.08, 7, dt);
      this.group.rotation.y = THREE.MathUtils.damp(this.group.rotation.y, -dx * 0.09, 7, dt);
    }
    this.flames.forEach((flame, i) => {
      flame.scale.y = (this.warping ? 1.35 : 0.9) + Math.sin(this.clock * (this.warping ? 58 : 37) + i) * (this.warping ? 0.22 : 0.12);
    });
    this.plumes.forEach((plume, i) => {
      plume.scale.y = (this.warping ? 1.28 : 1) + Math.sin(this.clock * 29 + i * 2) * 0.12;
    });
    this.engineLight.intensity = (this.warping ? 17 : 8) + Math.sin(this.clock * (this.warping ? 54 : 31)) * (this.warping ? 3 : 1.5);
  }

  dispose(): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.group.traverse(object => {
      if (object instanceof THREE.Mesh) {
        geometries.add(object.geometry);
        const list = Array.isArray(object.material) ? object.material : [object.material];
        list.forEach(material => materials.add(material));
      }
    });
    geometries.forEach(geometry => geometry.dispose());
    materials.forEach(material => material.dispose());
    this.group.removeFromParent();
  }
}
