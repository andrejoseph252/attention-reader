const test = require('node:test');
const assert = require('node:assert');
const B = require('../js/backup.js');

const recs = [{ id: 'b1x', title: 'A', md: '# A', cover: 'data:image/jpeg;base64,AAAA', col: 'col:x1', topics: ['Ethics'], words: 5 }, { id: 'col:x1', kind: 'col', title: 'SEP' }];
const vals = { 'cs:settings': '{"theme":"oled"}', 'cs:hl:b1x': '[{"id":"q1","text":"é"}]', 'cs:pos:b1x': '{"i":4}', 'cs:books': '[]', other: '1' };

test('a backup reads back exactly, without the keys it must not carry', () => {
  const d = B.read(B.pack(recs, vals, 123));
  assert.deepStrictEqual(d.records, recs);
  assert.deepStrictEqual(d.kv, { 'cs:settings': vals['cs:settings'], 'cs:hl:b1x': vals['cs:hl:b1x'], 'cs:pos:b1x': vals['cs:pos:b1x'] });
  assert.deepStrictEqual(d.count, { books: 1, cols: 1, notes: 1, lost: 0 });
  assert.strictEqual(d.at, 123);
});
test('other files, cut-off files and newer versions are refused', () => {
  const whole = B.pack(recs, vals, 1);
  for (const bad of ['', 'hello', '{}', '[]', 'null', '{"format":"codeshape-backup"}', whole.slice(0, -9)]) assert.throws(() => B.read(bad), /not a Codeshape backup/);
  assert.throws(() => B.read(whole.replace('"version":1', '"version":2')), /newer version/);
});
test('damaged or unsafe parts are left out', () => {
  const d = B.read(JSON.stringify({ format: 'codeshape-backup', version: 1, at: 1, records: [{ id: '"><img>', title: 'x', md: '' }, { id: 'b2', title: 'B' }, { id: 'b3', title: 'C', md: 'x', cover: '" onerror="x', chapters: '<b>' }],
    kv: { 'cs:hl:b3': '[{"id":"ok"},{"id":"\\"<"}]', 'cs:pos:b3': 'not json', 'evil': '1', 'cs:last': '"b3"' } }));
  assert.deepStrictEqual(d.records, [{ id: 'b3', title: 'C', md: 'x' }]);
  assert.strictEqual(d.count.lost, 2);
  assert.deepStrictEqual(d.kv, { 'cs:hl:b3': '[{"id":"ok"}]', 'cs:last': '"b3"' });
});
test('restoring clears only what belongs to the restored books', () => {
  const d = B.read(B.pack(recs, vals, 1));
  assert.deepStrictEqual(B.stale(d, ['cs:hl:b1x', 'cs:place:b1x', 'cs:review:b1x', 'cs:hl:other', 'cs:settings', 'cs:colsort']), ['cs:hl:b1x', 'cs:place:b1x', 'cs:review:b1x']);
});
