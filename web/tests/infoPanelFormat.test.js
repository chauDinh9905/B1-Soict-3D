import test from 'node:test';
import assert from 'node:assert/strict';
import { poiImageSrc, poiParagraphs } from '../src/features/info-panel/format.js';

test('poi image accepts only images/... and https://', () => {
  assert.equal(poiImageSrc('images/pois/sanh.jpg'), 'images/pois/sanh.jpg');
  assert.equal(poiImageSrc('  https://example.com/a.jpg '), 'https://example.com/a.jpg');
  for (const bad of [null, undefined, '', 'javascript:alert(1)', 'data:image/png;base64,AA', 'http://x.com/a.jpg',
    'images/../../secret', '/images/a.jpg', 'images/a b.jpg', 42]) {
    assert.equal(poiImageSrc(bad), null, String(bad));
  }
});

test('poi text splits into non-empty paragraphs', () => {
  assert.deepEqual(poiParagraphs('Dòng 1\n\nDòng 2\r\n  Dòng 3  '), ['Dòng 1', 'Dòng 2', 'Dòng 3']);
  assert.deepEqual(poiParagraphs(null), []);
  assert.deepEqual(poiParagraphs('   \n  '), []);
});
