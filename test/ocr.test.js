const test = require('node:test'), assert = require('node:assert');
const O = require('../js/ocr.js');

test('a leaning, badly lit page comes out straight, evenly lit, black on white', () => {
  const w = 900, h = 1200, g = new Uint8ClampedArray(w * h), t = Math.tan(1.5 * Math.PI / 180), dark = (x, y) => { const Y = y - (x - w / 2) * t; return x > 100 && x < 800 && Y > 150 && Y < 1050 && Y % 30 < 9; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const light = 90 + 140 * x / w; g[y * w + x] = dark(x, y) ? light * 0.35 : light; }
  const e = O.even(g, w, h); assert.ok(Math.abs(e.lean - 1.5) < 0.2, 'lean ' + e.lean);
  const row = (y) => { let s = 0; for (let x = 150; x < 750; x++) s += e.grey[y * w + x]; return s / 600; };
  for (let k = 8; k < 30; k++) { assert.ok(row(k * 30 + 4) < 70, 'line ' + k + ' ' + row(k * 30 + 4)); assert.ok(row(k * 30 + 20) > 225, 'gap ' + k + ' ' + row(k * 30 + 20)); }
  const blank = O.even(new Uint8ClampedArray(w * h).map((_, i) => 180 + (i * 7919 % 23)), w, h); assert.strictEqual(blank.lean, 0); assert.ok(blank.grey.every((v) => v > 120), 'paper grain is not turned into ink');
});

test('words keep their place; specks go; sizes and bold are settled for the whole book', () => {
  const word = (text, x0, x1, confidence = 95) => ({ text, confidence, bbox: { x0, x1, y0: 100, y1: 130 } });
  const line = (y, words, rowHeight = 30) => ({ bbox: { x0: 100, x1: 900, y0: y - 30, y1: y }, baseline: { x0: 100, y0: y, x1: 900, y1: y + 8 }, rowAttributes: { rowHeight }, words });
  const items = O.lines([{ paragraphs: [{ lines: [line(200, [word('The', 100, 160), word('garden', 172, 300)]), line(240, [word('~', 100, 104, 12)]), line(280, [word('|', 400, 402, 20), word('x', 500, 505, 22)])] }] }], 3, 792);
  assert.deepStrictEqual(items.map((i) => i.s), ['The', 'garden']); assert.ok(Math.abs(items[0].y - (792 - 200.3 / 3)) < 0.5 && items[0].h === 10);
  assert.ok(items[1].x - items[0].x - items[0].w > 1.5, 'words stay apart');
  const L = (l, s, h, cw, b) => s.split(' ').map((t) => ({ s: t, x: 0, y: 0, h, w: 1, f: 'scan', l, cw, b }));
  const p = O.settle([{ items: [...Array.from({ length: 12 }, (_, k) => L(k, 'the keeper of the garden went down to the wall', 10 + (k % 3) * 0.2, 4.6, 0.18)).flat(), ...L(20, 'a line that the curl of the page made tall', 12.4, 4.7, 0.18), ...L(21, 'The Garden Gate', 16, 7.4, 0.18), ...L(22, 'A bold heading here', 10, 4.8, 0.29), ...L(23, 'a note below in small print', 8, 3.7, 0.18)] }])[0].items;
  const of = (s) => p.find((i) => i.s === s); const usual = of('keeper').h;
  assert.strictEqual(of('curl').h, usual); assert.ok(of('Gate').h > usual * 1.4); assert.ok(of('print').h < usual * 0.85); assert.match(of('bold').f, /Bold/); assert.strictEqual(of('keeper').f, 'scan');
  assert.strictEqual(new Set(p.map((i) => i.h)).size, 3);
});
