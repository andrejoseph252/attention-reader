const test = require('node:test');
const assert = require('node:assert');
const { toMarkdown, colorName, COLORS } = require('../js/marks.js');

test('annotations export as Markdown, grouped by chapter, in the order given', () => {
  const md = toMarkdown({
    title: 'Confessions', author: 'Augustine', date: '16 December 2026',
    groups: [
      { chapter: 'Book One', items: [
        { kind: 'highlight', text: 'Great are you,  O Lord', color: 'yellow', sec: 'Opening', note: '' },
        { kind: 'pin', text: 'and greatly to be praised;', sec: '' },
      ] },
      { chapter: 'Book Two', items: [{ kind: 'note', text: 'I will now call to mind', note: 'Memory as confession.\nCompare Book Ten.', sec: 'Youth' }] },
    ],
  });
  assert.equal(md, [
    '# Confessions', '', 'Augustine', '', '*Annotations exported from Codeshape Reader on 16 December 2026.*',
    '', '## Book One',
    '', '> Great are you, O Lord', '', '*Yellow highlight · Opening*',
    '', '> and greatly to be praised;', '', '*Pin*',
    '', '## Book Two',
    '', '> I will now call to mind', '', 'Memory as confession.', 'Compare Book Ten.', '', '*Note · Youth*', '',
  ].join('\n'));
});

test('no author line when there is none; a highlight with a note keeps both', () => {
  const md = toMarkdown({ title: 'T', author: '', date: 'd', groups: [{ chapter: 'C', items: [{ kind: 'highlight', text: 'x', color: 'purple', note: 'n' }] }] });
  assert.ok(!md.includes('\n\n\n'));
  assert.match(md, /^# T\n\n\*Annotations/);
  assert.match(md, /> x\n\nn\n\n\*Purple highlight\*/);
});

test('six named colours; the marker (accent) colour comes first', () => {
  assert.equal(COLORS.length, 6);
  assert.equal(COLORS[0][0], 'marker');
  assert.equal(colorName('green'), 'Green');
  assert.equal(colorName('nope'), '');
});

test('colours can be given your own names, which show in the export', () => {
  const M = require('../js/marks.js');
  M.setNames({ yellow: '  Question ', blue: 'Idea', green: '', nope: 'x' });
  assert.equal(M.colorName('yellow'), 'Question');
  assert.equal(M.colorName('green'), 'Green');
  assert.equal(M.defaultName('yellow'), 'Yellow');
  const md = M.toMarkdown({ title: 'T', date: 'd', groups: [{ chapter: 'C', items: [
    { kind: 'highlight', text: 'a', color: 'yellow' }, { kind: 'highlight', text: 'b', color: 'green' }] }] });
  assert.match(md, /\*Question\*/);
  assert.match(md, /\*Green highlight\*/);
  M.setNames({});
  assert.equal(M.colorName('yellow'), 'Yellow');
});

test('after an edit: clause numbers map across, and quotes are found anywhere, quotes and dashes folded', () => {
  const { remap, findQuote, findClause } = require('../js/marks.js');
  const f = remap(['a', 'b', 'c', 'd'], ['new', 'a', 'b', 'c', 'd']);
  assert.deepEqual([0, 1, 2, 3].map(f), [1, 2, 3, 4]);
  const g = remap(['a', 'b', 'c', 'd'], ['a', 'X', 'c', 'd']);
  assert.deepEqual([0, 1, 2, 3].map(g), [0, -1, 2, 3]);
  const T = ['one two', 'He said ‘no’ — twice.', 'one two'];
  assert.deepEqual(findQuote(T, "said 'no' - twice", 0)[0], { s: { i: 1, o: 3 }, e: { i: 1, o: 20 } });
  assert.deepEqual(findQuote(T, 'one two', 2).map((h) => h.s.i), [2, 0], 'nearest first');
  assert.equal(findClause(T, 'one  two', 1), 0);
  assert.equal(findClause(T, 'missing', 1), -1);
});

test('wiping lines off a highlight leaves what is above and below them', () => {
  const { cut } = require('../js/marks.js');
  assert.deepEqual(cut(5, 5, 5, 5), []);
  assert.deepEqual(cut(5, 8, 5, 6), [[7, 8]]);
  assert.deepEqual(cut(5, 8, 7, 12), [[5, 6]]);
  assert.deepEqual(cut(5, 8, 6, 7), [[5, 5], [8, 8]]);
  assert.deepEqual(cut(5, 8, 1, 3), [[5, 8]]);
  assert.deepEqual(cut(5, 8, 9, 9), [[5, 8]]);
});
