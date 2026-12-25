const { test } = require('node:test');
const assert = require('node:assert');
const C = require('../js/cover.js').CS.cover;

test('a title is split only where it already has a second part', () => {
  assert.deepEqual(C.splitTitle('Moby-Dick; or, The Whale'), ['Moby-Dick', 'or, The Whale']);
  assert.deepEqual(C.splitTitle('The Varieties of Religious Experience'), ['The Varieties', 'of Religious Experience']);
  assert.deepEqual(C.splitTitle('Pride and Prejudice'), ['Pride and Prejudice', '']);
  assert.deepEqual(C.splitTitle('Lord of the Flies'), ['Lord of the Flies', '']);
});

test('no title loses words or runs off the cover', () => {
  for (const t of ['It', 'Walden', 'Thus Spoke Zarathustra', 'Transcendental Idealism and the Unity of Apperception in Kant', 'An Enquiry Concerning Human Understanding']) {
    const L = C.layout(t), said = L.lines.map((l) => l.s).concat(L.subs.map((l) => l.s)).join(' ');
    assert.equal(said.toLowerCase(), t.toLowerCase());
    assert.ok(L.top < 640, t + ' leaves room for the picture');
  }
});

test('the opening line is the first real sentence, word for word', () => {
  assert.equal(C.opening('---\ntitle: X\n---\n\n# I\n\n## Loomings\n\n1\\. Call me **Ishmael**.\nSome years ago', 'X'), 'Call me Ishmael.');
  assert.equal(C.opening('# A\n\nMr. Bennet was among the earliest\n> of those who waited on Mr. Bingley.\n\nMore.', 'A'), 'Mr. Bennet was among the earliest of those who waited on Mr. Bingley.');
  assert.equal(C.opening('# Only a heading', 'A'), '');
  const long = C.quoteLines('On an exceptionally hot evening early in July a young man came out of the garret in which he lodged in S. Place and walked slowly, as though in hesitation, towards K. bridge.');
  assert.equal(long.length, 2);
  assert.match(long[1], / …$/);
});

test('the picture follows the title, then the text', () => {
  assert.equal(C.sceneOf('Moby-Dick; or, The Whale', ''), 'sea');
  assert.equal(C.sceneOf('Untitled', 'The forest was dark and the pines stood close; wolves moved in the woods. '.repeat(40)), 'forest');
  assert.ok(C.SCENES.includes(C.sceneOf('Zzz', '')));
});

test('text from a book is escaped', () => {
  assert.ok(!C.html({ title: '<b>x</b>', author: '"><i>', md: 'A <script> was here once.' }).includes('<b>'));
});
