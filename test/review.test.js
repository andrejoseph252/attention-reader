const test = require('node:test');
const assert = require('node:assert');
const R = require('../js/review.js');

test('clean: garbled saved reviews fall back to safe values', () => {
  for (const bad of [null, undefined, 'x', 5, [], true, '{"a":1}']) {
    const c = R.clean(bad);
    assert.deepStrictEqual(c, { finishedAt: null, rating: 0, tags: [], thoughts: '', readings: [] });
  }
  const c = R.clean({ finishedAt: 'yesterday', rating: 'lots', tags: 5, thoughts: 7, readings: 'no' });
  assert.deepStrictEqual(c, { finishedAt: null, rating: 0, tags: [], thoughts: '', readings: [] });
});

test('clean: keeps good values, rounds the rating to halves, drops unknown tags and bad readings', () => {
  const c = R.clean({ finishedAt: 1700000000000, rating: 3.8, tags: ['Beautiful', 'Nope', 'Beautiful', 'Recommend'], thoughts: 'Hello', startedAt: 1690000000000, secs: 3600.4,
    readings: [{ finishedAt: 1600000000000, rating: 9, tags: ['Hard going'], thoughts: 'Old', startedAt: 1, secs: 10 }, { rating: 3 }, null, 'x'] });
  assert.strictEqual(c.finishedAt, 1700000000000);
  assert.strictEqual(c.rating, 4);
  assert.deepStrictEqual(c.tags, ['Beautiful', 'Recommend']);
  assert.strictEqual(c.thoughts, 'Hello');
  assert.strictEqual(c.startedAt, 1690000000000);
  assert.strictEqual(c.secs, 3600);
  assert.strictEqual(c.readings.length, 1);
  assert.strictEqual(c.readings[0].rating, 5);
  assert.deepStrictEqual(c.readings[0].tags, ['Hard going']);
  assert.strictEqual(R.clean({ rating: 2.25 }).rating, 2.5);
  assert.strictEqual(R.clean({ rating: -3 }).rating, 0);
  assert.strictEqual(R.clean({ secs: 50 }).secs, undefined, 'time without a start is not kept');
});

test('valueAt: halves from a finger position, 0.5 to 5', () => {
  assert.strictEqual(R.valueAt(0, 260), 0.5);
  assert.strictEqual(R.valueAt(10, 260), 0.5);
  assert.strictEqual(R.valueAt(30, 260), 1);
  assert.strictEqual(R.valueAt(130, 260), 2.5);
  assert.strictEqual(R.valueAt(259, 260), 5);
  assert.strictEqual(R.valueAt(900, 260), 5);
  assert.strictEqual(R.valueAt(-40, 260), 0.5);
  assert.strictEqual(R.valueAt(5, 0), 0);
});

test('starText', () => {
  assert.strictEqual(R.starText(4), '★★★★');
  assert.strictEqual(R.starText(3.5), '★★★½');
  assert.strictEqual(R.starText(0), '');
});

test('stats: only real figures', () => {
  const day = 86400000, fin = new Date(2026, 11, 19, 20, 0).getTime();
  // Nothing tracked, no added date: nothing to show
  assert.deepStrictEqual(R.stats({ finishedAt: fin }), []);
  // Started 2 days earlier: 3 days; an hour of reading; counts
  const c = R.stats({ finishedAt: fin, startedAt: fin - 2 * day, secs: 3900, highlights: 4, notes: 1 });
  assert.deepStrictEqual(c.map((x) => x.n + ' ' + x.label), ['3 days', '1 h 5 min reading time', '4 highlights', '1 note']);
  // Same day
  assert.deepStrictEqual(R.stats({ finishedAt: fin, startedAt: fin - 3600000 })[0], { n: '1', label: 'day' });
  // Under a minute is not shown; zero counts are left out
  assert.deepStrictEqual(R.stats({ finishedAt: fin, startedAt: fin - day, secs: 40, highlights: 0, notes: 0 }).map((x) => x.label), ['days']);
  // The added date is a labelled fallback for a first reading only
  assert.deepStrictEqual(R.stats({ finishedAt: fin, added: fin - 12 * day }).map((x) => x.n + ' ' + x.label), ['12 days since added']);
  assert.deepStrictEqual(R.stats({ finishedAt: fin, added: fin - 12 * day, first: false }), []);
});
