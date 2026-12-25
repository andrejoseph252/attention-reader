const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const S = require('../js/shape.js'), C = require('../js/clause.js'), B = require('../js/breaks.js');
const file = (f) => fs.readFileSync(path.join(__dirname, '../data', f)), G = require('../js/grammar.js').load(new Uint8Array(file('english.bin')).buffer), M = JSON.parse(file('breaks.json'));
const L = Object.assign({}, C, { learned: B.use(C, M) }), BOOK = { close: true, book: true };
const shape = (t, cl = L, how = BOOK) => S.run(t, G, cl, null, how).md.trim().split('\n');

test('a book: joined clauses step in, short "who" clauses stay whole, the main clause follows an opening one', () => {
  assert.deepStrictEqual(shape('The gardener loved the old wall, and he mended it every spring with his own hands.'), ['The gardener loved the old wall,', '> and he mended it every spring with his own hands.']);
  assert.deepStrictEqual(shape('Those who keep the garden will rest in the evening.'), ['Those who keep the garden will rest in the evening.']);
  assert.deepStrictEqual(shape('Because the rain had not come for many weeks, the keeper carried water from the river.'), ['Because the rain had **not** come for many weeks,', '> the keeper carried water from the river.']);
});

test('no word is lost or added, and a very long sentence does not drift inwards', () => {
  const t = 'The keeper, who had lived by the wall for forty years, said that the garden was older than the town, because his father had told him that the first stones were laid by men who came over the hills, when the river still ran on the other side, and that nobody had counted the trees since the winter in which the gate was broken, although many had promised that they would come back and do it.';
  const ls = shape(t), depth = ls.map((l) => (l.match(/^>*/)[0] || '').length); assert.ok(ls.length > 6, ls.join('\n'));
  assert.strictEqual(ls.map((l) => l.replace(/^>+ /, '').replace(/\*/g, '')).join(' '), t); assert.strictEqual(depth[0], 0); assert.ok(Math.max(...depth) <= 3); depth.forEach((d, i) => assert.ok(!i || d <= depth[i - 1] + 1, 'one step at a time'));
});

test('stories and articles keep the rules; so does everything if the trees are missing', () => {
  const how = (t) => S.pieces(t, 24000).how, long = 'The question of the wall was raised again by the elders of the town, who held that it belonged to all of them and not to the keeper alone. ';
  assert.deepStrictEqual(how(long.repeat(12)), { close: false, book: true });
  assert.strictEqual(how((long + 'This was denied by the later writers (Marsh 1987; Hill 2003), who gave other reasons for the building of it in that place and time. ').repeat(12)).book, false);
  assert.deepStrictEqual(how('He ran to the gate. It was shut. "Who is there?" she said. Nobody spoke for a while. '.repeat(12)), { close: true, book: false });
  const t = long + 'He was tired, but he went on, because the evening was near and the gate had to be shut.';
  assert.deepStrictEqual(shape(t, C), shape(t, C, { close: true, book: false }));
});
