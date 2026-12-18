import * as THREE from 'three';

export class ObjectSpawner {
  private readonly geometry = new THREE.CylinderGeometry(0.09, 0.09, 1.6, 8);
  private readonly material = new THREE.MeshBasicMaterial({ color: 0x71f5ff, toneMapped: false });
  private readonly objects: THREE.Mesh[] = [];
  private readonly bounds = new THREE.Box3();
  private cooldown = 0;

  constructor(scene: THREE.Scene) {
    for (let i = 0; i < 32; i++) {
      const mesh = new THREE.Mesh(this.geometry, this.material);
      mesh.rotation.x = Math.PI / 2;
      mesh.visible = false;
      mesh.name = 'clearance-cylinder';
      this.objects.push(mesh);
      scene.add(mesh);
    }
  }

  spawn(origin: THREE.Vector3): boolean {
    if (this.cooldown > 0) return false;
    const mesh = this.objects.find(object => !object.visible);
    if (!mesh) return false;
    mesh.position.copy(origin);
    mesh.position.z -= 1.5;
    mesh.visible = true;
    this.cooldown = 0.12;
    return true;
  }

  update(dt: number, obstacleTravel: number, intersect: (bounds: THREE.Box3) => boolean): void {
    if (dt <= 0 || !Number.isFinite(dt)) return;
    this.cooldown = Math.max(0, this.cooldown - dt);
    for (const mesh of this.objects) {
      if (!mesh.visible) continue;
      const previousZ = mesh.position.z;
      mesh.position.z -= 115 * dt;
      // Relative swept bounds include approaching debris to prevent tunneling during warp.
      this.bounds.min.set(mesh.position.x - 0.09, mesh.position.y - 0.09, mesh.position.z - obstacleTravel - 0.8);
      this.bounds.max.set(mesh.position.x + 0.09, mesh.position.y + 0.09, previousZ + 0.8);
      if (intersect(this.bounds) || mesh.position.z < -210) mesh.visible = false;
    }
  }

  reset(): void {
    this.cooldown = 0;
    for (const mesh of this.objects) mesh.visible = false;
  }

  dispose(): void {
    this.objects.forEach(mesh => mesh.removeFromParent());
    this.geometry.dispose();
    this.material.dispose();
  }
}
