import * as THREE from 'three';
import { FLIGHT_BOUNDS } from './rules.ts';

interface Bolt {
  readonly mesh: THREE.Group;
  readonly velocity: THREE.Vector3;
  sourceCraft: number;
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
const BOLT_POOL_SIZE = 24;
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
  private readonly crafts: THREE.Group[] = [];
  private readonly craftMuzzles: THREE.Mesh[] = [];
  private readonly craftOffsets: THREE.Vector3[] = [];
  private readonly oldCraftPositions: THREE.Vector3[] = [];
  private readonly craftHealth: number[] = [];
  private readonly variantMaterials: THREE.Material[] = [];
  private readonly hullMeshes: THREE.Mesh[] = [];
  private activeCraftCount = 1;
  private pendingHitCraft = -1;
  private motionTime = 0;
  private encounterIndex = 0;
  private readonly sphere = new THREE.SphereGeometry(1, 20, 12);
  private readonly boltHullGeometry = new THREE.ConeGeometry(0.16, 0.76, 5);
  private readonly boltWingGeometry = new THREE.ConeGeometry(0.1, 0.38, 3);
  private readonly boltCockpitGeometry = new THREE.SphereGeometry(0.1, 8, 6);
  private readonly boltMaterials: THREE.MeshBasicMaterial[] = [];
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
  private readonly impactEffects: { mesh: THREE.Mesh; life: number }[] = [];
  private readonly impactGeometry = new THREE.IcosahedronGeometry(0.12, 0);
  private readonly impactMaterials: THREE.MeshBasicMaterial[] = [];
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
  private readonly fireOrigin = new THREE.Vector3();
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
    for (let i = 0; i < 5; i++) {
      const craft = i === 0 ? this.craft : new THREE.Group();
      craft.name = i === 0 ? 'alien-raider' : `alien-raider-${i}`;
      this.crafts.push(craft);
      this.oldCraftPositions.push(new THREE.Vector3());
      this.craftHealth.push(0);
      this.craftOffsets.push(new THREE.Vector3());
      this.buildCraft(craft, i);
      this.root.add(craft);
    }
    const boltColors = [0xff3b18, 0x20a6c2, 0xffa52c, 0xb24cff, 0x7ce34d];
    for (let i = 0; i < 5; i++) this.boltMaterials.push(new THREE.MeshBasicMaterial({ color: boltColors[i]!, toneMapped: false }));
    for (let i = 0; i < BOLT_POOL_SIZE; i++) {
      const mesh = new THREE.Group();
      mesh.name = 'raider-bolt';
      const hull = new THREE.Mesh(this.boltHullGeometry, this.boltMaterials[0]!);
      hull.name = 'alien-bolt-hull';
      const wingLeft = new THREE.Mesh(this.boltWingGeometry, this.boltMaterials[0]!);
      const wingRight = new THREE.Mesh(this.boltWingGeometry, this.boltMaterials[0]!);
      wingLeft.name = 'alien-bolt-left-wing';
      wingRight.name = 'alien-bolt-right-wing';
      wingLeft.position.set(-0.17, 0, 0.04);
      wingRight.position.set(0.17, 0, 0.04);
      wingLeft.rotation.x = wingRight.rotation.x = Math.PI / 2;
      wingLeft.rotation.z = 0.42;
      wingRight.rotation.z = -0.42;
      const cockpit = new THREE.Mesh(this.boltCockpitGeometry, this.boltMaterials[0]!);
      cockpit.name = 'alien-bolt-cockpit';
      cockpit.position.z = -0.08;
      mesh.add(hull, wingLeft, wingRight, cockpit);
      mesh.visible = false;
      this.bolts.push({ mesh, velocity: new THREE.Vector3(), sourceCraft: 0, life: 0 });
      this.root.add(mesh);
    }
    for (let i = 0; i < 8; i++) {
      const color = new THREE.Color();
      color.setHSL(i / 8, 0.8, 0.58);
      const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, toneMapped: false });
      this.impactMaterials.push(material);
      const mesh = new THREE.Mesh(this.impactGeometry, material);
      mesh.name = 'alien-hit-spark';
      mesh.visible = false;
      this.impactEffects.push({ mesh, life: 0 });
      this.root.add(mesh);
    }
    this.lane.name = 'raider-warning-lane';
    this.lane.visible = false;
    this.marker.visible = false;
    for (let i = 0; i < 2; i++) {
      const sideLane = new THREE.Mesh(this.cylinder, this.warningMaterial);
      sideLane.name = `raider-warning-side-${i}`;
      sideLane.visible = false;
      this.sideLanes.push(sideLane);
      this.root.add(sideLane);
    }
    this.marker.name = 'raider-warning-target';
    this.marker.scale.setScalar(0.88);
    this.root.add(this.lane, this.marker);
    scene.add(this.root);
    this.reset();
  }

  private buildCraft(craft: THREE.Group, variant: number): void {
    const hullMaterial = variant === 0 ? this.metal : this.metal.clone();
    const glassMaterial = variant === 0 ? this.glass : this.glass.clone();
    const accent = variant === 0 ? this.glow : this.glow.clone();
    if (variant > 0) {
      const hues = [0x3b2636, 0x17475a, 0x59421b, 0x3b205b, 0x24502e];
      const glassHues = [0x9e2112, 0x20a6c2, 0xffa52c, 0xb24cff, 0x7ce34d];
      (hullMaterial as THREE.MeshStandardMaterial).color.setHex(hues[variant]!);
      (glassMaterial as THREE.MeshStandardMaterial).color.setHex(glassHues[variant]!);
      (glassMaterial as THREE.MeshStandardMaterial).emissive.setHex(glassHues[variant]!);
      (accent as THREE.MeshBasicMaterial).color.setHex(glassHues[variant]!);
      this.variantMaterials.push(hullMaterial, glassMaterial, accent);
    }
    const hull = new THREE.Mesh(this.sphere, hullMaterial);
    this.hullMeshes.push(hull);
    hull.scale.set(1.55, variant === 2 ? 0.48 : 0.36, variant === 3 ? 1.1 : 1.55);
    const dome = new THREE.Mesh(this.sphere, glassMaterial);
    dome.scale.set(variant === 4 ? 0.5 : 0.68, variant === 1 ? 0.68 : 0.52, 0.68);
    dome.position.y = 0.36;
    const rim = new THREE.Mesh(this.ring, accent);
    rim.rotation.x = Math.PI / 2;
    rim.scale.setScalar(variant === 3 ? 1.28 : 1.5);
    const muzzle = variant === 0 ? this.muzzle : new THREE.Mesh(this.sphere, accent);
    muzzle.name = variant === 0 ? 'raider-muzzle' : `raider-muzzle-${variant}`;
    muzzle.position.z = 1.4;
    muzzle.scale.setScalar(0.18);
    this.craftMuzzles.push(muzzle);
    craft.add(hull, dome, rim, muzzle);
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(this.fin, hullMaterial);
      wing.position.set(side * (variant === 2 ? 1.7 : 1.45), -0.04, 0.25);
      wing.rotation.z = side * -Math.PI * (variant === 1 ? 0.34 : 0.42);
      wing.rotation.y = side * 0.35;
      wing.scale.set(variant === 4 ? 0.65 : 0.85, 1.0, 0.25);
      craft.add(wing);
    }
    for (let i = 0; i < 8; i++) {
      const light = new THREE.Mesh(this.sphere, accent);
      const angle = i * Math.PI / 4;
      light.position.set(Math.cos(angle) * 1.44, 0.08, Math.sin(angle) * 1.44);
      light.scale.set(0.13, 0.09, 0.13);
      craft.add(light);
    }
    if (variant > 0) craft.rotation.y = variant % 2 ? 0.08 : -0.08;
  }

  get approaching(): boolean {
    let alive = 0;
    for (let i = 0; i < this.activeCraftCount; i++) if (this.crafts[i]!.visible) alive++;
    return !this.disposed && (alive > 0 || this.bolts.some(bolt => bolt.life > 0));
  }

  get hullRemaining(): number { return this.craftHealth.slice(0, this.activeCraftCount).reduce((sum, health, index) => sum + (this.crafts[index]!.visible ? health : 0), 0); }
  get maxHull(): number { return this.activeCraftCount * MAX_HEALTH; }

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
      if (this.approaching) this.escape();
      this.countdown = Math.max(0, this.countdown - dt);
      this.previousValid = false;
      return result;
    }
    if (!finitePosition(player)) return result;
    if (!allowSpawn && !this.approaching) {
      this.countdown = Math.max(0, this.countdown - dt);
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
        const outgoingBolts = this.bolts.some(bolt => bolt.life > 0);
        if (wasIdle && !outgoingBolts) this.countdown = Math.max(0, this.countdown - step);
        if (allowSpawn && !outgoingBolts && this.countdown <= EPSILON && !spawned) {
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
          if (this.hullRemaining === 0) {
            this.deactivate(false);
          } else if (this.shotsRemaining > 0) {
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
    this.activeCraftCount = this.encounterIndex % 5 + 1;
    this.encounterIndex++;
    this.motionTime = 0;
    const formation = [
      [0, 0, 0],
      [-4.2, 0, -0.8],
      [4.2, 0, -0.8],
      [-2.1, -3.2, -1.8],
      [2.1, -3.2, -1.8],
    ];
    for (let i = 0; i < this.crafts.length; i++) {
      const craft = this.crafts[i]!;
      const active = i < this.activeCraftCount;
      const offset = this.craftOffsets[i]!;
      const [x, y, z] = formation[i]!;
      offset.set(x!, y!, z!);
      craft.position.set(player.x + offset.x, player.y + offset.y, -110 + offset.z);
      this.clampCraft(craft);
      craft.rotation.set(0, 0, 0);
      craft.visible = active;
    }
    this.craft.rotation.set(0, 0, 0);
    this.craftHealth.fill(MAX_HEALTH);
    this.pendingHitCraft = -1;
    this.health = this.activeCraftCount * MAX_HEALTH;
    this.patternIndex = 0;
    this.pattern = PATTERN_ORDER[0]!;
    this.hitFlash = 0;
    this.phase = 'approach';
    this.timer = 0;
  }

  private clampCraft(craft: THREE.Group): void {
    // Formation offsets and drift must stay reachable by the player's straight-ahead shots.
    craft.position.x = THREE.MathUtils.clamp(craft.position.x, -FLIGHT_BOUNDS.x, FLIGHT_BOUNDS.x);
    craft.position.y = THREE.MathUtils.clamp(craft.position.y, -FLIGHT_BOUNDS.y, FLIGHT_BOUNDS.y);
  }

  private addImpact(position: THREE.Vector3, color: THREE.ColorRepresentation): void {
    const effect = this.impactEffects.find(candidate => candidate.life <= 0);
    if (!effect) return;
    effect.mesh.position.copy(position);
    effect.mesh.scale.setScalar(1.6);
    effect.mesh.material = this.impactMaterials.find(material => material.color.getHex() === new THREE.Color(color).getHex()) ?? this.impactMaterials[0]!;
    effect.mesh.scale.setScalar(1.6);
    effect.life = 0.35;
    effect.mesh.visible = true;
  }

  private advance(dt: number, speed: number, result: AttackResult): void {
    if (this.health > 0) {
      this.motionTime += dt;
      for (let i = 0; i < this.activeCraftCount; i++) {
        const craft = this.crafts[i]!;
        if (!craft.visible) continue;
        this.oldCraftPositions[i]!.copy(craft.position);
      }
      this.oldCraft.copy(this.craft.position);
      const canTrack = this.phase !== 'hold' || this.attackPhase === 'recover';
      if (canTrack) {
        const movement = TRACK_SPEED * dt;
        for (let i = 0; i < this.activeCraftCount; i++) {
          const craft = this.crafts[i]!;
          if (!craft.visible) continue;
          const offset = this.craftOffsets[i]!;
          const targetX = this.playerEnd.x + offset.x;
          const targetY = this.playerEnd.y + offset.y;
          const dx = THREE.MathUtils.clamp(targetX - craft.position.x, -movement, movement);
          const dy = THREE.MathUtils.clamp(targetY - craft.position.y, -movement, movement);
          craft.position.x += dx;
          craft.position.y += dy;
          craft.rotation.z = THREE.MathUtils.lerp(craft.rotation.z, THREE.MathUtils.clamp(-dx / Math.max(movement, EPSILON) * 0.28, -0.28, 0.28), Math.min(1, dt * 8));
          craft.rotation.x = THREE.MathUtils.lerp(craft.rotation.x, 0.08, Math.min(1, dt * 5));
          craft.position.x += Math.sin(this.motionTime * 1.35 + i * 1.71) * dt * 0.55;
          craft.position.y += Math.sin(this.motionTime * 1.9 + i * 2.37) * dt * 0.35;
          this.clampCraft(craft);
        }
      } else {
        for (let i = 0; i < this.activeCraftCount; i++) {
          const craft = this.crafts[i]!;
          if (!craft.visible) continue;
          craft.rotation.z = THREE.MathUtils.lerp(craft.rotation.z, 0, Math.min(1, dt * 8));
          craft.rotation.x = THREE.MathUtils.lerp(craft.rotation.x, 0.14, Math.min(1, dt * 6));
        }
      }
      if (this.phase === 'approach') {
        for (let i = 0; i < this.activeCraftCount; i++) {
          if (this.crafts[i]!.visible) this.crafts[i]!.position.z = Math.min(-24 + this.craftOffsets[i]!.z, this.crafts[i]!.position.z + speed * dt);
        }
      }
      if (this.phase === 'depart') {
        for (let i = 0; i < this.activeCraftCount; i++) {
          if (this.crafts[i]!.visible) this.crafts[i]!.position.z -= 46 * dt;
        }
      }
      this.timer = Math.max(0, this.timer - dt);
      if (this.phase === 'hold') this.holdRemaining = Math.max(0, this.holdRemaining - dt);
      for (let i = 0; i < this.activeCraftCount; i++) {
        const craft = this.crafts[i]!;
        if (!craft.visible) continue;
        this.relativeStart.copy(this.playerStart).sub(this.oldCraftPositions[i]!);
        this.relativeEnd.copy(this.playerEnd).sub(this.crafts[i]!.position);
        if (sweptHit(this.relativeStart, this.relativeEnd, 1.9, 1.25, 1.9)) {
          result.collided = true;
          this.deactivate(true);
          break;
        }
      }
      this.muzzleFlash = Math.max(0, this.muzzleFlash - dt);
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      this.metal.emissiveIntensity = this.hitFlash > 0 ? (this.hitFlash / 0.14) * 1.6 : 0;
      for (let i = 1; i < this.activeCraftCount; i++) {
        const material = this.hullMeshes[i]!.material as THREE.MeshStandardMaterial;
        material.emissive.setHex(this.hitFlash > 0 && this.crafts[i]!.visible ? 0xff7a33 : 0x000000);
        material.emissiveIntensity = this.hitFlash > 0 ? (this.hitFlash / 0.14) * 1.6 : 0;
      }
      if (this.attackPhase === 'warning') {
        const charge = 1 - this.timer / WARNING_SECONDS;
        for (let i = 0; i < this.activeCraftCount; i++) if (this.crafts[i]!.visible) this.craftMuzzles[i]!.scale.setScalar(0.18 + charge * 0.28);
        this.warningMaterial.opacity = 0.36 + charge * 0.5;
      } else {
        for (let i = 0; i < this.activeCraftCount; i++) if (this.crafts[i]!.visible) this.craftMuzzles[i]!.scale.setScalar(0.18 + this.muzzleFlash * 3.4);
      }
    }
    for (const effect of this.impactEffects) {
      if (effect.life <= 0) continue;
      effect.life = Math.max(0, effect.life - dt);
      const progress = 1 - effect.life / 0.35;
      effect.mesh.scale.setScalar(1.6 + progress * 5.5);
      (effect.mesh.material as THREE.MeshBasicMaterial).opacity = effect.life / 0.35;
      effect.mesh.visible = effect.life > 0;
    }
    for (const bolt of this.bolts) {
      if (bolt.life <= 0) continue;
      const travel = Math.min(dt, bolt.life);
      this.relativeStart.copy(this.playerStart).sub(bolt.mesh.position);
      bolt.mesh.position.addScaledVector(bolt.velocity, travel);
      this.relativeEnd.copy(this.playerStart).lerp(this.playerEnd, dt > 0 ? travel / dt : 0).sub(bolt.mesh.position);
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
    mesh.visible = false;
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
    this.marker.visible = false;
    this.lane.visible = false;
    for (const sideLane of this.sideLanes) sideLane.visible = false;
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
        any = (this.activeCraftCount > 1 ? this.fireAllAt(this.aimTarget) : this.fireAt(this.aimTarget)) || any;
      }
      return any;
    }
    if (this.pattern === 'sweep') {
      const index = this.shotsTotal - this.shotsRemaining;
      const t = this.shotsTotal > 1 ? index / (this.shotsTotal - 1) : 0.5;
      this.aimTarget.set(this.lockedTarget.x + (t * 2 - 1) * SWEEP_SPAN, this.lockedTarget.y, this.lockedTarget.z);
      return this.activeCraftCount > 1 ? this.fireAllAt(this.aimTarget) : this.fireAt(this.aimTarget);
    }
    return this.activeCraftCount > 1 ? this.fireAllAt(this.lockedTarget) : this.fireAt(this.lockedTarget);
  }

  private fireAllAt(target: THREE.Vector3): boolean {
    let fired = false;
    for (let i = 0; i < this.activeCraftCount; i++) {
      if (!this.crafts[i]!.visible) continue;
      this.fireOrigin.copy(this.crafts[i]!.position).add(this.craftMuzzles[i]!.position);
      fired = this.fireAt(target, this.fireOrigin, i) || fired;
    }
    return fired;
  }

  private fireAt(target: THREE.Vector3, origin = this.craft.position.clone().add(this.muzzle.position), sourceCraft = 0): boolean {
    const bolt = this.bolts.find(candidate => candidate.life <= 0);
    if (!bolt || this.health <= 0 || !this.crafts[sourceCraft]!.visible) return false;
    bolt.mesh.position.copy(origin);
    bolt.sourceCraft = sourceCraft;
    const accent = this.boltMaterials[sourceCraft]!;
    bolt.mesh.traverse(child => {
      if (child instanceof THREE.Mesh) child.material = accent;
    });
    bolt.velocity.copy(target).sub(bolt.mesh.position).normalize().multiplyScalar(BOLT_SPEED);
    this.direction.copy(bolt.velocity).normalize();
    bolt.mesh.quaternion.setFromUnitVectors(this.forward, this.direction);
    bolt.life = 3.5;
    bolt.mesh.visible = true;
    this.muzzleFlash = 0.08;
    this.craftMuzzles[sourceCraft]!.scale.setScalar(0.45);
    return true;
  }

  /** Query only: writes the nearest intersected craft center; never damages a craft. */
  targetIn(bounds: THREE.Box3, hitPosition: THREE.Vector3): boolean {
    this.pendingHitCraft = -1;
    if (this.disposed || this.health <= 0) return false;
    let selected = -1;
    let nearest = Infinity;
    for (let i = 0; i < this.activeCraftCount; i++) {
      if (!this.crafts[i]!.visible) continue;
      this.craftBounds(i);
      if (!bounds.intersectsBox(this.bounds)) continue;
      const distance = bounds.getCenter(this.aimTarget).distanceToSquared(this.crafts[i]!.position);
      if (distance < nearest) {
        nearest = distance;
        selected = i;
      }
    }
    if (selected < 0) return false;
    this.pendingHitCraft = selected;
    hitPosition.copy(this.crafts[selected]!.position);
    return true;
  }

  hit(): { destroyed: boolean; position: THREE.Vector3; color: number } | null {
    if (this.disposed || this.health <= 0) return null;
    const index = this.pendingHitCraft;
    this.pendingHitCraft = -1;
    if (index < 0 || index >= this.activeCraftCount || !this.crafts[index]!.visible) return null;
    const craft = this.crafts[index]!;
    const position = craft.position.clone();
    const color = this.boltMaterials[index]!.color.getHex();
    this.craftHealth[index]!--;
    this.health--;
    this.hitFlash = 0.14;
    this.addImpact(position, color);
    const destroyed = this.craftHealth[index] === 0;
    if (destroyed) craft.visible = false;
    if (this.hullRemaining === 0) {
      this.deactivate(false);
      this.countdown = Math.max(COOLDOWN - 3.5, ...this.bolts.map(bolt => bolt.life));
    }
    return { destroyed, position, color };
  }

  aimAt(origin: THREE.Vector3, target: THREE.Vector3): boolean {
    this.pendingHitCraft = -1;
    if (this.disposed || this.health <= 0 || !finitePosition(origin)) return false;
    let nearest = Infinity;
    let found = false;
    for (let i = 0; i < this.activeCraftCount; i++) {
      if (!this.crafts[i]!.visible) continue;
      this.craftBounds(i);
      this.ray.origin.copy(origin);
      const hit = this.ray.intersectBox(this.bounds, this.intersection);
      if (hit && origin.distanceToSquared(hit) < nearest) {
        nearest = origin.distanceToSquared(hit);
        target.copy(hit);
        found = true;
      }
    }
    return found;
  }

  private craftBounds(index: number): void {
    const craft = this.crafts[index]!;
    this.bounds.min.copy(craft.position).addScalar(-1.5);
    this.bounds.max.copy(craft.position).addScalar(1.5);
    this.bounds.min.y = craft.position.y - 0.35;
    this.bounds.max.y = craft.position.y + 0.85;
  }

  private hideWarning(): void {
    this.lane.visible = this.marker.visible = false;
    for (const sideLane of this.sideLanes) sideLane.visible = false;
    this.muzzle.scale.setScalar(0.18);
  }

  private deactivate(clearBolts: boolean): void {
    this.health = 0;
    if (clearBolts) {
      for (const bolt of this.bolts) {
        bolt.life = 0;
        bolt.mesh.visible = false;
      }
    }
    for (const craft of this.crafts) craft.visible = false;
    if (!clearBolts) {
      this.phase = 'idle';
      this.countdown = Math.max(COOLDOWN - 3.5, this.bolts.reduce((remaining, bolt) => Math.max(remaining, bolt.life), 0));
      this.shotsRemaining = 0;
      this.muzzleFlash = 0;
      this.hitFlash = 0;
      this.metal.emissiveIntensity = 0;
      this.attackPhase = 'recover';
      this.hideWarning();
      return;
    }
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
    this.encounterIndex = 0;
    this.countdown = FIRST_ENCOUNTER_SECONDS;
  }

  dispose(): void {
    if (this.disposed) return;
    this.escape();
    this.disposed = true;
    this.root.removeFromParent();
    this.sphere.dispose();
    this.boltHullGeometry.dispose();
    this.boltWingGeometry.dispose();
    this.boltCockpitGeometry.dispose();
    for (const material of this.boltMaterials) material.dispose();
    this.ring.dispose();
    this.cylinder.dispose();
    this.fin.dispose();
    this.metal.dispose();
    this.glass.dispose();
    this.glow.dispose();
    this.warningMaterial.dispose();
    for (const material of this.variantMaterials) material.dispose();
    for (const material of this.impactMaterials) material.dispose();
    this.impactGeometry.dispose();
  }
}
