import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CosmicScenery } from './CosmicScenery.ts';
import { JOURNEY_ZONES, JOURNEY_ROUTE_NOTE, ZONE_SECONDS, journeyAt, localizedJourneyZone, localizedRouteNote } from './journey.ts';

const additions = ['EXOPLANETS', 'GLOBULAR CLUSTER', 'QUASAR', 'COSMIC WEB'];
const originalStops = [
  ['SOL SYSTEM', 0], ['MOON', 0.00002], ['MARS', 0.00004], ['ASTEROID BELT', 0.00007],
  ['JUPITER', 0.00012], ['SATURN', 0.0002], ['URANUS', 0.00035], ['NEPTUNE', 0.00055],
  ['KUIPER FRONTIER', 0.0013], ['OORT CLOUD', 0.8], ['INTERSTELLAR MEDIUM', 4.24],
  ['STELLAR NURSERY', 400], ['PROTOSTAR', 1300], ['MAIN-SEQUENCE BINARY', 2500],
  ['RED GIANT', 4000], ['PLANETARY NEBULA', 6000], ['WHITE DWARF', 8000],
  ['SUPERNOVA REMNANT', 11000], ['NEUTRON STAR', 16000], ['EVENT HORIZON', 26000],
  ['MILKY WAY', 100000], ['ANDROMEDA', 2537000], ['GALAXY CLUSTER', 60000000], ['DEEP FIELD', 8000000000],
];

test('new stages preserve the original route order and advance through increasing cinematic distances', () => {
  assert.deepEqual(JOURNEY_ZONES.filter(zone => !additions.includes(zone.name)).map(zone => [zone.name, zone.startLy]), originalStops);
  assert.deepEqual(JOURNEY_ZONES.filter(zone => additions.includes(zone.name)).map(zone => zone.name), additions);
  for (const [index, zone] of JOURNEY_ZONES.entries()) {
    const start = journeyAt(index * ZONE_SECONDS);
    assert.equal(start.zone, zone);
    assert.equal(start.progress, 0);
    assert.equal(start.distanceLy, zone.startLy);
    assert.ok(start.speedLy > 0);
    if (index > 0) assert.ok(zone.startLy > JOURNEY_ZONES[index - 1]!.startLy);
    const half = journeyAt((index + 0.5) * ZONE_SECONDS);
    assert.equal(half.progress, 0.5);
    const expected = zone.startLy + start.speedLy * ZONE_SECONDS / 2;
    assert.ok(Math.abs(half.distanceLy - expected) <= Number.EPSILON * Math.max(1, expected));
  }
});

test('new stage boundaries and cosmic-web wrap maintain cumulative distances across cycles', () => {
  const cycleSeconds = JOURNEY_ZONES.length * ZONE_SECONDS;
  for (let stage = 1; stage <= JOURNEY_ZONES.length * 3; stage++) {
    const boundary = stage * ZONE_SECONDS;
    const before = journeyAt(boundary - 1e-6);
    const after = journeyAt(boundary);
    assert.equal(after.index, stage % JOURNEY_ZONES.length);
    assert.ok(after.distanceLy >= before.distanceLy);
    assert.ok(Math.abs(after.distanceLy - before.distanceLy - before.speedLy * 1e-6) < 0.001);
  }
  assert.equal(journeyAt(cycleSeconds - 1).zone.name, 'COSMIC WEB');
  assert.equal(journeyAt(cycleSeconds).zone.name, 'SOL SYSTEM');
  assert.equal(journeyAt(cycleSeconds).distanceLy, 14000000000);
  assert.equal(journeyAt(cycleSeconds * 2).distanceLy, 28000000000);
  const exoplanetIndex = JOURNEY_ZONES.findIndex(zone => zone.name === 'EXOPLANETS');
  assert.equal(journeyAt(cycleSeconds + exoplanetIndex * ZONE_SECONDS).distanceLy, 14000000040);
  for (const invalid of [-1, NaN, Infinity, -Infinity]) assert.equal(journeyAt(invalid).distanceLy, 0);
});

test('every stage has complete English and Thai educational copy without changing legacy fields', () => {
  for (const zone of JOURNEY_ZONES) {
    const before = { ...zone };
    const thai = localizedJourneyZone(zone, 'th');
    const english = localizedJourneyZone(zone, 'en');
    assert.deepEqual(thai, { name: zone.subtitle.split('·')[0]!.trim(), subtitle: zone.subtitle, detail: zone.detail });
    assert.equal(english.name, zone.name);
    for (const field of ['name', 'subtitle', 'detail'] as const) {
      assert.match(thai[field], /[\u0e00-\u0e7f]/);
      assert.match(english[field], /[A-Za-z]/);
      assert.doesNotMatch(english[field], /[\u0e00-\u0e7f]|undefined/);
      assert.notEqual(english[field], thai[field]);
    }
    assert.ok(english.detail.length > 50);
    english.detail = 'changed by a consumer';
    assert.notEqual(localizedJourneyZone(zone, 'en').detail, english.detail);
    assert.deepEqual(zone, before);
  }
  const facts = additions.map(name => localizedJourneyZone(JOURNEY_ZONES.find(zone => zone.name === name)!, 'en').detail);
  assert.match(facts[0]!, /transit.*dims.*not evidence of life/i);
  assert.match(facts[1]!, /bound by gravity.*ancient.*halos/i);
  assert.match(facts[2]!, /supermassive black hole.*Some quasars.*not light from inside/i);
  assert.match(facts[3]!, /filaments.*voids.*not a photograph of dark matter/i);
  assert.equal(localizedRouteNote('th'), JOURNEY_ROUTE_NOTE);
  assert.match(localizedRouteNote('en'), /Fictional cumulative distance.*not actual spatial order.*Not to scale/);
});

test('all named scenery stages activate, new geometry stays distant, and resources remain reusable', context => {
  const scene = new THREE.Scene();
  const unrelated = new THREE.Group();
  scene.add(unrelated);
  const scenery = new CosmicScenery(scene);
  // Three.js allocates random UUIDs during construction; updates must not use gameplay RNG.
  context.mock.method(Math, 'random', () => { throw new Error('Scenery updates must not consume gameplay RNG'); });
  const root = scene.getObjectByName('cosmic-scenery')!;
  const zones = JOURNEY_ZONES.map(zone => root.getObjectByName(zone.name)!);
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const instances = new Set<THREE.InstancedMesh>();
  const objects = new Set<THREE.Object3D>();
  root.traverse(object => {
    objects.add(object);
    if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line) {
      geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    }
    if (object instanceof THREE.InstancedMesh) instances.add(object);
  });
  for (let cycle = 0; cycle < 2; cycle++) {
    for (const [index, zone] of zones.entries()) {
      scenery.update(1 / 60, (cycle * zones.length + index) * ZONE_SECONDS, false);
      assert.deepEqual(zones.filter(candidate => candidate.visible), [zone]);
      assert.ok(zone.children.length > 0);
      if (additions.includes(zone.name)) {
        const bounds = new THREE.Box3().setFromObject(zone);
        assert.ok(bounds.max.z < -70, `${zone.name} must stay outside the flight lane`);
      }
    }
  }
  assert.ok(root.getObjectByName('exoplanet-orbit-track') instanceof THREE.LineLoop);
  assert.ok(root.getObjectByName('globular-stellar-sphere') instanceof THREE.Points);
  assert.ok(root.getObjectByName('quasar-host-galaxy') instanceof THREE.Group);
  assert.ok(root.getObjectByName('cosmic-web-filaments-and-nodes') instanceof THREE.Points);
  const orbit = root.getObjectByName('exoplanet-orbit')!;
  const exoplanetTime = JOURNEY_ZONES.findIndex(zone => zone.name === 'EXOPLANETS') * ZONE_SECONDS;
  scenery.update(1, exoplanetTime, false);
  const angle = orbit.rotation.y;
  scenery.update(1, exoplanetTime + 1, false);
  assert.notEqual(orbit.rotation.y, angle);
  const frozen = orbit.rotation.y;
  scenery.update(1, exoplanetTime + ZONE_SECONDS, false);
  assert.equal(orbit.rotation.y, frozen);
  scenery.update(0, 1000, true);
  assert.deepEqual(zones.filter(zone => zone.visible), [zones[0]]);
  scenery.reset();
  const after = new Set<THREE.Object3D>();
  root.traverse(object => after.add(object));
  assert.deepEqual(after, objects);
  const disposals = new Map<object, number>();
  for (const resource of [...geometries, ...materials, ...instances]) {
    disposals.set(resource, 0);
    resource.addEventListener('dispose', () => disposals.set(resource, disposals.get(resource)! + 1));
  }
  scenery.dispose();
  scenery.dispose();
  scenery.reset();
  scenery.update(1, 0, false);
  assert.deepEqual(scene.children, [unrelated]);
  for (const count of disposals.values()) assert.equal(count, 1);
});
