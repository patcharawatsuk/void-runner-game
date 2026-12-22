import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fieldRow, type FieldPattern, type HazardKind } from './FieldPatterns.ts';
import type { DebrisImpact } from './DebrisEffects';
import type { SpawnMode } from './EncounterDirector';
import { STAGE_HAZARDS, stageHazard } from './StageHazards.ts';
import type { JourneyZone } from './journey.ts';

type ObstacleKind = HazardKind | 'core';
type NaturalKind = 'asteroid' | 'ice' | 'comet' | 'metallic-asteroid' | 'meteoroid';

/** Deterministic, seam-safe deformation; variants never consume gameplay randomness. */
function naturalGeometry(kind: NaturalKind, variant: number): THREE.BufferGeometry {
  const icy = kind === 'ice';
  const metallic = kind === 'metallic-asteroid';
  const magma = kind === 'meteoroid';
  const geometry = icy || metallic
    ? new THREE.OctahedronGeometry(1, icy ? 1 + variant % 2 : 2)
    : new THREE.IcosahedronGeometry(1, 5);
  const positions = geometry.getAttribute('position');
  const colors = new Float32Array(positions.count * 3);
  const dark = new THREE.Color(
    icy ? 0x367b99
      : metallic ? [0x3d434d, 0x4b4744][variant % 2]!
      : magma ? 0x2a1d19
      : kind === 'comet' ? 0x343e45
      : [0x38343a, 0x49392f, 0x303b43, 0x45423b][variant % 4]!,
  );
  const light = new THREE.Color(
    icy ? 0xd6f5ff
      : metallic ? [0xc8d2df, 0xd8b996][variant % 2]!
      : magma ? 0x6b5046
      : kind === 'comet' ? 0xa4bac3
      : [0x9c9385, 0xb19779, 0x8b9a9c, 0xb2aaa0][variant % 4]!,
  );
  const ember = new THREE.Color(0xff6b21);
  const color = new THREE.Color();
  const craters = Array.from({ length: 7 }, (_, index) => {
    const y = -0.85 + index * 0.28;
    const angle = index * 2.39996 + variant * 1.7;
    const ring = Math.sqrt(1 - y * y);
    return { x: Math.cos(angle) * ring, y, z: Math.sin(angle) * ring, width: 0.19 + (index % 3) * 0.075 };
  });
  let extent = 0;
  for (let i = 0; i < positions.count; i++) {
    const length = Math.hypot(positions.getX(i), positions.getY(i), positions.getZ(i));
    const x = positions.getX(i) / length;
    const y = positions.getY(i) / length;
    const z = positions.getZ(i) / length;
    const broad = Math.sin(x * 4 + variant) * Math.cos(y * 5 - z * 3);
    const grain = Math.sin(x * 39 + y * 23 + z * 31) * Math.cos(y * 37 - z * 29);
    let relief = 0;
    let basin = 0;
    if (!icy) {
      for (const crater of craters) {
        const distance = Math.sqrt(Math.max(0, 2 - 2 * (x * crater.x + y * crater.y + z * crater.z))) / crater.width;
        const bowl = Math.exp(-distance * distance * 3);
        const rim = Math.exp(-(((distance - 0.92) / 0.19) ** 2));
        relief += rim * (metallic ? 0.08 : 0.055) - bowl * (metallic ? 0.14 : 0.19);
        basin += bowl;
      }
    }
    const radius = 0.94 + broad * (icy ? 0.16 : metallic ? 0.19 : 0.1) + grain * (icy ? 0.035 : 0.025) + relief;
    const px = x * radius * (variant % 3 === 0 ? 1.22 : 0.94);
    const py = y * radius * (variant % 3 === 1 ? 1.18 : 0.84);
    const pz = z * radius * (variant % 3 === 2 ? 1.24 : 0.93);
    positions.setXYZ(i, px, py, pz);
    extent = Math.max(extent, Math.hypot(px, py, pz));
    const frost = kind === 'comet' ? Math.max(0, Math.sin(x * 9 + y * 7 - z * 6)) * 0.42 : 0;
    color.copy(dark).lerp(light, THREE.MathUtils.clamp(0.48 + broad * 0.25 + grain * 0.13 - basin * 0.3 + frost, 0, 1));
    if (magma) {
      const fissure = Math.abs(Math.sin(x * 7.5 + y * 6.2 - z * 5.8 + variant));
      if (fissure < 0.22) color.lerp(ember, (1 - fissure / 0.22) * 0.95);
    }
    color.toArray(colors, i * 3);
  }
  // All variants fit the same unit sphere; tails never influence collision radii.
  geometry.scale(1 / extent, 1 / extent, 1 / extent);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function normalizeUnitGeometry(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map(part => {
    const clean = part.index ? part.toNonIndexed() : part;
    if (clean !== part) part.dispose();
    return clean;
  });
  const geometry = mergeGeometries(normalized)!;
  for (const part of normalized) part.dispose();
  const positions = geometry.getAttribute('position');
  let radius = 0;
  for (let i = 0; i < positions.count; i++) radius = Math.max(radius, Math.hypot(positions.getX(i), positions.getY(i), positions.getZ(i)));
  geometry.scale(1 / radius, 1 / radius, 1 / radius);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function painted(geometry: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const rgb = new THREE.Color(color);
  const colors = new Float32Array(geometry.getAttribute('position').count * 3);
  for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function crystalClusterGeometry(variant: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const palette = variant === 0 ? [0x82e6ff, 0x9fa8ff, 0x62c5f2] : [0xd1a3ff, 0x7de8f7, 0xb08cf5];
  const shardSpecs: [number, number, number, number, number, number][] = [
    [0.24, 1.35, 0, 0, 0.12 + variant * 0.1, 0.08],
    [0.18, 0.98, 0.28, -0.1, -0.52, 0.25],
    [0.16, 0.92, -0.26, -0.12, 0.58, -0.22],
    [0.14, 0.76, 0.05, 0.08, 0.22, -0.68],
    [0.13, 0.7, -0.08, 0.06, -0.3, 0.65],
  ];
  for (let i = 0; i < shardSpecs.length; i++) {
    const [r, h, x, y, rz, rx] = shardSpecs[i]!;
    const prism = new THREE.CylinderGeometry(0.02, r, h, 6);
    prism.rotateZ(rz);
    prism.rotateX(rx);
    prism.translate(x, y, 0);
    parts.push(painted(prism, palette[i % palette.length]!));
  }
  return normalizeUnitGeometry(parts);
}

function spaceMineGeometry(variant: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(painted(new THREE.IcosahedronGeometry(0.62, 1), variant === 0 ? 0x3b444f : 0x4b3f3c));
  const collar = new THREE.TorusGeometry(0.64, 0.06, 6, 12);
  collar.rotateX(Math.PI / 2);
  parts.push(painted(collar, 0xc8a448));
  const spikeDirs: [number, number, number][] = [
    [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
  ];
  const up = new THREE.Vector3(0, 1, 0);
  for (const [dx, dy, dz] of spikeDirs) {
    const dir = new THREE.Vector3(dx, dy, dz);
    const spike = new THREE.CylinderGeometry(0.035, 0.09, 0.45, 5);
    spike.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir));
    spike.translate(dx * 0.74, dy * 0.74, dz * 0.74);
    parts.push(painted(spike, 0x87939f));
    const cap = new THREE.OctahedronGeometry(0.11, 0);
    cap.translate(dx * 0.98, dy * 0.98, dz * 0.98);
    parts.push(painted(cap, 0xff5126));
  }
  return normalizeUnitGeometry(parts);
}

function ringDebrisGeometry(variant: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const arc = variant === 0 ? Math.PI * 1.45 : Math.PI * 1.15;
  const ring = new THREE.TorusGeometry(0.85, 0.14, 6, 14, arc);
  parts.push(painted(ring, variant === 0 ? 0x8e99a6 : 0xb29a7c));
  for (let i = 0; i < 4; i++) {
    const angle = (i / 3) * arc;
    const strut = new THREE.BoxGeometry(0.12, 0.5, 0.16);
    strut.rotateZ(angle);
    strut.translate(Math.cos(angle) * 0.65, Math.sin(angle) * 0.65, 0);
    parts.push(painted(strut, 0xd8a84b));
  }
  const plate = new THREE.BoxGeometry(0.62, 0.08, 0.48);
  plate.rotateZ(0.45);
  plate.translate(Math.cos(arc * 0.5) * 0.92, Math.sin(arc * 0.5) * 0.92, 0.12);
  parts.push(painted(plate, 0x3f7da8));
  return normalizeUnitGeometry(parts);
}

function wreckageGeometry(kind: 'satellite' | 'wreckage', variant: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (geometry: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0) => {
    geometry.translate(x, y, z);
    parts.push(painted(geometry, color));
  };
  if (kind === 'satellite') {
    add(new THREE.BoxGeometry(0.55, 0.65, 0.55), 0xc5ac72);
    for (const side of [-1, 1]) {
      add(new THREE.BoxGeometry(0.72, 0.08, 0.65), 0x3c7fae, side * 0.65, side * variant * 0.12);
      for (const stripe of [-0.2, 0, 0.2]) add(new THREE.BoxGeometry(0.02, 0.09, 0.65), 0xb6d9e5, side * 0.65 + stripe, side * variant * 0.12);
    }
    add(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 5), 0xe4ddd0, 0, 0.55);
  } else {
    const shell = new THREE.CylinderGeometry(0.38, 0.55, 1.25, 7, 1, true);
    shell.rotateX(Math.PI / 2);
    add(shell, variant === 0 ? 0xa2a8b1 : 0xa7876c);
    const wing = new THREE.BoxGeometry(1.55, 0.12, 0.55);
    wing.rotateZ(0.22 + variant * 0.2);
    add(wing, 0x6f8193, 0.12, -0.12, 0.2);
    add(new THREE.BoxGeometry(0.15, 0.75, 0.4), 0xdcae58, -0.12, 0.25, 0.4);
    add(new THREE.CylinderGeometry(0.23, 0.3, 0.2, 7).rotateX(Math.PI / 2), 0x373f4b, 0, 0, 0.7);
  }
  return normalizeUnitGeometry(parts);
}

function cometTailGeometry(warm = false): THREE.BufferGeometry {
  const length = warm ? 4.8 : 8;
  const geometry = new THREE.CylinderGeometry(warm ? 1.05 : 1.8, 0.34, length, 14, 12, true);
  const positions = geometry.getAttribute('position');
  const colors = new Float32Array(positions.count * 4);
  const color = new THREE.Color();
  const near = new THREE.Color(warm ? 0xffb35c : 0xb1e7ed);
  const far = new THREE.Color(warm ? 0xd93c14 : 0x496fa5);
  for (let i = 0; i < positions.count; i++) {
    const t = (positions.getY(i) + length / 2) / length;
    positions.setXYZ(i, positions.getX(i) + t * t * (warm ? 0.3 : 0.8), positions.getZ(i) * 0.7, -0.3 - t * length);
    color.copy(near).lerp(far, t);
    color.toArray(colors, i * 4);
    colors[i * 4 + 3] = (1 - t) ** 2 * (warm ? 0.22 : 0.07 + Math.sin(t * Math.PI) * 0.16);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function orbitalDebrisGeometry(kind: 'rocket-stage' | 'collision-debris' | 'astronaut-equipment' | 'micro-debris', variant: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (geometry: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0) => {
    geometry.translate(x, y, z);
    parts.push(painted(geometry, color));
  };
  if (kind === 'rocket-stage') {
    const body = new THREE.CylinderGeometry(variant ? 0.32 : 0.4, 0.52, 1.65, 8, 1, true);
    body.rotateX(Math.PI / 2);
    add(body, variant ? 0xb8aa91 : 0xc5c8c5);
    add(new THREE.CylinderGeometry(0.16, 0.2, 0.22, 8).rotateX(Math.PI / 2), 0x383f47, 0, 0, 0.8);
    for (const side of [-1, 1]) {
      const fin = new THREE.BoxGeometry(0.08, 0.55, 0.4);
      fin.rotateZ(side * 0.35);
      add(fin, 0xd67e45, side * 0.4, -0.45, 0.42);
    }
  } else if (kind === 'collision-debris') {
    for (let i = 0; i < 5; i++) {
      const chunk = new THREE.TetrahedronGeometry(0.3 + ((i + variant) % 3) * 0.08, 0);
      chunk.rotateX(i * 0.71);
      chunk.rotateZ(i * 1.13);
      add(chunk, [0xa7b1bb, 0x786e62, 0xd0a64e, 0x58697b][(i + variant) % 4]!, Math.cos(i * 2.4) * 0.52, Math.sin(i * 2.4) * 0.43, ((i % 3) - 1) * 0.25);
    }
  } else if (kind === 'astronaut-equipment') {
    const pack = new THREE.BoxGeometry(0.55, 0.68, 0.32);
    pack.rotateZ(variant ? -0.22 : 0.18);
    add(pack, variant ? 0xe3e4da : 0xc9d2d4);
    add(new THREE.BoxGeometry(0.3, 0.16, 0.12), 0xe5a845, 0, 0.16, 0.23);
    const tether = new THREE.TorusGeometry(0.55, 0.035, 5, 16, Math.PI * 1.55);
    tether.rotateX(Math.PI / 2);
    add(tether, 0x69bce1, 0.18, -0.1, -0.08);
    add(new THREE.CylinderGeometry(0.07, 0.09, 0.42, 7), 0x74818a, -0.3, -0.42, 0.1);
  } else {
    for (let i = 0; i < 8; i++) {
      const flake = new THREE.TetrahedronGeometry(0.13 + (i % 3) * 0.025, 0);
      flake.rotateX(i * 0.81 + variant);
      flake.rotateY(i * 1.31);
      add(flake, [0xb8d8e5, 0xe0c982, 0x9aa9b7, 0x6c9fbd][(i + variant) % 4]!, Math.cos(i * 2.4) * 0.62, Math.sin(i * 2.4) * 0.62, (i % 3 - 1) * 0.3);
    }
  }
  return normalizeUnitGeometry(parts);
}

interface PooledObstacle {
  readonly kind: ObstacleKind;
  readonly object: THREE.Group;
  readonly solid: THREE.Mesh;
  readonly damageStages: THREE.LineSegments[];
  splitFragment: boolean;
  active: boolean;
  canSplit: boolean;
  health: number;
  maxHealth: number;
  radius: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  scale: number;
  phase: number;
  closestPass: number;
  passCounted: boolean;
  passProtected: boolean;
}

/** Reusable output; pickup positions remain valid until this buffer is used again. */
export class ObstacleUpdate {
  crashed = false;
  nearMisses = 0;
  readonly pickups: THREE.Vector3[] = [];
  private readonly positions = Array.from({ length: 14 }, () => new THREE.Vector3());

  reset(): void {
    this.crashed = false;
    this.nearMisses = 0;
    this.pickups.length = 0;
  }

  collect(x: number, y: number, z: number): void {
    const index = this.pickups.length;
    const position = this.positions[index] ?? (this.positions[index] = new THREE.Vector3());
    this.pickups.push(position.set(x, y, z));
  }
}

const PLAYER_RADIUS = 0.4;
const SAFE_SECONDS = 2;
const ROCK_KINDS = new Set<ObstacleKind>(['asteroid', 'ice', 'metallic-asteroid', 'meteoroid']);
const ROCK_DAMAGE_STEPS = 3;
const random = (min: number, max: number): number => min + Math.random() * (max - min);

/** Squared distance from the relative player sweep to the solid's center. */
function sweptDistanceSquared(
  sx: number, sy: number, sz: number,
  ex: number, ey: number, ez: number,
): number {
  const dx = ex - sx;
  const dy = ey - sy;
  const dz = ez - sz;
  const lengthSquared = dx * dx + dy * dy + dz * dz;
  const t = lengthSquared > 0
    ? THREE.MathUtils.clamp(-(sx * dx + sy * dy + sz * dz) / lengthSquared, 0, 1)
    : 0;
  return (sx + dx * t) ** 2 + (sy + dy * t) ** 2 + (sz + dz * t) ** 2;
}

export class ObstacleManager {
  private readonly root = new THREE.Group();
  private readonly pool: PooledObstacle[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly damageMaterials: THREE.LineBasicMaterial[] = [];
  private readonly fragmentGeometry = new THREE.TetrahedronGeometry(0.22, 0);
  private readonly fragmentMaterialCache = new Map<'asteroid' | 'ice', THREE.MeshStandardMaterial>();
  private readonly childFragmentPool: PooledObstacle[] = [];
  private readonly previousPlayer = new THREE.Vector3();
  private readonly clearanceBounds = new THREE.Box3();
  private readonly collisionMatrix = new THREE.Matrix4();
  private readonly inverseVisualScale = new THREE.Vector3(1, 1, 1);
  private visualScale = 1;

  setMobileVisuals(mobile: boolean): void {
    const scale = mobile ? 1.3 : 1;
    if (scale === this.visualScale) return;
    this.visualScale = scale;
    this.inverseVisualScale.setScalar(1 / scale);
    for (const item of this.pool) {
      if (item.kind !== 'core') item.object.scale.setScalar(item.scale * scale);
    }
  }

  private updateCollisionBounds(item: PooledObstacle): void {
    item.solid.updateWorldMatrix(true, false);
    // Remove presentation scaling from the solid's axes, retaining its world position.
    this.collisionMatrix.copy(item.solid.matrixWorld).scale(this.inverseVisualScale);
    this.clearanceBounds.copy(item.solid.geometry.boundingBox!).applyMatrix4(this.collisionMatrix);
  }
  private readonly aimRay = new THREE.Ray();
  private readonly aimIntersection = new THREE.Vector3();
  private previousPlayerValid = false;
  private wasPlaying = false;
  private menuSeeded = false;
  private elapsed = 0;
  private spawnCountdown = 0.2;
  private disposed = false;
  private spawnMode: SpawnMode = 'normal';
  private corridorX = 0;
  private pattern: FieldPattern = 'scatter';
  private patternSeed = 0;
  private rowIndex = 0;
  private fieldInterval = 1.6;
  private recoveryX = 0;
  private recoveryY = 0;
  private stage: JourneyZone['name'] | null = null;

  setStage(stage: JourneyZone['name']): void { this.stage = stage; }

  get hazardsRemain(): boolean { return this.pool.some(item => item.active && item.kind !== 'core'); }

  setEncounter(mode: SpawnMode, corridorX: number, pattern: FieldPattern = 'scatter', seed = 0): void {
    if (this.spawnMode !== mode) {
      this.spawnCountdown = 0.2;
      if (mode === 'field') {
        this.rowIndex = 0;
        this.fieldInterval = 1.6;
      }
    }
    this.spawnMode = mode;
    this.corridorX = corridorX;
    this.pattern = pattern;
    this.patternSeed = seed;
  }

  constructor(scene: THREE.Scene) {
    this.root.name = 'pooled-obstacles';
    scene.add(this.root);

    const shapes: Record<HazardKind, THREE.BufferGeometry[]> = {
      asteroid: Array.from({ length: 4 }, (_, i) => naturalGeometry('asteroid', i)),
      ice: Array.from({ length: 4 }, (_, i) => naturalGeometry('ice', i)),
      comet: Array.from({ length: 3 }, (_, i) => naturalGeometry('comet', i)),
      satellite: Array.from({ length: 2 }, (_, i) => wreckageGeometry('satellite', i)),
      wreckage: Array.from({ length: 2 }, (_, i) => wreckageGeometry('wreckage', i)),
      'metallic-asteroid': Array.from({ length: 2 }, (_, i) => naturalGeometry('metallic-asteroid', i)),
      'solar-crystal': Array.from({ length: 2 }, (_, i) => crystalClusterGeometry(i)),
      'space-mine': Array.from({ length: 2 }, (_, i) => spaceMineGeometry(i)),
      meteoroid: Array.from({ length: 2 }, (_, i) => naturalGeometry('meteoroid', i)),
      'ring-debris': Array.from({ length: 2 }, (_, i) => ringDebrisGeometry(i)),
      'rocket-stage': Array.from({ length: 2 }, (_, i) => orbitalDebrisGeometry('rocket-stage', i)),
      'collision-debris': Array.from({ length: 2 }, (_, i) => orbitalDebrisGeometry('collision-debris', i)),
      'astronaut-equipment': Array.from({ length: 2 }, (_, i) => orbitalDebrisGeometry('astronaut-equipment', i)),
      'micro-debris': Array.from({ length: 2 }, (_, i) => orbitalDebrisGeometry('micro-debris', i)),
    };
    this.geometries.push(this.fragmentGeometry);
    for (const kind of ['asteroid', 'ice'] as const) {
      this.fragmentMaterialCache.set(kind, new THREE.MeshStandardMaterial({ color: kind === 'ice' ? 0x8ecfe8 : 0x8b7563, roughness: kind === 'ice' ? 0.25 : 0.95, flatShading: true }));
    }
    this.materials.push(...this.fragmentMaterialCache.values());
    const tailGeometry = cometTailGeometry(false);
    const magmaTailGeometry = cometTailGeometry(true);
    const coreGeometry = new THREE.TorusGeometry(0.72, 0.13, 8, 20);
    const coreHaloGeometry = new THREE.TorusGeometry(1.02, 0.035, 6, 48);
    const coreOrbitGeometry = new THREE.TorusGeometry(0.88, 0.025, 6, 40);
    const innerCoreGeometry = new THREE.OctahedronGeometry(0.23);
    const coreShardGeometry = new THREE.TetrahedronGeometry(0.11, 0);
    const damageGeometries = Array.from({ length: ROCK_DAMAGE_STEPS }, (_, index) => {
      const points: THREE.Vector3[] = [];
      const segments = 12 + index * 5;
      for (let segment = 0; segment < segments; segment++) {
        const a = (segment / segments) * Math.PI * 2;
        const b = ((segment + 0.45 + (segment % 3) * 0.15) / segments) * Math.PI * 2;
        const radiusA = 0.34 + (segment % 4) * 0.1;
        const radiusB = radiusA + (segment % 2 ? 0.06 : -0.04);
        points.push(new THREE.Vector3(Math.cos(a) * radiusA, Math.sin(a) * radiusA, 1.015));
        points.push(new THREE.Vector3(Math.cos(b) * radiusB, Math.sin(b) * radiusB, 1.015));
      }
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      this.geometries.push(geometry);
      return geometry;
    });
    this.geometries.push(...Object.values(shapes).flat(), this.fragmentGeometry, tailGeometry, magmaTailGeometry, coreGeometry, coreHaloGeometry, coreOrbitGeometry, innerCoreGeometry, coreShardGeometry, ...damageGeometries);

    const surfaces: Record<HazardKind, THREE.Material> = {
      asteroid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, metalness: 0, flatShading: true }),
      ice: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.22, metalness: 0, clearcoat: 0.65, clearcoatRoughness: 0.15, ior: 1.31, flatShading: true }),
      comet: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.76, metalness: 0, flatShading: true }),
      satellite: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.65, flatShading: true }),
      wreckage: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.75, flatShading: true, side: THREE.DoubleSide }),
      'metallic-asteroid': new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.88, flatShading: true }),
      'solar-crystal': new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.14, metalness: 0.08, clearcoat: 0.9, clearcoatRoughness: 0.1, emissive: 0x162d48, emissiveIntensity: 0.45, flatShading: true }),
      'space-mine': new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.72, emissive: 0x260804, emissiveIntensity: 0.4, flatShading: true }),
      meteoroid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.1, emissive: 0x3a1000, emissiveIntensity: 0.55, flatShading: true }),
      'ring-debris': new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.78, flatShading: true }),
      'rocket-stage': new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.54, metalness: 0.72, flatShading: true, side: THREE.DoubleSide }),
      'collision-debris': new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.65, flatShading: true }),
      'astronaut-equipment': new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.38, flatShading: true }),
      'micro-debris': new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.72, flatShading: true }),
    };
    const tailMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
    const damageMaterials = [0x090b0e, 0x050608, 0x020304].map(color => new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false }));
    this.damageMaterials.push(...damageMaterials);
    const coreMaterial = new THREE.MeshBasicMaterial({ color: 0x82ffd7, toneMapped: false });
    const coreHaloMaterial = new THREE.MeshBasicMaterial({ color: 0x45edff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const coreOrbitMaterial = new THREE.MeshBasicMaterial({ color: 0xd8fff0, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const innerCoreMaterial = new THREE.MeshBasicMaterial({ color: 0xe1fff4, toneMapped: false });
    this.materials.push(...Object.values(surfaces), tailMaterial, coreMaterial, coreHaloMaterial, coreOrbitMaterial, innerCoreMaterial);

    for (const kind of ['asteroid', 'ice'] as const) {
      for (let index = 0; index < 12; index++) {
        const object = new THREE.Group();
        object.name = `${kind}-fragment`;
        object.visible = false;
        const solid = new THREE.Mesh(shapes[kind][index % shapes[kind].length]!, surfaces[kind]);
        solid.name = `${kind}-nucleus`;
        const damageStages: THREE.LineSegments[] = [];
        for (let stage = 0; stage < ROCK_DAMAGE_STEPS; stage++) {
          const scar = new THREE.LineSegments(damageGeometries[stage]!, damageMaterials[stage]!);
          scar.name = `${kind}-crack-${stage + 1}`;
          scar.visible = false;
          damageStages.push(scar);
          object.add(scar);
        }
        object.add(solid);
        object.userData.isSplitFragment = true;
        this.root.add(object);
        const fragment: PooledObstacle = { kind, object, solid, damageStages, splitFragment: true, active: false, canSplit: false, health: 1, maxHealth: 1, radius: 0.4, spinX: 0, spinY: 0, spinZ: 0, scale: 0.4, phase: 0, closestPass: Infinity, passCounted: false, passProtected: false };
        this.childFragmentPool.push(fragment);
        this.pool.push(fragment);
      }
    }
    const counts: ReadonlyArray<readonly [ObstacleKind, number]> = [
      ['asteroid', 30], ['ice', 26], ['comet', 12], ['satellite', 10], ['wreckage', 10],
      ['metallic-asteroid', 12], ['solar-crystal', 10], ['space-mine', 10], ['meteoroid', 10], ['ring-debris', 10],
      ['rocket-stage', 8], ['collision-debris', 10], ['astronaut-equipment', 8], ['micro-debris', 16],
      ['core', 14],
    ];
    for (const [kind, count] of counts) {
      for (let i = 0; i < count; i++) {
        const object = new THREE.Group();
        object.name = kind;
        object.visible = false;
        const solid = kind === 'core'
          ? new THREE.Mesh(coreGeometry, coreMaterial)
          : new THREE.Mesh(shapes[kind][i % shapes[kind].length]!, surfaces[kind]);
        solid.name = kind === 'core' ? 'core-ring' : `${kind}-nucleus`;
        const damageStages: THREE.LineSegments[] = [];
        if (kind !== 'core' && ROCK_KINDS.has(kind)) {
          for (let stage = 0; stage < ROCK_DAMAGE_STEPS; stage++) {
            const scar = new THREE.LineSegments(damageGeometries[stage]!, damageMaterials[stage]!);
            scar.name = `${kind}-crack-${stage + 1}`;
            scar.scale.setScalar(0.97);
            scar.visible = false;
            damageStages.push(scar);
            object.add(scar);
          }
        }
        object.add(solid);
        if (kind === 'core') {
          const halo = new THREE.Mesh(coreHaloGeometry, coreHaloMaterial);
          halo.name = 'core-energy-halo';
          const orbit = new THREE.Mesh(coreOrbitGeometry, coreOrbitMaterial);
          orbit.name = 'core-energy-orbit';
          orbit.rotation.set(0.75, 0.2, 0.3);
          const sparkle = new THREE.Mesh(coreShardGeometry, coreHaloMaterial);
          sparkle.name = 'core-energy-sparkle';
          sparkle.position.set(0.87, 0.52, 0);
          object.add(halo, orbit, sparkle, new THREE.Mesh(innerCoreGeometry, innerCoreMaterial));
        } else if (kind === 'comet' || kind === 'meteoroid') {
          const tail = new THREE.Mesh(kind === 'meteoroid' ? magmaTailGeometry : tailGeometry, tailMaterial);
          tail.name = kind === 'meteoroid' ? 'meteoroid-tail' : 'comet-tail';
          object.add(tail);
        }
        object.userData.isSplitFragment = false;
        object.userData.canSplit = kind === 'asteroid' || kind === 'ice';
        this.root.add(object);
        this.pool.push({ kind, object, solid, damageStages, splitFragment: false, active: false, canSplit: false, health: 1, maxHealth: 1, radius: 1, spinX: 0, spinY: 0, spinZ: 0, scale: 1, phase: 0, closestPass: Infinity, passCounted: false, passProtected: false });
      }
    }
    this.reset();
  }

  update(dt: number, speed: number, playerPosition: THREE.Vector3 | null, phased = false, allowNearMiss = true, output?: ObstacleUpdate): { crashed: boolean; pickups: THREE.Vector3[]; nearMisses: number } {
    output?.reset();
    const result = output ?? { crashed: false, pickups: [] as THREE.Vector3[], nearMisses: 0 };
    if (this.disposed || !Number.isFinite(dt) || dt <= 0) return result;
    const playing = playerPosition !== null;
    if (playing && !this.wasPlaying) this.reset();
    this.wasPlaying = playing;
    if (!playing && !this.menuSeeded) {
      this.menuSeeded = true;
      const previewKinds: ObstacleKind[] = ['core', 'asteroid', 'metallic-asteroid', 'ice', 'solar-crystal', 'comet', 'meteoroid', 'ring-debris', 'space-mine', 'satellite', 'rocket-stage', 'collision-debris', 'astronaut-equipment', 'micro-debris', 'wreckage'];
      for (let i = 0; i < 20; i++) {
        const item = this.spawn(previewKinds[i % previewKinds.length]!);
        if (item) item.object.position.z = -185 + i * 9;
      }
    }

    const previousElapsed = this.elapsed;
    this.elapsed = playing ? this.elapsed + dt : 0;
    const movement = Math.max(0, Number.isFinite(speed) ? speed : 0) * dt;
    const canCollide = playing && this.elapsed >= SAFE_SECONDS;
    for (const item of this.pool) {
      if (!item.active) continue;
      const position = item.object.position;
      const previousX = position.x;
      const previousY = position.y;
      const previousZ = position.z;
      position.z += movement;
      let collisionZ = position.z;
      // Spin only the nucleus: the decorative tail always trails travel along -Z.
      const rotation = item.kind === 'core' ? item.object.rotation : item.solid.rotation;
      rotation.x += item.spinX * dt;
      rotation.y += item.spinY * dt;
      rotation.z += item.spinZ * dt;
      if (item.kind !== 'core') {
        for (const scar of item.damageStages) {
          scar.rotation.copy(item.solid.rotation);
          scar.scale.copy(item.object.scale).multiplyScalar(0.97);
        }
      }
      item.phase += dt * 2.8;
      if (item.kind === 'core') {
        if (canCollide && playerPosition) {
          const dx = playerPosition.x - position.x;
          const dy = playerPosition.y - position.y;
          const startZ = previousZ - playerPosition.z;
          const endZ = position.z - playerPosition.z;
          // Only nearby cores approach the ship; integrate time inside the depth window, including warp.
          if (dx * dx + dy * dy <= 9 && startZ <= 1.35 && endZ >= -10) {
            const activeTime = movement > 0
              ? dt * Math.max(0, Math.min(endZ, 1.35) - Math.max(startZ, -10)) / movement
              : dt;
            const pull = 1 - Math.exp(-Math.max(9, speed * 0.09) * activeTime);
            position.x += dx * pull;
            position.y += dy * pull;
            // Sweep only to the end of the pull, not along an artificial diagonal to far behind the ship.
            collisionZ = Math.min(position.z, playerPosition.z + 1.35);
          }
        }
        item.object.scale.setScalar(1 + Math.sin(item.phase) * 0.08);
        const halo = item.object.getObjectByName('core-energy-halo');
        const orbit = item.object.getObjectByName('core-energy-orbit');
        const sparkle = item.object.getObjectByName('core-energy-sparkle');
        if (halo) {
          halo.rotation.z += dt * 0.72;
          const swell = 1 + Math.sin(item.phase * 1.4) * 0.08;
          halo.scale.set(swell, swell, 1);
        }
        if (orbit) orbit.rotation.y += dt * 1.1;
        if (sparkle) {
          sparkle.rotation.x += dt * 1.7;
          sparkle.rotation.y += dt * 1.2;
        }
      }

      // Test before recycling: a long frame can carry an object through the player and past z=20.
      if (canCollide && playerPosition) {
        const previous = this.previousPlayerValid ? this.previousPlayer : playerPosition;
        const distanceSquared = sweptDistanceSquared(
          previous.x - previousX, previous.y - previousY, previous.z - previousZ,
          playerPosition.x - position.x, playerPosition.y - position.y, playerPosition.z - collisionZ,
        );
        const hitRadius = item.kind === 'core' ? 1.35 : item.radius + PLAYER_RADIUS;
        if (distanceSquared <= hitRadius * hitRadius) {
          if (item.kind === 'core') {
            if (output) output.collect(position.x, position.y, playerPosition.z);
            else result.pickups.push(new THREE.Vector3(position.x, position.y, playerPosition.z));
            this.recycle(item);
          } else if (!phased) {
            result.crashed = true;
          }
        }
        if (item.kind !== 'core' && !item.passCounted) {
          const nearRadius = hitRadius + 0.65;
          item.closestPass = Math.min(item.closestPass, distanceSquared);
          if (distanceSquared <= nearRadius * nearRadius && (phased || !allowNearMiss)) item.passProtected = true;
          if (position.z - playerPosition.z > nearRadius) {
            item.passCounted = true;
            if (!phased && allowNearMiss && !item.passProtected && item.closestPass > hitRadius * hitRadius && item.closestPass <= nearRadius * nearRadius) result.nearMisses++;
          }
        }
      }
      if (position.z > 20) this.recycle(item);
    }

    const spawningTime = playing
      ? Math.max(0, this.elapsed - SAFE_SECONDS) - Math.max(0, previousElapsed - SAFE_SECONDS)
      : dt;
    const spawnEnabled = !playing || (this.spawnMode !== 'warning' && this.spawnMode !== 'clearing');
    if (spawnEnabled) this.spawnCountdown -= spawningTime;
    const difficulty = playing ? Math.min(1, Math.max(0, this.elapsed - SAFE_SECONDS) / 120) : 0;
    const interval = playing && this.spawnMode === 'recovery' ? 1.8 : playing ? 1.25 - difficulty * 0.78 : 1.1;
    let spawned = 0;
    const spawnLimit = playing && this.spawnMode === 'field' ? 1 : 4;
    while (spawnEnabled && this.spawnCountdown <= 0 && spawned < spawnLimit) {
      if (playing && this.spawnMode === 'field') {
        this.spawnFieldRow();
      } else if (playing && this.spawnMode === 'recovery') {
        const core = this.spawn('core');
        if (core) core.object.position.set(this.recoveryX, this.recoveryY, -65);
      } else {
        const roll = Math.random();
        const cometChance = playing ? 0.08 + difficulty * 0.14 : 0.1;
      const kind: ObstacleKind =
          roll < cometChance ? 'comet'
          : roll < 0.31 ? 'metallic-asteroid'
          : roll < 0.39 ? 'meteoroid'
          : roll < 0.5 ? 'asteroid'
          : roll < 0.54 ? 'rocket-stage'
          : roll < 0.58 ? 'collision-debris'
          : roll < 0.65 ? 'solar-crystal'
          : roll < 0.71 ? 'space-mine'
          : roll < 0.77 ? 'satellite'
          : roll < 0.84 ? 'wreckage'
          : roll < 0.91 ? 'ring-debris'
          : roll < 0.94 ? 'astronaut-equipment'
          : roll < 0.97 ? 'micro-debris'
          : 'ice';
        this.spawn(playing && this.stage ? stageHazard(this.stage, roll) : kind);
        if (Math.random() < 0.6) this.spawn('core');
      }
      this.spawnCountdown += playing && this.spawnMode === 'field' ? this.fieldInterval : interval;
      spawned++;
    }
    // Do not dump a backlog of hazards into the same slice of space after a suspended tab.
    if (this.spawnCountdown < 0) this.spawnCountdown = playing && this.spawnMode === 'field' ? this.fieldInterval : interval;
    if (playerPosition) this.previousPlayer.copy(playerPosition);
    this.previousPlayerValid = playing;
    return result;
  }

  aimAt(origin: THREE.Vector3, target: THREE.Vector3): boolean {
    this.aimRay.origin.copy(origin);
    this.aimRay.origin.z -= 1.5;
    this.aimRay.direction.set(0, 0, -1);
    let nearest = Infinity;
    let found = false;
    for (const item of this.pool) {
      if (!item.active || item.kind === 'core') continue;
      this.updateCollisionBounds(item);
      this.clearanceBounds.expandByScalar(0.09);
      if (!this.aimRay.intersectBox(this.clearanceBounds, this.aimIntersection)) continue;
      const distance = this.aimRay.origin.distanceToSquared(this.aimIntersection);
      if (distance < nearest) {
        nearest = distance;
        target.copy(this.aimIntersection);
        found = true;
      }
    }
    return found;
  }

  targetIn(bounds: THREE.Box3, hitPosition: THREE.Vector3): boolean {
    const nearest = this.findOverlapping(bounds);
    if (!nearest) return false;
    hitPosition.copy(nearest.object.position);
    return true;
  }

  private findOverlapping(bounds: THREE.Box3): PooledObstacle | undefined {
    let nearest: PooledObstacle | undefined;
    for (const item of this.pool) {
      if (!item.active || item.kind === 'core') continue;
      // Never include the comet's translucent decoration in projectile clearance.
      this.updateCollisionBounds(item);
      if (bounds.intersectsBox(this.clearanceBounds) && (!nearest || item.object.position.z > nearest.object.position.z)) nearest = item;
    }
    return nearest;
  }

  clearOverlapping(bounds: THREE.Box3, hitPosition: THREE.Vector3, impact?: DebrisImpact): boolean {
    const nearest = this.findOverlapping(bounds);
    if (!nearest) return false;
    hitPosition.copy(nearest.object.position);
    if (impact) {
      impact.kind = nearest.kind === 'ice' || nearest.kind === 'solar-crystal' ? 'ice'
        : nearest.kind === 'comet' ? 'comet'
        : nearest.kind === 'asteroid' || nearest.kind === 'meteoroid' ? 'asteroid'
        : 'metal';
      impact.scale = nearest.scale;
      impact.health = nearest.health;
      impact.canSplit = nearest.canSplit;
      impact.fragments = [];
    }
    if (ROCK_KINDS.has(nearest.kind) && nearest.health > 1) {
      nearest.health--;
      nearest.object.userData.health = nearest.health;
      const damage = nearest.maxHealth - nearest.health;
      const stages = Math.min(ROCK_DAMAGE_STEPS, Math.ceil(damage / nearest.maxHealth * ROCK_DAMAGE_STEPS));
      for (let index = 0; index < nearest.damageStages.length; index++) nearest.damageStages[index]!.visible = index < stages;
      if (impact) {
        impact.health = nearest.health;
        impact.destroyed = false;
      }
      return true;
    }
    const canSplit = nearest.canSplit && (nearest.kind === 'asteroid' || nearest.kind === 'ice');
    if (canSplit) {
      const fragments: THREE.Vector3[] = [];
      const fragmentCount = 4;
      const fragmentScale = Math.max(0.38, nearest.scale * 0.28);
      for (let index = 0; index < fragmentCount; index++) {
        const child = this.childFragmentPool.find(item => !item.active && item.kind === nearest.kind);
        if (!child) break;
        const angle = index * Math.PI * 2 / fragmentCount;
        child.active = true;
        child.object.visible = true;
        child.object.position.set(
          nearest.object.position.x + Math.cos(angle) * nearest.scale * 0.34,
          nearest.object.position.y + Math.sin(angle) * nearest.scale * 0.34,
          nearest.object.position.z + (index % 2 ? -1 : 1) * nearest.scale * 0.16,
        );
        child.object.rotation.set(0, 0, 0);
        child.scale = fragmentScale;
        child.object.scale.setScalar(fragmentScale * this.visualScale);
        child.maxHealth = child.health = Math.max(1, Math.min(5, Math.ceil(fragmentScale * 3)));
        child.canSplit = false;
        child.object.userData.isSplitFragment = true;
        child.object.userData.health = child.health;
        child.object.userData.maxHealth = child.maxHealth;
        child.radius = fragmentScale * 0.84;
        child.closestPass = Infinity;
        child.passCounted = child.passProtected = false;
        child.solid.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
        for (const crack of child.damageStages) crack.visible = false;
        fragments.push(child.object.position.clone());
      }
      if (impact) {
        impact.destroyed = true;
        impact.canSplit = true;
        impact.fragments = fragments;
        impact.scale = fragmentScale;
      }
    } else if (impact) {
      impact.destroyed = true;
    }
    this.recycle(nearest);
    return true;
  }

  private spawnFieldRow(): void {
    const row = fieldRow(this.pattern, this.rowIndex++, this.corridorX, this.patternSeed, this.stage ? STAGE_HAZARDS[this.stage].kinds : undefined);
    this.fieldInterval = row.interval;
    for (const hazard of row.hazards) {
      const item = this.spawn(hazard.kind);
      if (!item) continue;
      item.object.position.set(hazard.x, hazard.y, -110 + hazard.depth);
      item.scale = hazard.kind === 'micro-debris' ? 0.38 + hazard.scale * 0.22 : hazard.scale;
      item.canSplit = (hazard.kind === 'asteroid' || hazard.kind === 'ice') && hazard.scale >= 1.8;
      item.object.userData.canSplit = item.canSplit;
      item.maxHealth = item.health = ROCK_KINDS.has(hazard.kind) ? Math.max(1, Math.min(5, Math.ceil(item.scale * 3))) : 1;
      item.object.userData.health = item.health;
      item.object.userData.maxHealth = item.maxHealth;
      item.object.scale.setScalar(item.scale * this.visualScale);
    }
    this.recoveryX = row.core.x;
    this.recoveryY = row.core.y;
    const core = this.spawn('core');
    if (core) core.object.position.set(row.core.x, row.core.y, -110);
  }

  reset(): void {
    for (const item of this.pool) this.recycle(item);
    this.spawnMode = 'normal';
    this.corridorX = 0;
    this.pattern = 'scatter';
    this.patternSeed = 0;
    this.rowIndex = this.recoveryX = this.recoveryY = 0;
    this.fieldInterval = 1.6;
    this.elapsed = 0;
    this.spawnCountdown = 0.2;
    this.previousPlayerValid = false;
    this.wasPlaying = false;
    this.menuSeeded = false;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.removeFromParent();
    this.root.clear();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    for (const material of this.damageMaterials) material.dispose();
    this.pool.length = 0;
    this.childFragmentPool.length = 0;
    this.geometries.length = 0;
    this.materials.length = 0;
  }

  private spawn(kind: ObstacleKind): PooledObstacle | undefined {
    let item: PooledObstacle | undefined;
    for (const candidate of this.pool) {
      if (candidate.splitFragment || candidate.active || candidate.kind !== kind) continue;
      item = candidate;
      break;
    }
    if (!item) return undefined;
    item.active = true;
    item.closestPass = Infinity;
    item.passCounted = item.passProtected = false;
    item.object.visible = true;
    item.object.userData.isSplitFragment = false;
    item.object.rotation.set(0, 0, 0);
    item.object.scale.setScalar(1);
    item.object.position.set(random(-6.5, 6.5), random(-3.5, 3.5), random(-190, -150));
    item.spinX = 0;
    item.spinY = 0;
    item.spinZ = 0;
    item.solid.rotation.set(0, 0, 0);
    item.phase = random(0, Math.PI * 2);
    if (kind === 'core') {
      item.radius = 1.35;
      item.health = item.maxHealth = 1;
      item.object.userData.health = 1;
      item.object.userData.maxHealth = 1;
      item.spinZ = random(-0.6, 0.6);
    } else {
      const giant = (kind === 'asteroid' || kind === 'ice') && Math.random() < 0.15;
      item.canSplit = giant;
      item.scale = giant ? random(1.7, 2.5) : kind === 'asteroid' || kind === 'ice' ? random(0.55, 1.65) : kind === 'micro-debris' ? random(0.38, 0.66) : random(0.8, 1.65);
      item.object.scale.setScalar(item.scale * this.visualScale);
      item.maxHealth = item.health = ROCK_KINDS.has(kind) ? Math.max(1, Math.min(5, Math.ceil(item.scale * 3))) : 1;
      item.object.userData.health = item.health;
      item.object.userData.maxHealth = item.maxHealth;
      item.object.userData.canSplit = item.canSplit;
      for (const scar of item.damageStages) scar.visible = false;
      item.radius = item.scale * (kind === 'micro-debris' ? 0.38 : kind === 'ice' || kind === 'comet' || kind === 'solar-crystal' || kind === 'meteoroid' ? 0.6 : 0.84);
      item.solid.rotation.set(random(0, Math.PI), random(0, Math.PI), random(0, Math.PI));
      item.spinX = random(-0.7, 0.7);
      item.spinY = random(-0.8, 0.8);
      item.spinZ = random(-0.4, 0.4);
    }
    return item;
  }

  private recycle(item: PooledObstacle): void {
    item.active = false;
    item.object.visible = false;
  }
}
