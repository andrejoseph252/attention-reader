/* Plain text -> Codeshape Markdown, on the device. Words are never added, dropped or changed: every paragraph is checked
 * word for word against its source, and left as it was if anything differs.
 *   blocks(text)  headings, lists and paragraphs, with broken lines and hyphenation mended
 *   sentences(p)  one paragraph -> sentences
 *   run(text, grammar, clause, onProgress) -> Markdown (a generator underneath, so a worker can report progress) */
(function (root) {
  'use strict';
  const ABBR = new Set('mr mrs ms dr prof st sr jr vs v cf e.g i.e eg ie viz ca c al ed eds trans tr vol vols no nos p pp ch chap chs sec secs fig figs art n nn ff f esp approx rev gen gov sen rep col lt capt inc ltd co dept est op cit ibid loc par pt cor rom gal eph phil matt jn lk mk ps gn ex dt is jer ez dan isa jan feb mar apr jun jul aug sept sep oct nov dec u.s u.k b.c a.d'.split(' '));
  const isShaped = (t) => { const l = t.split('\n').filter((x) => x.trim()); return l.filter((x) => /^\s*>/.test(x)).length >= Math.max(2, l.length * 0.08); };
  const clean = (t) => t.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/[\u00AD\u200B\u200C\u200D\u2060\uFEFF]/g, '').replace(/[\u00A0\u2007\u202F\u2009\u200A\t]/g, ' ').replace(/[\u2028\u2029\f\v]/g, '\n').replace(/ +$/gm, '');
  // English prose has these words everywhere; other languages, lists of names and code do not.
  const COMMON = /^(the|of|and|to|in|a|is|that|it|for|as|was|with|be|by|on|not|he|his|but|are|this|from|or|have|an|they|which|you|we|i|her|she|had|at|all|if|so|what|my|me)$/i;
  const isEnglish = (t) => { const w = t.match(/\p{L}+/gu) || []; return w.length > 5 && w.slice(0, 4000).filter((x) => COMMON.test(x)).length / Math.min(w.length, 4000) > 0.2; };
  const LIST = /^\s*(?:[-*+•◦▪‣·]|\d{1,3}[.)]|\([a-z\d]{1,3}\)|[a-z][.)])\s+/;
  const BULLET = /^(\s*)[-*+•◦▪‣·]\s+/;
  const TERM = /[.?!:;,…]["”’')\]]*(?:\[\d+\]|\d{1,2})?$/;

  /* ---- blocks ---- */
  function heading(line, alone, prev, next) {
    const s = line.trim();
    let m = s.match(/^(#{1,6})\s+(.+?)\s*#*$/); if (m) return { level: m[1].length, text: m[2] };
    if (alone && s.length < 80 && /^[^.;:,]+\.$/.test(s) && s === s.toUpperCase() && /\p{L}{3}/u.test(s)) return { level: /^(CHAPTER|BOOK|PART|VOLUME)\b/.test(s) ? 1 : 2, text: s };
    if (!alone || s.length > 100 || s.split(/\s+/).length > 14 || !/\p{L}/u.test(s) || /[.,;:]["”’')]*$/.test(s) && !/^\d+(\.\d+)*\.?$/.test(s)) return null;
    if (/^(chapter|book|part|volume|act|canto|letter|lecture|section)\s+([ivxlcdm]+|\d+|one|two|three|four|five|six|seven|eight|nine|ten|the \w+)\b/i.test(s)) return { level: /^section/i.test(s) ? 2 : 1, text: s };
    m = s.match(/^(\d{1,2}(?:\.\d{1,2})*)\.?\s+(\p{Lu}|["“‘])/u); if (m) return { level: Math.min(4, 1 + m[1].split('.').length), text: s };
    if (!/^["“‘(¿]?[\p{Lu}\d]/u.test(s)) return null;
    if (/^(introduction|preface|foreword|prologue|epilogue|conclusion|afterword|abstract|bibliography|references|notes|acknowledg\w+|appendix|contents|summary)$/i.test(s)) return { level: 2, text: s };
    if (s === s.toUpperCase() && /\p{L}{3}/u.test(s)) return { level: 2, text: s };
    const w = s.split(/\s+/), big = w.filter((x) => /^["“‘(]?[\p{Lu}\d]/u.test(x) || /^(a|an|and|as|at|but|by|for|from|in|into|is|nor|of|on|or|the|to|vs\.?|with)$/i.test(x)).length;
    if (next && next.length > 120 && (big === w.length || w.length <= 8)) return { level: 2, text: s };
    return null;
  }
  function blocks(text) {
    const lines = clean(text).split('\n'), full = lines.filter((l) => l.trim());
    // Hard-wrapped (e-mail, PDF, old e-texts) or one line per paragraph?
    const lens = full.map((l) => l.length).sort((a, b) => a - b), mid = lens[lens.length >> 1] || 0;
    const open = full.filter((l) => !TERM.test(l.trim()) && l.length > 30 && !/^\s*#/.test(l)).length;
    const wrapped = lens[Math.floor(lens.length * 0.95)] < 130 && open > full.length * 0.35 && mid > 25;
    const usual = lens[Math.floor(lens.length * 0.8)] || 0;
    const known = new Set((text.match(/\p{L}+(?:-\p{L}+)*/gu) || []).map((w) => w.toLowerCase()));
    const paras = []; let cur = [], raw = null, front = lines[0] === '---';
    const flush = () => { if (cur.length) paras.push(cur); cur = []; };
    const keep = (l) => { flush(); const pv = paras[paras.length - 1]; if (pv && pv.raw && pv.on) pv.push(l); else paras.push(Object.assign([l], { raw: true, on: true })); };
    lines.forEach((l, at) => {
      // code, tables and the opening "---" block pass through untouched
      if (front) { keep(l); if (at && l === '---') { front = false; paras[paras.length - 1].on = false; } return; }
      if (/^\s*(```|~~~)/.test(l)) { keep(l); raw = !raw; if (!raw) paras[paras.length - 1].on = false; return; }
      if (raw || /^\s*\|.*\|/.test(l)) { keep(l); return; }
      // lines that end in a backslash are verse: they stay lines
      if (/\\$/.test(l) || cur.verse) { if (!cur.verse) flush(); if (!l.trim()) { flush(); return; } cur.push(l.replace(/\\$/, '').trim()); cur.verse = /\\$/.test(l); if (!cur.verse) { cur.lines = true; paras.push(cur); cur = []; } return; }
      if (paras.length && paras[paras.length - 1].raw) paras[paras.length - 1].on = false;
      if (cur.length && /\p{L}{2}-$/u.test(cur[cur.length - 1]) && /^\s*\p{Ll}/u.test(l)) { cur.push(l); return; }
      if (!l.trim()) { flush(); return; }
      if (cur.length && (!wrapped || LIST.test(l) || /^\s*#{1,6}\s/.test(l) || /^\s*#{1,6}\s/.test(cur[0]) || (/^\s{2,}\S/.test(l) && !/^\s{2,}/.test(cur[0]) && /[.?!]["”’)]*$/.test(cur[cur.length - 1])))) flush();
      cur.push(l);
      // a short last line that ends a sentence closes its paragraph
      if (wrapped && /[.?!]["”’)\]]*$/.test(l) && l.length < usual * 0.72) flush();
    });
    flush();
    // A paragraph cut in two by a page break: "…no sentence end" / "goes on in lower case".
    const join = (a) => a.reduce((o, l) => {
      l = l.trim(); if (!o) return l;
      const h = o.match(/(\p{L}+)-$/u), nx = l.match(/^\p{Ll}[\p{L}]*/u);
      if (h && nx) { const whole = (h[1] + nx[0]).toLowerCase(), hy = (h[1] + '-' + nx[0]).toLowerCase(); return known.has(hy) && !known.has(whole) ? o + l : o.slice(0, -1) + l; }
      return o + ' ' + l;
    }, '');
    const P = paras.map((a) => (a.raw ? '' : join(a))), out = [];
    for (let i = 0; i < P.length; i++) {
      const p = P[i], raw = paras[i];
      if (raw.raw) { out.push({ type: 'raw', text: raw.join('\n') }); continue; }
      if (raw.lines) { out.push({ type: 'v', lines: raw.slice(), text: p }); continue; }
      // the opening line, short and with no full stop, is the title
      if (!out.some((b) => b.type !== 'raw') && P.length > 2 && p.length < 90 && !TERM.test(p) && !/^#|^\d|^[-*•]/.test(p) && /^["“‘]?[\p{Lu}\d]/u.test(p) && !/^#\s/m.test(text) && P.slice(1).some((x) => x.length > 120)) { out.push({ type: 'h', level: 1, text: p }); continue; }
      const numbered = (x) => x && /^\s*(\d+(\.\d+)*[.)]?|[-*•])\s+\S/.test(x) && x.length < 110 && !/[.;]$/.test(x);
      const inList = numbered(p) && (numbered(P[i - 1]) || numbered(P[i + 1])) && !(P[i + 1] && !numbered(P[i + 1]) && P[i + 1].length > 140 && !numbered(P[i - 1]));
      const last = inList && numbered(P[i - 1]) && P[i + 1] && !numbered(P[i + 1]) && /^\s*\d+(\.\d+)*[.)]?\s/.test(p) && out.some((b) => b.type === 'li' && b.text.replace(/\W/g, '') === p.replace(/\W/g, ''));
      const h = (!inList || last || /^#/.test(p.trim())) && heading(p, raw.length <= 2, P[i - 1], P[i + 1]);
      if (h) { out.push(Object.assign({ type: 'h' }, h)); continue; }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(p)) { out.push({ type: 'hr' }); continue; }
      if (inList || BULLET.test(raw[0])) { out.push({ type: 'li', pad: (raw[0].match(/^\s*/)[0].length >= 2 ? '  ' : ''), text: p.replace(BULLET, '') }); continue; }
      const pv = out[out.length - 1];
      if (wrapped && pv && pv.type === 'p' && /[\p{L},]$/u.test(pv.text) && /^\p{Ll}/u.test(p)) { pv.text += ' ' + p; continue; }
      out.push({ type: 'p', text: p });
    }
    return out;
  }

  /* ---- sentences ---- */
  // “Who left it open?” Tom asked. The question mark does not end that sentence.
  const SAID = /^(?:[\p{L}’'.-]+\s+){1,4}?(?:said|says|asked|asks|replied|answered|cried|shouted|yelled|whispered|muttered|mumbled|murmured|exclaimed|demanded|wondered|called|began|started to (?:say|ask)|added|continued|insisted|laughed|sighed|repeated|inquired|screamed|snapped|told|thought)\b/u;
  function sentences(p) {
    p = p.replace(/\s+/g, ' ').trim();
    const out = []; let from = 0, depth = 0;
    for (let i = 0; i < p.length; i++) {
      const c = p[i];
      if (c === '(' || c === '[') depth++; else if ((c === ')' || c === ']') && depth) depth--;
      if (!/[.?!…]/.test(c)) continue;
      let j = i + 1; while (j < p.length && /[.?!…]/.test(p[j])) j++;
      let d = depth; while (j < p.length && /["”’')\]*_]/.test(p[j])) { if (/[)\]]/.test(p[j]) && d) d--; j++; }
      while (/^\[\d+\]/.test(p.slice(j))) j += p.slice(j).indexOf(']') + 1;
      if (j >= p.length) break;
      if (p[j] !== ' ') continue;
      if (/[”"]/.test(p[j - 1]) && SAID.test(p.slice(j + 1).split(/[.?!“"]/)[0])) continue;
      const after = p.slice(j + 1), outer = d > 0 && !(p[from] === '(' && d === 1);
      if (outer || !/^["“‘'(\[*_—–-]*[\p{Lu}\d]/u.test(after)) continue;
      if (c === '.' && j === i + 1) {
        const w = (p.slice(from, i).match(/[^\s("“‘\[]+$/) || [''])[0], lw = w.toLowerCase();
        if (/^\p{Lu}$/u.test(w) && !(w === 'I' && /^["“‘]?(But|And|The|It|He|She|They|We|You|This|That|If|So|For|What|Then)\b/.test(after))) continue;
        if (/^(\p{L}\.)+\p{L}$/u.test(w) && !/^["“(]?(But|And|The|It|He|She|They|We|You|This|That|If|So|For|In|However)\b/.test(after)) continue;
        if (ABBR.has(lw) && !(/^(no|is|art|ex|c|v|p|co|par|al|est|sec|mar|dan|gen|sep|col|ch)$/.test(lw) && !/^\d/.test(after) && !/^(al|c|v|p|gen|col|co)$/.test(lw)) && !(lw === 'al' && 0)) continue;
        if (/^\d{1,3}$/.test(w) && p.slice(from, i).trim() === w) continue; // "12. Text": the number belongs to it
      }
      out.push(p.slice(from, j)); from = j + 1; i = j; depth = d;
    }
    const tail = p.slice(from).trim(); if (tail) out.push(tail);
    return out;
  }

  /* ---- bold: only words that are really doing the job ---- */
  const NEG = /^(not|no|never|nothing|neither|nor|none|nobody|nowhere|n['’]t)$/i;
  function bold(T, text) {
    const marks = [];
    T.forEach((x, i) => {
      const w = x.t.toLowerCase(); let on = NEG.test(w), a = x.at;
      if (w === 'no' && /^(\d|\.)/.test((T[i + 1] || {}).t || '')) on = false;
      if (/^n['’]t$/.test(w) || (w === 'not' && T[i - 1] && T[i - 1].t.toLowerCase() === 'can' && T[i - 1].end === x.at)) a = T[i - 1].at;
      if (w === 'but') on = !(T[i - 1] && /^(all|nothing|anything)$/i.test(T[i - 1].t));
      if (/^(however|therefore)$/.test(w)) on = !(w === 'however' && T[i + 1] && /^(JJ|RB)$/.test(T[i + 1].tag) && !/^,$/.test(T[i + 1].t));
      if (/^(although|unless|until)$/.test(w)) on = true;
      if (w === 'yet') on = x.tag === 'CC' || i === 0 || (T[i - 1] && /^(and|,|;)$/.test(T[i - 1].t.toLowerCase()));
      if (w === 'for') on = (x.tag === 'CC' || (x.dep === 'mark' && T[x.h].tag !== 'VB') || (x.dep === 'cc'));
      if (w === 'so') on = !/^(RB|JJ|RBR|DT|NN|NNS)$/.test((T[i + 1] || {}).tag || '') && !/^(as|that|many|much|far|called|to|on|,)$/i.test((T[i + 1] || {}).t || '') && (i === 0 || /^(and|,|;|—|–|“|")$/i.test(T[i - 1].t) || x.tag === 'CC' || x.tag === 'IN');
      if (on) { if (!/[_*]/.test(text.slice(a, x.end))) marks.push([a, x.end]); }
    });
    return marks;
  }

  /* ---- one sentence -> lines ---- */
  function lines(s, grammar, clause, opt) {
    // _italics_ and *italics* would split a phrase: read the sentence without their marks, cut it with them.
    // The same goes for a paragraph's own number ("2. When…") and an editor's notes in square brackets ("the love [amore] of").
    const skip = new Set(), n = s.match(/^\d{1,3}[.)]\s+(?=\S)/); if (n) for (let i = 0; i < n[0].length; i++) skip.add(i);
    for (const m of s.matchAll(/\s?\[[^\[\]]{1,60}\]/g)) if (m.index > 0) for (let i = 0; i < m[0].length; i++) skip.add(m.index + i);
    let bare = '', map = []; for (let i = 0; i < s.length; i++) { if (skip.has(i) || /[_*]/.test(s[i])) continue; map.push(i); bare += s[i]; }
    const T = grammar.parse(bare); if (!T.length) return [{ d: 0, t: s }];
    for (const x of T) { x.end = map[x.at + x.t.length - 1] + 1; x.at = map[x.at]; }
    for (const x of T) while (x.at > 0 && /[_*]/.test(s[x.at - 1]) && (x.at === 1 || /[\s("“‘]/.test(s[x.at - 2]))) x.at--;
    // a book is laid out by what was learned from shaped books (js/breaks.js), anything else by the rules (js/clause.js)
    const B = bold(T, s), out = [], C = opt.book && clause.learned ? clause.learned(T) : clause.cuts(T, opt);
    C.forEach((c, i) => {
      const a = i ? T[c.at].at : 0, b = i + 1 < C.length ? T[C[i + 1].at].at : s.length;
      let l = '', o = a; for (const [x, y] of B) if (x >= a && y <= b) { l += s.slice(o, x) + '**' + s.slice(x, y) + '**'; o = y; }
      out.push({ d: c.d, t: (l + s.slice(o, b)).trim() });
    });
    if (/(^|[^\w*\\])\*[^*\s][^*]*\*(?!\w)/.test(s.replace(/\*\*/g, ''))) {
      let on = false;
      for (const l of out) {
        const was = on, t = l.t.replace(/\\\*/g, '  ').replace(/\*\*/g, '##'); let lead = false;
        for (let i = 0; i < t.length; i++) if (t[i] === '*') { if (!on && !/\w/.test(t[i - 1] || ' ') && /[^\s*]/.test(t[i + 1] || ' ')) on = true; else if (on && !/\w/.test(t[i + 1] || ' ')) { on = false; if (!i) lead = true; } }
        if (was) l.t = lead ? l.t.slice(1).trim() : '*' + l.t; if (on) l.t += '*';
      }
    }
    return out.filter((l) => l.t);
  }
  // The text as Markdown must show it: what would otherwise read as a mark is escaped.
  const safe = (t) => t.replace(/^(\d+)([.)])(?=\s)/, '$1\\$2').replace(/^([-+>#])(?=\s)/, '\\$1');
  const words = (t) => t.replace(/(?<!\\)\*/g, '').replace(/\\(?=[-+>#.)])/g, '').replace(/\s+/g, '');

  // Stories and talk have short sentences.
  // Articles name their sources ("(Smith 1999)", "[12]"). What is neither a story nor an article is a book.
  const kind = (bl) => {
    const ps = bl.filter((b) => b.type === 'p').map((b) => b.text), all = ps.flatMap((t) => sentences(t)), n = all.reduce((k, s) => k + s.split(' ').length, 0), each = all.length ? n / all.length : 99;
    const cited = ps.reduce((k, t) => k + (t.match(/\([^()]{0,80}\b(?:1[5-9]|20)\d\d[a-z]?\b[^()]{0,60}\)|\[\d{1,3}(?:[,–-] ?\d{1,3})*\]/g) || []).length, 0);
    return { close: each <= 24, book: each > 17 && cited * 1000 < n * 2 };
  };
  // A long text in pieces, cut at headings, to be shaped side by side; how it is laid out is settled for the whole.
  function pieces(text, size) {
    const out = ['']; let code = false;
    for (const l of clean(text).split('\n')) { if (/^```/.test(l)) code = !code; if (!code && /^#{1,3} /.test(l) && out[out.length - 1].length > size) out.push(''); out[out.length - 1] += l + '\n'; }
    return { how: kind(blocks(text)), list: out };
  }
  // how: { close, book }, worked out from the text if not given
  function* steps(text, grammar, clause, how) {
    const bl = blocks(text);
    // Stories and talk (short sentences) keep each paragraph together, and "and…" steps in; essays get a gap after every sentence.
    const { close, book } = how || kind(bl);
    const out = [], total = bl.reduce((n, b) => n + (b.text || '').length, 1); let done = 0, kept = 0, pv = '';
    for (const b of bl) {
      if (b.type === 'h') out.push('#'.repeat(b.level) + ' ' + b.text, '');
      else if (b.type === 'raw') out.push(b.text, '');
      else if (b.type === 'hr') out.push('---', '');
      else if (b.type === 'v') out.push(...b.lines.map(safe), '');
      else {
        if (b.type === 'li' && pv === 'li' && out[out.length - 1] === '') out.pop();
        const short = b.type === 'li' && b.text.split(' ').length < 14;
        (short ? [b.text] : sentences(b.text)).forEach((s, q) => {
          let ls; try { ls = short ? [{ d: 0, t: s }] : lines(s, grammar, clause, { close, book }); } catch { ls = [{ d: 0, t: s }]; }
          let md = ls.map((l) => (l.d ? '>'.repeat(l.d) + ' ' : '') + l.t);
          if (words(ls.map((l) => l.t).join('')) !== words(s)) { md = [s]; kept++; }
          if (!/^>/.test(md[0])) md[0] = b.type === 'li' && !q ? b.pad + '- ' + md[0] : safe(md[0]);
          out.push(...md); if (!close) out.push('');
        });
        if (close) out.push('');
      }
      pv = b.type; done += (b.text || '').length; yield { done: done / total };
    }
    return { md: out.join('\n').trim() + '\n', kept };
  }
  function run(text, grammar, clause, tell, how) { const it = steps(text, grammar, clause, how); for (;;) { const r = it.next(); if (r.done) return r.value; if (tell) tell(r.value.done); } }
  const api = { isEnglish, blocks, sentences, run, steps, pieces, isShaped, clean, words };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else (root.CS = root.CS || {}).shape = api;
})(typeof self !== 'undefined' ? self : this);
