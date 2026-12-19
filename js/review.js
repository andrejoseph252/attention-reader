/* Finishing a book: the saved review (rating, tags, thoughts, earlier readings) and the real figures shown with it.
 * Pure functions, no DOM: tested in Node (test/review.test.js). Whatever is saved under cs:review:<id> is read through
 * clean(), so a garbled value (an older version, a hand-edited backup) never breaks the app.
 *
 *   { finishedAt: ms | null, rating: 0..5 in halves, tags: [...], thoughts: '', readings: [ earlier reviews ],
 *     startedAt?, secs? (this reading's start and active reading time, frozen when it was finished) }
 *   an earlier reading: { finishedAt, rating, tags, thoughts, startedAt?, secs? }
 */
(function (root) {
  'use strict';
  const CS = (root.CS = root.CS || {});

  const TAGS = ['Changed my thinking', 'Beautiful', 'Hard going', 'Would reread', 'Recommend'];
  const MAX_THOUGHTS = 20000, MAX_READINGS = 50;
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const stamp = (v) => { const n = num(v); return n && n > 0 ? n : null; };
  const rating = (v) => { const n = num(v); return n == null ? 0 : Math.min(5, Math.max(0, Math.round(n * 2) / 2)); };
  const tags = (v) => (Array.isArray(v) ? TAGS.filter((t) => v.includes(t)) : []);
  const text = (v) => (typeof v === 'string' ? v.slice(0, MAX_THOUGHTS) : '');

  function entry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const finishedAt = stamp(raw.finishedAt);
    if (!finishedAt) return null;
    const out = { finishedAt, rating: rating(raw.rating), tags: tags(raw.tags), thoughts: text(raw.thoughts) };
    const s = stamp(raw.startedAt), t = num(raw.secs);
    if (s) out.startedAt = s;
    if (t != null && t >= 0) out.secs = Math.round(t);
    return out;
  }
  function clean(raw) {
    const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const readings = (Array.isArray(o.readings) ? o.readings : []).map(entry).filter(Boolean).slice(-MAX_READINGS);
    const out = { finishedAt: stamp(o.finishedAt), rating: rating(o.rating), tags: tags(o.tags), thoughts: text(o.thoughts), readings };
    const s = stamp(o.startedAt), t = num(o.secs);
    if (s) out.startedAt = s;
    if (s && t != null && t >= 0) out.secs = Math.round(t);
    return out;
  }

  // The star value under a finger: x pixels along a row of five stars that is `width` wide, in halves (0.5 .. 5).
  function valueAt(x, width) {
    if (!(width > 0)) return 0;
    return Math.min(5, Math.max(0.5, Math.ceil(Math.min(1, Math.max(0, x / width)) * 10) / 2));
  }
  // "★★★★½" for text; '' when there is no rating.
  function starText(r) {
    r = rating(r);
    return r ? '★'.repeat(Math.floor(r)) + (r % 1 ? '½' : '') : '';
  }

  const dayStart = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  // Whole calendar days from `from` to `to` (0 = the same day).
  const daysBetween = (from, to) => Math.max(0, Math.round((dayStart(to) - dayStart(from)) / 86400000));

  /* The real figures for a finished reading; anything that was never tracked is left out, not guessed.
       startedAt   when this reading began (cs:started:<id>); added: when the book was added (the older fallback)
       secs        active reading time in seconds (cs:time:<id>)
       counts      { highlights, notes }
     Returns an array of { n, label } cells in display order. */
  function stats({ finishedAt, startedAt, added, secs, highlights, notes, first }) {
    const cells = [];
    const s = stamp(startedAt);
    if (s && finishedAt) {
      const d = daysBetween(s, finishedAt);
      cells.push(d === 0 ? { n: '1', label: 'day' } : { n: String(d + 1), label: 'days' });
    } else if (first !== false && stamp(added) && finishedAt) {
      // Only the first reading may fall back to the date the book was added.
      const d = daysBetween(added, finishedAt);
      if (d > 0) cells.push({ n: String(d), label: d === 1 ? 'day since added' : 'days since added' });
    }
    if (num(secs) != null && secs >= 60) cells.push({ n: minutes(secs / 60), label: 'reading time', time: true });
    if (highlights > 0) cells.push({ n: String(highlights), label: highlights === 1 ? 'highlight' : 'highlights' });
    if (notes > 0) cells.push({ n: String(notes), label: notes === 1 ? 'note' : 'notes' });
    return cells;
  }
  // 75 -> "1 h 15 min", 25 -> "25 min".
  function minutes(m) {
    m = Math.max(1, Math.round(m));
    if (m < 60) return m + ' min';
    const h = Math.floor(m / 60), r = m % 60;
    return r ? `${h} h ${r} min` : `${h} h`;
  }

  CS.review = { TAGS, clean, entry, valueAt, starText, daysBetween, stats, minutes, rating };
  if (typeof module !== 'undefined' && module.exports) module.exports = CS.review;
})(typeof self !== 'undefined' ? self : this);
