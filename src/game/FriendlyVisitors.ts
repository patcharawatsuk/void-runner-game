import * as THREE from 'three';

/** Friendly traffic keeps its announced approach lane; it never pursues the player. */
export class FriendlyVisitors {
  private readonly craft = new THREE.Group();
  private readonly geometry = new THREE.SphereGeometry(1, 20, 12);
  private readonly ringGeometry = new THREE.TorusGeometry(1, 0.045, 8, 32);
  private readonly metal = new THREE.MeshStandardMaterial({ color: 0xaab6cd, metalness: 0.8, roughness: 0.28 });
  private readonly glass = new THREE.MeshStandardMaterial({ color: 0x61ddd9, emissive: 0x18504c, metalness: 0.5, roughness: 0.2 });
  private readonly glow = new THREE.MeshBasicMaterial({ color: 0x80ffd1 });
  private readonly previousPlayer = new THREE.Vector3();
  private readonly segment = new THREE.Line3();
  private readonly closest = new THREE.Vector3();
  private readonly zero = new THREE.Vector3();
  private countdown = 10;
  private previousValid = false;
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.craft.name = 'friendly-visitor';
    const hull = new THREE.Mesh(this.geometry, this.metal);
    hull.scale.set(1.2, 0.28, 1.2);
    const dome = new THREE.Mesh(this.geometry, this.glass);
    dome.scale.set(0.55, 0.4, 0.55);
    dome.position.y = 0.24;
    const rim = new THREE.Mesh(this.ringGeometry, this.glow);
    rim.rotation.x = Math.PI / 2;
    rim.scale.setScalar(1.18);
    this.craft.add(hull, dome, rim);
    scene.add(this.craft);
    this.reset();
  }

  get approaching(): boolean { return this.craft.visible && this.craft.position.z < 3; }

  update(dt: number, speed: number, player: THREE.Vector3, phased: boolean): boolean {
    if (this.disposed || dt <= 0 || !Number.isFinite(dt)) return false;
    let collision = false;
    if (!this.craft.visible) {
      this.countdown -= dt;
      if (this.countdown <= 0) {
        this.craft.position.set(player.x, player.y, -Math.max(110, speed * 3.5));
        this.craft.rotation.set(0, 0, 0);
        this.craft.visible = true;
      }
    } else {
      const previousZ = this.craft.position.z;
      this.craft.position.z += Math.max(0, speed) * dt;
      this.craft.rotation.y += dt * 0.5;
      const previous = this.previousValid ? this.previousPlayer : player;
      this.segment.start.set(previous.x - this.craft.position.x, previous.y - this.craft.position.y, previous.z - previousZ);
      this.segment.end.copy(player).sub(this.craft.position);
      this.segment.closestPointToPoint(this.zero, true, this.closest);
      collision = !phased && this.closest.lengthSq() < 1.1 ** 2;
      if (this.craft.position.z > 22) {
        this.craft.visible = false;
        this.countdown = 16 + Math.random() * 10;
      }
    }
    this.previousPlayer.copy(player);
    this.previousValid = true;
    return collision;
  }

  reset(): void {
    this.craft.visible = false;
    this.countdown = 10;
    this.previousValid = false;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.craft.removeFromParent();
    this.geometry.dispose();
    this.ringGeometry.dispose();
    this.metal.dispose();
    this.glass.dispose();
    this.glow.dispose();
  }
}
