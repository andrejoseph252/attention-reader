const test = require('node:test');
const assert = require('node:assert');
const E = require('../js/mdedit.js');
const { parse } = require('../js/parser.js');

const MD = ['---', 'title: Book', '---', '# II', '', '## The Title ##', 'A line,', '> deeper.', '', '## 3', '', '### Sub', 'Text.', '```', '# not a heading', '```', '### Last'].join('\n');

test('headings: every heading line with its level and whether text follows it; frontmatter and code skipped', () => {
  const hs = E.headings(MD);
  assert.deepEqual(hs.map((h) => [h.n, h.level, h.text, h.empty]), [[3, 1, 'II', true], [5, 2, 'The Title', false], [9, 2, '3', true], [11, 3, 'Sub', false], [16, 3, 'Last', true]]);
});

test('rename and level changes rewrite only that line, keeping closing #s and spacing', () => {
  const a = E.setHeading(MD, 5, { text: 'A Better Title' });
  assert.equal(a.split('\n')[5], '## A Better Title ##');
  assert.deepEqual(a.split('\n').filter((_, k) => k !== 5), MD.split('\n').filter((_, k) => k !== 5));
  assert.equal(E.setHeading(MD, 5, { level: 1 }).split('\n')[5], '# The Title #');
  assert.equal(E.setHeading(MD, 11, { level: 2 }).split('\n')[11], '## Sub');
  assert.equal(E.setHeading(MD, 6, { text: 'x' }), MD, 'not a heading: unchanged');
  assert.equal(E.setHeading(MD, 5, { text: '   ' }), MD, 'an empty title is refused');
});

test('delete removes only the heading line (and a blank line it leaves doubled), never text', () => {
  const d = E.deleteHeading(MD, 9);
  assert.ok(!d.includes('## 3'));
  assert.equal(d.split('\n').length, MD.split('\n').length - 2);
  for (const l of MD.split('\n')) if (l !== '## 3') assert.ok(d.includes(l));
  assert.equal(E.deleteHeading(MD, 6), MD);
});

test('merge into next: a chapter label stacks with the next heading; a section label joins it', () => {
  const m1 = E.mergeNext(MD, 3);
  assert.equal(m1.split('\n')[5], '# The Title #');
  const ch = parse(m1).chapters[0];
  assert.equal(ch.title, 'The Title'); assert.deepEqual(ch.pre, ['II']);
  const m2 = E.mergeNext(MD, 9);
  assert.ok(m2.includes('## 3 · Sub') && !/^### Sub$/m.test(m2) && !/^## 3$/m.test(m2));
  assert.equal(E.canMerge(MD, 5), false, 'a heading with text under it does not merge');
  assert.equal(E.canMerge(MD, 16), false, 'nothing after the last heading');
  assert.equal(E.canMerge('# I\n# Title\ntext', 0), false, 'stacked chapter headings are already one chapter');
});

test('find and replace: plain, case, regex with groups, \\n in regex replacements, bad regex', () => {
  assert.equal(E.findAll('Ab ab AB', 'ab').list.length, 3);
  assert.equal(E.findAll('Ab ab AB', 'ab', { cs: true }).list.length, 1);
  assert.deepEqual(E.findAll('a.b', '.', {}).list, [[1, 2]]);
  assert.equal(E.findAll('a.b', '.', { regex: true }).list.length, 3);
  assert.equal(E.replaceAll('x $1 x', 'x', '$1', {}).text, '$1 $1 $1', 'plain replacements are literal');
  assert.deepEqual(E.replaceAll('a1 b2', '([a-z])(\\d)', '$2$1', { regex: true }), { text: '1a 2b', count: 2 });
  assert.equal(E.replaceAll('a\n\n\n\nb', '\\n{3,}', '\\n\\n', { regex: true }).text, 'a\n\nb');
  assert.equal(E.replacement('xa1', [1, 3], '([a-z])(\\d)', '$2$1', { regex: true }), '1a');
  assert.ok(E.findAll('x', '(', { regex: true }).error);
});

test('quick finds fix exporter artefacts', () => {
  const run = (label, text) => { const p = E.PRESETS.find((x) => x.label === label); return E.replaceAll(text, p.find, p.repl, { regex: p.regex, cs: true }).text; };
  assert.equal(run('1\\. → 1.', '1\\. One\n> 2\\. Two\nmid 3\\. stays'), '1. One\n> 2. Two\nmid 3\\. stays');
  assert.equal(run('Stray \\', 'a\\, b\\! \\* \\_ \\# c\\.'), 'a, b! \\* \\_ \\# c.');
  assert.equal(run('Empty ** **', 'a **** b ** ** c **bold**'), 'a  b   c **bold**');
  assert.equal(run('“ ” → "', '“Hi”'), '"Hi"');
  assert.equal(run('‘ ’ → \'', 'it’s'), "it's");
});

test('clean-ups are safe for the format: the parsed book reads the same', () => {
  const src = ['# Title', 'Text \\(Mark 8:27\\) and \\"quoted\\"\\.  ', '12\\. A paragraph number,', '> 3\\. not a list', '\\- not a list either', '> > deeper', '>  >  > deepest', '', '', '', 'Next group \\*not em\\*', '```', 'code \\. kept  ', '', '', '', '```'].join('\n');
  let md = src;
  for (const c of E.CLEANUPS) { const r = c.run(md); assert.ok(r.count > 0, c.id + ' found something'); md = r.text; }
  assert.ok(md.includes('Text (Mark 8:27) and "quoted".'));
  assert.ok(md.includes('12\\. A paragraph number,') && md.includes('> 3\\. not a list') && md.includes('\\- not a list either') && md.includes('\\*not em\\*'));
  assert.ok(md.includes('>> deeper') && md.includes('>>> deepest'));
  assert.ok(md.includes('code \\. kept  \n\n\n\n```'), 'code fences untouched');
  const shape = (m) => parse(m).chapters.flatMap((ch) => ch.blocks.map((b) => b.type === 'group' ? b.clauses.map((c) => [c.depth, c.kind, c.num, c.text.replace(/[()]/g, '')]) : b.type));
  assert.deepEqual(shape(md), shape(src));
  for (const c of E.CLEANUPS) assert.equal(c.run(md).count, 0, c.id + ' is idempotent');
});
