import * as THREE from 'three';
import { JOURNEY_ZONES, ZONE_SECONDS } from './journey.ts';

const TAU = Math.PI * 2;
const ZONE_NAMES = JOURNEY_ZONES.map(zone => zone.name);

const NOISE = /* glsl */ `
  float hash(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x),
                   mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                   mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) {
    float value = 0.0, amplitude = 0.5;
    for (int i = 0; i < 5; i++) {
      value += amplitude * noise(p);
      p = p * 2.03 + vec3(7.1, 3.7, 1.9);
      amplitude *= 0.5;
    }
    return value;
  }
`;

const SURFACE_VERTEX = /* glsl */ `
  varying vec3 vSurface;
  varying vec3 vNormal;
  varying vec3 vWorld;
  void main() {
    vSurface = position;
    vec4 local = vec4(position, 1.0);
    vec3 n = normal;
    #ifdef USE_INSTANCING
      local = instanceMatrix * local;
      n = normalize(mat3(instanceMatrix) * n);
    #endif
    vec4 world = modelMatrix * local;
    vWorld = world.xyz;
    vNormal = normalize(mat3(modelMatrix) * n);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const SURFACE_FRAGMENT = /* glsl */ `
  uniform float time;
  uniform float kind;
  uniform float seed;
  uniform vec3 tint;
  uniform vec3 lightDirection;
  varying vec3 vSurface;
  varying vec3 vNormal;
  varying vec3 vWorld;
  ${NOISE}
  void main() {
    vec3 p = normalize(vSurface);
    vec3 n = normalize(vNormal);
    vec3 viewDirection = normalize(cameraPosition - vWorld);
    float daylight = dot(n, lightDirection);
    float relief = fbm(p * 5.0 + seed);
    vec3 color;
    float specular = 0.0;
    if (kind < 0.5) {
      float continents = fbm(p * 2.7 + seed + 0.55 * fbm(p * 7.0));
      float land = smoothstep(0.475, 0.505, continents);
      vec3 ocean = mix(vec3(0.008, 0.035, 0.075), vec3(0.022, 0.12, 0.19), relief);
      vec3 terrain = mix(vec3(0.045, 0.09, 0.042), vec3(0.25, 0.22, 0.12), smoothstep(0.42, 0.68, relief));
      float polar = smoothstep(0.77, 0.96, abs(p.y) + relief * 0.12);
      color = mix(mix(ocean, terrain, land), vec3(0.64, 0.72, 0.75), polar);
      float cloudNoise = fbm(p * 5.5 + vec3(time * 0.012, 0.0, seed));
      float clouds = smoothstep(0.49, 0.67, cloudNoise) * 0.86;
      color = mix(color, vec3(0.77, 0.80, 0.81), clouds);
      specular = pow(max(dot(reflect(-lightDirection, n), viewDirection), 0.0), 65.0) * (1.0 - land) * (1.0 - clouds) * 0.55;
    } else if (kind < 1.5) {
      color = tint * (0.38 + relief * 0.95);
      float craters = smoothstep(0.29, 0.36, noise(p * 34.0 + seed));
      color *= mix(0.58, 1.0, craters);
      if (abs(seed - 21.0) < 0.1) {
        float maria = smoothstep(0.43, 0.57, fbm(p * 3.1 + 5.0));
        color *= mix(1.0, 0.48, maria);
      }
      if (abs(seed - 8.0) < 0.1) {
        float ice = smoothstep(0.88, 0.97, abs(p.y) + relief * 0.04);
        color = mix(color, vec3(0.8, 0.79, 0.73), ice);
      }
    } else if (kind < 2.5) {
      float bands = sin(p.y * 70.0 + relief * 15.0 + fbm(p * 12.0) * 7.0);
      float contrast = seed > 30.0 ? 0.82 : 0.37;
      color = mix(tint * contrast, tint, smoothstep(-0.8, 0.9, bands));
      if (abs(seed - 12.0) < 0.1) {
        vec2 storm = vec2(atan(p.z, p.x) - 0.8, p.y + 0.23) / vec2(0.28, 0.12);
        float spot = (1.0 - smoothstep(0.65, 1.0, length(storm))) * 0.7;
        color = mix(color, vec3(0.55, 0.19, 0.09), spot);
      }
      color *= 0.78 + relief * 0.4;
    } else {
      float granulation = fbm(p * 24.0 + vec3(time * 0.035));
      float limb = pow(max(dot(n, viewDirection), 0.0), 0.3);
      color = tint * (1.25 + granulation * 1.15) * (0.65 + limb * 0.35);
      gl_FragColor = vec4(color, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      return;
    }
    color *= 0.035 + max(daylight, 0.0) * 1.45;
    color += specular * smoothstep(0.0, 0.25, daylight);
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const PLANE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

interface Spin {
  readonly object: THREE.Object3D;
  readonly speed: number;
  readonly initial: number;
}

/** Self-contained, decorative astronomy: no collision bodies, lights, or external assets. */
export class CosmicScenery {
  private readonly root = new THREE.Group();
  private readonly zones: THREE.Group[] = [];
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly materials = new Set<THREE.Material>();
  private readonly instances: THREE.InstancedMesh[] = [];
  private readonly spins: Spin[] = [];
  private readonly clock = { value: 0 };
  private readonly sphere: THREE.SphereGeometry;
  private readonly plane: THREE.PlaneGeometry;
  private readonly rock: THREE.IcosahedronGeometry;
  private randomState = 0x5a17b3;
  private activeZone = -1;
  private lastElapsed = 0;
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.root.name = 'cosmic-scenery';
    this.sphere = this.geometry(new THREE.SphereGeometry(1, 48, 32));
    this.plane = this.geometry(new THREE.PlaneGeometry(1, 1));
    this.rock = this.geometry(new THREE.IcosahedronGeometry(1, 1));
    for (const name of ZONE_NAMES) {
      const zone = new THREE.Group();
      zone.name = name;
      zone.visible = false;
      this.zones.push(zone);
      this.root.add(zone);
    }
    this.buildBackground();
    for (const zone of this.zones) this.buildZone(zone);
    // All scenery stays beyond z=-70; only the separate encounter system enters the flight lane.
    scene.add(this.root);
    this.reset();
  }

  update(dt: number, elapsed: number, preview: boolean): void {
    if (this.disposed || !Number.isFinite(dt) || dt < 0 || !Number.isFinite(elapsed)) return;
    const time = Math.max(0, elapsed);
    if (time < this.lastElapsed) this.reset();
    this.lastElapsed = time;
    this.clock.value = time;
    const zoneIndex = preview ? 0 : Math.floor(time / ZONE_SECONDS) % JOURNEY_ZONES.length;
    if (zoneIndex !== this.activeZone) {
      if (this.activeZone >= 0) this.zones[this.activeZone]!.visible = false;
      this.zones[zoneIndex]!.visible = true;
      this.activeZone = zoneIndex;
    }
    for (const spin of this.spins) {
      let ancestor: THREE.Object3D | null = spin.object.parent;
      while (ancestor?.visible) ancestor = ancestor.parent;
      if (!ancestor) spin.object.rotation.y = spin.initial + time * spin.speed;
    }
  }

  reset(): void {
    if (this.disposed) return;
    this.clock.value = 0;
    this.lastElapsed = 0;
    this.activeZone = 0;
    for (let i = 0; i < this.zones.length; i++) this.zones[i]!.visible = i === 0;
    for (const spin of this.spins) spin.object.rotation.y = spin.initial;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.removeFromParent();
    for (const mesh of this.instances) mesh.dispose();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    for (const zone of this.zones) zone.clear();
    this.root.clear();
    this.geometries.clear();
    this.materials.clear();
    this.instances.length = 0;
    this.spins.length = 0;
    this.zones.length = 0;
  }

  private random(min: number, max: number): number {
    this.randomState = (Math.imul(this.randomState, 1664525) + 1013904223) >>> 0;
    return min + (this.randomState / 4294967296) * (max - min);
  }

  private geometry<T extends THREE.BufferGeometry>(geometry: T): T {
    this.geometries.add(geometry);
    return geometry;
  }

  private material<T extends THREE.Material>(material: T): T {
    this.materials.add(material);
    return material;
  }

  private surface(kind: number, tint: number, seed: number): THREE.ShaderMaterial {
    // Distant scenery deliberately bypasses local flight fog, which would erase the galaxies.
    return this.material(new THREE.ShaderMaterial({
      vertexShader: SURFACE_VERTEX,
      fragmentShader: SURFACE_FRAGMENT,
      uniforms: {
        time: this.clock,
        kind: { value: kind },
        seed: { value: seed },
        tint: { value: new THREE.Color(tint) },
        lightDirection: { value: new THREE.Vector3(-0.65, 0.45, 0.6).normalize() },
      },
    }));
  }

  private planet(parent: THREE.Group, x: number, y: number, z: number, radius: number, kind: number, tint: number, seed: number): THREE.Mesh {
    const mesh = new THREE.Mesh(this.sphere, this.surface(kind, tint, seed));
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(radius);
    mesh.rotation.z = 0.18;
    parent.add(mesh);
    this.spins.push({ object: mesh, speed: kind === 3 ? 0.012 : 0.025, initial: seed });
    if (kind === 0 || kind === 2) this.atmosphere(parent, mesh, kind === 0 ? 0x699cc9 : 0xafa58d);
    return mesh;
  }

  private atmosphere(parent: THREE.Group, planet: THREE.Mesh, tint: number): void {
    const material = this.material(new THREE.ShaderMaterial({
      vertexShader: SURFACE_VERTEX,
      fragmentShader: /* glsl */ `
        uniform vec3 tint;
        varying vec3 vNormal;
        varying vec3 vWorld;
        void main() {
          vec3 n = normalize(vNormal);
          float rim = pow(1.0 - abs(dot(n, normalize(cameraPosition - vWorld))), 3.3);
          float lit = 0.12 + 0.88 * smoothstep(-0.3, 0.65, dot(n, normalize(vec3(-0.65, 0.45, 0.6))));
          gl_FragColor = vec4(tint * 0.8, rim * lit * 0.48);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      uniforms: { tint: { value: new THREE.Color(tint) } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    }));
    const shell = new THREE.Mesh(this.sphere, material);
    shell.position.copy(planet.position);
    shell.scale.copy(planet.scale).multiplyScalar(1.035);
    parent.add(shell);
  }

  private glow(parent: THREE.Group, x: number, y: number, z: number, size: number, tint: number, strength: number): THREE.Mesh {
    const material = this.material(new THREE.ShaderMaterial({
      vertexShader: PLANE_VERTEX,
      fragmentShader: /* glsl */ `
        uniform vec3 tint;
        uniform float strength;
        varying vec2 vUv;
        void main() {
          float r = length(vUv - 0.5) * 2.0;
          float alpha = exp(-r * r * 6.0) * (1.0 - smoothstep(0.65, 1.0, r));
          gl_FragColor = vec4(tint, alpha * strength);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      uniforms: { tint: { value: new THREE.Color(tint) }, strength: { value: strength } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    const mesh = new THREE.Mesh(this.plane, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(size, size, 1);
    parent.add(mesh);
    return mesh;
  }

  private points(parent: THREE.Group, positions: Float32Array, colors: Float32Array, sizes: Float32Array, opacity: number): THREE.Points {
    const geometry = this.geometry(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('starSize', new THREE.BufferAttribute(sizes, 1));
    const material = this.material(new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute float starSize;
        varying vec3 vColor;
        void main() {
          vColor = color;
          vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * viewPosition;
          gl_PointSize = clamp(starSize * 210.0 / max(1.0, -viewPosition.z), 1.0, 12.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float opacity;
        varying vec3 vColor;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          if (r > 1.0) discard;
          float soft = exp(-r * r * 4.0) * (1.0 - smoothstep(0.65, 1.0, r));
          gl_FragColor = vec4(vColor, soft * opacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      uniforms: { opacity: { value: opacity } },
      vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    const points = new THREE.Points(geometry, material);
    parent.add(points);
    return points;
  }

  private buildBackground(): void {
    const count = 2700;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const band = i > 1100;
      const x = this.random(-230, 230);
      positions[i * 3] = x;
      positions[i * 3 + 1] = band ? x * 0.28 + this.random(-1, 1) * this.random(3, 27) + 25 : this.random(-135, 135);
      positions[i * 3 + 2] = this.random(-325, -255);
      const brightness = this.random(0.3, 0.95) * (band ? 0.7 : 1);
      const warm = this.random(0, 1);
      colors[i * 3] = brightness * (warm > 0.7 ? 1 : 0.82);
      colors[i * 3 + 1] = brightness * 0.9;
      colors[i * 3 + 2] = brightness * (warm > 0.7 ? 0.75 : 1);
      sizes[i] = this.random(1.0, band ? 2.2 : 3.7);
    }
    this.points(this.root, positions, colors, sizes, 0.8);
    this.nebula(this.root, 0, 24, -338, 470, 185, 0.24, 0x637582, 0x806b64, 5, 0.2);
    this.nebula(this.root, -76, -29, -322, 170, 95, -0.35, 0x637c88, 0x6e525b, 19, 0.1);
  }

  private nebula(parent: THREE.Group, x: number, y: number, z: number, width: number, height: number, angle: number, cool: number, warm: number, seed: number, opacity: number): void {
    const material = this.material(new THREE.ShaderMaterial({
      vertexShader: PLANE_VERTEX,
      fragmentShader: /* glsl */ `
        uniform float time;
        uniform float seed;
        uniform float opacity;
        uniform vec3 cool;
        uniform vec3 warm;
        varying vec2 vUv;
        ${NOISE}
        void main() {
          vec2 uv = vUv * 2.0 - 1.0;
          vec3 p = vec3(uv * vec2(3.8, 2.2), seed);
          float warp = fbm(p + vec3(0.0, time * 0.0015, 0.0));
          float density = fbm(p * 1.7 + warp * 2.5);
          float dust = fbm(p * 3.2 + 11.0);
          float envelope = exp(-uv.y * uv.y * 3.2) * (1.0 - smoothstep(0.65, 1.0, abs(uv.x))) * (1.0 - smoothstep(0.7, 1.0, abs(uv.y)));
          float filaments = smoothstep(0.30, 0.69, density) * (1.0 - smoothstep(0.52, 0.75, dust) * 0.88);
          vec3 color = mix(cool, warm, smoothstep(0.3, 0.68, warp));
          gl_FragColor = vec4(color * (0.45 + density), envelope * filaments * opacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      uniforms: { time: this.clock, seed: { value: seed }, opacity: { value: opacity }, cool: { value: new THREE.Color(cool) }, warm: { value: new THREE.Color(warm) } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    const cloud = new THREE.Mesh(this.plane, material);
    cloud.position.set(x, y, z);
    cloud.scale.set(width, height, 1);
    cloud.rotation.z = angle;
    parent.add(cloud);
  }

  private buildZone(zone: THREE.Group): void {
    switch (zone.name) {
      case 'SOL SYSTEM': this.buildSolarSystem(zone); break;
      case 'MOON':
        this.planet(zone, -27, -3, -111, 18, 1, 0xb9b6ae, 21);
        this.planet(zone, 33, 17, -180, 6, 0, 0xffffff, 3.1);
        break;
      case 'MARS':
        this.planet(zone, 25, 5, -110, 16, 1, 0xc8784a, 8);
        this.planet(zone, 5, 22, -115, 1.9, 1, 0x9c897a, 10).scale.set(2.5, 1.8, 1.5);
        this.planet(zone, 44, -11, -130, 1, 1, 0xab9581, 12);
        break;
      case 'ASTEROID BELT':
        this.debris(zone, 180, false, false);
        this.planet(zone, -34, 14, -123, 7, 1, 0x8a8175, 13);
        break;
      case 'JUPITER': {
        const jupiter = this.planet(zone, -27, 5, -125, 23, 2, 0xd2b18b, 12);
        jupiter.name = 'jupiter-storm-bands';
        for (let i = 0; i < 4; i++) this.planet(zone, 8 + i * 12, 18 - i * 10, -145, 1.7 + i * 0.3, 1, [0xbba167, 0xd0c6af, 0x9b9389, 0x817c70][i]!, 24 + i);
        break;
      }
      case 'SATURN': this.buildSaturn(zone); break;
      case 'URANUS': {
        const uranus = this.planet(zone, 26, 4, -118, 17, 2, 0x98d2d8, 32);
        uranus.rotation.z = 98 * Math.PI / 180;
        this.rings(zone, 26, 4, -118, 52, 0x839fa5, 0.24, 0.35, 1.45);
        this.planet(zone, -9, 25, -146, 2.1, 1, 0xa8aaab, 33);
        break;
      }
      case 'NEPTUNE':
        this.planet(zone, -25, 3, -115, 18, 2, 0x7aa5d0, 38);
        this.planet(zone, 21, -15, -135, 4, 1, 0xc9c1c2, 39);
        this.nebula(zone, 45, 24, -230, 55, 16, 0.2, 0x607786, 0x738699, 35, 0.12);
        break;
      case 'KUIPER FRONTIER':
        this.debris(zone, 95, true, false);
        this.planet(zone, 26, 10, -120, 10, 1, 0xc9b3a1, 45);
        this.planet(zone, 42, -5, -131, 4.5, 1, 0x98989c, 46);
        break;
      case 'OORT CLOUD': this.debris(zone, 240, true, true); break;
      case 'INTERSTELLAR MEDIUM': this.buildClouds(zone); break;
      case 'EXOPLANETS': this.buildExoplanets(zone); break;
      case 'GLOBULAR CLUSTER': this.buildGlobularCluster(zone); break;
      case 'QUASAR': this.buildQuasar(zone); break;
      case 'COSMIC WEB': this.buildCosmicWeb(zone); break;
      case 'STELLAR NURSERY': this.buildNursery(zone); break;
      case 'PROTOSTAR':
        this.nebula(zone, -26, 8, -185, 130, 85, 0.6, 0x6d506f, 0xa65a39, 57, 0.65);
        this.planet(zone, -26, 8, -128, 5, 3, 0xffba72, 57);
        this.glow(zone, -26, 8, -129, 39, 0xffa96a, 0.46);
        this.rings(zone, -26, 8, -128, 62, 0xd78e64, 0.8, 1.15, -0.4);
        this.beams(zone, -26, 8, -132, 13, 88, -0.4, 0xf2ab87);
        break;
      case 'MAIN-SEQUENCE BINARY': this.buildBinary(zone); break;
      case 'RED GIANT':
        this.planet(zone, 30, 7, -139, 30, 3, 0xf78b49, 69);
        this.glow(zone, 30, 7, -143, 104, 0xd75a2d, 0.3);
        this.planet(zone, -30, -18, -118, 2.3, 1, 0x877968, 70);
        break;
      case 'PLANETARY NEBULA':
        this.shell(zone, -24, 7, -150, 82, 56, 0x63d0c3, 0xbb77af, 73, false);
        this.shell(zone, -24, 7, -155, 56, 75, 0x74bfe3, 0xb288c7, 74, false);
        this.planet(zone, -24, 7, -145, 1.9, 3, 0xd7e9ff, 75);
        this.glow(zone, -24, 7, -147, 15, 0xb3d7ff, 0.4);
        break;
      case 'WHITE DWARF':
        this.planet(zone, 26, 7, -115, 4, 3, 0xcddfff, 76);
        this.glow(zone, 26, 7, -117, 27, 0xb7d2ff, 0.55);
        this.rings(zone, 26, 7, -115, 37, 0x8d7263, 0.3, 1.2, 0.3);
        this.planet(zone, -25, -16, -142, 2, 1, 0x84776d, 77);
        break;
      case 'SUPERNOVA REMNANT':
        this.shell(zone, 23, 10, -175, 112, 91, 0x719ed0, 0xd78d61, 81, true);
        this.nebula(zone, 23, 10, -176, 98, 70, -0.7, 0x6f77a1, 0xb77a79, 82, 0.5);
        this.planet(zone, 23, 10, -154, 1.1, 3, 0xc9e4ff, 83);
        break;
      case 'NEUTRON STAR': this.buildNeutronStar(zone); break;
      case 'EVENT HORIZON': this.buildBlackHole(zone); break;
      case 'MILKY WAY': {
        const galaxy = this.galaxy(zone, 5400, 57, 0.43, 4, 0.24);
        galaxy.position.set(-13, 8, -150);
        galaxy.rotation.z = -0.32;
        const bar = this.glow(galaxy, 0, 0, 2, 27, 0xe3c69e, 0.45);
        bar.scale.y = 5;
        bar.rotation.z = 0.2;
        break;
      }
      case 'ANDROMEDA': {
        const galaxy = this.galaxy(zone, 5800, 64, 0.32, 2, 0.35);
        galaxy.position.set(17, 10, -155);
        galaxy.rotation.z = 0.38;
        const satellite = this.galaxy(zone, 500, 7, 0.7, 0, 0.8);
        satellite.position.set(-34, -17, -162);
        const companion = this.galaxy(zone, 280, 4, 0.85, 0, 0.9);
        companion.position.set(47, 31, -167);
        break;
      }
      case 'GALAXY CLUSTER': this.buildCluster(zone); break;
      case 'DEEP FIELD': this.buildDeepField(zone); break;
      default: throw new Error(`Missing scenery for ${zone.name}`);
    }
  }

  private buildSolarSystem(zone: THREE.Group): void {
    this.planet(zone, 27, 7, -94, 17, 0, 0xffffff, 3.1);
    this.planet(zone, -43, 22, -142, 9, 3, 0xffdfaa, 1);
    this.glow(zone, -43, 22, -144, 64, 0xffd8a4, 0.34);
    this.planet(zone, -18, -15, -112, 3.2, 1, 0xa87759, 8);
    this.planet(zone, 47, -19, -155, 5.4, 2, 0xc3b49b, 12);
    this.planet(zone, 8, 25, -151, 2.0, 1, 0xaaa79e, 17);
    this.planet(zone, 43, 20, -101, 3.1, 1, 0xaaa9a4, 21);
  }

  private rings(zone: THREE.Group, x: number, y: number, z: number, size: number, tint: number, opacity: number, tilt: number, angle: number): void {
    const material = this.material(new THREE.ShaderMaterial({
      vertexShader: PLANE_VERTEX,
      fragmentShader: /* glsl */ `
        uniform vec3 tint;
        uniform float opacity;
        varying vec2 vUv;
        void main() {
          float r = length(vUv - 0.5) * 2.0;
          float mask = smoothstep(0.50, 0.54, r) * (1.0 - smoothstep(0.94, 1.0, r));
          float gap = smoothstep(0.012, 0.025, abs(r - 0.77));
          float bands = 0.55 + 0.25 * sin(r * 210.0) + 0.12 * sin(r * 517.0);
          gl_FragColor = vec4(tint * (0.7 + bands * 0.4), mask * gap * bands * opacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      uniforms: { tint: { value: new THREE.Color(tint) }, opacity: { value: opacity } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    const ring = new THREE.Mesh(this.plane, material);
    ring.position.set(x, y, z);
    ring.scale.set(size, size, 1);
    ring.rotation.set(tilt, 0.15, angle);
    zone.add(ring);
  }

  private buildSaturn(zone: THREE.Group): void {
    this.planet(zone, -29, 9, -120, 16, 2, 0xc5ba9c, 27);
    this.rings(zone, -29, 9, -120, 76, 0xb5a07b, 0.85, 1.05, -0.3);
    this.planet(zone, 30, -13, -140, 4.1, 1, 0xc1a16b, 29);
    this.planet(zone, 18, 24, -156, 1.8, 1, 0xd4d6d1, 30);
  }

  private debris(zone: THREE.Group, count: number, icy: boolean, spherical: boolean): void {
    const rocks = new THREE.InstancedMesh(this.rock, this.surface(1, icy ? 0xb5c4cf : 0xa38e78, icy ? 34 : 15), count);
    rocks.name = spherical ? 'spherical-comet-reservoir' : icy ? 'icy-planetesimal-belt' : 'rocky-asteroid-belt';
    const transform = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      if (spherical) {
        const theta = this.random(0, TAU);
        const latitude = this.random(-1, 1);
        const radius = this.random(65, 93);
        const equator = Math.sqrt(1 - latitude * latitude);
        transform.position.set(Math.cos(theta) * radius * equator, latitude * radius * 0.65, -190 + Math.sin(theta) * radius * equator);
      } else {
        const x = this.random(-85, 85);
        transform.position.set(x, x * (icy ? 0.17 : -0.25) - 17 + this.random(-8, 8), this.random(-190, -95));
      }
      transform.rotation.set(this.random(0, TAU), this.random(0, TAU), this.random(0, TAU));
      const size = this.random(spherical ? 0.2 : 0.5, spherical ? 0.9 : 2.1);
      transform.scale.set(size, size * this.random(0.65, 1), size * this.random(0.7, 1.2));
      transform.updateMatrix();
      rocks.setMatrixAt(i, transform.matrix);
    }
    rocks.instanceMatrix.needsUpdate = true;
    rocks.computeBoundingSphere();
    this.instances.push(rocks);
    zone.add(rocks);
    if (spherical) {
      this.planet(zone, 0, 10, -195, 1.4, 3, 0xffe3b2, 1);
      this.glow(zone, 0, 10, -197, 12, 0xffd7a0, 0.4);
    }
  }

  private buildClouds(zone: THREE.Group): void {
    this.nebula(zone, -30, 13, -185, 190, 122, -0.45, 0x75959e, 0x9c7364, 41, 0.72);
    this.nebula(zone, 43, -5, -160, 145, 110, 0.6, 0x546a83, 0x947572, 12, 0.55);
    this.nebula(zone, -9, 30, -130, 105, 64, 0.2, 0x9fa7a5, 0xa68a6d, 73, 0.36);
    this.glow(zone, -32, 19, -155, 21, 0xb7d3e3, 0.3);
    this.glow(zone, 48, -17, -144, 14, 0xffdcad, 0.24);
  }

  private buildNursery(zone: THREE.Group): void {
    this.nebula(zone, -27, 6, -174, 152, 108, -0.4, 0x6b96b6, 0xc17594, 51, 0.85);
    this.nebula(zone, 30, 17, -185, 110, 78, 0.65, 0x7085ad, 0xcca57e, 52, 0.7);
    for (let i = 0; i < 12; i++) {
      const x = this.random(-49, 48);
      const y = this.random(-25, 33);
      this.planet(zone, x, y, -155, this.random(0.5, 1.3), 3, i % 3 === 0 ? 0xffc797 : 0xd1e4ff, 52 + i);
      this.glow(zone, x, y, -157, this.random(8, 17), 0xb6d5f2, 0.3);
    }
  }

  private buildBinary(zone: THREE.Group): void {
    const orbit = new THREE.Group();
    orbit.name = 'binary-orbit';
    orbit.position.set(-22, 7, -143);
    orbit.rotation.z = 0.35;
    zone.add(orbit);
    this.planet(orbit, -15, 0, 0, 7.5, 3, 0xffd39a, 65);
    this.glow(orbit, -15, 0, -2, 30, 0xffc788, 0.3);
    this.planet(orbit, 18, 0, 0, 5, 3, 0xc4dcff, 66);
    this.glow(orbit, 18, 0, -2, 22, 0xa8c9ff, 0.35);
    this.spins.push({ object: orbit, initial: 0.3, speed: 0.14 });
  }

  private shell(zone: THREE.Group, x: number, y: number, z: number, width: number, height: number, cool: number, warm: number, seed: number, ragged: boolean): void {
    const material = this.material(new THREE.ShaderMaterial({
      vertexShader: PLANE_VERTEX,
      fragmentShader: /* glsl */ `
        uniform float time;
        uniform float seed;
        uniform float ragged;
        uniform vec3 cool;
        uniform vec3 warm;
        varying vec2 vUv;
        ${NOISE}
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          float turbulence = fbm(vec3(p * (4.0 + ragged * 5.0), seed + time * 0.004));
          float radius = 0.62 + (turbulence - 0.5) * (0.15 + ragged * 0.55);
          float ring = exp(-pow((r - radius) / (0.11 + ragged * 0.04), 2.0));
          float filaments = smoothstep(0.25, 0.65, turbulence);
          float edge = 1.0 - smoothstep(0.85, 1.0, r);
          vec3 color = mix(cool, warm, smoothstep(0.38, 0.65, turbulence));
          gl_FragColor = vec4(color, ring * (0.25 + filaments * 0.75) * edge * 0.8);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      uniforms: { time: this.clock, seed: { value: seed }, ragged: { value: ragged ? 1 : 0 }, cool: { value: new THREE.Color(cool) }, warm: { value: new THREE.Color(warm) } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    const shell = new THREE.Mesh(this.plane, material);
    shell.name = ragged ? 'filamentary-shock-front' : 'ionized-gas-shell';
    shell.position.set(x, y, z);
    shell.scale.set(width, height, 1);
    shell.rotation.z = ragged ? -0.2 : 0.3;
    zone.add(shell);
  }

  private buildNeutronStar(zone: THREE.Group): void {
    this.planet(zone, -24, 8, -98, 3.5, 3, 0xd8eaff, 61);
    this.glow(zone, -24, 8, -99, 36, 0xb8d4ef, 0.65);
    this.beams(zone, -24, 8, -99, 13, 105, -0.42, 0x7dade5);
    this.nebula(zone, -24, 8, -175, 135, 95, 0.5, 0x647c85, 0x70676b, 91, 0.26);
  }

  private beams(zone: THREE.Group, x: number, y: number, z: number, width: number, height: number, angle: number, tint: number): void {
    const material = this.material(new THREE.ShaderMaterial({
      vertexShader: PLANE_VERTEX,
      fragmentShader: /* glsl */ `
        uniform float time;
        uniform vec3 tint;
        varying vec2 vUv;
        void main() {
          float along = abs(vUv.y - 0.5) * 2.0;
          float across = abs(vUv.x - 0.5) * 2.0;
          float width = 0.09 + along * 0.5;
          float beam = exp(-across * across / (width * width)) * pow(1.0 - along, 1.5);
          float pulse = 0.86 + 0.14 * sin(along * 24.0 - time * 2.0);
          gl_FragColor = vec4(tint, beam * pulse * 0.56);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      uniforms: { time: this.clock, tint: { value: new THREE.Color(tint) } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    const jets = new THREE.Mesh(this.plane, material);
    jets.position.set(x, y, z);
    jets.scale.set(width, height, 1);
    jets.rotation.z = angle;
    zone.add(jets);
  }

  private buildBlackHole(zone: THREE.Group): void {
    const hole = new THREE.Mesh(this.sphere, this.material(new THREE.MeshBasicMaterial({ color: 0x010103, fog: false })));
    hole.position.set(25, 7, -103);
    hole.scale.setScalar(8.3);
    zone.add(hole);
    const diskMaterial = this.material(new THREE.ShaderMaterial({
      vertexShader: PLANE_VERTEX,
      fragmentShader: /* glsl */ `
        uniform float time;
        varying vec2 vUv;
        ${NOISE}
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          float theta = atan(p.y, p.x);
          float mask = smoothstep(0.28, 0.32, r) * (1.0 - smoothstep(0.72, 1.0, r));
          float turbulence = fbm(vec3(p * 12.0, time * 0.07));
          float filaments = 0.65 + 0.35 * sin(r * 115.0 + theta * 3.0 - time * 0.55 + turbulence * 7.0);
          float heat = exp(-(r - 0.31) * 3.5);
          vec3 color = mix(vec3(0.38, 0.12, 0.035), vec3(1.6, 1.16, 0.69), heat);
          float asymmetry = 0.72 + 0.28 * p.x;
          gl_FragColor = vec4(color * (0.7 + filaments * 0.6) * asymmetry, mask * (0.6 + filaments * 0.3));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      uniforms: { time: this.clock },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    const disk = new THREE.Mesh(this.plane, diskMaterial);
    disk.position.copy(hole.position);
    disk.scale.set(58, 58, 1);
    disk.rotation.set(1.04, 0.1, -0.23);
    zone.add(disk);
    // A restrained halo suggests bent light; this is an artistic disk, not ray-traced lensing.
    this.glow(zone, 25, 7, -114, 62, 0xc89863, 0.13);
    this.nebula(zone, 10, 5, -195, 185, 85, -0.3, 0x6a6762, 0x88705b, 13, 0.22);
  }

  private galaxy(parent: THREE.Group, count: number, radius: number, flatten: number, arms: number, warmth: number): THREE.Group {
    const galaxy = new THREE.Group();
    parent.add(galaxy);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const bulge = i < count * 0.24;
      const r = radius * Math.pow(this.random(0, 1), bulge ? 2.4 : 0.65) * (bulge ? 0.3 : 1);
      const arm = arms > 0 ? (i % arms) * TAU / arms : this.random(0, TAU);
      const angle = bulge ? this.random(0, TAU) : arm + r / radius * 5.2 + this.random(-0.4, 0.4);
      const scatter = this.random(-1, 1) * radius * 0.035;
      positions[i * 3] = Math.cos(angle) * r + scatter;
      positions[i * 3 + 1] = Math.sin(angle) * r * flatten + scatter * (bulge ? 1 : 0.45);
      positions[i * 3 + 2] = this.random(-1, 1) * radius * (bulge ? 0.06 : 0.016);
      const brightness = this.random(0.35, 0.95);
      const warm = bulge || this.random(0, 1) < warmth;
      colors[i * 3] = brightness * (warm ? 1 : 0.65);
      colors[i * 3 + 1] = brightness * (warm ? 0.8 : 0.77);
      colors[i * 3 + 2] = brightness * (warm ? 0.58 : 1);
      sizes[i] = this.random(0.8, 2.1);
    }
    this.points(galaxy, positions, colors, sizes, 0.68);
    const core = this.glow(galaxy, 0, 0, 1, radius * 0.66, 0xdac7a9, 0.36);
    core.scale.y *= Math.max(0.5, flatten);
    const haze = this.glow(galaxy, 0, 0, -2, radius * 2.1, 0x7d8a9b, 0.12);
    haze.scale.y *= flatten;
    return galaxy;
  }

  private buildCluster(zone: THREE.Group): void {
    const central = this.galaxy(zone, 1600, 20, 0.7, 0, 0.95);
    central.position.set(-18, 6, -190);
    central.name = 'central-elliptical-galaxy';
    for (let i = 0; i < 17; i++) {
      const theta = i * 2.4;
      const radius = 20 + Math.sqrt(i / 16) * 61;
      const galaxy = this.galaxy(zone, 240, this.random(4, 9), this.random(0.45, 0.9), i % 4 === 0 ? 2 : 0, 0.8);
      galaxy.position.set(-18 + Math.cos(theta) * radius, 6 + Math.sin(theta) * radius * 0.65, -205 - this.random(0, 45));
      galaxy.rotation.z = theta;
    }
  }

  private buildExoplanets(zone: THREE.Group): void {
    this.planet(zone, -15, 7, -155, 7, 3, 0xffc18a, 102);
    this.glow(zone, -15, 7, -157, 47, 0xffaf72, 0.38);
    const orbitMaterial = this.material(new THREE.LineBasicMaterial({ color: 0x8dacc9, transparent: true, opacity: 0.22, depthWrite: false, fog: false }));
    for (let i = 0; i < 3; i++) {
      const radius = 17 + i * 14;
      const system = new THREE.Group();
      system.position.set(-15, 7, -155);
      system.rotation.x = 0.45 + i * 0.12;
      zone.add(system);
      const path = Array.from({ length: 96 }, (_, step) => {
        const angle = step / 96 * TAU;
        return new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      });
      const track = new THREE.LineLoop(this.geometry(new THREE.BufferGeometry().setFromPoints(path)), orbitMaterial);
      track.name = 'exoplanet-orbit-track';
      system.add(track);
      const orbit = new THREE.Group();
      orbit.name = 'exoplanet-orbit';
      system.add(orbit);
      this.planet(orbit, radius, 0, 0, [2.7, 4.4, 6.2][i]!, i === 2 ? 2 : 1, [0xbc7958, 0x9bb7b0, 0xb8a0d2][i]!, 103 + i);
      this.spins.push({ object: orbit, initial: i * 2.1, speed: 0.2 / (1 + i) });
    }
  }

  private buildGlobularCluster(zone: THREE.Group): void {
    const count = 4200;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      // A truncated Plummer profile concentrates stars in a spherical core, not a galaxy disk.
      const radius = 5.5 / Math.sqrt(Math.pow(this.random(0.0001, 0.98), -2 / 3) - 1);
      const latitude = this.random(-1, 1);
      const angle = this.random(0, TAU);
      const equator = Math.sqrt(1 - latitude * latitude);
      positions.set([radius * equator * Math.cos(angle), radius * latitude, radius * equator * Math.sin(angle)], i * 3);
      const brightness = this.random(0.45, 1);
      const blue = i % 19 === 0;
      colors.set([brightness * (blue ? 0.65 : 1), brightness * 0.85, brightness * (blue ? 1 : 0.6)], i * 3);
      sizes[i] = this.random(0.9, 2.8);
    }
    const stars = this.points(zone, positions, colors, sizes, 0.85);
    stars.name = 'globular-stellar-sphere';
    stars.position.set(-21, 8, -158);
    this.glow(zone, -21, 8, -160, 48, 0xe9c99c, 0.3);
  }

  private buildQuasar(zone: THREE.Group): void {
    const host = this.galaxy(zone, 1700, 37, 0.62, 2, 0.7);
    host.name = 'quasar-host-galaxy';
    host.position.set(18, 5, -190);
    host.rotation.z = 0.35;
    this.rings(zone, 18, 5, -164, 51, 0xffbd80, 0.95, 1.05, 0.42);
    this.rings(zone, 18, 5, -163, 29, 0xe5eeff, 0.95, 1.05, 0.42);
    const nucleus = this.planet(zone, 18, 5, -164, 3.2, 3, 0xe6efff, 112);
    nucleus.name = 'quasar-luminous-nucleus';
    this.glow(zone, 18, 5, -161, 67, 0xc0d9ff, 0.8);
    this.beams(zone, 18, 5, -170, 22, 185, 0.42, 0x8bc6ff);
    this.glow(zone, -15, 80, -175, 24, 0x85b9ed, 0.24);
    this.glow(zone, 51, -70, -175, 24, 0x85b9ed, 0.24);
  }

  private buildCosmicWeb(zone: THREE.Group): void {
    const nodes = [
      [-90, 37, -235], [-40, 49, -213], [8, 32, -248], [65, 47, -220], [101, 9, -245],
      [-71, -5, -202], [-16, -8, -232], [46, -9, -210],
      [-95, -48, -241], [-41, -46, -219], [14, -49, -252], [76, -43, -226],
    ].map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const edges = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [1, 6], [2, 6], [3, 7], [4, 7], [5, 6], [6, 7], [5, 8], [6, 9], [6, 10], [7, 11], [8, 9], [9, 10], [10, 11]];
    const perFilament = 160;
    const perNode = 110;
    const count = edges.length * perFilament + nodes.length * perNode;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    let cursor = 0;
    for (const [from, to] of edges) {
      const a = nodes[from!]!;
      const b = nodes[to!]!;
      for (let i = 0; i < perFilament; i++) {
        const t = i / (perFilament - 1);
        const bend = Math.sin(t * Math.PI);
        positions.set([
          THREE.MathUtils.lerp(a.x, b.x, t) + this.random(-1.8, 1.8),
          THREE.MathUtils.lerp(a.y, b.y, t) + bend * 5 + this.random(-1.8, 1.8),
          THREE.MathUtils.lerp(a.z, b.z, t) + bend * 9 + this.random(-2, 2),
        ], cursor * 3);
        colors.set([0.42, 0.58, 0.91], cursor * 3);
        sizes[cursor++] = this.random(1.3, 2.8);
      }
    }
    for (const node of nodes) {
      for (let i = 0; i < perNode; i++) {
        const radius = this.random(0, 5);
        const angle = this.random(0, TAU);
        const latitude = this.random(-1, 1);
        const equator = Math.sqrt(1 - latitude * latitude);
        positions.set([node.x + radius * Math.cos(angle) * equator, node.y + radius * latitude, node.z + radius * Math.sin(angle) * equator], cursor * 3);
        colors.set([0.95, 0.76, 0.52], cursor * 3);
        sizes[cursor++] = this.random(2, 3.6);
      }
    }
    const web = this.points(zone, positions, colors, sizes, 0.8);
    web.name = 'cosmic-web-filaments-and-nodes';
  }

  private buildDeepField(zone: THREE.Group): void {
    for (let i = 0; i < 19; i++) {
      const galaxy = this.galaxy(zone, 340, this.random(3.5, 9), this.random(0.23, 0.85), i % 3 === 0 ? 0 : 2, this.random(0.2, 0.8));
      const column = i % 5;
      const row = Math.floor(i / 5);
      galaxy.position.set((column - 2) * 42 + this.random(-9, 9), (row - 1.5) * 27 + this.random(-6, 6), this.random(-260, -195));
      galaxy.rotation.z = this.random(-Math.PI, Math.PI);
    }
  }
}
