const test = require('node:test'), assert = require('node:assert');
const B = require('../js/pdfbook.js');
// A small made-up book, set like a printed one: header and number on every page, chapters, a word and a paragraph cut by a page end, a note.
const at = (s, x, y, h = 11, f = 'Serif') => ({ s, x, y, h, w: s.length * h * 0.45, f });
const full = (s) => s.padEnd(66, '·').replace(/·+$/, (m) => ' ' + 'so'.repeat(Math.ceil(m.length / 2)).slice(0, m.length - 1));
function book() {
  const pages = [{ w: 420, h: 600, items: [at('A Small Test', 150, 400, 24)] }];
  for (let p = 1; p <= 6; p++) {
    const items = p % 3 === 1 ? [at(String(p), 205, 30, 9), at(p === 1 ? 'CHAPTER I' : 'CHAPTER II', 170, 520, 15), at(p === 1 ? 'THE GARDEN GATE' : 'THE LONG WALL', 160, 500, 12, 'Serif-Bold')]
      : [at(String(p), 50, 575, 9), at('A Small Test', 300, 575, 9), ];
    let y = p % 3 === 1 ? 460 : 540; const line = (s, dx = 0) => { items.push(at(s, 50 + dx, y)); y -= 14; };
    if (p % 3 !== 1) line('den stood open all that winter and nobody came.');
    for (let q = 0; q < 4; q++) { line(full(`Paragraph ${p}${'abcd'[q]} opens here and goes on to the edge`), 14); line(full('and the middle of it runs on')); line('until it stops.'); }
    if (p === 2) { items.push(at('1', 50 + 'until it stops.'.length * 4.95, y + 18, 6)); items.push(at('1. A note about the gate.', 50, 60, 8)); }
    if (p % 3 !== 0) line(full('The keeper said that the gate of the').slice(0, 62) + ' gar-', 14);
    pages.push({ w: 420, h: 600, items });
  }
  return pages;
}
test('a printed book: chapters found, furniture gone, cut words and paragraphs joined', () => {
  const b = B.build(book(), { info: { Title: 'draft.indd' } });
  assert.strictEqual(b.title, 'A Small Test');
  const on = b.sections.filter((s) => s.on);
  assert.deepStrictEqual(on.map((s) => s.title), ['Chapter I: The Garden Gate', 'Chapter II: The Long Wall']);
  const t = B.text(b);
  assert.match(t, /^---\ntitle: A Small Test\n---\n\n# Chapter I\n\n# The Garden Gate\n/);
  assert.match(t, /garden stood open all that winter/);
  assert.strictEqual((t.match(/^Paragraph/gm) || []).length, 24);
  assert.doesNotMatch(t.replace(/^---[\s\S]*?---/, ''), /A Small Test|^\d+$/m);
  assert.ok(b.out.some((o) => o.why === 'Page numbers'));
});
test('what was left out can be put back', () => {
  const b = B.build(book()), keys = b.out.flatMap((o) => o.keys || [o.key]);
  assert.match(B.text(B.build(book(), { keep: new Set(keys) })).replace(/^---[\s\S]*?---/, ''), /A Small Test/);
});
test('numbered chapters at the top of pages are not taken for a repeated header', () => {
  const pages = [1, 2, 3, 4, 5].map((n) => ({ w: 420, h: 600, items: [at('CHAPTER ' + ['I', 'II', 'III', 'IV', 'V'][n - 1], 170, 540, 15)].concat([0, 1, 2, 3, 4, 5].map((k) => at(full('Words that fill the line of page ' + n), 50, 500 - k * 14))) }));
  assert.strictEqual(B.build(pages).sections.filter((s) => s.on).length, 5);
});
test('a photographed book: wobbling letter sizes are evened out, numbered divisions join their paragraphs', () => {
  const wob = [9, 8.4, 9.6, 10.2, 8.8, 9.9, 10.7, 8.1], pages = []; let k = 0;
  for (const ch of ['I', 'II', 'III']) {
    const items = [at('CHAPTER ' + ch + '.', 10, 755, 17.5), at('OF THE ' + { I: 'GATE', II: 'WALL', III: 'POND' }[ch] + '.', 10, 737, 16), at('SECTION I.', 10, 705, 13.5), at('A FIRST LOOK.', 10, 690, 15)];
    let y = 660; const line = (s, w = 590) => { items.push({ s, x: 10, y, h: wob[k++ % 8], w, f: 'Courier' }); y -= 15.5; };
    for (const n of [0, 2, 3, 4]) {
      if (n) { y -= 17; items.push({ s: n + (n % 2 ? '-' : ' .'), x: 300, y, h: 10.5, w: 11, f: 'Courier' }); y -= 22; }
      for (let i = 0; i < 6; i++) line(`Line ${i} of part ${n} of the chapter on the things that were seen there by all who came and`);
      line(`that was the end ofPeter in ${ch}.${['”!7]', '!⁶!', '[1' + n + ']', '”l3]'][n % 4].replace('”', '')}`, 200);
    }
    pages.push({ w: 612, h: 792, items });
  }
  const b = B.build(pages), t = B.text(b);
  assert.deepStrictEqual(b.sections.map((s) => s.title), ['Chapter I: Of the Gate', 'Chapter II: Of the Wall', 'Chapter III: Of the Pond']);
  assert.strictEqual((t.match(/^#+ /gm) || []).length, 9);
  assert.strictEqual((t.match(/^## Section I: A First Look$/gm) || []).length, 3);
  assert.strictEqual((t.match(/^[234]\. Line 0 .* end of Peter in I+\.$/gm) || []).length, 9);
});
