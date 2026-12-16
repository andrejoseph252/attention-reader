/* Codeshape Reader: library, rendering, navigation, settings, search, pins. */
(function () {
  'use strict';
  const CS = window.CS;
  const { kv } = CS;
  const $ = (id) => document.getElementById(id);
  const html = document.documentElement;
  // The page never scrolls (app shell); the reading column is its own scroller.
  const scroller = $('reader');
  const WPM = 230;
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const X_ICON = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  const CHEV = '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>';

  /* ================= Settings ================= */
  const DEFAULTS = { theme: 'oled', mode: 'codeshape', font: 'serif', hl: 'full', fs: 18, lh: 1.6, indent: 16, gap: 1.1 };
  const S = Object.assign({}, DEFAULTS, kv.get('cs:settings', {}));
  const THEME_BG = { oled: '#000000', slate: '#141518', sepia: '#F6F1E7', day: '#FFFFFF' };
  const SEGS = [
    ['mode', 'Reading mode', [['codeshape', 'Codeshape'], ['scan', 'Soft scan'], ['prose', 'Prose']]],
    ['font', 'Font', [['sans', 'Sans'], ['serif', 'Serif'], ['mono', 'Mono']]],
    ['hl', 'Highlights', [['full', 'Color'], ['subtle', 'Muted'], ['mono', 'Bold only']]],
  ];
  const THEMES = [['oled', 'OLED', '#000', '#E5E5EA'], ['sepia', 'Sepia', '#F6F1E7', '#24211C'], ['day', 'Daylight', '#fff', '#1C1C1E'], ['slate', 'Slate', '#141518', '#B9BCC4']];
  const SLIDERS = [
    ['fs', 'Font size', 15, 24, 0.5, (v) => v + 'px'],
    ['lh', 'Line height', 1.35, 1.85, 0.05, (v) => (+v).toFixed(2)],
    ['indent', 'Clause indent', 10, 24, 1, (v) => v + 'px'],
    ['gap', 'Thought-group spacing', 0.3, 2.4, 0.1, (v) => (+v).toFixed(1) + 'em'],
  ];

  function applySettings(keepPlace) {
    const anchor = keepPlace && state.book ? topClause() : -1;
    html.dataset.skin = S.theme; html.dataset.mode = S.mode; html.dataset.font = S.font; html.dataset.hl = S.hl;
    html.style.setProperty('--fs', S.fs + 'px');
    html.style.setProperty('--lh', S.lh);
    html.style.setProperty('--indent', S.indent + 'px');
    html.style.setProperty('--gap', S.gap + 'em');
    document.querySelector('meta[name="theme-color"]').content = THEME_BG[S.theme];
    kv.set('cs:settings', S);
    if (anchor >= 0) scrollToClause(anchor, { block: 'start', smooth: false });
  }

  function buildAa() {
    let h = '';
    for (const [key, label, opts] of SEGS) {
      h += `<h3>${label}</h3><div class="seg" data-key="${key}">` + opts.map(([v, t]) => `<button data-v="${v}" class="${S[key] === v ? 'on' : ''}">${t}</button>`).join('') + '</div>';
    }
    h += '<h3>Theme</h3><div class="themes">' + THEMES.map(([v, t, bg, fg]) =>
      `<button data-theme-v="${v}" class="${S.theme === v ? 'on' : ''}"><i style="background:${bg};color:${fg};border:.5px solid rgba(128,128,128,.35)">Aa</i>${t}</button>`).join('') + '</div>';
    h += '<h3>Layout</h3>' + SLIDERS.map(([k, t, min, max, step, fmt]) =>
      `<div class="slider"><label for="sl-${k}">${t}</label><output id="out-${k}">${fmt(S[k])}</output><input type="range" id="sl-${k}" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${S[k]}"></div>`).join('');
    h += `<div class="legend"><div class="tg">${CS.inline('The text did NOT say so,')}<blockquote><p class="cl">${CS.inline('but IF you read it in 185 C.E. (Mark 8:27–33),')}</p><blockquote><p class="cl">${CS.inline('you would never miss the turn.')}</p></blockquote></blockquote></div></div>`;
    h += '<div class="row" style="margin-top:14px"><button class="btn small" id="btnReset">Reset to defaults</button></div>';
    $('aaBody').innerHTML = h;
  }
  $('aaBody').addEventListener('click', (e) => {
    const seg = e.target.closest('.seg button');
    if (seg) { const key = seg.parentElement.dataset.key; S[key] = seg.dataset.v; seg.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === seg)); applySettings(true); return; }
    const th = e.target.closest('[data-theme-v]');
    if (th) { S.theme = th.dataset.themeV; document.querySelectorAll('[data-theme-v]').forEach((b) => b.classList.toggle('on', b === th)); applySettings(false); return; }
    if (e.target.id === 'btnReset') { Object.assign(S, DEFAULTS); applySettings(true); buildAa(); }
  });
  $('aaBody').addEventListener('input', (e) => {
    const k = e.target.dataset.k; if (!k) return;
    S[k] = +e.target.value;
    $('out-' + k).textContent = SLIDERS.find((s) => s[0] === k)[5](S[k]);
    applySettings(true);
  });

  /* ================= State ================= */
  const state = {
    book: null, rec: null, clauses: [], headings: [], chapters: [], searchIndex: null,
    pins: [], chromeHidden: false, progScrollUntil: 0, returnTo: null,
  };

  /* ================= Rendering ================= */
  function renderGroup(g) {
    let out = '<div class="tg">', d = 0;
    for (const c of g.clauses) {
      while (d < c.depth) { out += '<blockquote>'; d++; }
      while (d > c.depth) { out += '</blockquote>'; d--; }
      out += `<p class="cl${c.kind ? ' ' + c.kind : ''}" data-i="${c.i}">${c.html}</p>`;
    }
    while (d > 0) { out += '</blockquote>'; d--; }
    return out + '</div>';
  }

  function renderBook(book) {
    const n = book.chapters.length;
    let h = `<header class="book-head"><h1 class="t">${esc(book.title)}</h1>${book.author || book.part ? `<div class="m">${[book.author, book.part].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : ''}<div class="m">${[`${n} chapter${n === 1 ? '' : 's'}`, `~${Math.max(1, Math.round(book.words / WPM))} min read`].map((x) => `<span>${x}</span>`).join('')}</div></header>`;
    book.chapters.forEach((ch, k) => {
      h += `<section class="chapter" id="ch-${k}" data-ch="${k}" data-words="${ch.words}">`;
      const kick = ch.pre && ch.pre.length ? ch.pre.map(esc).join(' · ') : `Chapter ${k + 1}`;
      if (ch.heading) h += `<h1 id="${ch.heading.id}" data-ch="${k}"><span class="kicker">${kick}</span>${ch.heading.html}</h1>`;
      else h += `<h1 id="${ch.id}" data-ch="${k}"><span class="kicker">Opening</span>${esc(ch.title)}</h1>`;
      for (const b of ch.blocks) {
        if (b.type === 'group') h += renderGroup(b);
        else if (b.type === 'h') h += `<h${b.level} id="${b.id}" data-ch="${k}">${b.html}</h${b.level}>`;
        else if (b.type === 'hr') h += '<hr>';
        else if (b.type === 'code') h += `<pre>${esc(b.text)}</pre>`;
      }
      const prev = book.chapters[k - 1], next = book.chapters[k + 1];
      h += `<nav class="chapnav"><button class="prev" data-go="${k - 1}" ${prev ? '' : 'disabled'}><small>‹ Previous</small><span>${prev ? esc(prev.title) : ''}</span></button>` +
        `<button class="next" data-go="${k + 1}" ${next ? '' : 'disabled'}><small>Next ›</small><span>${next ? esc(next.title) : ''}</span></button></nav>`;
      h += '</section>';
    });
    return h;
  }

  function showEmpty() {
    state.book = null; state.rec = null; state.clauses = []; state.headings = []; state.chapters = [];
    $('book').innerHTML = '<div class="empty"><b>Your library is empty</b>Add Codeshape <code>.md</code> files from the library (the books button at the bottom left),<br>or restore the sample chapter.<div class="row" style="justify-content:center;margin-top:18px"><button class="btn primary" id="emptyAdd">Add .md files</button><button class="btn" id="emptySample">Restore sample</button></div></div>';
    $('hChap').textContent = 'Codeshape'; $('hSec').textContent = 'No book open'; $('hProg').textContent = '';
    $('emptyAdd').onclick = () => $('file').click();
    $('emptySample').onclick = () => addSample().then(openBook);
  }

  // A title / author the reader set in the library wins over the one in the file.
  function applyNames(book, rec) {
    if (!book || !rec) return;
    if (rec.rename) book.title = rec.rename;
    if (rec.authorRename != null) book.author = rec.authorRename;
  }
  function refreshBookHead() {
    const head = document.querySelector('#book .book-head'); if (!head || !state.book) return;
    const tmp = document.createElement('div'); tmp.innerHTML = renderBook(state.book);
    head.replaceWith(tmp.querySelector('.book-head'));
    document.title = state.book.title + ' · Codeshape';
    lastHead = ''; updateHeader();
  }
  let headObserver = null;
  function openBook(rec) {
    if (!rec) return showEmpty();
    const book = CS.parse(rec.md, rec.filename);
    applyNames(book, rec);
    state.book = book; state.rec = rec; state.searchIndex = null; state.returnTo = null;
    lastHead = ''; // new book: always rewrite the header
    $('book').innerHTML = renderBook(book);
    state.clauses = Array.from(document.querySelectorAll('#book .cl'));
    state.headings = Array.from(document.querySelectorAll('#book .chapter h1, #book .chapter h2, #book .chapter h3'));
    state.chapters = Array.from(document.querySelectorAll('#book .chapter'));
    state.pins = kv.get('cs:pins:' + rec.id, []);
    for (const p of state.pins) if (state.clauses[p.i]) state.clauses[p.i].classList.add('pinned');
    kv.set('cs:last', rec.id); kv.set('cs:opened:' + rec.id, Date.now());
    document.title = book.title + ' · Codeshape';

    if (headObserver) headObserver.disconnect();
    if ('IntersectionObserver' in window) {
      headObserver = new IntersectionObserver(() => updateHeader(), { root: scroller, rootMargin: '0px 0px -55% 0px', threshold: [0, 1] });
      state.headings.forEach((h) => headObserver.observe(h));
    }
    const pos = kv.get('cs:pos:' + rec.id, null);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (pos && !pos.top && state.clauses[pos.i]) scrollToClause(pos.i, { block: 'start', smooth: false });
      else scroller.scrollTop = 0;
      updateHeader();
    }));
  }

  /* ================= Position, header, progress ================= */
  const readLine = () => Math.max(0, $('top').getBoundingClientRect().bottom) + 10;

  // Binary search: last element whose top is at or above the reading line.
  function lastAbove(els, line) {
    let lo = 0, hi = els.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (els[mid].getBoundingClientRect().top <= line) { ans = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return ans;
  }
  // First clause whose bottom is below the reading line (what the reader is looking at).
  function topClause() {
    const els = state.clauses, line = readLine();
    let lo = 0, hi = els.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (els[mid].getBoundingClientRect().bottom > line + 14) { ans = mid; hi = mid - 1; } else lo = mid + 1;
    }
    return ans;
  }

  function scrollToClause(i, { block = 'center', smooth = true, pulse = false } = {}) {
    const el = state.clauses[i]; if (!el) return;
    state.progScrollUntil = Date.now() + 900;
    el.scrollIntoView({ block, behavior: smooth ? 'smooth' : 'auto' });
    if (pulse) {
      const bq = el.parentElement.closest('blockquote');
      [el, bq].forEach((x) => { if (!x) return; const c = x === el ? 'pulse' : 'rail-pulse'; x.classList.remove(c); void x.offsetWidth; x.classList.add(c); setTimeout(() => x.classList.remove(c), 1900); });
    }
  }

  function headingFor(el) {
    // last heading that precedes el in document order
    const hs = state.headings; let lo = 0, hi = hs.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (hs[mid].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) { ans = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return ans;
  }

  let lastHead = '';
  function updateHeader() {
    if (!state.book) return;
    const line = readLine();
    const ci = Math.max(0, lastAbove(state.chapters, line + 40));
    const chEl = state.chapters[ci];
    const ch = state.book.chapters[ci];
    if (!chEl || !ch) return;
    // current section: last h2/h3 above the line, inside this chapter
    const hi = lastAbove(state.headings, line + 40);
    let sec = '';
    for (let k = hi; k >= 0; k--) {
      const h = state.headings[k];
      if (+h.dataset.ch !== ci) break;
      if (h.tagName === 'H3' && !sec) { sec = h.textContent; continue; }
      if (h.tagName === 'H2') { sec = sec ? h.textContent + ' › ' + sec : h.textContent; break; }
    }
    const key = ci + '|' + sec;
    if (key !== lastHead) {
      lastHead = key;
      // Line 1 gives the wider context, line 2 the most specific place; never the same text twice.
      const multi = state.book.chapters.length > 1;
      $('hChap').textContent = sec ? (multi ? `${ci + 1} · ${ch.title}` : state.book.title) : (multi ? `Chapter ${ci + 1} of ${state.book.chapters.length}` : state.book.title);
      $('hSec').textContent = sec || ch.title;
    }
    const r = chEl.getBoundingClientRect();
    const span = Math.max(1, r.height - (scroller.clientHeight - line));
    const p = Math.min(1, Math.max(0, (line - r.top) / span));
    const left = Math.ceil(ch.words * (1 - p) / WPM);
    $('top').style.setProperty('--p', p.toFixed(3));
    $('hProg').innerHTML = p >= 0.995 ? '<b>Done</b><br>chapter' : `<b>${Math.round(p * 100)}%</b><br>~${left} min left`;
  }

  // At the very top, remember "top" rather than the first clause (which may sit below the book title).
  function savePosNow() {
    if (!state.rec) return;
    const i = topClause();
    if (scroller.scrollTop < 40) kv.set('cs:pos:' + state.rec.id, { i: Math.max(0, i), top: true, t: Date.now() });
    else if (i >= 0) kv.set('cs:pos:' + state.rec.id, { i, t: Date.now() });
  }
  let saveT = null;
  function savePosSoon() {
    clearTimeout(saveT);
    saveT = setTimeout(() => { if (!state.rec) return; savePosNow(); }, 350);
  }

  /* ================= Auto-hiding chrome ================= */
  function setChrome(show) {
    state.chromeHidden = !show;
    document.body.classList.toggle('chrome-hidden', !show);
  }
  let lastY = 0, ticking = false;
  function onScroll() {
    ticking = false;
    const y = scroller.scrollTop, dy = y - lastY;
    if (!document.body.classList.contains('sheet-open') && Date.now() > state.progScrollUntil) {
      if (dy > 6 && y > 80) setChrome(false);
      else if (dy < -6) setChrome(true);
    }
    if (y + scroller.clientHeight >= scroller.scrollHeight - 30) setChrome(true);
    lastY = y;
    updateHeader();
    savePosSoon();
  }
  scroller.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  addEventListener('resize', () => updateHeader());

  /* ================= Taps: single = chrome, double / long-press = pin ================= */
  const reader = scroller;
  let press = null, lastTap = { t: 0, x: 0, y: 0, cl: null }, tapTimer = null;
  reader.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    const cl = e.target.closest('.cl');
    press = { x: e.clientX, y: e.clientY, cl, fired: false, moved: false, timer: null };
    if (cl && e.pointerType !== 'mouse') {
      press.timer = setTimeout(() => {
        if (!press || press.moved) return;
        press.fired = true;
        const sel = window.getSelection(); if (sel) sel.removeAllRanges();
        togglePin(cl);
      }, 520);
    }
  });
  reader.addEventListener('pointermove', (e) => {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) { press.moved = true; clearTimeout(press.timer); }
  });
  reader.addEventListener('pointercancel', () => { if (press) clearTimeout(press.timer); press = null; });
  reader.addEventListener('pointerup', (e) => {
    if (!press) return;
    const p = press; press = null; clearTimeout(p.timer);
    if (p.moved || p.fired) return;
    if (e.target.closest('a, button, input, summary, .chapnav')) return;
    const sel = window.getSelection();
    if (sel && String(sel).length > 1 && !p.cl) return;
    const now = Date.now();
    if (p.cl && lastTap.cl === p.cl && now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
      clearTimeout(tapTimer); lastTap = { t: 0, cl: null };
      if (sel) sel.removeAllRanges();
      togglePin(p.cl);
      return;
    }
    if (sel && String(sel).length > 1) return; // user is selecting text
    lastTap = { t: now, x: e.clientX, y: e.clientY, cl: p.cl };
    clearTimeout(tapTimer);
    tapTimer = setTimeout(() => setChrome(state.chromeHidden), 280);
  });
  reader.addEventListener('dblclick', (e) => { if (e.target.closest('.cl')) e.preventDefault(); });
  reader.addEventListener('contextmenu', (e) => { if (e.target.closest('.cl') && press) e.preventDefault(); });

  reader.addEventListener('click', (e) => {
    const go = e.target.closest('.chapnav button');
    if (go && !go.disabled) { const ch = state.chapters[+go.dataset.go]; if (ch) { state.progScrollUntil = Date.now() + 900; ch.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }
  });

  /* ================= Pins ================= */
  function savePins() { kv.set('cs:pins:' + state.rec.id, state.pins); }
  function togglePin(cl) {
    if (!state.rec) return;
    const i = +cl.dataset.i;
    const at = state.pins.findIndex((p) => p.i === i);
    if (navigator.vibrate) navigator.vibrate(12);
    if (at >= 0) {
      const removed = state.pins.splice(at, 1)[0];
      cl.classList.remove('pinned'); savePins();
      toast('Pin removed', 'Undo', () => { state.pins.push(removed); state.pins.sort((a, b) => a.i - b.i); cl.classList.add('pinned'); savePins(); });
    } else {
      const hk = headingFor(cl);
      const chi = +cl.closest('.chapter').dataset.ch;
      state.pins.push({ i, text: cl.textContent.trim(), ch: state.book.chapters[chi].title, sec: hk >= 0 ? state.headings[hk].textContent : '', t: Date.now() });
      state.pins.sort((a, b) => a.i - b.i);
      cl.classList.add('pinned'); savePins();
      toast('Pinned to Saved context', 'Undo', () => togglePinSilently(cl));
    }
  }
  function togglePinSilently(cl) {
    const i = +cl.dataset.i; state.pins = state.pins.filter((p) => p.i !== i); cl.classList.remove('pinned'); savePins();
  }
  function buildPins() {
    if (!state.book) { $('pinsBody').innerHTML = '<p class="hint">Open a book first.</p>'; return; }
    if (!state.pins.length) { $('pinsBody').innerHTML = '<p class="hint">Nothing pinned yet. <b>Double-tap</b> a clause, or <b>press and hold</b> it, to keep it here with its place in the book.</p>'; return; }
    $('pinsBody').innerHTML = '<ul class="list">' + state.pins.map((p) =>
      `<li><div class="main" data-i="${p.i}"><div class="loc">${esc(p.ch)}${p.sec && p.sec !== p.ch ? ' › ' + esc(p.sec) : ''}</div><div class="txt">${esc(p.text)}</div></div><button class="x" data-del="${p.i}" aria-label="Remove pin">${X_ICON}</button></li>`).join('') + '</ul>';
  }
  $('pinsBody').addEventListener('click', (e) => {
    const del = e.target.closest('[data-del]');
    if (del) { const i = +del.dataset.del; const cl = state.clauses[i]; if (cl) togglePinSilently(cl); else { state.pins = state.pins.filter((p) => p.i !== i); savePins(); } buildPins(); return; }
    const m = e.target.closest('.main');
    if (m) jumpWithReturn(+m.dataset.i);
  });

  /* ================= Jump with "return to previous spot" ================= */
  function jumpWithReturn(i) {
    const from = topClause();
    closeSheet();
    setTimeout(() => {
      scrollToClause(i, { block: 'center', pulse: true });
      if (from >= 0 && Math.abs(from - i) > 2) {
        state.returnTo = from;
        toast('Jumped', '↩ Return to previous spot', () => { const r = state.returnTo; state.returnTo = null; scrollToClause(r, { block: 'start', pulse: true }); }, 9000);
      }
    }, 60);
  }

  /* ================= TOC ================= */
  function buildToc() {
    if (!state.book) { $('tocBody').innerHTML = '<p class="hint">Open a book first.</p>'; return; }
    const curCh = Math.max(0, lastAbove(state.chapters, readLine() + 40));
    const hi = lastAbove(state.headings, readLine() + 40);
    const curId = hi >= 0 ? state.headings[hi].id : '';
    const item = (n) => {
      const kids = n.children && n.children.length ? '<ul>' + n.children.map(item).join('') + '</ul>' : '';
      const a = `<a href="#${n.id}" class="${n.id === curId ? 'cur' : ''}">${esc(n.title)}</a>`;
      return kids ? `<li><details ${n.children.some((c) => c.id === curId) || n.id === curId ? 'open' : ''}><summary><span class="chev">${CHEV}</span>${a}</summary>${kids}</details></li>` : `<li><div class="row1"><span class="pad"></span>${a}</div></li>`;
    };
    let h = '<ul class="toc">';
    state.book.chapters.forEach((ch, k) => {
      const id = ch.heading ? ch.heading.id : ch.id;
      const a = `<a href="#${id}" class="${id === curId || (k === curCh && !curId) ? 'cur' : ''}">${k + 1}. ${esc(ch.title)}</a>`;
      if (ch.toc.length) h += `<li class="ch"><details class="ch" ${k === curCh ? 'open' : ''}><summary><span class="chev">${CHEV}</span>${a}</summary><ul>${ch.toc.map(item).join('')}</ul></details></li>`;
      else h += `<li class="ch"><div class="row1"><span class="pad"></span>${a}</div></li>`;
    });
    $('tocBody').innerHTML = h + '</ul>';
  }
  $('tocBody').addEventListener('click', (e) => {
    const a = e.target.closest('a'); if (!a) return;
    e.preventDefault();
    const el = document.getElementById(a.getAttribute('href').slice(1));
    closeSheet();
    if (el) setTimeout(() => { state.progScrollUntil = Date.now() + 900; el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
  });

  /* ================= Search ================= */
  const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
  function buildIndex() {
    const idx = [];
    for (const ch of state.book.chapters) for (const b of ch.blocks) if (b.type === 'group') for (const c of b.clauses) {
      const disp = norm(c.text);
      idx.push({ i: c.i, disp, low: disp.toLowerCase(), loc: ch.title + (c.sec ? ' › ' + c.sec : '') });
    }
    return idx;
  }
  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]; let best = i;
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }
  function search(q) {
    const terms = norm(q).toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    if (!state.searchIndex) state.searchIndex = buildIndex();
    const phrase = terms.join(' ');
    const out = [];
    for (const e of state.searchIndex) {
      let score = 0; const ranges = [];
      let ok = true;
      for (const t of terms) {
        const at = e.low.indexOf(t);
        if (at >= 0) {
          score += 10 + (at === 0 || /\W/.test(e.low[at - 1]) ? 4 : 0);
          ranges.push([at, at + t.length]);
          continue;
        }
        if (t.length < 4) { ok = false; break; }
        const max = t.length >= 8 ? 2 : 1;
        const re = /[a-z0-9'’]+/g; let m, hit = null;
        while ((m = re.exec(e.low))) { if (lev(t, m[0], max) <= max) { hit = m; break; } }
        if (!hit) { ok = false; break; }
        score += 4; ranges.push([hit.index, hit.index + hit[0].length]);
      }
      if (!ok) continue;
      if (terms.length > 1 && e.low.includes(phrase)) score += 15;
      out.push({ e, score, ranges });
    }
    out.sort((a, b) => b.score - a.score || a.e.i - b.e.i);
    return out;
  }
  function snippet(e, ranges) {
    const first = Math.min(...ranges.map((r) => r[0]));
    const start = Math.max(0, first - 50), end = Math.min(e.disp.length, first + 110);
    const marks = ranges.map(([a, b]) => [Math.max(a, start), Math.min(b, end)]).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
    let out = start > 0 ? '…' : '', pos = start;
    for (const [a, b] of marks) { if (a < pos) continue; out += esc(e.disp.slice(pos, a)) + '<mark>' + esc(e.disp.slice(a, b)) + '</mark>'; pos = b; }
    return out + esc(e.disp.slice(pos, end)) + (end < e.disp.length ? '…' : '');
  }
  let searchT = null;
  $('q').addEventListener('input', () => { clearTimeout(searchT); searchT = setTimeout(runSearch, 110); });
  $('q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('q').blur(); } });
  function runSearch() {
    const q = $('q').value.trim();
    if (!state.book) { $('searchMeta').textContent = 'Open a book first.'; return; }
    if (!q) { $('results').innerHTML = ''; $('searchMeta').textContent = 'Search every chapter. Close matches count too.'; return; }
    const res = search(q);
    $('searchMeta').textContent = res.length ? `${res.length} match${res.length === 1 ? '' : 'es'}${res.length > 80 ? ' · showing 80' : ''}` : 'No matches';
    $('results').innerHTML = res.slice(0, 80).map((r) => `<li data-i="${r.e.i}"><div class="loc">${esc(r.e.loc)}</div><div class="snip">${snippet(r.e, r.ranges)}</div></li>`).join('');
  }
  $('results').addEventListener('click', (e) => { const li = e.target.closest('li'); if (li) jumpWithReturn(+li.dataset.i); });

  /* ================= Library ================= */
  const META_V = 2; // bump when the parser changes what a book's title / counts come out as
  function metaOf(md, filename) {
    const b = CS.parse(md, filename);
    return { title: b.title, author: b.author, part: b.part, words: b.words, chapters: b.chapters.length, clauses: b.clauses, metaV: META_V };
  }
  function addSample() {
    const rec = Object.assign({ id: 'sample', md: CS.SAMPLE, filename: '', added: Date.now() }, metaOf(CS.SAMPLE, ''));
    return CS.books.get('sample').catch(() => null).then((had) => {
      if (had) for (const k of ['cover', 'rename', 'authorRename']) if (had[k] != null) rec[k] = had[k];
      if (rec.rename) rec.title = rec.rename;
      if (rec.authorRename != null) rec.author = rec.authorRename;
      return CS.books.put(rec); }).then(() => rec);
  }
  function addMarkdown(md, filename) {
    const id = CS.hash(md);
    const rec = Object.assign({ id, md, filename: filename || '', added: Date.now() }, metaOf(md, filename));
    // Adding the same text again keeps its cover.
    return CS.books.get(id).catch(() => null).then((had) => {
      if (had) for (const k of ['cover', 'rename', 'authorRename']) if (had[k] != null) rec[k] = had[k];
      if (rec.rename) rec.title = rec.rename;
      if (rec.authorRename != null) rec.author = rec.authorRename;
      return CS.books.put(rec); }).then(() => rec);
  }
  function addFiles(files) {
    const list = Array.from(files || []).filter((f) => /\.(md|markdown|txt)$/i.test(f.name) || /text\//.test(f.type));
    if (!list.length) { toast('No .md files found'); return; }
    Promise.all(list.map((f) => f.text().then((t) => addMarkdown(t, f.name))))
      .then((recs) => { toast(`Added ${recs.length} book${recs.length === 1 ? '' : 's'}`); closeSheet(); openBook(recs[0]); })
      .catch((err) => toast('Could not add: ' + err.message));
  }
  /* ---- Covers ---- */
  // Generated covers: a cloth-bound look in one of a few muted bindings, chosen from the book id.
  const BINDINGS = [
    ['#1F3A2E', '#2D5242', '#F1E9D2', '#C9A45C'], ['#5A1E22', '#7B2C30', '#F3E6D3', '#E0B66B'],
    ['#1B2A44', '#2B3E60', '#EDE6D6', '#D8B36A'], ['#A87A24', '#C89A3E', '#2A1F10', '#2A1F10'],
    ['#3B2340', '#573259', '#F0E4EC', '#D9A7C7'], ['#164A4F', '#23686D', '#E8F0EC', '#F2C879'],
    ['#2E3238', '#454B54', '#ECEAE4', '#B9C2CC'], ['#E6DDC8', '#F3ECDC', '#2B2620', '#9A5B08'],
  ];
  function coverHTML(b, cls) {
    if (b.cover) return `<div class="cover img ${cls || ''}"><img src="${b.cover}" alt="" draggable="false"></div>`;
    let h = 0; for (const c of String(b.id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const [c1, c2, fg, ac] = BINDINGS[h % BINDINGS.length];
    return `<div class="cover gen ${cls || ''}" style="--c1:${c1};--c2:${c2};--fg:${fg};--ac:${ac}"><div class="g">` +
      `<div class="g-top">${esc(b.author || 'Codeshape')}</div><div class="g-title">${esc(b.title)}</div><div class="g-rule"></div>` +
      `<div class="g-foot">${esc(b.part || '')}</div></div></div>`;
  }
  // Square-ish photos and screenshots are centre-cropped to a 2:3 cover and scaled down (kept small in storage).
  function fileToCover(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const w = img.naturalWidth, h = img.naturalHeight, want = 2 / 3;
        let sx = 0, sy = 0, sw = w, sh = h;
        if (w / h > want) { sw = h * want; sx = (w - sw) / 2; } else { sh = w / want; sy = (h - sh) / 2; }
        const k = Math.min(1, 600 / sw), c = document.createElement('canvas');
        c.width = Math.round(sw * k); c.height = Math.round(sh * k);
        const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
        g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        res(c.toDataURL('image/jpeg', 0.86));
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('That image could not be read')); };
      img.src = url;
    });
  }
  function updateBook(id, fn) {
    return CS.books.get(id).then((b) => { if (!b) return; fn(b); if (state.rec && state.rec.id === id) fn(state.rec); return CS.books.put(b); });
  }

  /* ---- Reading progress per book (from its saved place) ---- */
  function progressOf(b) {
    const pos = kv.get('cs:pos:' + b.id, null);
    const total = b.clauses || 0;
    if (!pos || pos.top || !total) return 0;
    return Math.min(1, (pos.i + 1) / total);
  }
  function progressLine(b, p) {
    if (p >= 0.98) return 'Finished';
    const mins = Math.max(1, Math.round(b.words * (1 - p) / WPM));
    return p > 0 ? `${Math.round(p * 100)}% · ${mins} min left` : `New · ${mins} min`;
  }

  /* ---- Library sheet ---- */
  let libBooks = [];
  function buildLib() {
    closeBookMenu(true);
    Promise.all([CS.books.all(), CS.books.usingIndexedDB()]).then(([all, idb]) => {
      // Older records lack a clause count; work it out once.
      // Books added by an older version keep the title etc. worked out back then; refresh them once
      // with the current parser (a title or author the reader typed in is kept).
      for (const b of all) if (b.metaV !== META_V) {
        try {
          const m = metaOf(b.md, b.filename);
          Object.assign(b, m, { metaV: META_V });
          if (b.rename) b.title = b.rename;
          if (b.authorRename != null) b.author = b.authorRename;
          CS.books.put(b);
        } catch {}
      }
      const opened = (b) => kv.get('cs:opened:' + b.id, 0) || b.added || 0;
      all.sort((a, b) => opened(b) - opened(a));
      libBooks = all;
      const cur = state.rec && all.find((b) => b.id === state.rec.id);
      const n = all.length;
      $('libSub').textContent = n ? `${n} book${n === 1 ? '' : 's'} · ${Math.round(all.reduce((a, b) => a + (b.words || 0), 0) / WPM / 60 * 10) / 10 || '<0.1'} h of reading` : 'No books yet';

      if (cur) {
        const p = progressOf(cur);
        const ci = state.book ? Math.max(0, lastAbove(state.chapters, readLine() + 40)) : 0;
        const nch = state.book ? state.book.chapters.length : cur.chapters;
        // The cover is shown big, over a blurred, enlarged copy of itself that tints the card.
        $('libHero').innerHTML = `<div class="hero" data-open="${cur.id}"><div class="hero-bg" aria-hidden="true">${coverHTML(cur)}</div>${coverHTML(cur, 'lg')}<div class="hero-i">` +
          `<div class="hero-k">Continue reading</div><div class="hero-t">${esc(cur.title)}</div>` +
          (cur.author ? `<div class="hero-a">${esc(cur.author)}</div>` : '') +
          `<div class="hero-p"><div class="bar"><i style="width:${(p * 100).toFixed(1)}%"></i></div><span>${progressLine(cur, p)}</span></div>` +
          `<div class="hero-c">Chapter ${ci + 1} of ${nch}</div></div>` +
          `<button class="more" data-more="${cur.id}" aria-label="Options for ${esc(cur.title)}">${MORE}</button></div>`;
      } else $('libHero').innerHTML = '';

      $('libAllH').hidden = !n;
      $('libList').innerHTML = all.map((b) => {
        const p = progressOf(b);
        return `<li class="tile${cur && b.id === cur.id ? ' cur' : ''}" data-open="${b.id}">` +
          `<div class="tile-c">${coverHTML(b)}${p > 0 && p < 0.98 ? `<div class="tbar"><i style="width:${(p * 100).toFixed(1)}%"></i></div>` : ''}</div>` +
          `<div class="tile-t">${esc(b.title)}</div>` +
          `<div class="tile-m"><span>${cur && b.id === cur.id ? 'Reading' : progressLine(b, p)}</span><button class="more" data-more="${b.id}" aria-label="Options for ${esc(b.title)}">${MORE}</button></div></li>`;
      }).join('') + `<li class="addrow" id="tileAdd"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>Add a book</li>`;
      $('libSample').hidden = all.some((b) => b.id === 'sample');
      $('libNote').textContent = idb ? 'Books and covers are stored on this device and work offline.' : 'IndexedDB is unavailable here, so books are kept in local storage (smaller limit).';
    });
  }
  const MORE = '<svg viewBox="0 0 24 24"><circle cx="5.5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.4" fill="currentColor" stroke="none"/></svg>';

  function openFromLib(id) { CS.books.get(id).then((b) => { if (!b) return; closeSheet(); if (!state.rec || state.rec.id !== id) openBook(b); }); }
  $('sheet-lib').addEventListener('click', (e) => {
    const more = e.target.closest('[data-more]');
    if (more) { e.stopPropagation(); openBookMenu(more.dataset.more); return; }
    if (e.target.closest('#tileAdd')) { $('file').click(); return; }
    const op = e.target.closest('[data-open]');
    if (op && !e.target.closest('.bookmenu')) openFromLib(op.dataset.open);
  });
  $('sheet-lib').addEventListener('contextmenu', (e) => {
    const t = e.target.closest('[data-open]'); if (!t) return;
    e.preventDefault(); openBookMenu(t.dataset.open);
  });

  /* ---- Per-book menu: cover, delete ---- */
  let menuFor = null;
  function openBookMenu(id) {
    const b = libBooks.find((x) => x.id === id); if (!b) return;
    menuFor = id;
    const p = progressOf(b);
    $('bookMenu').innerHTML = `<div class="bm-head">${coverHTML(b, 'sm')}<div><div class="bm-t">${esc(b.title)}</div>` +
      `<div class="bm-s">${[b.author, `${b.chapters} chapter${b.chapters === 1 ? '' : 's'}`, progressLine(b, p)].filter(Boolean).map(esc).join(' · ')}</div></div></div>` +
      `<button data-act="open"><svg viewBox="0 0 24 24"><path d="M4 5.5c3-1 5.5-.6 8 1.2 2.5-1.8 5-2.2 8-1.2v13c-3-1-5.5-.6-8 1.2-2.5-1.8-5-2.2-8-1.2z"/><path d="M12 6.7v13"/></svg>${state.rec && state.rec.id === id ? 'Keep reading' : 'Open'}</button>` +
      `<button data-act="rename"><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>Rename</button>` +
      `<button data-act="cover"><svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-8.5 8.5"/></svg>${b.cover ? 'Change cover image' : 'Choose cover image'}</button>` +
      (b.cover ? `<button data-act="uncover"><svg viewBox="0 0 24 24"><path d="M5 5l14 14"/><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/></svg>Use generated cover</button>` : '') +
      `<button data-act="del" class="danger"><svg viewBox="0 0 24 24"><path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l1 12.5h9l1-12.5"/></svg><span>Delete book</span></button>` +
      `<button data-act="cancel" class="cancel">Cancel</button>`;
    $('sheet-lib').classList.add('menu-open');
  }
  // Rename: the panel turns into a small form, moved to the top of the sheet so the keyboard can't cover it.
  function showRename(id) {
    const b = libBooks.find((x) => x.id === id); if (!b) return;
    const m = $('bookMenu');
    m.classList.add('renaming');
    m.innerHTML = `<form class="rename" id="renameForm"><div class="bm-k">Edit details</div>` +
      `<label>Title<input id="rnTitle" value="${esc(b.title)}" autocomplete="off" enterkeyhint="done" maxlength="160"></label>` +
      `<label>Author<input id="rnAuthor" value="${esc(b.author || '')}" placeholder="Optional" autocomplete="off" enterkeyhint="done" maxlength="120"></label>` +
      `<div class="rn-row"><button type="button" data-act="cancel" class="cancel">Cancel</button><button type="submit" class="save">Save</button></div></form>`;
    const t = $('rnTitle'); t.focus(); t.setSelectionRange(t.value.length, t.value.length);
    $('renameForm').onsubmit = (e) => {
      e.preventDefault();
      const title = $('rnTitle').value.replace(/\s+/g, ' ').trim(), author = $('rnAuthor').value.replace(/\s+/g, ' ').trim();
      if (!title) { $('rnTitle').focus(); return; }
      if (document.activeElement) document.activeElement.blur();
      closeBookMenu();
      updateBook(id, (r) => { r.title = r.rename = title; r.author = r.authorRename = author; }).then(() => {
        if (state.rec && state.rec.id === id) applyNames(state.book, state.rec), refreshBookHead();
        buildLib(); toast('Saved');
      });
    };
  }
  function closeBookMenu(now) {
    menuFor = null;
    $('bookMenu').classList.remove('renaming');
    $('sheet-lib').classList.remove('menu-open');
  }
  $('bmScrim').addEventListener('click', () => closeBookMenu());
  $('bookMenu').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]'); if (!btn || !menuFor) return;
    const id = menuFor, act = btn.dataset.act;
    if (act === 'cancel') return closeBookMenu();
    if (act === 'open') { closeBookMenu(); return openFromLib(id); }
    if (act === 'rename') return showRename(id);
    if (act === 'cover') { $('coverFile').dataset.for = id; $('coverFile').click(); return; }
    if (act === 'uncover') { closeBookMenu(); updateBook(id, (b) => { delete b.cover; }).then(buildLib); return; }
    if (act === 'del') {
      // Two taps (confirm() is blocked in some embedded viewers).
      if (btn.dataset.armed !== '1') { btn.dataset.armed = '1'; btn.querySelector('span').textContent = 'Tap again to delete'; btn.classList.add('armed'); return; }
      closeBookMenu();
      CS.books.del(id).then(() => {
        kv.del('cs:pos:' + id); kv.del('cs:pins:' + id); kv.del('cs:opened:' + id);
        if (state.rec && state.rec.id === id) CS.books.all().then((a) => openBook(a[0]));
        buildLib();
        toast('Book deleted');
      });
    }
  });
  $('coverFile').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0], id = e.target.dataset.for;
    e.target.value = '';
    if (!f || !id) return;
    closeBookMenu();
    fileToCover(f)
      .then((data) => updateBook(id, (b) => { b.cover = data; }))
      .then(() => { buildLib(); toast('Cover updated'); })
      .catch((err) => toast(err.message || 'Could not use that image'));
  });
  $('libSample').onclick = () => addSample().then((r) => { closeSheet(); openBook(r); });
  // Version shown in the library, and a button that drops every cached copy and reloads fresh. Books are kept (IndexedDB).
  const BUILD = (document.querySelector('meta[name="build"]') || {}).content || '';
  $('buildInfo').textContent = 'Version ' + (/^__/.test(BUILD) || !BUILD ? 'dev' : BUILD);
  $('btnUpdate').onclick = async () => {
    $('btnUpdate').textContent = 'Updating…';
    try {
      if ('serviceWorker' in navigator) await Promise.all((await navigator.serviceWorker.getRegistrations()).map((r) => r.unregister()));
      if (window.caches) await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
    } catch {}
    location.replace(location.pathname + '?fresh=' + Date.now());
  };
  $('btnAdd').onclick = () => $('file').click();
  $('file').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
  $('btnPaste').onclick = () => { $('pasteBox').hidden = !$('pasteBox').hidden; if (!$('pasteBox').hidden) { $('sheet-lib').querySelector('.sbody').scrollTop = 0; $('pasteText').focus(); } };
  $('btnPasteCancel').onclick = () => { $('pasteBox').hidden = true; $('pasteText').value = ''; };
  $('btnPasteAdd').onclick = () => {
    const md = $('pasteText').value;
    if (!md.trim()) return;
    const hasTitle = /^---[\s\S]*?\ntitle\s*:/.test(md) || /^#\s/m.test(md);
    addMarkdown(md, hasTitle ? '' : 'Pasted ' + new Date().toLocaleDateString()).then((r) => { $('pasteText').value = ''; $('pasteBox').hidden = true; closeSheet(); openBook(r); toast('Added to library'); });
  };

  // Drag and drop (desktop / iPad)
  let dragDepth = 0;
  addEventListener('dragenter', (e) => { if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) { dragDepth++; document.body.classList.add('dragging'); e.preventDefault(); } });
  addEventListener('dragover', (e) => { if (document.body.classList.contains('dragging')) e.preventDefault(); });
  addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
  addEventListener('drop', (e) => { if (!document.body.classList.contains('dragging')) return; e.preventDefault(); dragDepth = 0; document.body.classList.remove('dragging'); addFiles(e.dataTransfer.files); });

  /* ================= Sheets ================= */
  let openId = null;
  const builders = { aa: buildAa, toc: buildToc, pins: buildPins, lib: buildLib, search: () => runSearch() };
  function openSheet(id) {
    if (openId === id) return closeSheet();
    if (openId) $('sheet-' + openId).classList.remove('open');
    openId = id;
    builders[id] && builders[id]();
    setChrome(true);
    document.body.classList.add('sheet-open');
    $('sheet-' + id).classList.add('open');
    document.querySelectorAll('#pill button').forEach((b) => { b.classList.toggle('on', b.dataset.sheet === id); b.setAttribute('aria-expanded', b.dataset.sheet === id); });
    if (id === 'search') { $('q').focus(); $('q').select(); }
    if (id === 'toc') requestAnimationFrame(() => { const c = $('tocBody').querySelector('.cur'); if (c) c.scrollIntoView({ block: 'center' }); });
  }
  function closeSheet() {
    if (!openId) return;
    $('sheet-' + openId).classList.remove('open');
    openId = null;
    document.body.classList.remove('sheet-open');
    document.querySelectorAll('#pill button').forEach((b) => { b.classList.remove('on'); b.setAttribute('aria-expanded', 'false'); });
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
  document.querySelectorAll('#pill button').forEach((b) => b.addEventListener('click', () => openSheet(b.dataset.sheet)));
  $('where').onclick = () => openSheet('toc');
  $('scrim').addEventListener('click', closeSheet);
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if ($('sheet-lib').classList.contains('menu-open')) closeBookMenu(); else closeSheet(); }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f' && state.book) { e.preventDefault(); openSheet('search'); }
  });
  // Drag a sheet (OnTrack pattern). Undecided until the finger moves 6px: a horizontal move is left to
  // the browser; a vertical one drags the sheet when it starts on the head, or when it pulls down
  // while the body is scrolled to its top. Otherwise the body scrolls natively. Upward drags
  // rubber-band; a flick down or a pull past a third of the height closes it.
  const scrim = $('scrim');
  document.querySelectorAll('.sheet').forEach((sh) => {
    const body = sh.querySelector('.sbody');
    let g = null;
    sh.addEventListener('touchstart', (e) => {
      if (!sh.classList.contains('open') || e.touches.length !== 1) { g = null; return; }
      if (e.target.closest('input, textarea, select, .bookmenu, .bm-scrim')) { g = null; return; }
      const t = e.touches[0], now = performance.now();
      g = { x0: t.clientX, y0: t.clientY, mode: null, head: !!e.target.closest('.shead'), d: 0, ly: t.clientY, lt: now, v: 0 };
    }, { passive: true });
    sh.addEventListener('touchmove', (e) => {
      if (!g) return;
      const t = e.touches[0], dx = t.clientX - g.x0, dy = t.clientY - g.y0;
      if (!g.mode) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        if (Math.abs(dx) > Math.abs(dy)) g.mode = 'native';
        else g.mode = g.head || (dy > 0 && body.scrollTop <= 0) ? 'sheet' : 'native';
        if (g.mode === 'sheet') { g.y0 = t.clientY; sh.classList.add('dragging'); scrim.classList.add('dragging'); }
      }
      if (g.mode !== 'sheet') return;
      if (e.cancelable) e.preventDefault();
      let d = t.clientY - g.y0;
      if (d < 0) d *= 0.25; // rubber band upwards
      const now = performance.now();
      g.v = 0.6 * ((t.clientY - g.ly) / Math.max(1, now - g.lt)) + 0.4 * g.v;
      g.ly = t.clientY; g.lt = now; g.d = d;
      sh.style.setProperty('--drag', d.toFixed(1) + 'px');
      scrim.style.opacity = String(Math.max(0, 1 - Math.max(0, d) / sh.offsetHeight));
    }, { passive: false });
    const end = () => {
      const k = g; g = null;
      if (!k || k.mode !== 'sheet') return;
      sh.classList.remove('dragging'); scrim.classList.remove('dragging');
      scrim.style.opacity = '';
      if (k.v > 0.45 || (k.d > sh.offsetHeight / 3 && k.v > -0.2)) closeSheet();
      sh.style.removeProperty('--drag');
    };
    sh.addEventListener('touchend', end);
    sh.addEventListener('touchcancel', end);
  });
  // After the keyboard closes iOS can leave the page scrolled; put it back.
  document.addEventListener('focusout', (e) => {
    if (!e.target.matches || !e.target.matches('input, textarea')) return;
    window.scrollTo(0, 0); setTimeout(() => window.scrollTo(0, 0), 300);
  });

  /* ================= Toast ================= */
  let toastT = null;
  function toast(msg, action, fn, ms) {
    $('toastMsg').textContent = msg;
    $('toastBtn').textContent = action || '';
    $('toastBtn').onclick = () => { $('toast').classList.remove('show'); if (fn) fn(); };
    $('toast').classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => $('toast').classList.remove('show'), ms || (action ? 4500 : 2200));
  }

  /* ================= Start ================= */
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  // Header height (incl. status-bar inset) drives the reading column's top padding and scroll margins.
  const top = $('top');
  const measureTop = () => html.style.setProperty('--top-h', top.offsetHeight + 'px');
  measureTop();
  if ('ResizeObserver' in window) new ResizeObserver(measureTop).observe(top);
  // iOS can draw a standalone page shifted down (stale scroll) until the first touch: settle it.
  const settle = () => { window.scrollTo(0, 1); window.scrollTo(0, 0); };
  addEventListener('load', settle);
  addEventListener('pageshow', settle);
  applySettings(false);
  addEventListener('pagehide', () => { clearTimeout(saveT); if (state.rec) { savePosNow(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state.rec) { savePosNow(); } });

  (kv.get('cs:init', false) ? Promise.resolve() : addSample().then(() => kv.set('cs:init', true)))
    .then(() => CS.books.all())
    .then((all) => {
      const last = kv.get('cs:last', null);
      openBook(all.find((b) => b.id === last) || all.find((b) => b.id === 'sample') || all[0]);
    })
    .catch((err) => { console.warn(err); openBook({ id: 'sample', md: CS.SAMPLE, filename: '' }); });

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !/[?&]nosw\b/.test(location.search)) {
    // updateViaCache 'none': always fetch a fresh sw.js. Also check for a new one whenever the app comes back to the front.
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
  }
})();
