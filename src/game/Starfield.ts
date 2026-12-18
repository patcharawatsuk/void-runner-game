import * as THREE from 'three';

interface StarLayer {
  readonly geometry: THREE.BufferGeometry;
  readonly positions: Float32Array;
  readonly parallax: number;
  readonly near: number;
  readonly far: number;
}

interface TrenchSegment {
  readonly x: number;
  readonly y: number;
  z: number;
  readonly width: number;
  readonly height: number;
  readonly depth: number;
}

const random = (min: number, max: number): number => min + Math.random() * (max - min);

export class Starfield {
  private readonly root = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly layers: StarLayer[] = [];
  private readonly lineCount = 180;
  private readonly linePositions = new Float32Array(this.lineCount * 6);
  private readonly lineOrigins = new Float32Array(this.lineCount * 3);
  private readonly lineGeometry = new THREE.BufferGeometry();
  private readonly lineMaterial: THREE.LineBasicMaterial;
  private readonly trench: TrenchSegment[] = [];
  private readonly structures: THREE.InstancedMesh;
  private readonly highlights: THREE.InstancedMesh;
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

    const structureGeometry = new THREE.BoxGeometry(1, 1, 1);
    const structureMaterial = new THREE.MeshStandardMaterial({ color: 0x081823, roughness: 0.85, metalness: 0.5, emissive: 0x031018, emissiveIntensity: 0.5 });
    const highlightMaterial = new THREE.MeshBasicMaterial({ color: 0x167b92, transparent: true, opacity: 0.62, toneMapped: false });
    const segmentCount = 48;
    this.structures = new THREE.InstancedMesh(structureGeometry, structureMaterial, segmentCount);
    this.highlights = new THREE.InstancedMesh(structureGeometry, highlightMaterial, segmentCount * 3);
    this.structures.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.highlights.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.structures.frustumCulled = false;
    this.highlights.frustumCulled = false;
    this.root.add(this.structures, this.highlights);
    this.geometries.push(structureGeometry);
    this.materials.push(structureMaterial, highlightMaterial);
    for (let i = 0; i < segmentCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const width = random(2, 6);
      this.trench.push({
        x: side * (random(12, 18) + width / 2),
        y: random(-10, -5.5),
        z: -270 + Math.floor(i / 2) * 13,
        width,
        height: random(3, 11),
        depth: random(5, 10),
      });
    }
    this.update(0, 0);
  }

  update(dt: number, speed: number): void {
    if (this.disposed || !Number.isFinite(dt) || dt < 0) return;
    const velocity = Math.max(0, Number.isFinite(speed) ? speed : 0);
    this.structures.visible = velocity > 8;
    this.highlights.visible = velocity > 8;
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

    for (let i = 0; i < this.trench.length; i++) {
      const segment = this.trench[i]!;
      segment.z += travel * 0.82;
      if (segment.z > 42) segment.z = -270 + (segment.z - 42) % 312;
      this.setInstance(this.structures, i, segment.x, segment.y, segment.z, segment.width, segment.height, segment.depth);
      const innerX = segment.x - Math.sign(segment.x) * segment.width / 2;
      const top = segment.y + segment.height / 2 + 0.025;
      this.setInstance(this.highlights, i * 3, innerX, top, segment.z, 0.045, 0.045, segment.depth);
      this.setInstance(this.highlights, i * 3 + 1, segment.x, top, segment.z + segment.depth / 2, segment.width, 0.045, 0.045);
      this.setInstance(this.highlights, i * 3 + 2, innerX, segment.y, segment.z + segment.depth / 2, 0.045, segment.height, 0.045);
    }
    this.structures.instanceMatrix.needsUpdate = true;
    this.highlights.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.removeFromParent();
    this.root.clear();
    this.structures.dispose();
    this.highlights.dispose();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.layers.length = 0;
    this.trench.length = 0;
    this.geometries.length = 0;
    this.materials.length = 0;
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

  private setInstance(mesh: THREE.InstancedMesh, index: number, x: number, y: number, z: number, width: number, height: number, depth: number): void {
    this.transform.position.set(x, y, z);
    this.transform.scale.set(width, height, depth);
    this.transform.updateMatrix();
    mesh.setMatrixAt(index, this.transform.matrix);
  }
}
