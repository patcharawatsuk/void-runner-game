import test from 'node:test';
import assert from 'node:assert/strict';
import { TouchJoystick } from './TouchJoystick.ts';

test('floating stick claims only the left half and ignores other fingers', () => {
  const stick = new TouchJoystick();
  assert.equal(stick.begin(1, 650, 200, 10, 20, 800, 400), false);
  assert.equal(stick.begin(1, 200, 200, 10, 20, 800, 400), true);
  assert.equal(stick.begin(2, 300, 200, 10, 20, 800, 400), false);
  assert.equal(stick.move(2, 250, 250), false);
  assert.equal(stick.release(2), false);
  assert.equal(stick.pointerId, 1);
  stick.move(1, 248, 200);
  assert.equal(stick.x, 1);
  assert.equal(Math.abs(stick.y), 0);
  assert.equal(stick.release(1), true);
  assert.equal(stick.x, 0);
  assert.equal(stick.pointerId, null);
  assert.equal(stick.begin(2, 300, 250, 10, 20, 800, 400), true);
  assert.equal(stick.originX, 300);
  assert.equal(stick.knobX, 0);
});

test('dead zone suppresses jitter; analog motion and diagonal length stay bounded', () => {
  const stick = new TouchJoystick();
  stick.begin(1, 200, 200, 0, 0, 800, 400);
  stick.move(1, 203, 202);
  assert.equal(stick.x, 0);
  assert.equal(Math.abs(stick.y), 0);
  stick.move(1, 224, 200);
  assert.ok(stick.x > 0 && stick.x < 0.5);
  stick.move(1, 500, -100);
  assert.ok(Math.abs(Math.hypot(stick.x, stick.y) - 1) < 1e-12);
  assert.ok(Math.abs(Math.hypot(stick.knobX, stick.knobY) - 48) < 1e-12);
  assert.ok(stick.x > 0 && stick.y > 0);
  stick.move(1, 200, 200);
  assert.equal(stick.x, 0);
  assert.equal(stick.y, 0);
});
