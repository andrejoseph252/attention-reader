const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { parse, flatten } = require('../parser.js');

test('sample parses into sections, words and questions', () => {
  const doc = parse(fs.readFileSync(path.join(__dirname, '../sample.md'), 'utf8'));
  assert.equal(doc.title, 'The Attention Economy of a Forest');
  assert.equal(doc.meta.wpm, '250');
  assert.equal(doc.sections.length, 2);
  const qs = doc.sections.flatMap((s) => s.blocks.filter((b) => b.type === 'q'));
  assert.equal(qs.length, 2);
  assert.deepEqual(qs[0].options.map((o) => o.correct), [false, true, false]);
});

test('inline markdown is stripped and snake_case kept', () => {
  const doc = parse('# T\n\nSome **bold** and [a link](http://x.y) with snake_case and `code`.');
  const words = doc.sections[0].blocks[0].words.map((w) => w.t);
  assert.deepEqual(words, ['Some', 'bold', 'and', 'a', 'link', 'with', 'snake_case', 'and', 'code.']);
});

test('flatten orders words and questions; sentence ends pause longer', () => {
  const doc = parse('# T\n\n## S\n\nHi there. Bye\n\n? Q?\n+ a\n- b');
  const flow = flatten(doc);
  assert.deepEqual(flow.map((f) => f.kind), ['w', 'w', 'w', 'q']);
  assert.ok(flow[1].pause >= 2 && flow[2].pause >= 2.5);
});
