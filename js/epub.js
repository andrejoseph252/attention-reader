/* An EPUB is a zip of small web pages. This opens it on the device and turns it into the same kind of book js/pdfbook.js
 * makes: chapters as text, with what was never part of the text (title and copyright pages, printed contents, page
 * numbers, note numbers) left out and listed. Pure: no DOM, tested in Node (test/epub.test.js).
 *   open(file, tell) -> { files, docs, toc, info, cover }
 *   build(raw, { keep }) -> { title, author, sections: [{ title, text, words, on, why, page }], out: [{ key, why, text, pages }] }
 * Books are made in very different ways, so nothing relies on one of them: headings come from the book's own contents
 * list, from heading tags, or from how lines are styled; notes from their links, whatever the links are called. */
(function (root) {
  'use strict';
  const EM = '\uE010', ME = '\uE011', BR = '\uE012';

  /* ---- the zip ---- */
  async function inflate(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('this phone is too old to open EPUBs');
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  }
  function unzip(buf) {
    const v = new DataView(buf), n = buf.byteLength, names = new Map(), bad = () => new Error('this EPUB could not be read');
    let e = n - 22; while (e >= 0 && e > n - 66000 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0 || v.getUint32(e, true) !== 0x06054b50) throw bad();
    let at = v.getUint32(e + 16, true);
    for (let k = v.getUint16(e + 10, true); k > 0; k--) {
      if (at + 46 > n || v.getUint32(at, true) !== 0x02014b50) throw bad();
      const nl = v.getUint16(at + 28, true), name = new TextDecoder().decode(new Uint8Array(buf, at + 46, nl));
      names.set(name.replace(/\\/g, '/'), { how: v.getUint16(at + 10, true), size: v.getUint32(at + 20, true), at: v.getUint32(at + 42, true) });
      at += 46 + nl + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    }
    const low = new Map([...names.keys()].map((k) => [k.toLowerCase(), k]));
    const find = (p) => (names.has(p) ? p : low.get(p.toLowerCase()));
    const bytes = async (p) => {
      const f = names.get(find(p)); if (!f) return null;
      const s = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), raw = new Uint8Array(buf, s, f.size);
      return f.how ? inflate(raw) : raw;
    };
    const text = async (p) => {
      const b = await bytes(p); if (!b) return null;
      const enc = b[0] === 0xFE && b[1] === 0xFF ? 'utf-16be' : b[0] === 0xFF && b[1] === 0xFE ? 'utf-16le' : (new TextDecoder('latin1').decode(b.subarray(0, 200)).match(/encoding=["']([\w-]+)["']/) || [])[1] || 'utf-8';
      try { return new TextDecoder(enc).decode(b); } catch { return new TextDecoder().decode(b); }
    };
    return { has: (p) => !!find(p), find, bytes, text, names: [...names.keys()] };
  }
  const path = (from, href) => {
    let h = href.split('#')[0]; try { h = decodeURIComponent(h); } catch { /* as written */ }
    const out = []; for (const s of (h[0] === '/' ? h.slice(1) : h ? from.replace(/[^/]*$/, '') + h : from).split('/')) { if (s === '..') out.pop(); else if (s !== '.' && s) out.push(s); }
    return out.join('/');
  };
  const frag = (href) => { const h = (href.split('#')[1] || ''); try { return decodeURIComponent(h); } catch { return h; } };

  /* ---- tags: forgiving, since many books are not well-formed ---- */
  const NAMES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ', shy: '', zwnj: '', zwj: '', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„', laquo: '«', raquo: '»', lsaquo: '‹', rsaquo: '›', hellip: '…', bull: '•', middot: '·', dagger: '†', Dagger: '‡', sect: '§', para: '¶', copy: '©', reg: '®', trade: '™', deg: '°', prime: '′', Prime: '″', times: '×', divide: '÷', minus: '−', plusmn: '±', frac12: '½', frac14: '¼', frac34: '¾', sup1: '¹', sup2: '²', sup3: '³', pound: '£', euro: '€', yen: '¥', cent: '¢', iexcl: '¡', iquest: '¿', szlig: 'ß', aelig: 'æ', AElig: 'Æ', oelig: 'œ', OElig: 'Œ', oslash: 'ø', Oslash: 'Ø', eth: 'ð', ETH: 'Ð', thorn: 'þ', THORN: 'Þ', ordf: 'ª', ordm: 'º', micro: 'µ', not: '¬', larr: '←', rarr: '→', harr: '↔', infin: '∞', ne: '≠', le: '≤', ge: '≥' };
  const ACCENT = { acute: '\u0301', grave: '\u0300', circ: '\u0302', tilde: '\u0303', uml: '\u0308', cedil: '\u0327', ring: '\u030A', caron: '\u030C' };
  const GREEK = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigmaf sigma tau upsilon phi chi psi omega'.split(' ');
  const plainText = (s) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] === '#') { const c = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1); try { return String.fromCodePoint(c >= 128 && c < 160 ? new TextDecoder('windows-1252').decode(new Uint8Array([c])).codePointAt(0) : c); } catch { return ''; } }
    if (e in NAMES) return NAMES[e];
    const a = e.match(/^([A-Za-z])(acute|grave|circ|tilde|uml|cedil|ring|caron)$/); if (a) return (a[1] + ACCENT[a[2]]).normalize('NFC');
    const g = GREEK.indexOf(e.toLowerCase()); if (g >= 0) return e[0] === e[0].toLowerCase() ? String.fromCharCode(0x3B1 + g) : String.fromCharCode(0x391 + g);
    return m;
  });
  const VOID = new Set('br hr img meta link input col area base embed source wbr param track'.split(' '));
  const BLOCK = new Set('p div section article header footer aside nav h1 h2 h3 h4 h5 h6 hgroup ul ol li dl dt dd blockquote table thead tbody tfoot tr td th caption figure figcaption pre hr body main address center form fieldset details summary'.split(' '));
  function tree(src) {
    const top = { tag: '', a: {}, kids: [] }, stack = [top];
    const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<(\/?)([A-Za-z][\w:.-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|([^<]+)|</g; let m;
    while ((m = re.exec(src))) {
      const cur = stack[stack.length - 1];
      if (m[1] != null) { cur.kids.push(m[1]); continue; }
      if (m[5] != null) { cur.kids.push(plainText(m[5])); continue; }
      if (!m[3]) { if (m[0] === '<') cur.kids.push('<'); continue; }
      const tag = m[3].replace(/^(x?html|h|xhtml\d*):/i, '').toLowerCase();
      if (m[1 + 1]) { let k = stack.length - 1; while (k > 0 && stack[k].tag !== tag) k--; if (k > 0) stack.length = k; continue; }
      const a = {}; let raw = m[4]; const closed = /\/\s*$/.test(raw); raw = raw.replace(/\/\s*$/, '');
      for (const x of raw.matchAll(/([\w:.-]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/g)) a[x[1].toLowerCase()] = x[2] == null ? '' : plainText(x[2].replace(/^(["'])([\s\S]*)\1$/, '$2'));
      // a paragraph left open ends where the next block starts
      if (BLOCK.has(tag)) { const k = stack.length - 1; if (k > 0 && stack[k].tag === 'p') stack.length = k; }
      const node = { tag, a, kids: [] }; stack[stack.length - 1].kids.push(node);
      if ((tag === 'script' || tag === 'style') && !closed) { const end = src.toLowerCase().indexOf('</' + tag, re.lastIndex); if (end < 0) break; node.kids.push(src.slice(re.lastIndex, end)); re.lastIndex = end; }
      if (!closed && !VOID.has(tag)) stack.push(node);
    }
    return top;
  }
  const each = (n, f) => { for (const k of n.kids) if (typeof k !== 'string') { if (f(k) !== false) each(k, f); } };
  const all = (n, tag) => { const o = []; each(n, (k) => { if (k.tag === tag || k.tag.endsWith(':' + tag)) o.push(k); }); return o; };
  const inner = (n) => n.kids.map((k) => (typeof k === 'string' ? k : inner(k))).join('');
  const tidy = (t) => t.replace(/[\u00AD\u200B-\u200D\u2060\uFEFF]/g, '').replace(/\s+/g, ' ').trim();

  /* ---- styles: only what says "italic", "bold", "bigger", "centred", "raised" or "hidden" ---- */
  function props(body) {
    const p = {};
    for (const d of body.split(';')) {
      const i = d.indexOf(':'); if (i < 0) continue; const k = d.slice(0, i).trim().toLowerCase(), v = d.slice(i + 1).trim().toLowerCase().replace(/\s*!important/, '');
      if (k === 'font-style') p.i = /italic|oblique/.test(v) ? 1 : 0;
      else if (k === 'font-weight') p.b = /bold|[6-9]00/.test(v) ? 1 : 0;
      else if (k === 'text-align') p.c = v === 'center' ? 1 : 0;
      else if (k === 'display') p.hide = v === 'none' ? 1 : 0, p.block = v === 'block' ? 1 : 0;
      else if (k === 'vertical-align') p.up = /super|top/.test(v) || parseFloat(v) > 0 ? 1 : 0;
      else if (k === 'white-space') p.pre = /^pre/.test(v) ? 1 : 0;
      else if (k === 'font-size') { const n = parseFloat(v); p.z = /%$/.test(v) ? n / 100 : /rem$/.test(v) ? -n : /em$/.test(v) ? n : /px$/.test(v) ? -n / 16 : /pt$/.test(v) ? -n / 12 : ({ 'xx-small': -0.6, 'x-small': -0.75, small: -0.85, medium: -1, large: -1.2, 'x-large': -1.5, 'xx-large': -2, smaller: 0.83, larger: 1.2 })[v]; if (!p.z) delete p.z; }
      else if (k === 'font' && /italic|oblique/.test(v)) p.i = 1;
    }
    return p;
  }
  function sheet(css, rules) {
    css = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@(import|charset|namespace)[^;]*;/g, '').replace(/@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g, (m, b) => (/@media[^{]*(amzn|kf8|mobi|print)/i.test(m) && !/not amzn/i.test(m) ? '' : b));
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (/@/.test(m[1])) continue; const p = props(m[2]); if (!Object.keys(p).length) continue;
      for (const s of m[1].split(',')) {
        const parts = s.trim().replace(/\s*[>+~]\s*/g, ' ').split(/\s+/); if (!parts[0] || parts.some((x) => /[:[*]/.test(x) || !/^[\w-]*([.#][\w-]+)*$/.test(x))) continue;
        const chain = parts.map((x) => ({ tag: (x.match(/^[\w-]+/) || [''])[0].toLowerCase(), cls: (x.match(/\.[\w-]+/g) || []).map((c) => c.slice(1)), id: (x.match(/#([\w-]+)/) || [])[1] })), last = chain[chain.length - 1];
        const key = last.id ? '#' + last.id : last.cls.length ? '.' + last.cls[0] : last.tag; if (!key) continue;
        const r = { chain, p, w: chain.reduce((n, c) => n + (c.id ? 100 : 0) + c.cls.length * 10 + (c.tag ? 1 : 0), 0), n: rules.n++ }; if (!rules.has(key)) rules.set(key, []); rules.get(key).push(r);
      }
    }
  }
  const fits = (c, n) => (!c.tag || c.tag === n.tag) && (!c.id || c.id === n.a.id) && c.cls.every((x) => n.cls.includes(x));
  function styleOf(n, up, rules) {
    n.cls = (n.a.class || '').split(/\s+/).filter(Boolean);
    const hit = []; for (const k of [n.tag, ...n.cls.map((c) => '.' + c), n.a.id ? '#' + n.a.id : '']) for (const r of rules.get(k) || []) {
      const c = r.chain; if (!fits(c[c.length - 1], n)) continue; let i = c.length - 2; for (let u = up.length - 1; u >= 0 && i >= 0; u--) if (fits(c[i], up[u])) i--;
      if (i < 0) hit.push(r);
    }
    const p = Object.assign({}, ...hit.sort((a, b) => a.w - b.w || a.n - b.n).map((r) => r.p));
    return n.a.style ? Object.assign(p, props(n.a.style)) : p;
  }

  // a drawing that gives only its proportions would be painted the size of a stamp
  const sized = (svg) => svg.replace(/<svg\b[^>]*>/, (m) => { const v = m.match(/viewBox=["']\s*[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)/); return !v || /\swidth=["']\d+(px)?["']/.test(m) ? m : m.replace(/\s(width|height)=["'][^"']*["']/g, '').replace('<svg', `<svg width="${v[1]}" height="${v[2]}"`); });

  /* ---- open: which pages, in what order, and the book's own contents list ---- */
  async function open(file, tell) {
    const zip = unzip(await file.arrayBuffer()), bad = new Error('this EPUB could not be read');
    const box = await zip.text('META-INF/container.xml'); let opf = box && (all(tree(box), 'rootfile')[0] || { a: {} }).a['full-path']; if (!opf || !zip.has(opf)) opf = zip.names.find((n) => /\.opf$/i.test(n)); if (!opf) throw bad;
    const lock = await zip.text('META-INF/encryption.xml'), pkg = tree(await zip.text(opf)), items = new Map();
    for (const i of all(pkg, 'item')) if (i.a.href) items.set(i.a.id, { p: path(opf, i.a.href), type: i.a['media-type'] || '', props: i.a.properties || '' });
    // fonts may be scrambled without the book being locked
    if (lock && all(tree(lock), 'encrypteddata').some((d) => /x?html?|xml|htm$/i.test(((all(d, 'cipherreference')[0] || { a: {} }).a.uri || '').split('.').pop()))) throw new Error('this EPUB is locked by the shop it came from');
    const meta = all(pkg, 'metadata')[0] || pkg, one = (t) => all(meta, t).map((x) => tidy(inner(x))).filter(Boolean);
    const metas = all(meta, 'meta'), roleOf = (c) => c.a['opf:role'] || c.a.role || (metas.find((m) => m.a.refines === '#' + c.a.id && m.a.property === 'role') ? tidy(inner(metas.find((m) => m.a.refines === '#' + c.a.id && m.a.property === 'role'))) : 'aut');
    const makers = all(meta, 'creator').filter((c) => tidy(inner(c))), main = makers.filter((c) => roleOf(c) === 'aut'), titles = all(meta, 'title'), typed = titles.find((t) => metas.some((m) => m.a.refines === '#' + t.a.id && m.a.property === 'title-type' && tidy(inner(m)) === 'main'));
    // "Augustine, Saint" is how libraries file a name, not how it is written
    const turn = (n) => { const p = n.split(', '); return p.length === 2 && !/^(jr|sr|ph\.?d|m\.?d|i{2,3}|esq)\.?$/i.test(p[1]) ? p[1] + ' ' + p[0] : n; };
    const info = { Title: tidy(inner(typed || titles[0] || { kids: [] })), Author: [...new Set((main.length ? main : makers).map((c) => turn(tidy(inner(c)))))].slice(0, 3).join(', '), lang: one('language')[0] || '' };
    const spine = all(pkg, 'itemref').filter((r) => r.a.linear !== 'no' || true).map((r) => ({ item: items.get(r.a.idref), linear: r.a.linear !== 'no' })).filter((r) => r.item && zip.has(r.item.p));
    const pages = spine.filter((r) => /html|xml/.test(r.item.type) || /\.x?html?$/i.test(r.item.p)), rules = Object.assign(new Map(), { n: 0 }), sheets = new Map(), docs = [];
    const nav = [...items.values()].find((i) => /\bnav\b/.test(i.props)), ncx = [...items.values()].find((i) => /ncx/.test(i.type) || /\.ncx$/i.test(i.p));
    const seen = new Set();
    for (const [k, r] of pages.entries()) {
      if (seen.has(r.item.p)) continue; seen.add(r.item.p);
      const src = await zip.text(r.item.p), t = tree(src), css = [];
      for (const l of all(t, 'link')) if (/stylesheet/i.test(l.a.rel || '') && l.a.href) { const p = path(r.item.p, l.a.href); if (!sheets.has(p)) { const m = Object.assign(new Map(), { n: 0 }), c = await zip.text(p); if (c) sheet(c, m); sheets.set(p, m); } css.push(sheets.get(p)); }
      const own = Object.assign(new Map(), { n: 1e6 }); all(t, 'style').forEach((s) => sheet(inner(s), own)); if (own.size) css.push(own);
      const merged = css.length === 1 ? css[0] : css.reduce((m, c) => { c.forEach((v, key) => m.set(key, (m.get(key) || []).concat(v))); return m; }, Object.assign(new Map(), { n: 0 }));
      docs.push({ p: r.item.p, body: all(t, 'body')[0] || t, css: merged, linear: r.linear, isNav: nav && nav.p === r.item.p }); if (tell) tell((k + 1) / pages.length);
    }
    // contents list: { label, p, id, depth }
    let toc = [];
    if (nav) {
      const t = tree(await zip.text(nav.p) || ''), navs = all(t, 'nav'), list = navs.find((n) => /\btoc\b/.test(n.a['epub:type'] || '')) || navs.find((n) => !n.a['epub:type']);
      const walk = (n, d) => { for (const k of n.kids) { if (typeof k === 'string') continue; if (k.tag === 'ol' || k.tag === 'ul') walk(k, d + 1); else if (k.tag === 'li') { const a = k.kids.find((x) => x.tag === 'a') || all({ kids: k.kids.filter((x) => typeof x !== 'string' && x.tag !== 'ol' && x.tag !== 'ul') }, 'a')[0], s = a || k.kids.find((x) => x.tag === 'span'); if (s) toc.push({ label: tidy(inner(s)), p: a && a.a.href ? path(nav.p, a.a.href) : '', id: a && a.a.href ? frag(a.a.href) : '', depth: d }); walk(k, d); } else walk(k, d); } };
      if (list) walk(list, 0);
    }
    if (toc.length < 2 && ncx) {
      const t = tree(await zip.text(ncx.p) || ''), was = toc; toc = [];
      const walk = (n, d) => { for (const k of n.kids) { if (typeof k === 'string') continue; if (k.tag === 'navpoint') { const c = k.kids.find((x) => x.tag === 'content'), l = k.kids.find((x) => x.tag === 'navlabel'), src = c ? c.a.src || '' : ''; toc.push({ label: l ? tidy(inner(l)) : '', p: src ? path(ncx.p, src) : '', id: frag(src), depth: d + 1 }); walk(k, d + 1); } else walk(k, d); } };
      walk(all(t, 'navmap')[0] || t, 0); if (toc.length < was.length) toc = was;
    }
    const marks = []; if (nav) all(tree(await zip.text(nav.p) || ''), 'nav').filter((n) => /landmarks/.test(n.a['epub:type'] || '')).forEach((n) => all(n, 'a').forEach((a) => marks.push({ type: a.a['epub:type'] || '', p: path(nav.p, a.a.href || '') })));
    all(pkg, 'reference').forEach((r) => marks.push({ type: r.a.type || '', p: path(opf, r.a.href || '') }));
    // the cover: named as such, or the one picture on a page called "cover"
    const named = [...items.values()].find((i) => /cover-image/.test(i.props)) || items.get((metas.find((m) => m.a.name === 'cover') || { a: {} }).a.content) || [...items.values()].find((i) => /^image\//.test(i.type) && /cover/i.test(i.p));
    let pic = named && /^image\//.test(named.type) ? named : null;
    if (!pic && docs[0]) { const c = docs.find((d) => marks.some((m) => m.type === 'cover' && m.p === d.p)) || (tidy(inner(docs[0].body)).length < 40 ? docs[0] : null); if (c) { let src = ''; each(c.body, (k) => { if (!src && (k.tag === 'img' || k.tag === 'image' || k.tag === 'svg:image')) src = k.a.src || k.a['xlink:href'] || k.a.href || ''; }); if (src) pic = [...items.values()].find((i) => i.p === path(c.p, src)) || null; } }
    const cover = pic ? await zip.bytes(pic.p).then((b) => (b && b.length > 500 ? new Blob([/svg/.test(pic.type) ? sized(new TextDecoder().decode(b)) : b], { type: pic.type }) : null)).catch(() => null) : null;
    if (docs.reduce((n, d) => n + tidy(inner(d.body)).length, 0) < Math.max(400, docs.length * 20)) throw new Error('this EPUB is made of pictures, with no text in them');
    return { docs, toc, marks, info, cover };
  }

  /* ---- pages -> blocks ---- */
  const HEADS = /^h([1-6])$/, SKIP = new Set('script style head title svg audio video object iframe rt rp template nav:hidden annotation annotation-xml'.split(' '));
  const PAGENO = /(^|[\s_-])(page-?break|page-?num(ber)?s?|pagenr|pgnum|folio|pageno|pb)([\s_-]|\d|$)/i;
  function flatten(raw) {
    const B = [], ids = new Map(), refs = []; let pagenos = 0, groups = 0;
    raw.docs.forEach((doc, d) => {
      let runs = [], cur = null, waiting = [];
      const flush = () => {
        const t = runs.map((r) => r.s).join(''); if (!t.replace(/[\s\uE010-\uE012]/g, '')) { runs = []; return; }
        const letters = runs.reduce((n, r) => n + r.s.trim().length, 0), part = (f) => runs.reduce((n, r) => n + (f(r) ? r.s.trim().length : 0), 0) / Math.max(1, letters);
        const b = Object.assign({ n: B.length, d, runs, bold: part((r) => r.b) > 0.8, it: part((r) => r.i) > 0.8, z: runs.reduce((n, r) => n + r.z * r.s.trim().length, 0) / Math.max(1, letters) }, cur);
        B.push(b); waiting.forEach((w) => { w.from = b.n; }); if (!cur || !/^td/.test(cur.cls)) waiting = []; runs = [];
      };
      const say = (s, st) => { if (s) runs.push({ s, i: st.i, b: st.b, z: st.z, up: st.up, ref: st.ref }); };
      const walk = (n, st, up) => {
        for (const k of n.kids) {
          if (typeof k === 'string') { say(st.pre ? k.replace(/\n/g, BR) : k.replace(/\s+/g, ' '), st); continue; }
          const tag = k.tag; if (SKIP.has(tag) || tag.endsWith(':svg')) continue;
          const s = styleOf(k, up, doc.css), type = (k.a['epub:type'] || '') + ' ' + (k.a.role || '').replace(/doc-/g, ''), block = BLOCK.has(tag), line = !block && s.block;
          if ((s.hide && !/note/.test(type)) || k.a.hidden === 'hidden' || (tag === 'nav' && !doc.isNav && /page-list|landmarks/.test(type))) continue;
          // page numbers of the printed book
          if ((/\bpagebreak\b/.test(type) || PAGENO.test(k.a.class || '')) && inner(k).trim().length < 12) { if (inner(k).trim()) pagenos++; if (k.a.id) { const w = { from: B.length }; ids.set(doc.p + '#' + k.a.id, w); waiting.push(w); } continue; }
          let rec = null; if (block) flush(); else if (line && runs.length && runs[runs.length - 1].s !== BR) say(BR, st);
          if (k.a.id || (tag === 'a' && k.a.name)) { rec = { from: B.length, to: -1, block, li: tag === 'li', type }; ids.set(doc.p + '#' + (k.a.id || k.a.name), rec); waiting.push(rec); }
          if (tag === 'br') { say(BR, st); continue; }
          if (tag === 'hr') { flush(); B.push({ n: B.length, d, runs: [], hr: true, types: st.types }); continue; }
          if (tag === 'img') { const alt = (k.a.alt || '').trim(); if (/^[\p{Lu}“"‘]{1,2}$/u.test(alt)) say(alt, st); continue; }
          const z = s.z ? (s.z < 0 ? -s.z : st.z * s.z) : HEADS.test(tag) ? st.z * [0, 2, 1.5, 1.17, 1.05, 1.02, 1.01][+tag[1]] : st.z;
          const st2 = { z, i: 'i' in s ? !!s.i : tag === 'i' || tag === 'em' || tag === 'cite' || tag === 'dfn' || tag === 'var' ? true : st.i, b: 'b' in s ? !!s.b : tag === 'b' || tag === 'strong' || HEADS.test(tag) || tag === 'th' ? true : st.b, up: tag === 'sup' || s.up || (st.up && !block), pre: tag === 'pre' || s.pre || (st.pre && s.pre !== 0), c: 'c' in s ? !!s.c : tag === 'center' ? true : st.c, types: type.trim() ? st.types + ' ' + type.trim() : st.types, ref: st.ref, h: HEADS.test(tag) ? +tag[1] : st.hg && tag === 'p' ? 7 : st.h, q: st.q || tag === 'blockquote', li: st.li, cell: st.cell, cap: st.cap || tag === 'figcaption' || tag === 'caption', code: st.code || tag === 'pre', cls: block ? tag + '.' + (k.a.class || '') : st.cls, hg: tag === 'hgroup' ? ++groups : st.hg, pg: st.pg || /pg-boilerplate|pgheader|pg-header|pg-footer/.test((k.a.class || '') + ' ' + (k.a.id || '')) };
          if (tag === 'a' && k.a.href && /#/.test(k.a.href) && !/^\w+:/.test(k.a.href)) { const r = { to: path(doc.p, k.a.href) + '#' + frag(k.a.href), id: k.a.id ? doc.p + '#' + k.a.id : '', said: /\bnoteref\b/.test(type) || /note-?ref|fnref|footnote-?(ref|link|anchor)|fnanchor/i.test(k.a.class || ''), back: /backlink/.test(type), n: -1, up: st2.up || all(k, 'sup').length > 0, t: tidy(inner(k)) }; refs.push(r); st2.ref = r; }
          if (tag === 'li') { const ord = n.tag === 'ol'; k.no = ord ? (n.at = (n.at == null ? (+n.a.start || 1) : n.at + 1)) : 0; st2.li = { mark: ord ? k.no + '.' : '-', used: false }; }
          if (tag === 'table') { flush(); table(k, st2, up.concat(k)); if (rec) rec.to = B.length - 1; continue; }
          const was = cur; if (block) cur = { h: st2.h, types: st2.types, q: st2.q, li: st2.li, c: st2.c, cap: st2.cap, code: st2.code, cls: st2.cls, pg: st2.pg, pre: st2.pre, hg: st2.hg, par: st.at }; if (block) st2.at = ++groups;
          walk(k, st2, up.concat(k));
          if (block) { flush(); cur = was; } else if (line) say(BR, st);
          if (rec) rec.to = block ? B.length - 1 : B.length; if (rec && !block) rec.inline = true;
        }
      };
      // Plays and dialogues are often set as tables (speaker, speech), and so are whole books of numbered sayings: those are
      // read row by row. A small table stays, a line for each row; a large one is set aside.
      const table = (t, st, up) => {
        const own = (n) => n.kids.flatMap((c) => (typeof c === 'string' ? [] : c.tag === 'tr' ? [c] : /^t(head|body|foot)$/.test(c.tag) ? own(c) : [])), rows = own(t).map((tr) => { const before = waiting.length, tr2 = tr.a.id ? { from: 0, to: -1 } : null; if (tr2) { ids.set(doc.p + '#' + tr.a.id, tr2); waiting.push(tr2); } const cells = tr.kids.filter((c) => c.tag === 'td' || c.tag === 'th').map((c) => ({ who: /persona/.test(c.a['epub:type'] || ''), B: cell(c, st, up.concat(tr)) })); return { cells, marks: waiting.splice(before) }; }).filter((x) => x.cells.some((c) => c.B.length));
        const txt = (c) => c.B.map((b) => b.runs.map((x) => x.s).join('')).join(BR).trim(), wn = (c) => (txt(c).match(/[^\s\uE012]+/g) || []).length, last = (x) => x.cells[x.cells.length - 1], few = rows.every((x) => x.cells.length < 3);
        const prose = few && (rows.some((x) => x.cells.some((c) => c.who)) || rows.filter((x) => wn(last(x)) > 14).length > rows.length * 0.25);
        const place = (list, base) => list.forEach((w) => { w.from = base; if (w.to != null) w.to = Math.max(w.to, base); }), put = (b) => { b.n = B.length; B.push(b); }, row = (runs, o) => put(Object.assign({ d, runs, z: st.z, types: st.types, cls: 'tr.', h: 0, q: st.q }, o));
        if (!prose) { place(rows.flatMap((x) => x.marks).concat(waiting.splice(0)), B.length); if (rows.length) put({ d, runs: [{ s: rows.map((x) => x.cells.map(txt).join(' ')).join(' '), z: st.z }], table: true, big: rows.length > 40 || rows.some((x) => x.cells.length > 4), rows: rows.map((x) => x.cells.map((c) => txt(c).split(BR).join(' ').replace(/\s+/g, ' ').trim()).filter(Boolean)), types: st.types, z: st.z, cls: '' }); return; }
        for (const x of rows) {
          place(x.marks.concat(waiting.splice(0)), B.length); const c = x.cells.filter((y) => y.B.length), lead = c.length > 1 ? c[0] : null, rest = c[c.length - 1];
          if (lead && lead.B[0].h && !/^\d+\.\d+$/.test(txt(lead))) { lead.B.forEach(put); rest.B.forEach(put); continue; }
          const verse = rest.B.some((b) => b.runs.some((q) => q.s === BR)) || (rest.B.length > 1 && rest.B.every((b) => b.runs.reduce((n, q) => n + q.s.length, 0) < 80)), name = lead ? lead.B.flatMap((b) => b.runs.map((q) => Object.assign({}, q, { i: false }))) : [];
          const sep = !lead ? [] : [{ s: verse ? BR : lead.who && !/[.:]\s*$/.test(txt(lead)) ? ': ' : ' ', z: st.z }];
          if (verse) row(name.concat(sep, rest.B.flatMap((b, q) => (q ? [{ s: BR, z: st.z }] : []).concat(b.runs)))); else rest.B.forEach((b, q) => row(q ? b.runs : name.concat(sep, b.runs)));
        }
      };
      const cell = (c, st, up) => { const at = B.length, keepRuns = runs, keepCur = cur; runs = []; cur = { cls: 'td.', types: st.types }; walk(c, Object.assign({}, st, { cell: true, i: false }), up.concat(c)); flush(); const got = B.splice(at); runs = keepRuns; cur = keepCur; return got; };
      // text that sits straight in the body still has a home
      const start = B.length; cur = { cls: 'body', types: doc.body.a['epub:type'] || '' };
      ids.set(doc.p + '#', { from: start, to: start }); if (doc.body.a.id) ids.set(doc.p + '#' + doc.body.a.id, { from: start, to: start });
      const s0 = styleOf(doc.body, [], doc.css); walk(doc.body, { z: 1, i: !!s0.i, b: false, up: false, pre: false, c: false, types: doc.body.a['epub:type'] || '', ref: null, h: 0, q: false, li: null, cell: false, cap: false, code: false, cls: 'body' }, [doc.body]); flush();
      waiting.forEach((w) => { w.from = Math.max(start, B.length - 1); });
      doc.from = start; doc.to = B.length;
    });
    B.forEach((b, n) => { b.n = n; b.runs.forEach((r) => { if (r.ref) r.ref.n = n; }); });
    return { B, ids, refs, pagenos };
  }

  /* ---- notes: a link from the text to a block that starts with the same mark, or that says it is a note ---- */
  const MARK = /^[[({]?\s*(?:note\s*)?(\d{1,4}|[*†‡§¶#]{1,4}|[a-z]{1,2}|[ivxlc]{1,7})\s*[\])}.:]?$/i;
  function findNotes({ B, ids, refs }) {
    const plain = (b) => b.runs.map((r) => r.s).join('').trim(), core = (t) => (t.match(MARK) || [])[1], hits = new Map(), froms = new Set(refs.map((r) => r.id).filter(Boolean));
    for (const r of refs) {
      if (r.back || r.n < 0 || !(r.said || core(r.t))) continue;
      const t = ids.get(r.to); if (!t || !B[t.from] || B[t.from].h || t.from === r.n) continue; const b = B[t.from], lead = plain(b).slice(0, 12), mark = core(r.t);
      const starts = mark && new RegExp('^[\\[({]?\\s*' + mark.replace(/[*]/g, '\\$&') + '(?![\\w])', 'i').test(lead);
      const says = /(foot|end|rear)notes?\b|\bnote\b/.test(t.type + ' ' + b.types), back = b.runs.some((x) => x.ref && x.ref !== r && (x.ref.back || (r.id && x.ref.to === r.id) || (froms.has(x.ref.to) && core(x.ref.t))));
      const later = b.n > r.n || b.d !== B[r.n].d; if (!(r.said || says || back && later || (starts && later && (r.up || /^[[(]/.test(r.t))))) continue;
      // two notes can point at each other: the one inside the text is the reference
      if (hits.has(r.n) && !r.said && !r.up) continue;
      r.note = t; if (!hits.has(t.from)) hits.set(t.from, { t, mark: mark || '', r });
    }
    // a note runs to the end of its element, or to where the next one starts
    const starts = [...hits.keys()].sort((a, b) => a - b), notes = new Map();
    const boxes = new Map(); B.forEach((b) => { if (b.par) { const x = boxes.get(b.par); if (x) x[1] = b.n; else boxes.set(b.par, [b.n, b.n]); } });
    starts.forEach((s, i) => {
      const { t, mark, r } = hits.get(s); let end = Math.max(s, t.block ? t.to : s); const box = B[s].par && boxes.get(B[s].par); if (box && box[0] === s && box[1] - s < 40 && !starts.some((q) => q > s && q <= box[1])) end = Math.max(end, box[1]); const nx = starts[i + 1]; if (nx != null && end >= nx) end = nx - 1;
      if (nx != null && B[nx].d === B[s].d && nx - end < 7) { let k = end + 1; while (k < nx && !B[k].h && !B[k].hr && (B[k].cls === B[s].cls || B[k].q || t.li)) k++; if (k === nx) end = nx - 1; }
      notes.set(s, { end, mark, ref: r }); for (let k = s; k <= end; k++) B[k].note = s;
    });
    return notes;
  }

  /* ---- blocks -> book ---- */
  const LABEL = /^(?:(?:chapter|book|part|section|canto|letter|lecture|sermon|homily|volume|act|scene|stave|discourse|essay|question|article)s?\s+(?:[ivxlcdm]+(?:(?:,| and| &|[–-])\s?[ivxlcdm]+)*|\d+(?:(?:,| and| &|[–-])\s?\d+)*|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty(?:[- ]\w+)?|thirty(?:[- ]\w+)?|the \w+)|[ivxlcdm]+|\d{1,3})[.:]?$/i;
  const HOLDER = /^(part|book|volume|act|section|division)\b/i;
  const words = (t) => (t.match(/\S+/g) || []).length, same = (t) => t.toLowerCase().replace(/[^\p{L}\d]+/gu, '');
  const WHY = [
    [/\b(titlepage|halftitlepage|halftitle|title-page|half-title)\b/, 'Title page'], [/\b(copyright-page|copyright|imprint|colophon|seriespage|other-credits|credits)\b/, 'About this edition'], [/\b(toc|loi|lot|contents|landmarks)\b/, 'Printed contents'], [/\bcover(page)?\b/, 'Title page'], [/\bindex(-group)?\b/, 'Index'], [/\bbibliography\b/, 'References'],
  ];
  function build(raw, opt = {}) {
    const keep = opt.keep || new Set(), F = flatten(raw), { B, ids, refs } = F, notes = findNotes(F), out = [], tally = (key, why, n) => { if (n) out.push({ key, why, text: '', pages: n }); };
    // text of a block: note numbers dropped, italics marked, lines that the author broke kept
    const marks = new Set();
    const textOf = (b, head) => {
      let s = '', on = false; const it = b.it || head || b.code;
      b.runs.forEach((r, k) => {
        let x = r.s; if (r.ref && r.ref.back) x = x.replace(/[↩︎⏎↑^\u2190]|\breturn\b|\bback\b/gi, '');
        if (r.ref && r.ref.note || (r.up && !b.note && b.note !== 0 && /^\s*[[(]?\d{1,3}[\])]?\s*$/.test(x) && /[^\d\s]\s*$/.test(s) && (r.ref || /[\p{Ll}.,;:!?”’"')\]]$/u.test(s)))) { marks.add(r); if (!keep.has('marks')) return; }
        if (!x) return; if (x === BR) { s += x; return; } const want = !it && !!r.i;
        if (want !== on && x.trim()) { const sp = x.match(/^\s*/)[0]; s += want ? sp + EM : ME + sp; x = x.slice(sp.length); on = want; }
        s += x;
      });
      if (on) s += ME;
      return s.replace(/[\u00AD\u200B-\u200D\u2060\uFEFF]/g, '').replace(/[^\S\uE012]+/g, ' ');
    };
    const stars = (t) => { t = t.replace(/\uE010(\s*)\uE011/g, '$1').replace(/(\s+)\uE011/g, ME + '$1').replace(/\uE010(\s+)/g, '$1' + EM).replace(/([*_\\])/g, '\\$1'); let p; do { p = t; t = t.replace(/\uE011(\s?)\uE010/g, '$1'); } while (p !== t); return t.replace(/\uE010([“"‘(\[]*)/g, '$1*').replace(/([.,;:]*)\uE011/g, '*$1').replace(/\*\*/g, ''); };
    const lines = (t) => t.split(BR).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const italicLines = (L) => { let on = false; return L.map((l) => { let x = on ? EM + l : l; const o = (l.match(/\uE010/g) || []).length - (l.match(/\uE011/g) || []).length + (on ? 1 : 0); on = o > 0; if (on) x += ME; return x; }); };
    const body = (b) => {
      if (b.code) return '```\n' + b.runs.map((r) => r.s).join('').replace(/\uE012/g, '\n').replace(/^\n+|\s+$/g, '') + '\n```';
      const L = lines(textOf(b)), mark = b.li && !b.li.used ? b.li.mark + ' ' : ''; if (b.li) b.li.used = true; if (!L.length) return '';
      const p = mark + (L.length > 1 && L.every((l) => l.length < 100) ? italicLines(L).map(stars).join('\\\n') : stars(L.join(' ')));
      // a line of the book must not turn into a heading, a list or a quotation by accident
      return mark ? p : p.replace(/^(\d{1,3})\. /, '$1\\. ').replace(/^([#>+-])(?=\s|#|>)/, '\\$1');
    };
    const flat = (b) => lines(textOf(b, true)).join(' ').replace(/[\uE010\uE011]/g, '');

    // the ordinary paragraph: how its lines are set, and how large
    const usual = new Map(); B.forEach((b) => { if (!b.h && !b.hr && b.note == null && !b.table) { const k = b.z.toFixed(2) + '|' + (b.c ? 1 : 0) + (b.bold ? 1 : 0); usual.set(k, (usual.get(k) || 0) + b.runs.reduce((n, r) => n + r.s.length, 0)); } });
    const Z = parseFloat([...usual].sort((a, b) => b[1] - a[1]).map((x) => x[0])[0] || '1');
    // project notices around the text
    const all0 = B.map((b) => (b.hr ? '' : flat(b))), st = all0.findIndex((t) => /^\*{3}\s*START OF (THE|THIS) PROJECT GUTENBERG/i.test(t)), en = all0.findIndex((t) => /^\*{3}\s*END OF (THE|THIS) PROJECT GUTENBERG/i.test(t));
    B.forEach((b, i) => { if (b.pg || i <= st || (en > 0 && i >= en)) b.drop = 'pg'; });
    tally('num', 'Page numbers', F.pagenos);

    /* headings */
    const N = B.length, live = (b) => b && !b.drop && b.note == null && !b.hr, T = all0, wc = T.map(words);
    const near = (i) => { while (i < N && !live(B[i])) i++; return i; };
    const label = (t) => tidy(t).replace(/^\s*[•·–—-]\s*/, '');
    let toc = raw.toc.filter((e) => e.label).map((e) => { const r = ids.get(e.p + '#' + e.id) || ids.get(e.p + '#'); return Object.assign({}, e, { label: label(e.label), at: r ? near(r.from) : -1 }); });
    // an entry that only holds others takes the place of the first of them
    toc.forEach((e, i) => { if (e.at < 0 && !e.p && toc[i + 1] && toc[i + 1].depth > e.depth) e.at = toc[i + 1].at; });
    toc = toc.filter((e) => e.at >= 0 && e.at < N); for (let i = 1; i < toc.length; i++) if (toc[i].at < toc[i - 1].at && toc[i].depth <= toc[i - 1].depth) toc[i].odd = true; toc = toc.filter((e) => !e.odd);
    const shortish = (i) => wc[i] > 0 && wc[i] < 26 && T[i].length < 170 && !B[i].table && !B[i].code && !B[i].li;
    const isH = (i) => live(B[i]) && (shortish(i) || B[i].hg && wc[i] < 45) && !B[i].cap && B[i].h > 0;
    // which styled lines are headings: those the contents list points at, others set the same way, and lines larger or bolder than the text
    const styleKey = (b) => b.cls + '|' + b.z.toFixed(1), told = new Map();
    toc.forEach((e) => { if (!isH(e.at) && live(B[e.at]) && shortish(e.at)) { const a = same(T[e.at]), l = same(e.label); if (a && (l.includes(a) || a.includes(l))) { B[e.at].styled = true; told.set(styleKey(B[e.at]), (told.get(styleKey(B[e.at])) || 0) + 1); } } });
    const count = new Map(), wordy = new Map(); B.forEach((b, i) => { if (live(b) && !b.h) { const k = styleKey(b); count.set(k, (count.get(k) || 0) + 1); if (!shortish(i) || /[a-z,;]$/.test(T[i]) && wc[i] > 9) wordy.set(k, (wordy.get(k) || 0) + 1); } });
    B.forEach((b, i) => {
      if (!live(b) || b.h || b.styled || !shortish(i) || b.cap || !/[\p{L}\d]/u.test(T[i])) return; const k = styleKey(b), clean = (wordy.get(k) || 0) < (count.get(k) || 0) * 0.12, next = near(i + 1), prose = next < N && (wc[next] > 25 || B[next].h || LABEL.test(T[i]) && shortish(next));
      const big = b.z > Z * 1.12 || (b.bold && b.z > Z * 0.97), punct = /[,;]$/.test(T[i]) || (/[a-z]\.$/.test(T[i]) && wc[i] > 7) || /^[“"‘—–(]/.test(T[i]) && !/^[“"‘(][\p{Lu}]/u.test(T[i]);
      if (told.get(k) > 1 && clean && !punct || (big && clean && prose && !punct && (count.get(k) > 1 || LABEL.test(T[i])) && (T[i].match(/\p{Lu}/gu) || []).length + (/\d/.test(T[i]) ? 1 : 0) > 0) || (b.c && LABEL.test(T[i]) && prose && T[i].length > 0 && clean)) b.styled = true;
    });
    B.forEach((b, i) => { if ((b.styled || b.h) && LABEL.test(T[i])) { const n = near(i + 1), x = B[n]; if (x && x.d === b.d && !x.h && !x.styled && shortish(n) && !x.cap && (x.c || x.bold || x.z > Z * 1.1) && !/[,;]$/.test(T[n])) x.styled = true; } });
    const usualCls = [...B.reduce((m, b, i) => (live(b) ? m.set(b.cls, (m.get(b.cls) || 0) + wc[i]) : m), new Map())].sort((a, b) => b[1] - a[1]).map((x) => x[0])[0], size = new Map();
    B.forEach((b, i) => { if (live(b) && !b.table) { const k = size.get(b.cls) || [0, 0, 0]; k[0]++; k[1] += T[i].length > 88 ? 1 : 0; k[2] += /^["“‘'(—–\[]*\p{Lu}/u.test(T[i]) ? 1 : 0; size.set(b.cls, k); } });
    const liney = (i) => { const b = B[i], k = live(b) && size.get(b.cls); return k && b.cls !== usualCls && !b.h && !b.styled && !b.li && !b.table && !b.cap && !b.code && k[0] > 2 && k[1] < k[0] * 0.04 && k[2] > k[0] * 0.6 && T[i].length < 89 && !b.runs.some((x) => x.s === BR); };
    for (let i = 0; i < N; i++) if (liney(i)) { let k = i + 1; while (k < N && B[k].d === B[i].d && liney(k) && B[k].par === B[i].par) k++; if (k - i > 1) { for (let q = i + 1; q < k; q++) { B[i].runs.push({ s: BR, z: 1 }, ...B[q].runs); B[q].runs = []; B[q].drop = 'joined'; } T[i] = T.slice(i, k).join(' '); wc[i] = words(T[i]); } i = k - 1; }
    // "Footnotes" over notes that have gone to their chapters
    B.forEach((b, i) => { if (live(b) && /^(foot|end)?-?\s?notes?[.:]?$/i.test(T[i]) && wc[i] < 3) { let k = i + 1; while (k < N && (B[k].note != null || B[k].hr)) k++; if (k > i + 1 && (k >= N || B[k].drop || B[k].d !== b.d || B[k].h || B[k].styled)) b.drop = 'notes'; } });
    const head = (i) => isH(i) || (B[i] && B[i].styled && live(B[i]));
    // rank: smaller is higher
    const rank = (b) => (b.h ? b.h : Math.max(1, 6 - Math.round((b.z / Z - 1) * 6) - (b.c ? 0.5 : 0) - (b.bold ? 0.2 : 0)));

    if (toc.length > 2 && toc.every((e) => e.depth === toc[0].depth && B[e.at].h > 0 && B[e.at].h < 7)) toc.forEach((e) => { e.depth = B[e.at].h; });
    // chapters: entries of the contents list, one level down where the upper ones only gather others
    const chap = new Map(); // block -> { label, holder }
    const upto = (i) => { let k = i + 1; while (k < toc.length && toc[k].depth > toc[i].depth) k++; return k; }, W = [0]; for (let i = 0; i < N; i++) W.push(W[i] + (live(B[i]) ? wc[i] : 0));
    const total = W[N], span = (a, b) => W[Math.min(N, b)] - W[a];
    const NUMBERED = /^(?:(?:chapter|letter|lecture|sermon|canto|essay|stave)\b|(?:[ivxlcdm]+|\d{1,3})(?:[.:)]|\s|$))/i, bookish = (t) => { const a = same(t), b = same(raw.info.Title || ''); return a && b && (a === b || a.startsWith(b) || b.startsWith(a) && a.length > 5); };
    const pick = (a, b, end) => {
      const peers = []; for (let i = a; i < b; i = upto(i)) peers.push(i); const deep = peers.filter((i) => upto(i) > i + 1).length;
      for (const i of peers) {
        const e = toc[i], k = upto(i), stop = k < b ? toc[k].at : end; if (k === i + 1) { if (!chap.has(e.at)) chap.set(e.at, { label: e.label }); continue; }
        const kids = []; for (let j = i + 1; j < k; j = upto(j)) kids.push(toc[j].label); const own = span(e.at, toc[i + 1].at), each1 = span(toc[i + 1].at, stop) / kids.length, most = (re) => kids.filter((t) => re.test(t)).length > kids.length / 2;
        const holds = own > 400 && own > each1 * 0.3 && each1 < 4000 ? false : bookish(e.label) || (span(e.at, stop) > total * 0.7 && kids.length > 3) ? true : HOLDER.test(e.label) ? each1 > 800 : NUMBERED.test(e.label) || most(HOLDER) ? false : deep > peers.length / 2 && each1 > 2500;
        if (!holds) { if (!chap.has(e.at)) chap.set(e.at, { label: e.label }); continue; }
        const first = toc[i + 1].at === e.at; if (!chap.has(e.at)) chap.set(e.at, first ? { label: toc[i + 1].label, pre: e.label } : { label: e.label, holder: 1 });
        pick(i + 1, k, stop);
      }
    };
    pick(0, toc.length, N);
    // no contents list, or one that misses most of the book: take the heading tags themselves
    const starts = [...chap.keys()].sort((a, b) => a - b), biggest = starts.length ? Math.max(...starts.map((s, i) => span(s, starts[i + 1] == null ? N : starts[i + 1]))) : total;
    if (chap.size < 3 || (biggest > total * 0.6 && total > 8000 && chap.size < 8)) {
      const by = new Map(); for (let i = 0; i < N; i++) if (head(i)) { const r = rank(B[i]); if (!by.has(r)) by.set(r, []); by.get(r).push(i); }
      const rs = [...by.keys()].sort((a, b) => a - b), lead = rs.find((r) => by.get(r).filter((i) => !(head(i - 1))).length > 1 && span(by.get(r)[0], N) > total * 0.5);
      if (lead != null) for (const r of rs) if (r <= lead) by.get(r).forEach((i) => { if (!chap.has(i)) chap.set(i, { label: '' }); });
      if (!chap.size) raw.docs.forEach((d) => { const i = near(d.from); if (i < d.to && span(i, d.to) > 200) chap.set(i, { label: '' }); });
    }
    // text before the first chapter, and pages of their own that the list leaves out
    const keys0 = [...chap.keys()].sort((a, b) => a - b), begin = keys0.find((k, q) => span(k, keys0[q + 1] == null ? N : keys0[q + 1]) > 400 && !/^(cover|title|contents|copyright|table of contents)/i.test(chap.get(k).label)) || 0;
    raw.docs.forEach((d) => { const i = near(d.from); if (i >= d.to) return; const first = [...chap.keys()].some((k) => k >= d.from && k < d.to), types = B[i].types; if (!first && (i === near(0) || i < begin || WHY.some(([re]) => re.test(types)) || /\b(dedication|epigraph|preface|foreword|introduction|afterword|appendix|acknowledgments|prologue|epilogue)\b/.test(types) || head(i) && [...chap.keys()].every((k) => k > i))) chap.set(i, { label: '' }); });
    // where a chapter's own heading stands just before or after the spot the list points to
    for (const [i, c] of [...chap]) { if (head(i)) { let k = i; while (k > 0 && B[k - 1].d === B[i].d && head(k - 1) && !chap.has(k - 1)) k--; if (k < i) { chap.delete(i); chap.set(k, c); } continue; } for (let k = i + 1; k < Math.min(N, i + 4); k++) if (head(k) && !chap.has(k) && B[k].d === B[i].d && span(i, k) < 30 && c.label && (same(c.label).includes(same(T[k])) || same(T[k]).includes(same(c.label)))) { chap.delete(i); chap.set(k, c); break; } }

    /* sections */
    const subs = [...new Set(B.map((b, i) => (head(i) && !chap.has(i) ? rank(b) : 0)).filter(Boolean))].sort((a, b) => a - b), sections = []; let sec = null, tables = 0, caps = 0, i = 0;
    const openSec = (title, n) => { sec = { title, parts: [], notes: [], seen: new Set(), page: B[n] ? B[n].d + 1 : 1, types: B[n] ? B[n].types : '', p: B[n] ? raw.docs[B[n].d].p : '', body: 0, long: 0, links: 0 }; sections.push(sec); };
    const noteRefs = (b) => b.runs.forEach((r) => { if (r.ref && r.ref.note && notes.has(r.ref.note.from) && !sec.seen.has(r.ref.note.from)) { sec.seen.add(r.ref.note.from); const s = r.ref.note.from, nt = notes.get(s), ps = []; nt.used = true; for (let k = s; k <= nt.end; k++) if (!B[k].hr) { B[k].li = null; ps.push(body(B[k])); } const mark = nt.mark || r.ref.t; if (ps[0] != null) ps[0] = ps[0].replace(/^[\s\\]*[[({]?\s*(?:\d{1,4}|[*†‡§¶#\\]{1,8}|[a-z])\s*[\])}]?\\?[.:]?\s+/i, (m) => (same(m) === same(mark) || !/[\w]/.test(m) ? '' : m)); const no = sec.notes.length + 1; sec.notes.push(...ps.filter(Boolean).map((p, q) => (q ? p : (/^\d+$/.test(mark) ? mark : no) + '. ' + p))); } });
    while (i < N) {
      const b = B[i]; if (!live(b)) { i++; continue; }
      if (chap.has(i)) {
        const c = chap.get(i), hs = []; let k = i; while (k < N && (k === i || !chap.has(k)) && B[k].d === b.d && (head(k) || B[k].drop || B[k].hr && hs.length) && hs.length < 4) { if (head(k)) { if (hs.length && !(B[k].hg && B[k].hg === B[k - 1].hg) && !LABEL.test(hs[hs.length - 1].t) && B[k].h !== hs[hs.length - 1].h && rank(B[k]) > hs[hs.length - 1].r + 0.9 && !(c.label && same(c.label).includes(same(T[k])))) break; hs.push({ t: T[k], h: B[k].h, r: rank(B[k]), k }); } k++; }
        // "Chapter I" / "The Garden" in one heading, on two lines
        const L = hs.flatMap((h) => { const l = lines(textOf(B[h.k], true)).map((x) => x.replace(/[\uE010\uE011]/g, '')); return l.length > 1 && LABEL.test(l[0]) ? [l[0], l.slice(1).join(' ')] : [l.join(' ')]; });
        while (L.length > 1 && bookish(L[0]) && !LABEL.test(L[0])) L.shift();
        if (!L.length && c.label && !/^(start|text|cover|title ?page|unknown|untitled)$/i.test(c.label)) L.push(c.label);
        const names = L.filter((x) => !LABEL.test(x)), name = names.length ? (LABEL.test(L[0]) && !/^[ivxlcdm\d]+[.:]?$/i.test(L[0]) ? L[0].replace(/[.:]$/, '') + ': ' : '') + names[0] : L[0] || '';
        openSec(name, i); sec.named = hs.length > 0; sec.holder = c.holder; if (c.pre && !L.some((x) => same(x) === same(c.pre)) && same(c.pre) !== same(raw.info.Title || '')) sec.parts.push('# ' + c.pre);
        let named = false; L.forEach((x, q) => { const lab = LABEL.test(x); sec.parts.push(named && !lab ? '*' + x.replace(/\*/g, '') + '*' : '# ' + x); if (!lab) named = true; }); hs.forEach((h) => noteRefs(B[h.k]));
        if (hs.length) { i = k; continue; }
      }
      if (!sec) openSec('', i);
      if (head(i)) { let t = T[i]; if (b.hg) while (B[i + 1] && B[i + 1].hg === b.hg) { i++; t += (/[\p{L}\d]$/u.test(t) ? ': ' : ' ') + T[i]; } sec.parts.push('#'.repeat(Math.min(3, 2 + subs.indexOf(rank(b)))) + ' ' + t); noteRefs(b); i++; continue; }
      if (b.table) { if (b.big) tables++; if (!b.big || keep.has('tables')) { const L = b.rows.map((r) => stars(r.join(' · '))).filter(Boolean); if (L.length) { sec.parts.push(L.join('\\\n')); sec.body += wc[i]; } } i++; continue; }
      if (b.cap) { caps++; if (!keep.has('captions')) { i++; continue; } }
      const t = body(b); if (t) { sec.parts.push(t); sec.body += wc[i]; if (wc[i] > 25) sec.long++; if (b.runs.some((r) => r.ref && !r.ref.note && !r.ref.back) && wc[i] < 20) sec.links++; noteRefs(b); }
      i++;
    }
    tally('marks', 'Small note numbers', marks.size); tally('tables', 'Tables', tables); tally('captions', 'Captions', caps); if (B.some((b) => b.drop === 'pg')) tally('pg', 'Project Gutenberg notice', 1);
    // notes nothing in the text points to stay where the book put them
    let begun = false; const typeOf = (s) => { const g = (raw.marks || []).find((m) => m.p === s.p && !/bodymatter|^text$|start/.test(m.type)); return s.types + ' ' + (g && sections.filter((x) => x.p === s.p).length === 1 ? g.type : ''); };
    // a part's name on a page of its own opens the chapter after it
    for (let k = sections.length - 2; k >= 0; k--) { const s = sections[k], n = sections[k + 1]; if (!s.body && s.parts.length && s.parts.every((x) => /^# /.test(x)) && (s.holder || n.p === s.p) && s.parts.length + n.parts.filter((x) => /^# /.test(x)).length < 5 && !bookish(s.title) && /^# /.test(n.parts[0] || '')) { n.parts.unshift(...s.parts.map((p) => p.replace(/^#+/, '#'))); n.part = s.title; sections.splice(k, 1); } }
    const res = sections.map((s) => {
      const text = s.parts.concat(s.notes.length ? ['### Notes'].concat(s.notes) : []).join('\n\n'), n = s.body, type = typeOf(s), listed = s.parts.filter((p) => !/^#/.test(p)); let why = (WHY.find(([re]) => re.test(type)) || [])[1] || '';
      if (why === 'Title page' && n > 400 || why === 'References' && s.long > 5 && !/bibliograph|references|works cited/i.test(s.title)) why = '';
      if (why) ; else if (/^(general |subject )?index\b/i.test(s.title) && s.long < 5) why = 'Index';
      else if (/^(table of )?contents[.:]?$/i.test(s.title) || (s.links > 4 && s.links > listed.length * 0.6)) why = 'Printed contents';
      else if (/^(list of )?(illustrations|figures|tables|maps|plates)$/i.test(s.title) && !s.long) why = 'Printed contents';
      else if ((/\bISBN\b|all rights reserved|library of congress|copyright ©|©\s*(19|20)\d\d|public domain/i.test(text)) && n < 900 && (!begun || k9(s, sections))) why = 'About this edition';
      else if (/^(also (by|available)|other (books|titles|works) by|books by|(advance )?praise for|by the same author|newsletters?|discover more|about the publisher)\b/i.test(s.title || listed[0] || '')) why = 'Advertising';
      else if (/^(end ?notes|foot ?notes|notes)$/i.test(s.title) && [...notes.values()].some((x) => x.used) && n < 400) why = 'Notes, kept with their chapters';
      else if (/^(selected |select )?(bibliography|references|works cited|further reading)$/i.test(s.title)) why = 'References';
      else if (/^transcriber/i.test(s.title) || /^(colophon|copyright|imprint|uncopyright)( page| notice)?$/i.test(s.title)) why = 'About this edition';
      else if (/^about the (authors?|translators?|editors?|publisher)/i.test(s.title)) why = 'About the author';
      else if (!n) why = begun ? 'Heading with no text' : 'Title page';
      else if (!begun && !s.long && n < 150 && !/\b(dedication|epigraph)\b/.test(type) && !(n > 11 && s.named && !bookish(s.title))) why = 'Title page';
      if (!why && n > 150) begun = true;
      return { title: tidy(s.title) || (listed[0] || '').replace(/[*\\]/g, '').split(/\s+/).slice(0, 6).join(' '), text, words: n, on: !why, why, page: s.page };
    }).filter((s) => s.text.trim());
    return { title: raw.info.Title || '', author: raw.info.Author || '', sections: res, out, words: res.reduce((a, s) => a + s.words, 0), notes: notes.size };
  }
  // copyright pages stand at the front or at the very back
  const k9 = (s, list) => list.indexOf(s) >= list.length - 3;
  const api = { open, build, tree };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else (root.CS = root.CS || {}).epub = api;
})(typeof self !== 'undefined' ? self : this);
