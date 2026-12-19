import * as THREE from 'three';

interface Bolt {
  readonly mesh: THREE.Mesh;
  readonly velocity: THREE.Vector3;
  life: number;
}

type Phase = 'idle' | 'approach' | 'hold' | 'depart';
type AttackPhase = 'warning' | 'burst' | 'recover';
type AttackPattern = 'burst' | 'fan' | 'sweep';
type AttackResult = { collided: boolean; shotHit: boolean; fired: boolean };

const PATTERN_ORDER: readonly AttackPattern[] = ['burst', 'fan', 'sweep'];
const FIRST_ENCOUNTER_SECONDS = 6;
const COOLDOWN = 10;
const HOLD_SECONDS = 16;
const WARNING_SECONDS = 0.65;
const BURST_SHOTS = 8;
const SHOT_INTERVAL = 0.085;
const FAN_WAVES = 3;
const FAN_INTERVAL = 0.28;
const FAN_SPREAD = 0.18;
const SWEEP_SHOTS = 7;
const SWEEP_INTERVAL = 0.095;
const SWEEP_SPAN = 3.2;
const RECOVERY_SECONDS = 0.9;
const BOLT_SPEED = 32;
const TRACK_SPEED = 3.6;
const MAX_HEALTH = 4;
const BOLT_POOL_SIZE = 40;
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

/** One reusable aggressive raider and a bounded bolt pool. +Z faces the player; counterfire travels along -Z. */
export class AlienRaiders {
  private readonly root = new THREE.Group();
  private readonly craft = new THREE.Group();
  private readonly sphere = new THREE.SphereGeometry(1, 20, 12);
  private readonly ring = new THREE.TorusGeometry(1, 0.045, 8, 32);
  private readonly cylinder = new THREE.CylinderGeometry(1, 1, 1, 6);
  private readonly fin = new THREE.ConeGeometry(0.45, 1.85, 4);
  private readonly metal = new THREE.MeshStandardMaterial({ color: 0x3b2636, metalness: 0.88, roughness: 0.28, emissive: 0x000000, emissiveIntensity: 0 });
  private readonly glass = new THREE.MeshStandardMaterial({ color: 0x9e2112, emissive: 0x7c1608, metalness: 0.55, roughness: 0.16 });
  private readonly glow = new THREE.MeshBasicMaterial({ color: 0xff3b18, toneMapped: false });
  private readonly warningMaterial = new THREE.MeshBasicMaterial({ color: 0xff6229, transparent: true, opacity: 0.48, depthWrite: false, toneMapped: false });
  private readonly muzzle = new THREE.Mesh(this.sphere, this.glow);
  private readonly lane = new THREE.Mesh(this.cylinder, this.warningMaterial);
  private readonly sideLanes: THREE.Mesh[] = [];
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
  private readonly aimTarget = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly forward = new THREE.Vector3(0, 0, 1);
  private readonly bounds = new THREE.Box3();
  private readonly ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 0, -1));
  private readonly intersection = new THREE.Vector3();
  private phase: Phase = 'idle';
  private attackPhase: AttackPhase = 'recover';
  private pattern: AttackPattern = 'burst';
  private patternIndex = 0;
  private shotsRemaining = 0;
  private shotsTotal = 0;
  private muzzleFlash = 0;
  private hitFlash = 0;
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
    hull.scale.set(1.55, 0.36, 1.55);
    const dome = new THREE.Mesh(this.sphere, this.glass);
    dome.scale.set(0.68, 0.52, 0.68);
    dome.position.y = 0.36;
    const rim = new THREE.Mesh(this.ring, this.glow);
    rim.rotation.x = Math.PI / 2;
    rim.scale.setScalar(1.5);
    this.muzzle.name = 'raider-muzzle';
    this.muzzle.position.z = 1.4;
    this.muzzle.scale.setScalar(0.18);
    this.craft.add(hull, dome, rim, this.muzzle);
    // Swept predatory wing blades on both sides.
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(this.fin, this.metal);
      wing.position.set(side * 1.45, -0.04, 0.25);
      wing.rotation.z = side * -Math.PI * 0.42;
      wing.rotation.y = side * 0.35;
      wing.scale.set(0.85, 1.0, 0.25);
      this.craft.add(wing);
    }
    for (let i = 0; i < 8; i++) {
      const light = new THREE.Mesh(this.sphere, this.glow);
      const angle = i * Math.PI / 4;
      light.position.set(Math.cos(angle) * 1.44, 0.08, Math.sin(angle) * 1.44);
      light.scale.set(0.13, 0.09, 0.13);
      this.craft.add(light);
    }
    for (let i = 0; i < BOLT_POOL_SIZE; i++) {
      const mesh = new THREE.Mesh(this.sphere, this.glow);
      mesh.name = 'raider-bolt';
      mesh.scale.set(0.2, 0.2, 0.62);
      this.bolts.push({ mesh, velocity: new THREE.Vector3(), life: 0 });
      this.root.add(mesh);
    }
    this.lane.name = 'raider-warning-lane';
    for (let i = 0; i < 2; i++) {
      const sideLane = new THREE.Mesh(this.cylinder, this.warningMaterial);
      sideLane.name = `raider-warning-side-${i}`;
      sideLane.visible = false;
      this.sideLanes.push(sideLane);
      this.root.add(sideLane);
    }
    this.marker.name = 'raider-warning-target';
    this.marker.scale.setScalar(0.88);
    this.root.add(this.craft, this.lane, this.marker);
    scene.add(this.root);
    this.reset();
  }

  get approaching(): boolean {
    return !this.disposed && (this.health > 0 || this.bolts.some(bolt => bolt.life > 0));
  }

  get hullRemaining(): number { return this.health; }
  get maxHull(): number { return MAX_HEALTH; }

  get attackStatus(): string {
    if (this.health === 0) return this.approaching ? 'หลบกระสุนที่ยังเหลือ' : '';
    if (this.phase === 'approach') return 'เอเลี่ยนจู่โจมกำลังพุ่งเข้ามา!';
    if (this.phase === 'depart') return 'เอเลี่ยนกำลังถอย';
    if (this.attackPhase === 'warning') {
      if (this.pattern === 'fan') return 'ล็อกเป้าพลาสม่า 3 ทิศ · หลบให้พ้นรัศมี!';
      if (this.pattern === 'sweep') return 'เตรียมกวาดยิงขวาง · เคลื่อนที่ขึ้นลงหรือสวนทาง!';
      return 'กำลังล็อกแนวยิง · หลบออกจากเส้นเตือน!';
    }
    if (this.attackPhase === 'burst') {
      if (this.pattern === 'fan') return 'ระดมยิงกระจาย 3 ชุด · หลบต่อเนื่อง!';
      if (this.pattern === 'sweep') return 'กวาดยิง 7 นัด · หลบออกจากแนว!';
      return 'ยิงรัว 8 นัด · หลบด้านข้าง!';
    }
    return 'พักยิงสั้น ๆ · เล็งแล้วยิงสวน!';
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
    const approachSpeed = THREE.MathUtils.clamp(Number.isFinite(speed) ? speed : 0, 28, 88);
    this.frameStart.copy(this.previousValid ? this.previousPlayer : player);
    let remaining = dt;
    let elapsed = 0;
    let spawned = false;
    // Split at attack/phase boundaries, not render frames: bolts only move after emission.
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
        this.timer = 2.2;
        this.shotsRemaining = 0;
        this.attackPhase = 'recover';
        this.hideWarning();
      } else if (this.timer <= EPSILON) {
        if (this.phase === 'approach') {
          this.craft.position.z = -24;
          this.phase = 'hold';
          this.holdRemaining = HOLD_SECONDS;
          this.warn(this.playerEnd);
        } else if (this.phase === 'depart') {
          this.deactivate(false);
        } else if (this.attackPhase === 'warning' || this.attackPhase === 'burst') {
          if (this.attackPhase === 'warning') {
            this.hideWarning();
            this.attackPhase = 'burst';
            this.shotsTotal = this.pattern === 'fan' ? FAN_WAVES : this.pattern === 'sweep' ? SWEEP_SHOTS : BURST_SHOTS;
            this.shotsRemaining = this.shotsTotal;
          }
          result.fired = this.fireVolley() || result.fired;
          this.shotsRemaining--;
          if (this.shotsRemaining > 0) {
            this.timer = this.pattern === 'fan' ? FAN_INTERVAL : this.pattern === 'sweep' ? SWEEP_INTERVAL : SHOT_INTERVAL;
          } else {
            this.attackPhase = 'recover';
            this.timer = RECOVERY_SECONDS;
            this.patternIndex = (this.patternIndex + 1) % PATTERN_ORDER.length;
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
    this.craft.rotation.set(0, 0, 0);
    this.craft.visible = true;
    this.health = MAX_HEALTH;
    this.patternIndex = 0;
    this.pattern = PATTERN_ORDER[0]!;
    this.hitFlash = 0;
    this.phase = 'approach';
    this.timer = 0;
  }

  private advance(dt: number, speed: number, result: AttackResult): void {
    if (this.health > 0) {
      this.oldCraft.copy(this.craft.position);
      const canTrack = this.phase !== 'hold' || this.attackPhase === 'recover';
      if (canTrack) {
        const movement = TRACK_SPEED * dt;
        const dx = THREE.MathUtils.clamp(this.playerEnd.x - this.craft.position.x, -movement, movement);
        const dy = THREE.MathUtils.clamp(this.playerEnd.y - this.craft.position.y, -movement, movement);
        this.craft.position.x += dx;
        this.craft.position.y += dy;
        const targetRoll = dt > 0 ? THREE.MathUtils.clamp(-dx / (TRACK_SPEED * dt) * 0.28, -0.28, 0.28) : 0;
        this.craft.rotation.z = THREE.MathUtils.lerp(this.craft.rotation.z, targetRoll, Math.min(1, dt * 8));
        this.craft.rotation.x = THREE.MathUtils.lerp(this.craft.rotation.x, 0.08, Math.min(1, dt * 5));
      } else {
        this.craft.rotation.z = THREE.MathUtils.lerp(this.craft.rotation.z, 0, Math.min(1, dt * 8));
        this.craft.rotation.x = THREE.MathUtils.lerp(this.craft.rotation.x, 0.14, Math.min(1, dt * 6));
      }
      if (this.phase === 'approach') this.craft.position.z = Math.min(-24, this.craft.position.z + speed * dt);
      if (this.phase === 'depart') this.craft.position.z -= 46 * dt;
      this.timer = Math.max(0, this.timer - dt);
      if (this.phase === 'hold') this.holdRemaining = Math.max(0, this.holdRemaining - dt);
      this.relativeStart.copy(this.playerStart).sub(this.oldCraft);
      this.relativeEnd.copy(this.playerEnd).sub(this.craft.position);
      if (sweptHit(this.relativeStart, this.relativeEnd, 1.9, 1.25, 1.9)) {
        result.collided = true;
        this.deactivate(true);
      }
      this.muzzleFlash = Math.max(0, this.muzzleFlash - dt);
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      this.metal.emissive.setHex(this.hitFlash > 0 ? 0xff7a33 : 0x000000);
      this.metal.emissiveIntensity = this.hitFlash > 0 ? (this.hitFlash / 0.14) * 1.6 : 0;
      if (this.lane.visible) {
        const charge = 1 - this.timer / WARNING_SECONDS;
        this.muzzle.scale.setScalar(0.18 + charge * 0.28);
        this.warningMaterial.opacity = 0.36 + charge * 0.5;
      } else {
        this.muzzle.scale.setScalar(0.18 + this.muzzleFlash * 3.4);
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

  private positionLane(mesh: THREE.Mesh, target: THREE.Vector3): void {
    this.direction.copy(target).sub(this.craft.position).sub(this.muzzle.position);
    const length = Math.max(0.01, this.direction.length());
    this.direction.normalize();
    mesh.position.copy(this.craft.position).add(this.muzzle.position).addScaledVector(this.direction, length / 2);
    mesh.scale.set(0.04, length, 0.04);
    mesh.quaternion.setFromUnitVectors(this.up, this.direction);
    mesh.visible = true;
  }

  private warn(player: THREE.Vector3): void {
    this.pattern = PATTERN_ORDER[this.patternIndex]!;
    this.attackPhase = 'warning';
    this.timer = WARNING_SECONDS;
    this.lockedTarget.copy(player);
    this.positionLane(this.lane, this.lockedTarget);
    if (this.pattern === 'fan') {
      const originX = this.craft.position.x + this.muzzle.position.x;
      const originZ = this.craft.position.z + this.muzzle.position.z;
      const baseAngle = Math.atan2(this.lockedTarget.x - originX, Math.max(0.1, this.lockedTarget.z - originZ));
      const dist = Math.hypot(this.lockedTarget.x - originX, this.lockedTarget.z - originZ);
      for (let i = 0; i < 2; i++) {
        const angle = baseAngle + (i === 0 ? -FAN_SPREAD : FAN_SPREAD);
        this.aimTarget.set(originX + Math.sin(angle) * dist, this.lockedTarget.y, originZ + Math.cos(angle) * dist);
        this.positionLane(this.sideLanes[i]!, this.aimTarget);
      }
    } else if (this.pattern === 'sweep') {
      for (let i = 0; i < 2; i++) {
        this.aimTarget.set(this.lockedTarget.x + (i === 0 ? -SWEEP_SPAN : SWEEP_SPAN), this.lockedTarget.y, this.lockedTarget.z);
        this.positionLane(this.sideLanes[i]!, this.aimTarget);
      }
    } else {
      for (const sideLane of this.sideLanes) sideLane.visible = false;
    }
    this.marker.position.copy(this.lockedTarget);
    this.marker.position.z -= 0.5;
    this.warningMaterial.opacity = 0.36;
    this.marker.visible = true;
  }

  private fireVolley(): boolean {
    if (this.health <= 0) return false;
    if (this.pattern === 'fan') {
      const originX = this.craft.position.x + this.muzzle.position.x;
      const originZ = this.craft.position.z + this.muzzle.position.z;
      const baseAngle = Math.atan2(this.lockedTarget.x - originX, Math.max(0.1, this.lockedTarget.z - originZ));
      const dist = Math.hypot(this.lockedTarget.x - originX, this.lockedTarget.z - originZ);
      let any = false;
      for (const offset of [-FAN_SPREAD, 0, FAN_SPREAD]) {
        const angle = baseAngle + offset;
        this.aimTarget.set(originX + Math.sin(angle) * dist, this.lockedTarget.y, originZ + Math.cos(angle) * dist);
        any = this.fireAt(this.aimTarget) || any;
      }
      return any;
    }
    if (this.pattern === 'sweep') {
      const index = this.shotsTotal - this.shotsRemaining;
      const t = this.shotsTotal > 1 ? index / (this.shotsTotal - 1) : 0.5;
      this.aimTarget.set(this.lockedTarget.x + (t * 2 - 1) * SWEEP_SPAN, this.lockedTarget.y, this.lockedTarget.z);
      return this.fireAt(this.aimTarget);
    }
    return this.fireAt(this.lockedTarget);
  }

  private fireAt(target: THREE.Vector3): boolean {
    const bolt = this.bolts.find(candidate => candidate.life <= 0);
    if (!bolt || this.health <= 0) return false;
    bolt.mesh.position.copy(this.craft.position).add(this.muzzle.position);
    bolt.velocity.copy(target).sub(bolt.mesh.position).normalize().multiplyScalar(BOLT_SPEED);
    this.direction.copy(bolt.velocity).normalize();
    bolt.mesh.quaternion.setFromUnitVectors(this.forward, this.direction);
    bolt.life = 3.5;
    bolt.mesh.visible = true;
    this.muzzleFlash = 0.08;
    this.muzzle.scale.setScalar(0.45);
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

  /** Returns true only on the final hit (destruction), not on ordinary damage. */
  hit(): boolean {
    if (this.disposed || this.health <= 0) return false;
    this.health--;
    this.hitFlash = 0.14;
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
    for (const sideLane of this.sideLanes) sideLane.visible = false;
    this.muzzle.scale.setScalar(0.18);
  }

  private deactivate(clearBolts: boolean): void {
    this.health = 0;
    this.craft.visible = false;
    this.phase = 'idle';
    this.countdown = COOLDOWN;
    this.shotsRemaining = 0;
    this.muzzleFlash = 0;
    this.hitFlash = 0;
    this.metal.emissiveIntensity = 0;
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
    this.patternIndex = 0;
    this.pattern = PATTERN_ORDER[0]!;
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
    this.fin.dispose();
    this.metal.dispose();
    this.glass.dispose();
    this.glow.dispose();
    this.warningMaterial.dispose();
  }
}
