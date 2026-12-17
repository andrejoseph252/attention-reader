/* Codeshape Markdown parser. Pure string work, no DOM: runs in the browser (window.CS.parse) and in Node (tests).
 *
 * Format:
 *   ---                      optional YAML-ish frontmatter: title, author, part
 *   # Chapter  ## Section  ### Subsection
 *   Each line is one clause. Leading `>` marks depth: `>` = 1, `>>` or `> >` = 2, ...
 *   A blank line ends a thought group.
 */
(function (root) {
  'use strict';

  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const variants = (w) => [w, w[0].toUpperCase() + w.slice(1), w.toUpperCase()];

  const NEG = ['not', 'never', 'no', 'without', 'cannot', 'neither', 'nor', 'none', 'nobody', 'nothing', 'nowhere'];
  const PIV = ['but', 'however', 'although', 'though', 'because', 'therefore', 'thus', 'hence', 'if', 'unless', 'until', 'whereas', 'despite', 'nevertheless'];
  // "for" and "yet" are ordinary words in lower case; highlight them only when written as FOR / YET.
  const PIV_UPPER = ['FOR', 'YET'];

  const CITE = String.raw`[\(\[](?:(?:[1-3]\s?)?[A-Z][\w.]*(?:\s[\w.]+){0,3}\s)?\d+[:.]\d+(?:\s?[–—-]\s?\d+(?:[:.]\d+)*)?(?:[,;]\s?\d+(?:[:.]\d+)*(?:\s?[–—-]\s?\d+)?)*[\)\]]`;
  const ERA = String.raw`B\.C\.E\.|C\.E\.|B\.C\.|A\.D\.|BCE|CE|BC|AD`;
  const DATE = String.raw`\b\d{1,4}(?:\s?[–—-]\s?\d{1,4})?\s?(?:${ERA})(?![A-Za-z])|\bA\.D\.\s?\d{1,4}\b|\b(?:1\d{3}|20\d{2})s?\b`;
  const NEGRX = NEG.flatMap(variants).join('|') + String.raw`|[A-Za-z]+n['’]t|[A-Za-z]+N['’]T`;
  const PIVRX = PIV.flatMap(variants).concat(PIV_UPPER).join('|');
  const HL = new RegExp(`(${CITE})|(${DATE})|\\b(${NEGRX})\\b|\\b(${PIVRX})\\b`, 'g');

  function decorate(text) {
    return text.replace(HL, (m, c, d, n) =>
      c ? `<span class="cite">${m}</span>` : d ? `<span class="date">${m}</span>` : n ? `<span class="neg">${m}</span>` : `<span class="piv">${m}</span>`);
  }

  const safeUrl = (u) => /^(https?:|mailto:|#|\.{0,2}\/)/i.test(u);

  /* Inline Markdown -> HTML, with keyword / date / citation highlighting on text (never inside tags). */
  // Backslash escapes (\. \* \# ...): hide the character from the Markdown rules, put it back at the end.
  const ESCAPABLE = /\\([!-\/:-@\[-`{-~])/g;
  const unescape = (s) => s.replace(ESCAPABLE, '$1');
  // Bold single keyword written by the author (**not**, **or**, **for**): the author is marking it, so honour it.
  const NEG_SET = new Set(NEG.concat(['no one', 'nobody']));
  function strongTag(t) {
    const w = t.trim().toLowerCase().replace(/[’']/g, "'");
    if (!/^[a-z']+( [a-z']+)?$/.test(w)) return `<strong>${t}</strong>`;
    return `<strong class="${NEG_SET.has(w) || /n't$/.test(w) ? 'neg' : 'piv'}">${t}</strong>`;
  }

  function inline(src) {
    const codes = [];
    src = String(src).replace(ESCAPABLE, (_, c) => '\u0001' + c.charCodeAt(0) + '\u0001');
    let s = esc(src).replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
    s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, '<em class="alt">$1</em>');
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => (safeUrl(u) ? `<a href="${u}" target="_blank" rel="noopener">${t}</a>` : t));
    s = s.replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (m, a, b) => strongTag(a || b));
    s = s.replace(/(^|[^\w*])\*([^*\s][^*]*?)\*(?!\w)/g, '$1<em>$2</em>');
    s = s.replace(/(^|[^\w])_([^_\s][^_]*?)_(?!\w)/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    s = s.split(/(<[^>]+>)/).map((p) => (p[0] === '<' ? p : decorate(p))).join('');
    s = s.replace(/\u0000(\d+)\u0000/g, (_, k) => `<code>${codes[k]}</code>`);
    return s.replace(/\u0001(\d+)\u0001/g, (_, k) => esc(String.fromCharCode(+k)));
  }

  /* Inline Markdown -> plain text (search, word counts, pins). */
  function plain(src) {
    const keep = [];
    return unescape(String(src).replace(ESCAPABLE, (m) => { keep.push(m); return '\u0001' + (keep.length - 1) + '\u0001'; })
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*|__|~~/g, '')
      .replace(/(^|[^\w*])\*([^*\s][^*]*?)\*(?!\w)/g, '$1$2')
      .replace(/(^|[^\w])_([^_\s][^_]*?)_(?!\w)/g, '$1$2')
      .replace(/\u0001(\d+)\u0001/g, (_, k) => keep[k])).trim();
  }

  function frontmatter(md) {
    const meta = {};
    const m = md.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
    if (!m) return { meta, body: md };
    for (const line of m[1].split('\n')) {
      const kv = line.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/);
      if (kv) meta[kv[1].toLowerCase()] = kv[2].trim().replace(/^(['"])(.*)\1$/, '$2');
    }
    return { meta, body: md.slice(m[0].length) };
  }

  const slug = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
  const countWords = (t) => (t.match(/\S+/g) || []).length;

  // A fenced block with no language (or a prose one) holding prose, not code: the author set a passage
  // apart (a letter, an excerpt, a scene) and wrote it in Codeshape. It is read as clauses in an inset.
  const PROSE_LANGS = /^(|text|txt|md|markdown|codeshape|prose|quote|excerpt)$/i;
  const CODEISH = /[;{}]\s*$|=>|^\s*(def|function|const|let|var|import|export|class|return|public|private|#include)\b|^\s*(if|for|while)\s*\(|<\/?[a-z][\w-]*[^>]*>|^\s*[\w.]+\s*=\s*\S|^\s*(\$|>>>)\s/i;
  function isProseFence(lines, lang) {
    if (!PROSE_LANGS.test(lang || '')) return false;
    const text = lines.filter((l) => l.trim());
    if (!text.length) return false;
    const code = text.filter((l) => CODEISH.test(l.replace(/^\s*(>\s?)+/, ''))).length;
    const wordy = text.filter((l) => (l.match(/[A-Za-z’']{2,}/g) || []).length >= 4).length;
    return code / text.length < 0.15 && wordy / text.length >= 0.5;
  }

  function parse(md, filename, opts) {
    const proseFences = !(opts && opts.proseFences === false);
    md = String(md).replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    const { meta, body } = frontmatter(md);
    const blocks = [];
    let group = null, fence = null, fenceLang = '', n = 0, inInset = false;
    const endGroup = () => { if (group) blocks.push(group); group = null; };
    const closeFence = () => {
      if (proseFences && isProseFence(fence, fenceLang)) {
        blocks.push({ type: 'inset' }); inInset = true;
        for (const l of fence) handle(l);
        endGroup(); blocks.push({ type: 'insetEnd' }); inInset = false;
      } else blocks.push({ type: 'code', text: fence.join('\n') });
      fence = null;
    };

    for (const raw of body.split('\n')) {
      if (fence) {
        if (/^\s*(```|~~~)/.test(raw)) closeFence(); else fence.push(raw);
        continue;
      }
      const fo = raw.match(/^\s*(?:```|~~~)\s*([\w+-]*)/);
      if (fo) { endGroup(); fence = []; fenceLang = fo[1] || ''; continue; }
      handle(raw);
    }
    if (fence) closeFence();
    endGroup();

    function handle(raw) {
      const line = raw.replace(/\s+$/, '');
      if (!line.trim()) { endGroup(); return; }

      // Inside an inset a "#" line stays a line of text (chapters never start inside one).
      const h = !inInset && line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
      if (h) { endGroup(); blocks.push({ type: 'h', level: h[1].length, text: plain(h[2]), html: inline(h[2]) }); return; }
      if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { endGroup(); blocks.push({ type: 'hr' }); return; }

      let rest = line, depth = 0, m;
      while ((m = rest.match(/^\s{0,3}>\s?/))) { depth++; rest = rest.slice(m[0].length); }
      if (!rest.trim()) return; // a bare ">" line keeps the thought group going

      let kind = '', num = '';
      // "12\. Text": an escaped number is a paragraph / section number (as in classic texts), not a list.
      const pn = depth === 0 && rest.match(/^\s*(\d+)\\\.\s+(.*)$/);
      if (pn) { num = pn[1]; rest = pn[2]; }
      const li = !pn && rest.match(/^\s*([-*+]|\d+[.)])\s+(.*)$/);
      if (li) { kind = /\d/.test(li[1]) ? 'ol' : 'ul'; rest = (kind === 'ol' ? li[1] + ' ' : '') + li[2]; }
      rest = rest.trim();
      if (!group) group = { type: 'group', clauses: [] };
      group.clauses.push({ i: n++, depth, kind, html: (num ? `<span class="pn">${num}</span>` : '') + inline(rest), text: plain(rest), num });
    }

    const firstH1 = blocks.find((b) => b.type === 'h' && b.level === 1);
    // "Confessions_Book_1__Codeshape_.md" -> "Confessions Book 1"
    const fromFile = filename ? filename.replace(/\.(md|markdown|txt)$/i, '').replace(/[_]+/g, ' ').replace(/[\s(\[-]*codeshape(?:[\s_-]*(?:markdown|md|format))?[\s)\]]*$/i, '').replace(/\s+/g, ' ').trim() : '';
    const title = meta.title || fromFile || (firstH1 && firstH1.text) || 'Untitled';

    // Chapters split on H1; anything before the first H1 becomes an opening chapter named after the book.
    const seen = {};
    const makeId = (t) => { let s = 'h-' + (slug(t) || 'x'); if (seen[s]) s += '-' + ++seen[s]; else seen[s] = 1; return s; };
    const chapters = [];
    let ch = null, sec = '', sub = '';
    for (const b of blocks) {
      if (b.type === 'h') b.id = makeId(b.text);
      if (b.type === 'h' && b.level === 1) {
        // Stacked H1s with nothing between them ("# I", "# BOOK 1", "# Infancy and Childhood") are one
        // chapter: the last is its title, the earlier ones become its label.
        if (ch && ch.heading && !ch.blocks.length) {
          ch.pre.push(ch.title); ch.title = b.text; ch.heading = b; ch.words += countWords(b.text); continue;
        }
        ch = { pre: [], title: b.text, id: b.id, heading: b, blocks: [], words: countWords(b.text), toc: [] };
        chapters.push(ch); sec = sub = ''; continue;
      }
      if (!ch) { ch = { pre: [], title, id: makeId(title), heading: null, blocks: [], words: 0, toc: [] }; chapters.push(ch); }
      ch.blocks.push(b);
      if (b.type === 'h') {
        ch.words += countWords(b.text);
        if (b.level === 2) { ch.toc.push({ title: b.text, id: b.id, children: [] }); sec = b.text; sub = ''; }
        else if (b.level === 3) {
          const parent = ch.toc[ch.toc.length - 1];
          (parent ? parent.children : ch.toc).push({ title: b.text, id: b.id, children: [] });
          sub = b.text;
        }
      } else if (b.type === 'group') {
        for (const c of b.clauses) { ch.words += countWords(c.text); c.ch = chapters.length - 1; c.sec = [sec, sub].filter(Boolean).join(' › '); }
      } else if (b.type === 'code') ch.words += countWords(b.text);
    }

    return {
      meta, title, author: meta.author || '', part: meta.part || '',
      chapters, clauses: n, words: chapters.reduce((a, c) => a + c.words, 0),
    };
  }

  const api = { parse, inline, plain, decorate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.CS = root.CS || {}), Object.assign(root.CS, api);
})(typeof self !== 'undefined' ? self : this);
