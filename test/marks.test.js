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

test('five named colours', () => {
  assert.equal(COLORS.length, 5);
  assert.equal(colorName('green'), 'Green');
  assert.equal(colorName('nope'), '');
});
