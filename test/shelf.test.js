'use strict';
const test = require('node:test');
const assert = require('node:assert');
const S = require('../js/shelf.js');

// A 48 x 72 picture: a flat ground, a title near the top, and one busy patch.
function picture(ground, title, patch) {
  const w = 48, h = 72, px = new Uint8ClampedArray(w * h * 4);
  const put = (x, y, c) => px.set([...c, 255], (y * w + x) * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(x, y, ground.map((v) => v + ((x * 7 + y * 3) % 5) - 2)); // a little grain
  for (let y = 6; y < 12; y++) for (let x = 6; x < 30; x++) if (x % 3) put(x, y, title);
  for (let y = 34; y < 46; y++) for (let x = patch; x < patch + 12; x++) put(x, y, (x + y) % 2 ? [20, 20, 20] : [250, 220, 60]);
  return [px, w, h];
}
const near = (hex, c) => [1, 3, 5].every((i, j) => Math.abs(parseInt(hex.slice(i, i + 2), 16) - c[j]) < 8);

test('a spine takes the cover\'s ground and its title\'s colour', () => {
  const t = S.tone(...picture([214, 42, 102], [255, 243, 222], 16));
  assert.ok(near(t.g, [214, 42, 102]), t.g);
  assert.ok(near(t.ink, [255, 243, 222]), t.ink);
});
test('without a readable title colour the title is black or white, whichever reads better', () => {
  assert.equal(S.tone(...picture([248, 190, 28], [250, 200, 60], 16)).ink, '#111111');
  assert.equal(S.tone(...picture([23, 38, 153], [40, 50, 160], 16)).ink, '#ffffff');
});
test('the panel of art finds the busy part of the cover', () => {
  const l = S.tone(...picture([200, 200, 210], [10, 10, 10], 8)), r = S.tone(...picture([200, 200, 210], [10, 10, 10], 28));
  assert.ok(l.x < 0.45 && r.x > 0.55, `${l.x} ${r.x}`);
});
test('generated covers: every title is readable on its spine', () => {
  for (const [k, [g, ink]] of Object.entries(S.RECIPE)) assert.ok(S.contrast(g, ink) >= 4.5, k);
});
test('by colour: pink, orange, yellow, green, blue, purple, then greys', () => {
  const want = ['#d62a66', '#f46229', '#f8be1c', '#c9dc33', '#0f5743', '#172699', '#6d4ce8', '#f1e9da', '#191919'];
  assert.deepEqual(want.slice().reverse().sort((a, b) => S.order(a) - S.order(b)), want);
});
test('longer books are wider, within limits', () => {
  assert.equal(S.width(0), 46);
  assert.ok(S.width(60000) > S.width(20000));
  assert.equal(S.width(5e6), 58);
});
test('the spine drops a subtitle, not part of a short name', () => {
  assert.equal(S.spineTitle('Walden; or, Life in the Woods'), 'Walden');
  assert.equal(S.spineTitle('Frankenstein (1818 text, annotated)'), 'Frankenstein');
  assert.equal(S.spineTitle('Emma: A Novel'), 'Emma: A Novel');
  assert.equal(S.spineTitle('Moby-Dick'), 'Moby-Dick');
  assert.equal(S.spineTitle('The Metamorphosis'), 'Metamorphosis');
  assert.equal(S.spineTitle('The Republic'), 'The Republic');
  assert.equal(S.spineTitle(''), 'Untitled');
});
test('a title stays on one line while that is easy to read, else it breaks into even lines', () => {
  const size = (t) => t.length * 0.55;
  assert.deepEqual(S.fit('The Castle', 48, 100, size).lines, ['The Castle']);
  assert.deepEqual(S.fit('The Old Man and the Sea', 48, 100, size).lines, ['The Old Man', 'and the Sea']);
  for (const [t, w] of [['The Strange Case of Dr Jekyll and Mr Hyde', 48], ['The Varieties of Religious Experience', 60], ['Donaudampfschifffahrtsgesellschaft', 46]]) {
    const f = S.fit(t, w, 100, size);
    assert.equal(f.lines.join(' '), t);
    assert.ok(Math.max(...f.lines.map(size)) * f.fs <= 100.01 && f.lines.length * f.fs * 1.08 <= w - 10, t); // inside the title area
  }
});
test('shelves: latest first, one year to a shelf, none overfull', () => {
  const at = (y, m) => new Date(y, m, 5).getTime();
  const list = [...Array(9)].map((_, i) => ({ id: 'a' + i, at: at(2027, i), w: 50 })).concat([{ id: 'z', at: at(2026, 11), w: 50 }]);
  const s = S.pack(list, 349, 2);
  assert.deepEqual(s.map((x) => [x.year, x.n, x.items.length]), [[2027, 9, 6], [2027, 0, 3], [2026, 1, 1]]);
  assert.equal(s[0].items[0].id, 'a8');
  assert.ok(s.every((x) => x.used <= 349));
  assert.deepEqual(S.pack([], 349, 2), []);
});
