import * as THREE from 'three';

interface StarLayer {
  readonly geometry: THREE.BufferGeometry;
  readonly positions: Float32Array;
  readonly parallax: number;
  readonly near: number;
  readonly far: number;
}

interface BeltBody {
  readonly x: number;
  readonly y: number;
  z: number;
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  readonly spinX: number;
  readonly spinY: number;
  readonly spinZ: number;
  readonly parallax: number;
}

const random = (min: number, max: number): number => min + Math.random() * (max - min);

function beltBoulderGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.DodecahedronGeometry(1, 1);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;
    const ridge = Math.sin(nx * 5.2 + ny * 3.1) * Math.cos(nz * 4.4 - nx * 2.3);
    const bump = Math.sin(ny * 11.7 + nz * 9.3) * 0.08;
    const r = 0.88 + ridge * 0.22 + bump;
    positions.setXYZ(i, nx * r * 1.15, ny * r * 0.82, nz * r * 1.05);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function dustTexture(): THREE.DataTexture {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  const half = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.min(1, Math.hypot((x - half) / half, (y - half) / half));
      const alpha = Math.pow(1 - dist, 2.4);
      const offset = (y * size + x) * 4;
      pixels[offset] = 255;
      pixels[offset + 1] = 255;
      pixels[offset + 2] = 255;
      pixels[offset + 3] = Math.round(alpha * 255);
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.needsUpdate = true;
  return texture;
}

export class Starfield {
  private readonly root = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly layers: StarLayer[] = [];
  private readonly lineCount = 180;
  private readonly linePositions = new Float32Array(this.lineCount * 6);
  private readonly lineOrigins = new Float32Array(this.lineCount * 3);
  private readonly lineGeometry = new THREE.BufferGeometry();
  private readonly lineMaterial: THREE.LineBasicMaterial;
  private readonly boulders: BeltBody[] = [];
  private readonly crystals: BeltBody[] = [];
  private readonly boulderMesh: THREE.InstancedMesh;
  private readonly crystalMesh: THREE.InstancedMesh;
  private readonly transform = new THREE.Object3D();
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.root.name = 'procedural-deep-space';
    scene.add(this.root);
    this.addStars(850, 0.12, 0.13, 0.65, 100, -360, -15);
    this.addStars(430, 0.3, 0.18, 0.8, 75, -280, 18);
    this.addStars(180, 0.65, 0.23, 0.95, 45, -220, 22);

    for (let i = 0; i < this.lineCount; i++) {
      const offset = i * 3;
      const angle = random(0, Math.PI * 2);
      const radius = random(12, 65);
      this.lineOrigins[offset] = Math.cos(angle) * radius;
      this.lineOrigins[offset + 1] = Math.sin(angle) * radius * 0.7;
      this.lineOrigins[offset + 2] = random(-240, 24);
    }
    this.lineGeometry.setAttribute('position', new THREE.BufferAttribute(this.linePositions, 3).setUsage(THREE.DynamicDrawUsage));
    const lineColors = new Float32Array(this.lineCount * 6);
    for (let i = 0; i < this.lineCount; i++) {
      const offset = i * 6;
      lineColors[offset] = 0.24;
      lineColors[offset + 1] = 0.63;
      lineColors[offset + 2] = 0.8;
      lineColors[offset + 3] = 0.025;
      lineColors[offset + 4] = 0.09;
      lineColors[offset + 5] = 0.15;
    }
    this.lineGeometry.setAttribute('color', new THREE.BufferAttribute(lineColors, 3));
    this.lineMaterial = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.15, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const lines = new THREE.LineSegments(this.lineGeometry, this.lineMaterial);
    lines.frustumCulled = false;
    this.root.add(lines);
    this.geometries.push(this.lineGeometry);
    this.materials.push(this.lineMaterial);

    // Outer flanking asteroid belt & icy ring debris (replaces boxy monolith walls).
    const boulderGeometry = beltBoulderGeometry();
    const boulderMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.14,
      emissive: 0x0b1018,
      emissiveIntensity: 0.35,
      flatShading: true,
    });
    const boulderCount = 72;
    this.boulderMesh = new THREE.InstancedMesh(boulderGeometry, boulderMaterial, boulderCount);
    this.boulderMesh.name = 'outer-asteroid-belt';
    this.boulderMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.boulderMesh.frustumCulled = false;

    const boulderPalette = [0x6e7682, 0x867465, 0x5c6472, 0x9b8e7d, 0x4c5666, 0x7b7168];
    const color = new THREE.Color();
    for (let i = 0; i < boulderCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const distance = random(13.5, 34);
      const scale = random(0.45, 2.35);
      this.boulders.push({
        x: side * distance,
        y: random(-13.5, 11.5),
        z: -280 + (i / boulderCount) * 320 + random(-8, 8),
        sx: scale * random(0.85, 1.35),
        sy: scale * random(0.65, 1.15),
        sz: scale * random(0.8, 1.3),
        rotX: random(0, Math.PI * 2),
        rotY: random(0, Math.PI * 2),
        rotZ: random(0, Math.PI * 2),
        spinX: random(-0.22, 0.22),
        spinY: random(-0.28, 0.28),
        spinZ: random(-0.18, 0.18),
        parallax: random(0.58, 0.9),
      });
      color.setHex(boulderPalette[i % boulderPalette.length]!).multiplyScalar(random(0.8, 1.18));
      this.boulderMesh.setColorAt(i, color);
    }
    if (this.boulderMesh.instanceColor) this.boulderMesh.instanceColor.needsUpdate = true;

    const crystalGeometry = new THREE.OctahedronGeometry(0.48, 0);
    const crystalMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.24,
      metalness: 0.25,
      emissive: 0x16384f,
      emissiveIntensity: 0.45,
      flatShading: true,
    });
    const crystalCount = 56;
    this.crystalMesh = new THREE.InstancedMesh(crystalGeometry, crystalMaterial, crystalCount);
    this.crystalMesh.name = 'outer-ice-shards';
    this.crystalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.crystalMesh.frustumCulled = false;

    const crystalPalette = [0x8cd5f0, 0xc3efff, 0x7aa4e0, 0xb9c7ff, 0x9ce2ea];
    for (let i = 0; i < crystalCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const scale = random(0.35, 1.45);
      this.crystals.push({
        x: side * random(11.5, 29),
        y: random(-11, 10),
        z: -270 + (i / crystalCount) * 310 + random(-10, 10),
        sx: scale * random(0.6, 1.0),
        sy: scale * random(1.1, 2.0),
        sz: scale * random(0.6, 1.0),
        rotX: random(0, Math.PI * 2),
        rotY: random(0, Math.PI * 2),
        rotZ: random(0, Math.PI * 2),
        spinX: random(-0.5, 0.5),
        spinY: random(-0.6, 0.6),
        spinZ: random(-0.4, 0.4),
        parallax: random(0.7, 0.98),
      });
      color.setHex(crystalPalette[i % crystalPalette.length]!).multiplyScalar(random(0.85, 1.15));
      this.crystalMesh.setColorAt(i, color);
    }
    if (this.crystalMesh.instanceColor) this.crystalMesh.instanceColor.needsUpdate = true;

    this.root.add(this.boulderMesh, this.crystalMesh);
    this.geometries.push(boulderGeometry, crystalGeometry);
    this.materials.push(boulderMaterial, crystalMaterial);

    // Soft glowing nebula/dust wisps drifting along both sides for atmospheric depth.
    const wispCount = 64;
    const wispPositions = new Float32Array(wispCount * 3);
    const wispColors = new Float32Array(wispCount * 3);
    const wispPalette = [0x1c4b6e, 0x2a3b6b, 0x3b2c5e, 0x4f3b4a, 0x1e5663];
    for (let i = 0; i < wispCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const offset = i * 3;
      wispPositions[offset] = side * random(15, 42);
      wispPositions[offset + 1] = random(-16, 15);
      wispPositions[offset + 2] = random(-280, 26);
      color.setHex(wispPalette[i % wispPalette.length]!);
      wispColors[offset] = color.r;
      wispColors[offset + 1] = color.g;
      wispColors[offset + 2] = color.b;
    }
    const wispGeometry = new THREE.BufferGeometry();
    wispGeometry.setAttribute('position', new THREE.BufferAttribute(wispPositions, 3).setUsage(THREE.DynamicDrawUsage));
    wispGeometry.setAttribute('color', new THREE.BufferAttribute(wispColors, 3));
    const wispTexture = dustTexture();
    const wispMaterial = new THREE.PointsMaterial({
      size: 16,
      map: wispTexture,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const wisps = new THREE.Points(wispGeometry, wispMaterial);
    wisps.name = 'outer-nebula-wisps';
    wisps.frustumCulled = false;
    this.root.add(wisps);
    this.layers.push({ geometry: wispGeometry, positions: wispPositions, parallax: 0.42, near: 36, far: -280 });
    this.geometries.push(wispGeometry);
    this.materials.push(wispMaterial);
    this.textures.push(wispTexture);

    this.update(0, 0);
  }

  update(dt: number, speed: number): void {
    if (this.disposed || !Number.isFinite(dt) || dt < 0) return;
    const velocity = Math.max(0, Number.isFinite(speed) ? speed : 0);
    const travel = velocity * dt;
    for (const layer of this.layers) {
      const span = layer.near - layer.far;
      for (let i = 2; i < layer.positions.length; i += 3) {
        const z = layer.positions[i]! + travel * layer.parallax;
        layer.positions[i] = z > layer.near ? layer.far + (z - layer.near) % span : z;
      }
      layer.geometry.getAttribute('position').needsUpdate = true;
    }

    const streakLength = THREE.MathUtils.clamp(velocity * 0.065, 0.12, 11);
    this.lineMaterial.opacity = THREE.MathUtils.clamp(velocity / 120, 0.035, 0.65);
    for (let i = 0; i < this.lineCount; i++) {
      const origin = i * 3;
      const vertex = i * 6;
      let z = this.lineOrigins[origin + 2]! + travel * 1.15;
      if (z > 25) z = -240 + (z - 25) % 265;
      this.lineOrigins[origin + 2] = z;
      this.linePositions[vertex] = this.lineOrigins[origin]!;
      this.linePositions[vertex + 1] = this.lineOrigins[origin + 1]!;
      this.linePositions[vertex + 2] = z;
      this.linePositions[vertex + 3] = this.lineOrigins[origin]!;
      this.linePositions[vertex + 4] = this.lineOrigins[origin + 1]!;
      this.linePositions[vertex + 5] = z - streakLength;
    }
    this.lineGeometry.getAttribute('position').needsUpdate = true;

    this.advanceBelt(this.boulderMesh, this.boulders, dt, travel, -280, 40);
    this.advanceBelt(this.crystalMesh, this.crystals, dt, travel, -270, 40);
  }

  private advanceBelt(mesh: THREE.InstancedMesh, bodies: BeltBody[], dt: number, travel: number, far: number, near: number): void {
    const span = near - far;
    for (let i = 0; i < bodies.length; i++) {
      const body = bodies[i]!;
      body.z += travel * body.parallax;
      if (body.z > near) body.z = far + (body.z - near) % span;
      body.rotX += body.spinX * dt;
      body.rotY += body.spinY * dt;
      body.rotZ += body.spinZ * dt;
      this.transform.position.set(body.x, body.y, body.z);
      this.transform.rotation.set(body.rotX, body.rotY, body.rotZ);
      this.transform.scale.set(body.sx, body.sy, body.sz);
      this.transform.updateMatrix();
      mesh.setMatrixAt(i, this.transform.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.removeFromParent();
    this.root.clear();
    this.boulderMesh.dispose();
    this.crystalMesh.dispose();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    for (const texture of this.textures) texture.dispose();
    this.layers.length = 0;
    this.boulders.length = 0;
    this.crystals.length = 0;
    this.geometries.length = 0;
    this.materials.length = 0;
    this.textures.length = 0;
  }

  private addStars(count: number, parallax: number, size: number, opacity: number, spread: number, far: number, near: number): void {
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const offset = i * 3;
      positions[offset] = random(-spread, spread);
      positions[offset + 1] = random(-spread * 0.65, spread * 0.65);
      positions[offset + 2] = random(far, near);
      color.setHSL(random(0.49, 0.67), random(0.12, 0.48), random(0.5, 0.95));
      colors[offset] = color.r;
      colors[offset + 1] = color.g;
      colors[offset + 2] = color.b;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const material = new THREE.PointsMaterial({ size, sizeAttenuation: true, vertexColors: true, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const stars = new THREE.Points(geometry, material);
    stars.frustumCulled = false;
    this.root.add(stars);
    this.layers.push({ geometry, positions, parallax, near, far });
    this.geometries.push(geometry);
    this.materials.push(material);
  }
}
