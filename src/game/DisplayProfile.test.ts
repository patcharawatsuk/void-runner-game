import test from 'node:test';
import assert from 'node:assert/strict';
import { displayProfile } from './DisplayProfile.ts';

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
