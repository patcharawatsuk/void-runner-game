import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { JOURNEY_ZONES } from './journey.ts';
import { STAGE_HAZARDS, stageHazard } from './StageHazards.ts';
import { fieldRow, type HazardKind } from './FieldPatterns.ts';
import { ObstacleManager } from './ObstacleManager.ts';
import { EncounterDirector } from './EncounterDirector.ts';

test('stage materials apply to every field while preserving routes, spacing and timing', () => {
  for (const zone of JOURNEY_ZONES) {
    const profile = STAGE_HAZARDS[zone.name];
    for (const pattern of profile.patterns) {
      for (let index = 0; index < 8; index++) {
        const original = fieldRow(pattern, index, 0, 0.42);
        const themed = fieldRow(pattern, index, 0, 0.42, profile.kinds);
        assert.deepEqual(themed.core, original.core);
        assert.equal(themed.interval, original.interval);
        assert.deepEqual(themed.hazards.map(({ kind: _kind, ...pose }) => pose), original.hazards.map(({ kind: _kind, ...pose }) => pose));
        assert.ok(themed.hazards.every(hazard => profile.kinds.includes(hazard.kind)));
      }
    }
  }
});

test('Earth favors orbiting hardware, Saturn has natural ice and Oort favors comets', () => {
  const sample = (zone: typeof JOURNEY_ZONES[number]['name']) => Array.from({length: 100}, (_, i) => stageHazard(zone, i / 100));
  const earth = sample('SOL SYSTEM');
  assert.ok(earth.includes('satellite') && earth.includes('asteroid') && earth.includes('rocket-stage'));
  const saturn = sample('SATURN');
  assert.ok(saturn.filter(kind => kind === 'ice').length >= 70);
  assert.ok(saturn.every(kind => kind === 'ice' || kind === 'asteroid'));
  assert.ok(sample('OORT CLOUD').filter(kind => kind === 'comet').length >= 50);
  for (const zone of JOURNEY_ZONES.slice(3)) {
    assert.ok(sample(zone.name).every(kind => !['satellite', 'rocket-stage', 'astronaut-equipment', 'space-mine', 'ring-debris'].includes(kind)));
  }
});

test('normal and field spawns adopt new stage without replacing existing hazards or growing the pool', t => {
  t.mock.method(Math, 'random', () => 0);
  const scene = new THREE.Scene();
  const manager = new ObstacleManager(scene);
  t.after(() => manager.dispose());
  const player = new THREE.Vector3();
  manager.setStage('SOL SYSTEM');
  manager.update(2.3, 0, player, true);
  const root = scene.getObjectByName('pooled-obstacles')!;
  const count = root.children.length;
  const satellite = root.children.find(item => item.visible && item.name === 'satellite')!;
  assert.ok(satellite);
  const oldPosition = satellite.position.clone();
  manager.setStage('SATURN');
  manager.update(1.3, 0, player, true);
  assert.ok(root.children.some(item => item.visible && item.name === 'ice'));
  assert.ok(satellite.visible);
  assert.deepEqual(satellite.position, oldPosition);
  for (const zone of JOURNEY_ZONES) {
    manager.reset();
    manager.setStage(zone.name);
    manager.update(0.01, 0, player);
    manager.setEncounter('field', 0, 'salvage', 0.42);
    manager.update(3, 0, player, true);
    const hazards = root.children.filter(item => item.visible && item.name !== 'core');
    assert.ok(hazards.length > 0);
    assert.ok(hazards.every(item => STAGE_HAZARDS[zone.name].kinds.includes(item.name as HazardKind)), zone.name);
    assert.ok(root.children.some(item => item.visible && item.name === 'core'));
    assert.equal(root.children.length, count);
  }
  manager.setStage('SOL SYSTEM');
  manager.update(1.3, 0, player, true);
  manager.setStage('SATURN');
  manager.update(1.3, 0, player, true);
  const countBeforeRecovery = root.children.filter(item => item.visible && item.name !== 'core').length;
  manager.setEncounter('recovery', 0);
  manager.update(3, 0, player, true);
  assert.equal(root.children.filter(item => item.visible && item.name !== 'core').length, countBeforeRecovery);
  assert.equal(root.children.length, count);
});

test('director picks stage-appropriate patterns without restarting an active encounter on transition', () => {
  const director = new EncounterDirector(() => 0.5);
  director.setStage('SOL SYSTEM');
  director.update(8, false, false);
  const pattern = director.pattern;
  const remaining = director.remaining;
  director.setStage('SATURN');
  assert.equal(director.pattern, pattern);
  assert.equal(director.remaining, remaining);
  director.update(4, false, false);
  director.update(10, false, false);
  director.update(0.1, false, false);
  director.update(6, false, false);
  director.update(30, false, false);
  assert.ok(STAGE_HAZARDS.SATURN.patterns.includes(director.pattern));
});
