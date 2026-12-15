const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { parse, inline } = require('../js/parser.js');

const sample = fs.readFileSync(path.join(__dirname, '..', 'sample.md'), 'utf8');

test('frontmatter, chapters and nested TOC', () => {
  const b = parse(sample, 'sample.md');
  assert.equal(b.title, 'Codeshape Sample');
  assert.equal(b.author, 'Codeshape Reader');
  assert.equal(b.part, 'Sample chapter');
  assert.deepEqual(b.chapters.map((c) => c.title), ['Reading in Shape', 'Making Your Own Files']);
  const toc = b.chapters[0].toc;
  assert.deepEqual(toc.map((s) => s.title), ['What you are looking at', 'Words that flip a sentence', 'Expectations of a king']);
  assert.deepEqual(toc[1].children.map((s) => s.title), ['Try the controls']);
  assert.ok(b.words > 300);
});

test('title falls back to filename, then first H1', () => {
  assert.equal(parse('# Chapter One\n\nText.', 'my_book.md').title, 'my book');
  assert.equal(parse('# Chapter One\n\nText.').title, 'Chapter One');
});

test('blockquote depth: >, >> and > > all count', () => {
  const b = parse('# C\n\nRoot\n> one\n>> two\n> > two again\n>>> three\n\nNext group');
  const groups = b.chapters[0].blocks.filter((x) => x.type === 'group');
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].clauses.map((c) => c.depth), [0, 1, 2, 2, 3]);
  assert.deepEqual(groups[0].clauses.map((c) => c.text), ['Root', 'one', 'two', 'two again', 'three']);
});

test('negations, pivots, dates and citations are marked', () => {
  const h = inline('It is **NOT** so, but if 185 C.E. (Mark 8:27–33) and [Jer. 23:5–6] in 1945 do not.');
  assert.match(h, /<strong><span class="neg">NOT<\/span><\/strong>/);
  assert.match(h, /<span class="piv">but<\/span>/);
  assert.match(h, /<span class="piv">if<\/span>/);
  assert.match(h, /<span class="date">185 C\.E\.<\/span>/);
  assert.match(h, /<span class="cite">\(Mark 8:27–33\)<\/span>/);
  assert.match(h, /<span class="cite">\[Jer\. 23:5–6\]<\/span>/);
  assert.match(h, /<span class="date">1945<\/span>/);
  assert.match(h, /<span class="neg">not<\/span>/);
  assert.match(inline('1000 B.C.E.'), /<span class="date">1000 B\.C\.E\.<\/span>/);
});

test('lower-case "for" and "yet" are left alone; FOR and YET are pivots', () => {
  assert.doesNotMatch(inline('waiting for it yet'), /piv/);
  assert.match(inline('FOR he said YET again'), /<span class="piv">FOR<\/span>.*<span class="piv">YET<\/span>/);
});

test('HTML is escaped, unsafe links dropped, highlights never inside tags', () => {
  const h = inline('<script>x</script> [no](javascript:alert(1)) [ok](https://a.b/not-but)');
  assert.doesNotMatch(h, /<script>/);
  assert.doesNotMatch(h, /javascript:/);
  assert.match(h, /href="https:\/\/a\.b\/not-but"/);
});

test('code fences are kept out of clauses', () => {
  const b = parse('# C\n\n```\n> not a clause\n```\nAfter');
  const kinds = b.chapters[0].blocks.map((x) => x.type);
  assert.deepEqual(kinds, ['code', 'group']);
});
