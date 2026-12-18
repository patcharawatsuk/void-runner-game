import * as THREE from 'three';

interface Bolt {
  readonly mesh: THREE.Mesh;
  readonly velocity: THREE.Vector3;
  life: number;
}

type Phase = 'idle' | 'approach' | 'hold' | 'depart';
type AttackPhase = 'warning' | 'burst' | 'recover';
type AttackResult = { collided: boolean; shotHit: boolean; fired: boolean };

const FIRST_ENCOUNTER_SECONDS = 6;
const COOLDOWN = 16;
const WARNING_SECONDS = 1;
const BURST_SHOTS = 6;
const SHOT_INTERVAL = 0.12;
const RECOVERY_SECONDS = 1.6;
const BOLT_SPEED = 18;
const EPSILON = 1e-9;

function finitePosition(position: THREE.Vector3): boolean {
  return Number.isFinite(position.x) && Number.isFinite(position.y) && Number.isFinite(position.z);
}

/** Relative-motion segment against an expanded ellipsoid (including the player's radius). */
function sweptHit(start: THREE.Vector3, end: THREE.Vector3, rx: number, ry: number, rz: number): boolean {
  const x = start.x / rx, y = start.y / ry, z = start.z / rz;
  const dx = end.x / rx - x, dy = end.y / ry - y, dz = end.z / rz - z;
  const length = dx * dx + dy * dy + dz * dz;
  const t = length > 0 ? THREE.MathUtils.clamp(-(x * dx + y * dy + z * dz) / length, 0, 1) : 0;
  return (x + dx * t) ** 2 + (y + dy * t) ** 2 + (z + dz * t) ** 2 <= 1;
}

/** One reusable saucer and a bounded bolt pool. +Z faces the player; counterfire travels along -Z. */
export class AlienRaiders {
  private readonly root = new THREE.Group();
  private readonly craft = new THREE.Group();
  private readonly sphere = new THREE.SphereGeometry(1, 20, 12);
  private readonly ring = new THREE.TorusGeometry(1, 0.045, 8, 32);
  private readonly cylinder = new THREE.CylinderGeometry(1, 1, 1, 6);
  private readonly metal = new THREE.MeshStandardMaterial({ color: 0x43363e, metalness: 0.85, roughness: 0.3 });
  private readonly glass = new THREE.MeshStandardMaterial({ color: 0x842915, emissive: 0x601506, metalness: 0.5, roughness: 0.2 });
  private readonly glow = new THREE.MeshBasicMaterial({ color: 0xff4a18, toneMapped: false });
  private readonly warningMaterial = new THREE.MeshBasicMaterial({ color: 0xff752b, transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false });
  private readonly muzzle = new THREE.Mesh(this.sphere, this.glow);
  private readonly lane = new THREE.Mesh(this.cylinder, this.warningMaterial);
  private readonly marker = new THREE.Mesh(this.ring, this.warningMaterial);
  private readonly bolts: Bolt[] = [];
  private readonly previousPlayer = new THREE.Vector3();
  private readonly frameStart = new THREE.Vector3();
  private readonly playerStart = new THREE.Vector3();
  private readonly playerEnd = new THREE.Vector3();
  private readonly relativeStart = new THREE.Vector3();
  private readonly relativeEnd = new THREE.Vector3();
  private readonly oldCraft = new THREE.Vector3();
  private readonly lockedTarget = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly forward = new THREE.Vector3(0, 0, 1);
  private readonly bounds = new THREE.Box3();
  private readonly ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 0, -1));
  private readonly intersection = new THREE.Vector3();
  private phase: Phase = 'idle';
  private attackPhase: AttackPhase = 'recover';
  private shotsRemaining = 0;
  private muzzleFlash = 0;
  private countdown = FIRST_ENCOUNTER_SECONDS;
  private timer = 0;
  private holdRemaining = 0;
  private health = 0;
  private previousValid = false;
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.root.name = 'alien-raiders';
    this.craft.name = 'alien-raider';
    const hull = new THREE.Mesh(this.sphere, this.metal);
    hull.scale.set(1.5, 0.35, 1.5);
    const dome = new THREE.Mesh(this.sphere, this.glass);
    dome.scale.set(0.65, 0.5, 0.65);
    dome.position.y = 0.35;
    const rim = new THREE.Mesh(this.ring, this.glow);
    rim.rotation.x = Math.PI / 2;
    rim.scale.setScalar(1.45);
    this.muzzle.name = 'raider-muzzle';
    this.muzzle.position.z = 1.35;
    this.muzzle.scale.setScalar(0.16);
    this.craft.add(hull, dome, rim, this.muzzle);
    for (let i = 0; i < 8; i++) {
      const light = new THREE.Mesh(this.sphere, this.glow);
      const angle = i * Math.PI / 4;
      light.position.set(Math.cos(angle) * 1.4, 0.08, Math.sin(angle) * 1.4);
      light.scale.set(0.12, 0.08, 0.12);
      this.craft.add(light);
    }
    for (let i = 0; i < 24; i++) {
      const mesh = new THREE.Mesh(this.sphere, this.glow);
      mesh.name = 'raider-bolt';
      mesh.scale.set(0.18, 0.18, 0.48);
      this.bolts.push({ mesh, velocity: new THREE.Vector3(), life: 0 });
      this.root.add(mesh);
    }
    this.lane.name = 'raider-warning-lane';
    this.marker.name = 'raider-warning-target';
    this.marker.scale.setScalar(0.8);
    this.root.add(this.craft, this.lane, this.marker);
    scene.add(this.root);
    this.reset();
  }

  get approaching(): boolean {
    return !this.disposed && (this.health > 0 || this.bolts.some(bolt => bolt.life > 0));
  }

  get hullRemaining(): number { return this.health; }

  get attackStatus(): string {
    if (this.health === 0) return this.approaching ? 'หลบกระสุนที่ยังเหลือ' : '';
    if (this.phase === 'approach') return 'เอเลี่ยนจู่โจมกำลังเข้ามา';
    if (this.phase === 'depart') return 'เอเลี่ยนกำลังถอย';
    if (this.attackPhase === 'warning') return 'กำลังล็อกแนวยิง · หลบออกจากเส้นเตือน';
    if (this.attackPhase === 'burst') return 'ยิงรัว 6 นัด · หลบด้านข้าง';
    return 'พักยิง · เล็งแล้วยิงสวนได้!';
  }

  update(dt: number, speed: number, player: THREE.Vector3, warping: boolean, allowSpawn = true): AttackResult {
    const result = { collided: false, shotHit: false, fired: false };
    // Main calls the warp slice even when it is zero: that must be a no-op.
    if (this.disposed || !Number.isFinite(dt) || dt <= 0) return result;
    if (warping) {
      this.escape();
      return result;
    }
    if (!finitePosition(player)) return result;
    if (!allowSpawn && !this.approaching) {
      this.previousPlayer.copy(player);
      this.previousValid = true;
      return result;
    }
    const approachSpeed = THREE.MathUtils.clamp(Number.isFinite(speed) ? speed : 0, 24, 80);
    this.frameStart.copy(this.previousValid ? this.previousPlayer : player);
    let remaining = dt;
    let elapsed = 0;
    let spawned = false;
    // Split at attack/phase boundaries, not render frames: bolts only move after emission.
    // At most one new encounter per update avoids unbounded catch-up after a very long pause.
    while (remaining > 0) {
      const wasIdle = this.phase === 'idle';
      if (this.phase === 'approach') this.timer = Math.max(0, (-24 - this.craft.position.z) / approachSpeed);
      let step = remaining;
      if (this.phase === 'idle' && !spawned && allowSpawn) step = Math.min(step, this.countdown);
      else if (this.phase !== 'idle') {
        step = Math.min(step, this.timer);
        if (this.phase === 'hold') step = Math.min(step, this.holdRemaining);
      }
      this.playerStart.copy(this.frameStart).lerp(player, elapsed / dt);
      this.playerEnd.copy(this.frameStart).lerp(player, (elapsed + step) / dt);
      this.advance(step, approachSpeed, result);
      elapsed += step;
      remaining = Math.max(0, remaining - step);
      if (this.phase === 'idle') {
        if (wasIdle && allowSpawn) this.countdown = Math.max(0, this.countdown - step);
        if (allowSpawn && this.countdown <= EPSILON && !spawned) {
          this.spawn(this.playerEnd);
          spawned = true;
        }
      } else if (this.phase === 'hold' && this.holdRemaining <= EPSILON) {
        this.phase = 'depart';
        this.timer = 2.5;
        this.shotsRemaining = 0;
        this.attackPhase = 'recover';
        this.hideWarning();
      } else if (this.timer <= EPSILON) {
        if (this.phase === 'approach') {
          this.craft.position.z = -24;
          this.phase = 'hold';
          this.holdRemaining = 12;
          this.warn(this.playerEnd);
        } else if (this.phase === 'depart') {
          this.deactivate(false);
        } else if (this.attackPhase === 'warning' || this.attackPhase === 'burst') {
          if (this.attackPhase === 'warning') {
            this.hideWarning();
            this.attackPhase = 'burst';
            this.shotsRemaining = BURST_SHOTS;
          }
          result.fired = this.fire() || result.fired;
          this.shotsRemaining--;
          if (this.shotsRemaining > 0) {
            this.timer = SHOT_INTERVAL;
          } else {
            this.attackPhase = 'recover';
            this.timer = RECOVERY_SECONDS;
          }
        } else {
          this.warn(this.playerEnd);
        }
      }
    }
    this.previousPlayer.copy(player);
    this.previousValid = true;
    return result;
  }

  private spawn(player: THREE.Vector3): void {
    this.craft.position.set(player.x, player.y, -110);
    this.craft.visible = true;
    this.health = 3;
    this.phase = 'approach';
    this.timer = 0;
  }

  private advance(dt: number, speed: number, result: AttackResult): void {
    if (this.health > 0) {
      this.oldCraft.copy(this.craft.position);
      if (this.phase !== 'hold' || this.attackPhase === 'recover') {
        const movement = 0.65 * dt;
        this.craft.position.x += THREE.MathUtils.clamp(this.playerEnd.x - this.craft.position.x, -movement, movement);
        this.craft.position.y += THREE.MathUtils.clamp(this.playerEnd.y - this.craft.position.y, -movement, movement);
      }
      if (this.phase === 'approach') this.craft.position.z = Math.min(-24, this.craft.position.z + speed * dt);
      if (this.phase === 'depart') this.craft.position.z -= 42 * dt;
      this.timer = Math.max(0, this.timer - dt);
      if (this.phase === 'hold') this.holdRemaining = Math.max(0, this.holdRemaining - dt);
      this.relativeStart.copy(this.playerStart).sub(this.oldCraft);
      this.relativeEnd.copy(this.playerEnd).sub(this.craft.position);
      if (sweptHit(this.relativeStart, this.relativeEnd, 1.9, 1.25, 1.9)) {
        result.collided = true;
        this.deactivate(true);
      }
      this.muzzleFlash = Math.max(0, this.muzzleFlash - dt);
      if (this.lane.visible) {
        const charge = 1 - this.timer / WARNING_SECONDS;
        this.muzzle.scale.setScalar(0.16 + charge * 0.22);
        this.warningMaterial.opacity = 0.3 + charge * 0.4;
      } else {
        this.muzzle.scale.setScalar(0.16 + this.muzzleFlash * 3);
      }
    }
    for (const bolt of this.bolts) {
      if (bolt.life <= 0) continue;
      const travel = Math.min(dt, bolt.life);
      this.relativeStart.copy(this.playerStart).sub(bolt.mesh.position);
      bolt.mesh.position.addScaledVector(bolt.velocity, travel);
      this.relativeEnd.copy(this.playerStart).lerp(this.playerEnd, dt > 0 ? travel / dt : 0).sub(bolt.mesh.position);
      // Sweep before lifetime recycling, including the player's own movement.
      if (sweptHit(this.relativeStart, this.relativeEnd, 0.6, 0.6, 0.6)) {
        result.shotHit = true;
        bolt.life = 0;
      } else {
        bolt.life = Math.max(0, bolt.life - dt);
      }
      bolt.mesh.visible = bolt.life > 0;
    }
  }

  private warn(player: THREE.Vector3): void {
    this.attackPhase = 'warning';
    this.timer = WARNING_SECONDS;
    this.lockedTarget.copy(player);
    this.direction.copy(this.lockedTarget).sub(this.craft.position).sub(this.muzzle.position);
    const length = this.direction.length();
    this.direction.normalize();
    this.lane.position.copy(this.craft.position).add(this.muzzle.position).addScaledVector(this.direction, length / 2);
    this.lane.scale.set(0.035, length, 0.035);
    this.lane.quaternion.setFromUnitVectors(this.up, this.direction);
    this.marker.position.copy(this.lockedTarget);
    this.marker.position.z -= 0.5;
    this.warningMaterial.opacity = 0.3;
    this.lane.visible = this.marker.visible = true;
  }

  private fire(): boolean {
    const bolt = this.bolts.find(candidate => candidate.life <= 0);
    if (!bolt || this.health <= 0) return false;
    bolt.mesh.position.copy(this.craft.position).add(this.muzzle.position);
    // The entire burst uses the announced lane; moving sideways dodges it without homing shots.
    bolt.velocity.copy(this.lockedTarget).sub(bolt.mesh.position).normalize().multiplyScalar(BOLT_SPEED);
    this.direction.copy(bolt.velocity).normalize();
    bolt.mesh.quaternion.setFromUnitVectors(this.forward, this.direction);
    bolt.life = 4;
    bolt.mesh.visible = true;
    this.muzzleFlash = 0.08;
    this.muzzle.scale.setScalar(0.4);
    return true;
  }

  /** Query only: writes the nearest craft center; never damages the craft. */
  targetIn(bounds: THREE.Box3, hitPosition: THREE.Vector3): boolean {
    if (this.disposed || this.health <= 0) return false;
    this.craftBounds();
    if (!bounds.intersectsBox(this.bounds)) return false;
    hitPosition.copy(this.craft.position);
    return true;
  }

  /** Returns true only on the third hit (destruction), not on ordinary damage. */
  hit(): boolean {
    if (this.disposed || this.health <= 0) return false;
    this.health--;
    if (this.health > 0) return false;
    this.deactivate(true);
    return true;
  }

  aimAt(origin: THREE.Vector3, target: THREE.Vector3): boolean {
    if (this.disposed || this.health <= 0 || !finitePosition(origin)) return false;
    this.craftBounds();
    this.ray.origin.copy(origin);
    if (!this.ray.intersectBox(this.bounds, this.intersection)) return false;
    target.copy(this.intersection);
    return true;
  }

  private craftBounds(): void {
    this.bounds.min.copy(this.craft.position).addScalar(-1.5);
    this.bounds.max.copy(this.craft.position).addScalar(1.5);
    this.bounds.min.y = this.craft.position.y - 0.35;
    this.bounds.max.y = this.craft.position.y + 0.85;
  }

  private hideWarning(): void {
    this.lane.visible = this.marker.visible = false;
    this.muzzle.scale.setScalar(0.16);
  }

  private deactivate(clearBolts: boolean): void {
    this.health = 0;
    this.craft.visible = false;
    this.phase = 'idle';
    this.countdown = COOLDOWN;
    this.shotsRemaining = 0;
    this.muzzleFlash = 0;
    this.attackPhase = 'recover';
    this.hideWarning();
    if (clearBolts) {
      for (const bolt of this.bolts) {
        bolt.life = 0;
        bolt.mesh.visible = false;
      }
    }
  }

  escape(): void {
    if (this.disposed) return;
    this.deactivate(true);
    this.previousValid = false;
  }

  reset(): void {
    if (this.disposed) return;
    this.escape();
    this.countdown = FIRST_ENCOUNTER_SECONDS;
  }

  dispose(): void {
    if (this.disposed) return;
    this.escape();
    this.disposed = true;
    this.root.removeFromParent();
    this.sphere.dispose();
    this.ring.dispose();
    this.cylinder.dispose();
    this.metal.dispose();
    this.glass.dispose();
    this.glow.dispose();
    this.warningMaterial.dispose();
  }
}
