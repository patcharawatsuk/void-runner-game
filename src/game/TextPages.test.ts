import test from 'node:test';
import assert from 'node:assert/strict';
import { textPages } from './TextPages.ts';

test('reading pages preserve all text and prefer nearby word boundaries', () => {
  const text = 'Earth has liquid water. The Sun generates energy through fusion.';
  const pages = textPages(text, page => page.length <= 20);
  assert.equal(pages.join(''), text);
  assert.ok(pages.length > 1);
  assert.ok(pages.every(page => page.length <= 20));
  assert.equal(pages[0], 'Earth has liquid ');
  assert.deepEqual(textPages(text, () => true), [text]);
});

test('Thai combining marks stay attached, and tiny or empty layouts cannot loop forever', () => {
  const text = 'พื้นที่น้ำมีสิ่งมีชีวิต';
  const pages = textPages(text, page => Array.from(new Intl.Segmenter('th', { granularity: 'grapheme' }).segment(page)).length <= 3);
  assert.equal(pages.join(''), text);
  assert.ok(pages.every(page => !/^\p{Mark}/u.test(page)));
  assert.deepEqual(textPages('', () => false), ['']);
  assert.equal(textPages(text, () => false).join(''), text);
});
