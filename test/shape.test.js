const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../js/shape.js'), C = require('../js/clause.js');
const buf = fs.readFileSync(path.join(__dirname, '../data/english.bin'));
const G = require('../js/grammar.js').load(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
const shape = (t) => S.run(t, G, C).md;
const bare = (t) => t.replace(/^[ >#]+|^\s*- |\*\*|\\/gm, '').replace(/\s+/g, '');

test('grammar: words, tags and heads match the original parser', () => {
  const T = G.parse('She doesn’t know that the dog barked.');
  assert.deepStrictEqual(T.map((x) => x.t), ['She', 'does', 'n’t', 'know', 'that', 'the', 'dog', 'barked', '.']);
  assert.deepStrictEqual(T.map((x) => x.tag), ['PRP', 'VBZ', 'RB', 'VB', 'IN', 'DT', 'NN', 'VBD', '.']);
  assert.deepStrictEqual(T.map((x) => x.h), [3, 3, 3, 3, 7, 6, 7, 3, 3]);
  assert.strictEqual(T[7].dep, 'ccomp');
});
test('clauses step in and the main clause steps back out', () => {
  assert.strictEqual(shape('Any being that has these capacities has full status. If you ask me, I will say that it is not so.'),
    'Any being\n> that has these capacities\nhas full status.\n> If you ask me,\nI will say\n> that it is **not** so.\n');
});
test('layout: stories stay together and "and" steps in; essays get a gap after each sentence', () => {
  assert.strictEqual(shape('Rain ran down the window, and she looked at it. “Who left it open?” Tom asked.'), 'Rain ran down the window,\n> and she looked at it.\n“Who left it open?” Tom asked.\n');
  const long = 'It is worth saying that gardens of this size are kept not only by the owners and by the many neighbours who live around them, but also by any passing visitor at all, and nobody minds it. ';
  assert.match(shape(long + long), /\nand \*\*nobody\*\* minds it\.\n\nIt is worth saying\n> that gardens/);
});
test('structure: title, numbered headings, lists, mended lines', () => {
  const md = shape('The Extended Mind\n\n1. Introduction\n\nWhere does the mind stop, and where does the rest of the world begin? Some accept the demarca-\ntions of skin and skull, and others say that it is not so simple as that.\n\n• First, a cat.\n• Second, a dog.\n\n2.1 More\n\nThis paragraph is here so that the heading above it has something long enough to introduce, which is what headings are for.');
  assert.match(md, /^# The Extended Mind\n\n## 1\. Introduction\n/);
  assert.match(md, /demarcations of skin/); assert.match(md, /\n- First, a cat\.\n- Second, a dog\.\n/); assert.match(md, /\n### 2\.1 More\n/);
});
test('abbreviations, initials and brackets do not end a sentence', () => {
  assert.deepStrictEqual(S.sentences('See Dr. J. L. Smith (1998, p. 7) and Broome et al. 2003, e.g. on dogs. He (so I hear. Really.) left. “No,” she said.'),
    ['See Dr. J. L. Smith (1998, p. 7) and Broome et al. 2003, e.g. on dogs.', 'He (so I hear. Really.) left.', '“No,” she said.']);
});
test('words never change; code, tables and shaped text are left alone', () => {
  const t = '---\ntitle: X\n---\n\nIt is _not_ so—however odd (see 3.14)—that 2 * 3 is 6; and U.S. law, which I can’t cite, doesn’t say.\n\n| a | b |\n|---|---|\n\n```js\nlet x = 1;\n\n\nx++;\n```\n';
  const md = shape(t); assert.strictEqual(bare(md), bare(t));
  assert.ok(md.includes('```js\nlet x = 1;\n\n\nx++;\n```') && md.includes('| a | b |\n|---|---|') && md.startsWith('---\ntitle: X\n---\n'));
  assert.ok(S.isShaped('A\n> b\n>> c\nD')); assert.ok(!S.isShaped('A plain line.\nAnother.'));
  assert.ok(!S.isEnglish('Der Mensch ist frei geboren, und überall liegt er in Ketten.'));
});
