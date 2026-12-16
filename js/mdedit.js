/* Editing a book's Markdown in place. Pure string work (tested in Node), used by Contents' edit mode
 * and the text editor.
 *
 * Headings are found with the parser's own rules (frontmatter and code fences skipped) and changed by
 * rewriting only their own line, so every other line of the book stays byte for byte as it was.
 */
(function (root) {
  'use strict';

  const norm = (md) => String(md).replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const HEAD = /^(#{1,6})([ \t]+)(.+?)([ \t]+#+)?[ \t]*$/;
  const FENCE = /^\s*(```|~~~)/;

  // Index of the first line after the frontmatter (0 when there is none).
  function bodyStart(lines) {
    if (!/^---[ \t]*$/.test(lines[0] || '')) return 0;
    for (let k = 1; k < lines.length; k++) if (/^---[ \t]*$/.test(lines[k])) return k + 1;
    return 0;
  }

  /* Every heading line: { n (line index), level, text (as written, inline Markdown kept), empty (no text
     before the next heading), next (index of the next heading in the list, or -1) }. */
  function headings(md) {
    const lines = norm(md).split('\n'), out = [];
    let fence = false, content = true;
    for (let k = bodyStart(lines); k < lines.length; k++) {
      const raw = lines[k];
      if (fence) { if (FENCE.test(raw)) fence = false; continue; }
      if (FENCE.test(raw)) { fence = true; content = true; continue; }
      const line = raw.replace(/\s+$/, '');
      const h = line.match(HEAD);
      if (h) {
        if (out.length) out[out.length - 1].empty = !content;
        out.push({ n: k, level: h[1].length, text: h[3], empty: false, next: -1 });
        content = false; continue;
      }
      // Blank lines and bare ">" lines are not text.
      if (line.replace(/[\s>]/g, '')) content = true;
    }
    if (out.length) out[out.length - 1].empty = !content;
    out.forEach((h, k) => { h.next = k + 1 < out.length ? k + 1 : -1; });
    return out;
  }

  // Rewrite heading line n with a new text and/or level; keeps its spacing and any closing #'s.
  function setHeading(md, n, { text, level } = {}) {
    const lines = norm(md).split('\n');
    const h = (lines[n] || '').match(HEAD);
    if (!h) return md;
    const t = text == null ? h[3] : String(text).replace(/\s+/g, ' ').trim();
    if (!t) return md;
    const lv = level == null ? h[1].length : Math.max(1, Math.min(6, level));
    const trail = h[4] ? ' ' + '#'.repeat(lv) : '';
    lines[n] = '#'.repeat(lv) + h[2] + t + trail;
    return lines.join('\n');
  }

  // Remove heading line n (only that line; a blank line left doubled is dropped with it).
  function deleteHeading(md, n) {
    const lines = norm(md).split('\n');
    if (!HEAD.test((lines[n] || '').replace(/\s+$/, ''))) return md;
    const blank = (k) => k >= 0 && k < lines.length && !lines[k].trim();
    lines.splice(n, blank(n - 1) && blank(n + 1) ? 2 : 1);
    return lines.join('\n');
  }

  /* Merge an empty label heading ("# II") into the heading after it. A chapter label: the next heading
     becomes a chapter too, and the parser reads the two as one chapter with the label above its title
     (as it does for any stacked chapter headings). A section label: the two become one heading,
     "II · Title". Returns md unchanged when the heading has text under it or nothing follows. */
  function canMerge(md, n) {
    const hs = headings(md), k = hs.findIndex((h) => h.n === n);
    if (k < 0) return false;
    const h = hs[k], nx = hs[h.next];
    return !!(h.empty && nx && !(h.level === 1 && nx.level === 1));
  }
  function mergeNext(md, n) {
    if (!canMerge(md, n)) return md;
    const hs = headings(md), h = hs.find((x) => x.n === n), nx = hs[h.next];
    if (h.level === 1) return setHeading(md, nx.n, { level: 1 });
    const lines = norm(setHeading(md, nx.n, { level: h.level, text: h.text + ' · ' + nx.text })).split('\n');
    lines.splice(h.n, nx.n - h.n); // the label line and the blank lines between: no text by definition
    return lines.join('\n');
  }

  /* ---- Find and replace ---- */
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // A RegExp for a query, or { error } for a regular expression that does not compile.
  function matcher(query, { regex = false, cs = false } = {}) {
    if (!query) return null;
    try { return new RegExp(regex ? query : reEsc(query), 'g' + (cs ? '' : 'i') + 'm'); } catch (e) { return { error: e.message.replace(/^Invalid regular expression: /, '') }; }
  }
  // A regex replacement: $1…$99, $& and $$ from the match, and \n, \t, \\ as in the find field.
  function expand(repl, m) {
    return repl.replace(/\$(\$|&|\d{1,2})|\\([nt\\])/g, (all, d, e) => {
      if (e) return e === 'n' ? '\n' : e === 't' ? '\t' : '\\';
      if (d === '$') return '$';
      if (d === '&') return m[0];
      const k = +d; return k < m.length ? (m[k] == null ? '' : m[k]) : all;
    });
  }
  // All matches as [start, end], at most `max`; empty matches are skipped.
  function findAll(text, query, opts = {}, max = 5000) {
    const re = matcher(query, opts);
    if (!re || re.error) return re && re.error ? { error: re.error, list: [] } : { list: [] };
    const list = []; let m;
    while ((m = re.exec(text)) && list.length < max) {
      if (!m[0].length) { re.lastIndex++; continue; }
      list.push([m.index, m.index + m[0].length]);
    }
    return { list };
  }
  // The replacement for one match: "$1"-style groups in regex mode, literal text otherwise.
  function replacement(text, at, query, repl, opts = {}) {
    if (!opts.regex) return repl;
    const re = matcher(query, opts); if (!re || re.error) return repl;
    re.lastIndex = at[0];
    const m = re.exec(text);
    return m && m.index === at[0] ? expand(repl, m) : repl;
  }
  function replaceAll(text, query, repl, opts = {}) {
    const re = matcher(query, opts);
    if (!re || re.error) return { text, count: 0 };
    let count = 0;
    const out = text.replace(re, (...a) => {
      if (!a[0].length) return a[0];
      count++;
      if (!opts.regex) return repl;
      const m = a.slice(0, a.findIndex((x) => typeof x === 'number')); // [match, ...groups]
      return expand(repl, m);
    });
    return { text: out, count };
  }

  /* ---- Clean-ups: fixes for exporter artefacts that never change how the book reads ----
     Each works line by line outside code fences and frontmatter, and returns { text, count }. */
  function eachLine(md, fn) {
    const lines = norm(md).split('\n'); let fence = false, count = 0;
    const start = bodyStart(lines);
    for (let k = start; k < lines.length; k++) {
      if (fence) { if (FENCE.test(lines[k])) fence = false; continue; }
      if (FENCE.test(lines[k])) { fence = true; continue; }
      const r = fn(lines[k], k);
      if (r != null && r !== lines[k]) { count += typeof r === 'object' ? r.n : 1; lines[k] = typeof r === 'object' ? r.s : r; }
    }
    return { text: lines.join('\n'), count };
  }
  // A backslash before one of these never matters to this format, wherever it stands...
  const LOOSE = `.,;:!?'"()=&%@/|{}<>$+-’‘“”–—`;
  function unescapeLine(line) {
    // ...except where it stops the start of a line being read as structure: "12\." (a paragraph number,
    // or a number that is not a list), "\-", "\+", "\>" (not a list item, not a deeper clause), "\!" before "[".
    const lead = line.match(/^(\s*(?:>\s?)*\s*)(\d+\\[.)]|\\[-+>]+)?/);
    const keep = lead[0].length;
    let n = 0;
    const rest = line.slice(keep).replace(/\\([^\w\s])/g, (m, c, at) => {
      if (!LOOSE.includes(c)) return m;
      if (c === '!' && line[keep + at + 2] === '[') return m;
      n++; return c;
    });
    return n ? { s: line.slice(0, keep) + rest, n } : null;
  }
  const CLEANUPS = [
    { id: 'escapes', label: 'Remove unneeded backslashes', note: 'as in \\( \\) \\. \\- \\! — the ones that keep a paragraph number or a line start as text stay',
      run: (md) => eachLine(md, unescapeLine) },
    { id: 'quotes', label: 'Tidy depth markers', note: '"> > >" becomes ">>>"',
      run: (md) => eachLine(md, (l) => { const m = l.match(/^((?:[ \t]{0,3}>){2,})/); if (!m || !/>[ \t]+>/.test(m[1])) return null; return m[1].replace(/[ \t]/g, '') + l.slice(m[1].length); }) },
    { id: 'trailing', label: 'Trim spaces at line ends', note: 'they never show',
      run: (md) => eachLine(md, (l) => (/[ \t]+$/.test(l) ? l.replace(/[ \t]+$/, '') : null)) },
    { id: 'blanks', label: 'Collapse runs of blank lines', note: 'two or more become one: a blank line already ends a thought group',
      run: (md) => {
        const lines = norm(md).split('\n'), out = []; let fence = false, count = 0, run = 0;
        for (const l of lines) {
          if (FENCE.test(l)) fence = !fence;
          if (!fence && !l.trim()) { run++; if (run >= 2) { if (run === 2) count++; continue; } } else run = 0;
          out.push(l);
        }
        return { text: out.join('\n'), count };
      } },
  ];

  /* ---- Quick finds for common artefacts (fill the find and replace fields) ---- */
  const PRESETS = [
    { label: '1\\. → 1.', find: '^(\\s*(?:>\\s?)*\\s*)(\\d+)\\\\\\.', repl: '$1$2.', regex: true, note: 'escaped numbers at a line start (they show as paragraph numbers)' },
    { label: 'Stray \\', find: '\\\\([^\\w\\s*_#`\\[\\]~\\\\])', repl: '$1', regex: true },
    { label: 'Empty ** **', find: '\\*\\*(\\s*)\\*\\*', repl: '$1', regex: true },
    { label: '“ ” → "', find: '[“”„]', repl: '"', regex: true },
    { label: '‘ ’ → \'', find: '[‘’]', repl: "'", regex: true },
    { label: 'Blank lines', find: '\\n{3,}', repl: '\\n\\n', regex: true },
  ];

  const api = { headings, setHeading, deleteHeading, canMerge, mergeNext, matcher, findAll, replacement, replaceAll, CLEANUPS, PRESETS, normalize: norm };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.CS = root.CS || {}), (root.CS.mdedit = api);
})(typeof self !== 'undefined' ? self : this);
