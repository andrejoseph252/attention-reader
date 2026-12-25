const test = require('node:test'), assert = require('node:assert');
const B = require('../js/pdfbook.js'), M = B;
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

test('a paper in two narrow columns: read down each side; captions, tables, figure words, references and addresses left out', () => {
  const F = 'AAAAAA+Serif', B = 'AAAAAB+Serif-Bold', I = 'AAAAAC+Serif-Italic', A = 'AAAAAD+Sans', put = (s, x, y, h, w, f) => ({ s, x, y, h, w, f: f || F });
  const words = 'the keeper of the garden went down to the wall and saw that it was old'.split(' ');
  const col = (it, x, y, n, tag) => { for (let i = 0; i < n; i++) { it.push(put(`${tag}${i} ${words.slice(i % 5, 5 + i % 5 + 5).join(' ')}`, x, y, 10, 243)); y -= 12; } it.push(put(`and so ${tag} ended.`, x, y, 10, 90)); return y - 12; };
  const pages = [0, 1, 2].map((p) => {
    const it = []; let l = 700, r = 700;
    if (!p) { it.push(put('A Study of Walls and Gardens in Spring', 100, 750, 20, 400, B), put('Ada Reed1, Tom Hale2', 200, 728, 9, 160, A), put('1 Department of Walls, University of Hill', 180, 716, 8, 200, A)); it.push(put('Abstract', 54, 700, 11, 50, B)); l -= 14; }
    l = col(it, 54, l, 14, 'left' + p);
    it.push(put(['Methods', 'Results', 'Discussion'][p], 54, l - 10, 11, 60, B)); l = col(it, 54, l - 26, 10, 'more' + p);
    r = col(it, 307, r, 9, 'right' + p);
    if (p === 1) { it.push(put('Table 1. Heights of walls', 307, r - 14, 8, 130, B)); for (let k = 0; k < 5; k++) it.push(put('Wall ' + k, 307, r - 26 - k * 10, 8, 30, A), put('1' + k + '.5', 400, r - 26 - k * 10, 8, 16, A), put('2' + k + '.1', 480, r - 26 - k * 10, 8, 16, A)); r = col(it, 307, r - 100, 8, 'after' + p); }
    if (p === 0) { it.push(put('North', 330, r - 20, 6, 14, A), put('South', 450, r - 50, 6, 14, A), put('Figure 1. The garden from above, with its wall.', 307, r - 80, 8, 200, A)); r = col(it, 307, r - 110, 8, 'after' + p); }
    if (p === 2) { it.push(put('References', 307, r - 14, 11, 60, B)); for (let k = 1; k < 8; k++) it.push(put(`${k}. Reed A, Hale T. On walls. J Gard 20${10 + k};4:1-9.`, 307, r - 14 - k * 11, 8, 230)); }
    return { w: 612, h: 792, items: it };
  });
  const b = M.build(pages), t = M.text(b);
  assert.ok(t.indexOf('left00') < t.indexOf('more09') && t.indexOf('more09') < t.indexOf('right00') && t.indexOf('right08') < t.indexOf('after00'), 'columns in order');
  assert.ok(/^# A Study of Walls/m.test(t) && /^## Methods$/m.test(t) && /^## Results$/m.test(t));
  for (const no of ['Table 1', '10.5', 'Figure 1', 'North', 'Hale', 'University', 'References']) assert.ok(!t.includes(no), no + ' left out');
  assert.ok(b.sections.some((s) => s.why === 'References' && !s.on && /Hale T/.test(s.text)), 'and can be ticked back');
});


test('big first letters rejoin their words, italics are kept, verse keeps its lines', () => {
  const F = 'Serif', I = 'Serif-Italic', pages = [];
  for (let p = 0; p < 3; p++) {
    const it = [{ s: 'Chapter ' + (p + 1), x: 150, y: 520, h: 18, w: 80, f: F }, { s: ['W', 'T', 'A'][p], x: 50, y: 466, h: 30, w: 24, f: F }]; let y = 480;
    const line = (s, x = 50, w = 300) => { it.push({ s, x, y, h: 11, w, f: F }); y -= 14; };
    line(['hen the river rose they went up', 'hey were tired and the river rose', 'river rose and they went up'][p] + ' to the hill to', p === 2 ? 80 : 76, 274); line('wait, and nobody spoke of the town for a long', 76, 274);
    it.push({ s: 'time. The old book ', x: 50, y, h: 11, w: 100, f: F }, { s: 'On Rivers', x: 150, y, h: 11, w: 50, f: I }, { s: ' lay open and nobody read it aloud', x: 200, y, h: 11, w: 150, f: F }); y -= 14; line('at all that night.', 50, 90);
    y -= 12; line('The water is a door,', 70, 110); line('The hill is a chair,', 70, 104); line('And nobody is there.', 70, 118); line('Sit down.', 70, 44); y -= 12;
    for (let i = 0; i < 9; i++) line('When they had waited they went down the hill again and saw'); line('the town.', 50, 50);
    pages.push({ w: 400, h: 600, items: it });
  }
  const t = B.text(B.build(pages));
  assert.match(t, /When the river rose/); assert.match(t, /They were tired/); assert.match(t, /A river rose/);
  assert.match(t, /old book \*On Rivers\* lay open/);
  assert.match(t, /The water is a door,\\\nThe hill is a chair,\\\nAnd nobody is there\.\\\nSit down\.\n/);
  const S = require('../js/shape.js'); assert.deepStrictEqual(S.blocks(t).filter((b) => b.type === 'v')[0].lines, ['The water is a door,', 'The hill is a chair,', 'And nobody is there.', 'Sit down.']);
});
