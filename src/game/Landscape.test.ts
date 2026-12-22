import test from 'node:test';
import assert from 'node:assert/strict';
import { enterLandscape } from './Landscape.ts';

test('touch entry requests fullscreen before landscape lock', async () => {
  const calls: string[] = [];
  await enterLandscape({ touch: true, fullscreen: () => false,
    requestFullscreen: async () => { calls.push('fullscreen'); },
    lock: async () => { calls.push('landscape'); },
  });
  assert.deepEqual(calls, ['fullscreen', 'landscape']);
});

test('desktop never enters fullscreen; existing fullscreen only locks orientation', async () => {
  const calls: string[] = [];
  const environment = { touch: false, fullscreen: () => true,
    requestFullscreen: async () => { calls.push('fullscreen'); },
    lock: async () => { calls.push('landscape'); },
  };
  await enterLandscape(environment);
  assert.deepEqual(calls, []);
  await enterLandscape({ ...environment, touch: true });
  assert.deepEqual(calls, ['landscape']);
});

test('unsupported and rejected APIs never prevent entry, including standalone lock without fullscreen', async () => {
  await enterLandscape({ touch: true, fullscreen: () => false });
  let locked = false;
  await enterLandscape({ touch: true, fullscreen: () => false,
    requestFullscreen: async () => { throw new Error('denied'); },
    lock: async () => { locked = true; throw new Error('unsupported'); },
  });
  assert.equal(locked, true);
});
