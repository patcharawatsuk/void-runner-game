import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readLanguage, saveLanguage, LANGUAGE_KEY, localizeStatus } from './Localization.ts';
import { StageAnnouncement } from './StageAnnouncement.ts';

test('language preference survives reload and overrides browser language', () => {
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
  assert.equal(readLanguage(storage, 'th-TH'), 'th');
  saveLanguage(storage, 'en');
  assert.equal(readLanguage(storage, 'th-TH'), 'en');
  values.set(LANGUAGE_KEY, 'invalid');
  assert.equal(readLanguage(storage, 'th-TH'), 'th');
  assert.equal(readLanguage(storage, 'fr-FR'), 'en');
});

test('blocked storage preserves language fallback without failing', () => {
  const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  assert.equal(readLanguage(blocked, 'th'), 'th');
  assert.equal(readLanguage(null, 'en-US'), 'en');
  assert.doesNotThrow(() => saveLanguage(blocked, 'th'));
});

test('encounter instructions localize without changing game status', () => {
  assert.equal(localizeStatus('ยิงรัว 6 นัด · หลบด้านข้าง', 'en'), '6-shot burst · Dodge sideways');
  assert.equal(localizeStatus('ROCK CLUSTERS', 'th'), 'กลุ่มหิน');
  assert.equal(localizeStatus('ช่องเลี้ยวไม่เป็นจังหวะ · ตามคอร์', 'en'), 'Irregular turns · Follow the cores');
});

test('stage announcement triggers once, freezes on pause and expires', () => {
  const notice = new StageAnnouncement();
  assert.equal(notice.update(0, 0), false);
  assert.equal(notice.remaining, 0);
  assert.equal(notice.update(1, 0.05), true);
  notice.update(1, 1);
  const beforePause = notice.remaining;
  notice.update(1, 0);
  assert.equal(notice.remaining, beforePause);
  assert.equal(notice.update(1, 3), false);
  assert.equal(notice.remaining, 0);
  assert.equal(notice.update(1, 0.05), false);
});

test('portal jumps and cycle boundaries announce; retry clears stale notices', () => {
  const notice = new StageAnnouncement();
  notice.update(5, 0);
  assert.equal(notice.update(2, 0), true);
  assert.equal(notice.update(28, 0), true);
  notice.reset();
  assert.equal(notice.remaining, 0);
  assert.equal(notice.update(0, 0), false);
});
