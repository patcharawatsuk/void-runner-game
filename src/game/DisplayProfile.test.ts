import test from 'node:test';
import assert from 'node:assert/strict';
import { AdaptiveDisplay, displayProfile } from './DisplayProfile.ts';

test('adaptive mobile quality ignores isolated hitches and reduces only sustained slow frames', () => {
  const quality = new AdaptiveDisplay();
  for (let cycle = 0; cycle < 50; cycle++) {
    assert.equal(quality.update(0.05), false);
    for (let frame = 0; frame < 10; frame++) assert.equal(quality.update(1 / 60), false);
  }
  assert.equal(quality.scale, 1);
  for (const dt of [0, -1, NaN, Infinity]) assert.equal(quality.update(dt), false);
  const changes: number[] = [];
  for (let frame = 0; frame < 600; frame++) if (quality.update(0.05)) changes.push(frame);
  assert.equal(changes.length, 2);
  assert.ok(changes[1]! - changes[0]! >= 160, 'cooldown prevents reallocating render targets repeatedly');
  assert.equal(quality.scale, 2 / 3);
  for (let frame = 0; frame < 600; frame++) assert.equal(quality.update(1 / 60), false);
});

test('touch displays cap DPR and physical pixels without reducing desktop resolution', () => {
  const phone = displayProfile(true, 844, 390, 3);
  assert.equal(phone.pixelRatio, 1.5);
  assert.equal(phone.bloomRatio, 0.5);
  assert.ok(844 * 390 * phone.pixelRatio ** 2 <= 1_500_000);
  assert.equal(phone.portrait, false);
  const tablet = displayProfile(true, 2732, 2048, 2);
  assert.ok(2732 * 2048 * tablet.pixelRatio ** 2 <= 1_500_001);
  assert.ok(tablet.bloomRatio <= tablet.pixelRatio);
  assert.deepEqual(displayProfile(false, 3840, 2160, 3), { pixelRatio: 2, bloomRatio: 1, portrait: false });
});

test('portrait detection is touch-only and low/invalid DPR cannot upscale the display', () => {
  assert.equal(displayProfile(true, 390, 844, 3).portrait, true);
  assert.equal(displayProfile(false, 390, 844, 3).portrait, false);
  assert.equal(displayProfile(true, 844, 390, 0.5).pixelRatio, 0.5);
  for (const dpr of [0, -1, NaN, Infinity]) assert.equal(displayProfile(true, 844, 390, dpr).pixelRatio, 1);
});
