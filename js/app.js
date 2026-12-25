/* Codeshape Reader: library, rendering, navigation, settings, search, highlights and notes. */
(function () {
  'use strict';
  const CS = window.CS;
  const { kv } = CS;
  const $ = (id) => document.getElementById(id);
  const html = document.documentElement;
  // The page never scrolls (app shell); the reading column is its own scroller.
  const scroller = $('reader');
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const X_ICON = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  const CHEV = '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>';
  const ICONS = {
    pin: '<path d="M7 3.5h10v17l-5-3.6-5 3.6z"/>',
    note: '<path d="M5 4.5h14v10.5l-5 4.5H5z"/><path d="M14 19.5V15h5"/>',
    toc: '<path d="M4 6h2M9 6h11M4 12h2M11 12h9M4 18h2M13 18h7"/>',
  };
  // A quiet, centred empty state for a sheet: icon, one line in bold, a short explanation.
  const emptyHint = (icon, title, text) => `<div class="emptyhint"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg><b>${title}</b><p>${text}</p></div>`;

  /* ================= Settings ================= */
  // Everything the Aa sheet controls, saved in cs:settings. An older save is merged over these
  // defaults, and any value that is out of range or no longer offered falls back to its default.
  const DEFAULTS = {
    theme: 'oled', mode: 'codeshape', font: 'serif', fs: 19.5, lh: 1.45, align: 'left',
    accents: {}, tb: 100,
    margin: 24, colw: 'medium', indent: 17, clgap: 0.12, gap: 0.9, rails: 'line', pn: true,
    hl: 'full', hneg: true, hpiv: true, hmeta: true,
    autohide: true, taps: 'bars', prog: 'chapter', wpm: 230, wake: false,
  };
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const THEME_BG = { oled: '#000000', slate: '#0D1015', sepia: '#F3EDE2', day: '#F6F6F3' };
  // Skins keep their saved values; these are the names shown. [value, name, page, ink, accent]
  const THEMES = [['oled', 'Ink', '#000', '#EDE9E2', '#F4AE52'], ['slate', 'Dusk', '#0D1015', '#DCE2EC', '#8EB6FF'], ['sepia', 'Paper', '#F3EDE2', '#26211A', '#B5521D'], ['day', 'Day', '#F6F6F3', '#131313', '#2F55F4']];
  const skinName = (v) => (THEMES.find((t) => t[0] === v) || THEMES[0])[1];
  // Each skin's own accent, and the named swatch it matches (left out of the list for that skin).
  const THEME_ACCENT = { oled: ['#F4AE52', 'amber'], slate: ['#8EB6FF', 'blue'], sepia: ['#B5521D', ''], day: ['#2F55F4', 'blue'] };
  const DARK = { oled: true, slate: true, sepia: false, day: false };
  // Accent colours: a light tone for the dark skins and a deeper one for the light skins, so buttons
  // and the progress line keep their contrast. Chosen per skin.
  const ACCENTS = [['amber', 'Amber', '#F5B041', '#874F06'], ['blue', 'Blue', '#6AAEFF', '#095EC8'], ['green', 'Green', '#4CCB98', '#1A7046'],
    ['rose', 'Rose', '#FF8AA6', '#B42952'], ['violet', 'Violet', '#B9A2FF', '#6B4BC8'], ['graphite', 'Graphite', '#C7C7CC', '#48484A']];
  const COLW = { narrow: '34rem', medium: '40rem', wide: '52rem' };
  const px = (v) => v + 'px', em = (d) => (v) => (+v).toFixed(d) + 'em';
  // Four tabs: Look (skin, face, size), Shape (the clause tree), Turns (turn words), More.
  const SECTIONS = [
    ['look', 'Look', [
      { type: 'themes' },
      { type: 'accent' },
      { k: 'font', type: 'seg', label: 'Typeface', faces: true, opts: [['serif', 'Serif'], ['book', 'Book'], ['sans', 'Sans'], ['mono', 'Mono']] },
      { k: 'fs', type: 'range', label: 'Size', min: 14, max: 28, step: 0.5, fmt: (v) => String(+v) },
      { k: 'lh', type: 'range', label: 'Line spacing', min: 1.3, max: 2, step: 0.05, fmt: (v) => (+v).toFixed(2) },
      { k: 'tb', type: 'range', label: 'Text contrast', min: 40, max: 100, step: 5, fmt: (v) => v + '%', note: 'Lower it to read in the dark without the text glaring.' },
    ]],
    ['shape', 'Shape', [
      { k: 'mode', type: 'seg', label: 'Reading mode', opts: [['codeshape', 'Codeshape'], ['scan', 'Soft scan'], ['prose', 'Prose']] },
      { k: 'rails', type: 'seg', label: 'Guide rails', opts: [['line', 'Lines'], ['tint', 'By depth'], ['dotted', 'Dotted'], ['off', 'Off']], only: 'codeshape', note: 'Rails show in Codeshape mode.' },
      { k: 'indent', type: 'range', label: 'Clause indent', min: 8, max: 28, step: 1, fmt: px },
      { k: 'clgap', type: 'range', label: 'Clause spacing', min: 0, max: 0.6, step: 0.02, fmt: em(2) },
      { k: 'gap', type: 'range', label: 'Thought-group spacing', min: 0.3, max: 2.4, step: 0.1, fmt: em(1) },
      { k: 'margin', type: 'range', label: 'Margins', min: 8, max: 48, step: 2, fmt: px },
      { k: 'colw', type: 'seg', label: 'Column width', opts: [['narrow', 'Narrow'], ['medium', 'Medium'], ['wide', 'Wide']], wide: true },
      { k: 'align', type: 'seg', label: 'Alignment', opts: [['left', 'Left'], ['justify', 'Justified']], note: 'Justified text also hyphenates long words.' },
      { k: 'pn', type: 'switch', label: 'Paragraph numbers', note: 'The numbers a book gives its paragraphs.' },
    ]],
    ['turns', 'Turns', [
      { k: 'hl', type: 'seg', label: 'Style', opts: [['full', 'Color'], ['subtle', 'Muted'], ['mono', 'Bold only']] },
      { k: 'hneg', type: 'switch', label: 'Negations', sample: ['neg', 'not, never, no, without'] },
      { k: 'hpiv', type: 'switch', label: 'Pivots', sample: ['piv', 'but, because, if, however'] },
      { k: 'hmeta', type: 'switch', label: 'Dates & citations', sample: ['date', '185 C.E. · (Mark 8:27)'] },
    ]],
    ['more', 'More', [
      { k: 'autohide', type: 'switch', label: 'Hide bars while reading', note: 'They slide away as you scroll down and come back when you scroll up.' },
      { k: 'taps', type: 'seg', label: 'Tapping the page', opts: [['bars', 'Shows bars'], ['pages', 'Turns pages']], note: 'Turns pages: tap the left third to go back a screen, the right third to go on, the middle for the bars. Double-tap still saves your place.' },
      { k: 'prog', type: 'seg', label: 'Progress shows', opts: [['chapter', 'Chapter'], ['book', 'Whole book']] },
      { k: 'wpm', type: 'range', label: 'Reading speed', min: 120, max: 500, step: 10, fmt: (v) => v + ' wpm', note: 'Used for the minutes left.' },
      { k: 'wake', type: 'switch', label: 'Keep screen on', needs: 'wakeLock', note: 'While a book is open. The screen may sleep again after 10 minutes without scrolling.' },
    ]],
  ];
  const CONTROLS = SECTIONS.flatMap((sec) => sec[2]).filter((c) => c.k);
  const pct = (c, v) => ((Math.min(c.max, Math.max(c.min, +v)) - c.min) / (c.max - c.min) * 100).toFixed(1) + '%';

  function loadSettings() {
    const saved = kv.get('cs:settings', {}) || {};
    const out = clone(DEFAULTS);
    for (const k of Object.keys(DEFAULTS)) {
      const v = saved[k];
      if (v == null || typeof v !== typeof DEFAULTS[k]) continue;
      const c = CONTROLS.find((x) => x.k === k);
      if (k === 'theme') { if (THEME_BG[v]) out.theme = v; continue; }
      if (k === 'accents') { for (const sk of Object.keys(v)) if (THEME_BG[sk] && ACCENTS.some((a) => a[0] === v[sk])) out.accents[sk] = v[sk]; continue; }
      if (c && c.type === 'seg' && !c.opts.some((o) => o[0] === v)) continue;
      if (c && c.type === 'range') { if (Number.isFinite(v)) out[k] = Math.min(c.max, Math.max(c.min, v)); continue; }
      out[k] = v;
    }
    return out;
  }
  const S = loadSettings();
  const wpm = () => S.wpm || DEFAULTS.wpm;
  const accentOf = (theme) => { const a = ACCENTS.find((x) => x[0] === S.accents[theme] && x[0] !== THEME_ACCENT[theme][1]); return a ? a[DARK[theme] ? 2 : 3] : null; };

  // live: a slider is moving. Apply the values without measuring anything; the caller puts the book
  // back in place once per frame.
  function applySettings(keepPlace, live) {
    const anchor = keepPlace ? placeMark() : null;
    const d = html.dataset, st = html.style;
    d.skin = S.theme; d.mode = S.mode; d.font = S.font; d.hl = S.hl; d.align = S.align; d.rails = S.rails;
    d.pn = S.pn ? 'on' : 'off'; d.hneg = S.hneg ? 'on' : 'off'; d.hpiv = S.hpiv ? 'on' : 'off'; d.hmeta = S.hmeta ? 'on' : 'off';
    st.setProperty('--fs', S.fs + 'px');
    st.setProperty('--lh', S.lh);
    st.setProperty('--indent', S.indent + 'px');
    st.setProperty('--gap', S.gap + 'em');
    st.setProperty('--clgap', S.clgap + 'em');
    st.setProperty('--margin', S.margin + 'px');
    st.setProperty('--colw', COLW[S.colw]);
    st.setProperty('--tb', S.tb + '%');
    const acc = accentOf(S.theme);
    if (acc) {
      st.setProperty('--accent', acc);
      st.setProperty('--pin', `color-mix(in srgb, ${acc} 11%, transparent)`);
      st.setProperty('--pulse', `color-mix(in srgb, ${acc} 25%, transparent)`);
    } else for (const v of ['--accent', '--pin', '--pulse']) st.removeProperty(v);
    document.querySelector('meta[name="theme-color"]').content = THEME_BG[S.theme];
    kv.set('cs:settings', S);
    if (!S.autohide && state.chromeHidden) setChrome(true);
    wakeSync();
    if (live) return;
    placeRestore(anchor);
    updateHeader();
  }

  /* ---- The Aa sheet: a live preview and section tabs in its head, the controls below ---- */
  const PREVIEW = `<div class="tg"><p class="cl"><span class="pn">12</span>${CS.inline('The text did NOT say so,')}</p><blockquote><p class="cl">${CS.inline('but IF you read it in 185 C.E.,')}</p><blockquote><p class="cl">${CS.inline('you would never miss the turn.')}</p></blockquote></blockquote></div>`;
  const FACES = { serif: '"Newsreader", Georgia, serif', book: '"Literata", Georgia, serif', sans: '"Geist", system-ui, sans-serif', mono: '"Geist Mono", ui-monospace, monospace' };
  function segHTML(c) {
    const cur = S[c.k];
    const label = (v, t) => (c.faces ? `<span class="ag" style="font-family:${FACES[v].replace(/"/g, '&quot;')}">Ag</span><small>${t}</small>` : t);
    return `<div class="ctl${c.only ? ' only-' + c.only : ''}"><div class="clabel" id="lb-${c.k}">${c.label}</div>` +
      `<div class="seg${c.faces ? ' faces' : ''}" role="radiogroup" aria-labelledby="lb-${c.k}" data-key="${c.k}">` +
      c.opts.map(([v, t]) => `<button role="radio" aria-checked="${cur === v}" aria-label="${t}" data-v="${v}" class="${cur === v ? 'on' : ''}">${label(v, t)}</button>`).join('') +
      `</div>${c.note ? `<p class="cnote">${c.note}</p>` : ''}</div>`;
  }
  function accentHTML() {
    const cur = S.accents[S.theme] || '';
    const sw = (id, name, color) => `<button role="radio" data-acc="${id}" aria-checked="${cur === id}" aria-label="${name}" title="${name}" class="${cur === id ? 'on' : ''}"><i style="background:${color}"></i></button>`;
    const [own, ownId] = THEME_ACCENT[S.theme];
    return sw('', 'Skin default', own) + ACCENTS.filter((a) => a[0] !== ownId).map(([id, name, dk, lt]) => sw(id, name, DARK[S.theme] ? dk : lt)).join('');
  }
  function ctlHTML(c) {
    if (c.wide && innerWidth < 640) return '';
    if (c.type === 'seg') return segHTML(c);
    const v = S[c.k], id = c.k;
    if (c.type === 'range') {
      return `<div class="ctl slider"><label for="sl-${id}">${c.label}</label><output id="out-${id}" for="sl-${id}">${c.fmt(v)}</output>` +
        `<input type="range" id="sl-${id}" data-k="${c.k}" min="${c.min}" max="${c.max}" step="${c.step}" value="${v}" style="--pct:${pct(c, v)}">${c.note ? `<p class="cnote">${c.note}</p>` : ''}</div>`;
    }
    if (c.type === 'switch') {
      const off = c.needs && !(c.needs in navigator);
      const sub = off ? 'Not available in this browser.' : c.sample ? `<span class="${c.sample[0]}">${c.sample[1]}</span>` : c.note || '';
      return `<button class="ctl swrow" role="switch" data-sw="${c.k}" aria-checked="${!off && !!v}"${off ? ' disabled' : ''}>` +
        `<span class="swl">${c.label}${sub ? `<small>${sub}</small>` : ''}</span><i class="sw" aria-hidden="true"></i></button>`;
    }
    if (c.type === 'themes') {
      return `<div class="ctl"><div class="clabel" id="lb-theme">Skin<em id="skinName">${skinName(S.theme)}</em></div><div class="themes" role="radiogroup" aria-labelledby="lb-theme">` + THEMES.map(([v, t, bg, fg, ac]) =>
        `<button role="radio" aria-checked="${S.theme === v}" data-theme-v="${v}" class="${S.theme === v ? 'on' : ''}"><span class="mini" style="--mb:${bg};--mi:${fg};--ma:${ac}" aria-hidden="true">Aa<i></i><i></i></span>${t}</button>`).join('') + '</div></div>';
    }
    if (c.type === 'accent') return `<div class="ctl"><div class="clabel" id="lb-acc">Accent</div><div class="accents" id="accRow" role="radiogroup" aria-labelledby="lb-acc">${accentHTML()}</div></div>`;
    return '';
  }
  function buildAa() {
    $('aaPrev').innerHTML = PREVIEW;
    const nn = (k) => String(k + 1).padStart(2, '0');
    $('aaNav').innerHTML = SECTIONS.map(([id, title], k) => `<button data-go-sec="${id}"${k === 0 ? ' aria-current="true"' : ''}><i aria-hidden="true">${nn(k)}</i>${title}</button>`).join('');
    $('aaTitle').textContent = SECTIONS[0][1];
    $('aaBody').innerHTML = SECTIONS.map(([id, title, ctls], k) => `<section class="aasec" data-sec="${id}" aria-labelledby="sec-${id}"><h3 id="sec-${id}"><b aria-hidden="true">${nn(k)}</b>${title}</h3>` +
      (id === 'turns' ? '<p class="cnote only-prose">Prose mode shows the text plain, without highlights.</p>' : '') +
      ctls.map(ctlHTML).join('') + '</section>').join('') +
      '<div class="aafoot"><button class="btn" id="btnReset">Reset to defaults</button></div>';
  }
  const aaScroll = document.querySelector('#sheet-aa .sbody');
  let spyHold = 0;
  function markSec(id) {
    $('aaNav').querySelectorAll('button').forEach((b) => { if (b.dataset.goSec === id) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    const sec = SECTIONS.find((x) => x[0] === id); if (sec) $('aaTitle').textContent = sec[1];
  }
  $('aaDone').addEventListener('click', () => closeSheet());
  aaScroll.addEventListener('scroll', () => {
    if (Date.now() < spyHold) return;
    const secs = Array.from($('aaBody').querySelectorAll('.aasec')); if (!secs.length) return;
    const top = aaScroll.getBoundingClientRect().top;
    let cur = secs[0];
    for (const sec of secs) if (sec.getBoundingClientRect().top - top <= 40) cur = sec;
    if (aaScroll.scrollTop + aaScroll.clientHeight >= aaScroll.scrollHeight - 4) cur = secs[secs.length - 1];
    markSec(cur.dataset.sec);
  }, { passive: true });
  $('aaNav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-go-sec]'); if (!b) return;
    const sec = $('aaBody').querySelector(`[data-sec="${b.dataset.goSec}"]`); if (!sec) return;
    spyHold = Date.now() + 800; markSec(b.dataset.goSec);
    aaScroll.scrollTo({ top: aaScroll.scrollTop + sec.getBoundingClientRect().top - aaScroll.getBoundingClientRect().top - 2, behavior: reduceMotion() ? 'auto' : 'smooth' });
  });
  const replaceS = (o) => { for (const k of Object.keys(DEFAULTS)) S[k] = clone(o[k]); };
  $('aaBody').addEventListener('click', (e) => {
    const seg = e.target.closest('.seg button');
    if (seg) {
      const key = seg.parentElement.dataset.key;
      seg.parentElement.querySelectorAll('button').forEach((b) => { b.classList.toggle('on', b === seg); b.setAttribute('aria-checked', b === seg); });
      S[key] = seg.dataset.v;
      applySettings(true); return;
    }
    const th = e.target.closest('[data-theme-v]');
    if (th) {
      S.theme = th.dataset.themeV;
      document.querySelectorAll('[data-theme-v]').forEach((b) => { b.classList.toggle('on', b === th); b.setAttribute('aria-checked', b === th); });
      $('accRow').innerHTML = accentHTML(); $('skinName').textContent = skinName(S.theme);
      applySettings(false); return;
    }
    const ac = e.target.closest('[data-acc]');
    if (ac) {
      if (ac.dataset.acc) S.accents[S.theme] = ac.dataset.acc; else delete S.accents[S.theme];
      $('accRow').innerHTML = accentHTML();
      applySettings(false); return;
    }
    const sw = e.target.closest('[data-sw]');
    if (sw && !sw.disabled) {
      const k = sw.dataset.sw; S[k] = !S[k]; sw.setAttribute('aria-checked', S[k]);
      applySettings(true); return;
    }
    if (e.target.closest('#btnReset')) {
      const before = clone(S);
      replaceS(DEFAULTS); applySettings(true); buildAa(); aaScroll.scrollTop = 0;
      toast('Settings reset to defaults', 'Undo', () => { replaceS(before); applySettings(true); if (openId === 'aa') buildAa(); });
    }
  });
  // A slider can report many times a frame, and every font-size or spacing step re-flows the whole
  // book. The value applies at once; the place to keep is read once at the start of a burst and the
  // book is put back there once per frame, so it re-flows at most once a frame.
  let slide = null; // the place mark of the current burst (or false: no book)
  $('aaBody').addEventListener('input', (e) => {
    const k = e.target.dataset.k; if (!k) return;
    const c = CONTROLS.find((x) => x.k === k), v = +e.target.value;
    e.target.style.setProperty('--pct', pct(c, v));
    $('out-' + k).textContent = c.fmt(v);
    S[k] = v;
    if (k === 'wpm') { applySettings(false); refreshBookHead(); return; }
    if (slide === null) {
      slide = placeMark();
      requestAnimationFrame(() => { const m = slide; slide = null; placeRestore(m); updateHeader(); });
    }
    applySettings(false, true);
  });
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---- Keep the screen on (Wake Lock API, where the browser has it) ----
     Held while a book is open and the page is visible; let go after 10 minutes without scrolling or
     tapping, so a phone put down on the bed still sleeps. Taken again on the next scroll or tap. */
  let wakeLock = null, wakeBusy = false, wakeIdle = null;
  const WAKE_IDLE_MS = 10 * 60 * 1000;
  function wakeRelease() { clearTimeout(wakeIdle); const w = wakeLock; wakeLock = null; if (w) w.release().catch(() => {}); }
  function wakePoke() {
    if (!S.wake || !('wakeLock' in navigator) || document.hidden || !state.book) return;
    clearTimeout(wakeIdle); wakeIdle = setTimeout(wakeRelease, WAKE_IDLE_MS);
    if (wakeLock || wakeBusy) return;
    wakeBusy = true;
    navigator.wakeLock.request('screen').then((w) => {
      wakeBusy = false;
      if (!S.wake || document.hidden) { w.release().catch(() => {}); return; }
      wakeLock = w; w.addEventListener('release', () => { if (wakeLock === w) wakeLock = null; });
    }).catch(() => { wakeBusy = false; });
  }
  function wakeSync() { if (S.wake) wakePoke(); else wakeRelease(); }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wakePoke(); });

  /* ================= State ================= */
  const state = {
    book: null, rec: null, clauses: [], headings: [], chapters: [], searchIndex: null,
    place: null, // { i, text, t }: the saved place, see Your place
    anns: [], annFilter: 'all', annColor: null, annQuery: '', annSort: kv.get('cs:annsort', 'book') === 'recent' ? 'recent' : 'book', chromeHidden: false, progScrollUntil: 0, returnTo: null, wordsBefore: [], totalWords: 0,
  };

  /* ================= Reading time ================= */
  // Counts active reading only, per book: cs:time:<id> (seconds) and cs:started:<id> (the first activity; 0 = the
  // book was already part-read before this was tracked). A second counts when the page is visible, no sheet is open,
  // and the reader scrolled or touched the page in the last idleMs.
  const TRACK = CS.tracking = { idleMs: 60000 };
  let acc = null, lastAct = 0, lastTick = Date.now(), accSince = 0;
  const numKv = (k) => { const v = kv.get(k, 0); return Number.isFinite(v) && v > 0 ? v : 0; };
  function trackBook(rec) {
    flushTime();
    const id = rec.id;
    let st = kv.get('cs:started:' + id, undefined);
    if (st === undefined) { // first time this book is seen with tracking: part-read already = start unknown
      const pos = kv.get('cs:pos:' + id, null);
      if (pos && !pos.top && pos.i > 0) { st = 0; kv.set('cs:started:' + id, 0); }
    }
    acc = { id, secs: numKv('cs:time:' + id), started: st !== undefined && st !== null, dirty: false };
    lastAct = 0;
  }
  function flushTime() { if (acc && acc.dirty) { kv.set('cs:time:' + acc.id, Math.round(acc.secs)); acc.dirty = false; } }
  function noteActivity() {
    if (!acc || document.hidden) return;
    lastAct = Date.now(); ensureStarted();
  }
  function ensureStarted() { if (acc && !acc.started) { acc.started = true; kv.set('cs:started:' + acc.id, Date.now()); } }
  setInterval(() => {
    const now = Date.now(), dt = Math.min(1.5, (now - lastTick) / 1000); lastTick = now;
    if (!acc || document.hidden || openId) return;
    if (now - lastAct >= TRACK.idleMs) return;
    acc.secs += dt; acc.dirty = true;
    if (++accSince >= 10) { accSince = 0; flushTime(); }
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { flushTime(); lastAct = 0; } });
  addEventListener('pagehide', flushTime);
  TRACK.flush = flushTime;
  TRACK.secs = () => (acc ? acc.secs : 0);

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

  // Minutes as "25 min" or "3 h 10 min".
  function fmtMin(m) {
    m = Math.max(1, Math.round(m));
    if (m < 60) return m + ' min';
    const h = Math.floor(m / 60), r = m % 60;
    return r ? `${h} h ${r} min` : `${h} h`;
  }
  function bookHeadHTML(book) {
    const n = book.chapters.length;
    return `<header class="book-head"><h1 class="t">${esc(book.title)}</h1>${book.author || book.part ? `<div class="m">${[book.author, book.part].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : ''}<div class="m">${[`${n} chapter${n === 1 ? '' : 's'}`, `~${fmtMin(book.words / wpm())} read`].map((x) => `<span>${x}</span>`).join('')}</div></header>`;
  }
  function renderBook(book) {
    let h = bookHeadHTML(book);
    const labelled = book.chapters.filter((c) => c.pre && c.pre.length).length > 1; // the book numbers its own chapters
    book.chapters.forEach((ch, k) => {
      h += `<section class="chapter" id="ch-${k}" data-ch="${k}" data-words="${ch.words}">`;
      const kick = ch.pre && ch.pre.length ? ch.pre.map(esc).join(' · ') : labelled ? '' : `Chapter ${k + 1}`;
      if (ch.heading) h += `<h1 id="${ch.heading.id}" data-ch="${k}">${kick ? `<span class="kicker">${kick}</span>` : ''}${ch.heading.html}</h1>`;
      else h += `<h1 id="${ch.id}" data-ch="${k}"><span class="kicker">Opening</span>${esc(ch.title)}</h1>`;
      // Under the title: how much there is (sections, or words) and how long it takes.
      const nsec = ch.toc ? ch.toc.length : 0;
      h += `<div class="chrule"><span>${nsec > 1 ? nsec + ' sections' : (ch.words || 0).toLocaleString('en') + ' words'}</span><span>${fmtMin((ch.words || 0) / wpm())}</span></div>`;
      for (const b of ch.blocks) {
        if (b.type === 'group') h += renderGroup(b);
        else if (b.type === 'h') h += `<h${b.level} id="${b.id}" data-ch="${k}">${b.html}</h${b.level}>`;
        else if (b.type === 'hr') h += '<hr>';
        else if (b.type === 'code') h += `<pre>${esc(b.text)}</pre>`;
        else if (b.type === 'inset') h += '<div class="inset">';
        else if (b.type === 'insetEnd') h += '</div>';
      }
      const prev = book.chapters[k - 1], next = book.chapters[k + 1];
      h += `<nav class="chapnav"><button class="prev" data-go="${k - 1}" ${prev ? '' : 'disabled'}><small>‹ Previous</small><span>${prev ? esc(prev.title) : ''}</span></button>` +
        `<button class="next" data-go="${k + 1}" ${next ? '' : 'disabled'}><small>Next ›</small><span>${next ? esc(next.title) : ''}</span></button></nav>`;
      h += '</section>';
    });
    return h + '<section class="endcard" id="endcard" aria-label="End of the book"></section>';
  }

  function showEmpty() {
    flushTime(); acc = null;
    state.book = null; state.rec = null; state.clauses = []; state.headings = []; state.chapters = []; state.anns = []; state.place = null; paintPlace();
    hideBar();
    $('book').innerHTML = '<div class="empty"><div class="ei" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4.5 4.5v15M8.5 4.5v15M4.5 4.5h4M4.5 19.5h4"/><path d="M12.4 5.6l3-.8 3.9 14.5-3 .8z"/></svg></div><b>Your shelf is empty</b>Add Codeshape <code>.md</code> files to start reading,<br>or bring back the sample chapter.<div class="row"><button class="btn primary" id="emptyAdd"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Add .md files</button><button class="btn" id="emptySample">Restore sample</button></div></div>';
    $('hSec').textContent = 'No book open'; $('hProg').textContent = ''; $('top').style.setProperty('--p', 0); lastP = '';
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
    const tmp = document.createElement('div'); tmp.innerHTML = bookHeadHTML(state.book);
    head.replaceWith(tmp.firstElementChild);
    document.title = state.book.title + ' · Codeshape';
    lastHead = ''; lastProg = ''; updateHeader();
  }
  let headObserver = null;
  // edit: { oldTexts } when the open book's own text was just edited: its annotations are found again
  // by their text before they are painted (see reanchor), and edit.lost counts those that weren't.
  // Bump when the parser starts reading the same text as different clauses (v2: prose in ``` fences).
  const PARSER_V = 2;
  // A book first opened since such a change: work out its clause texts under the old reading, so its
  // pins, highlights and notes can be found again exactly as after an edit (see reanchor).
  function parserUpgrade(rec) {
    if (rec.parserV === PARSER_V) return null;
    let edit = null;
    if (/^\s*(```|~~~)/m.test(rec.md || '')) {
      try {
        const old = CS.parse(rec.md, rec.filename, { proseFences: false });
        const tmp = document.createElement('div'); tmp.innerHTML = renderBook(old);
        const oldTexts = Array.from(tmp.querySelectorAll('.cl')).map(M.clauseText);
        if (oldTexts.length !== CS.parse(rec.md, rec.filename).clauses) edit = { oldTexts, quiet: true };
      } catch (e) { console.warn(e); }
    }
    rec.parserV = PARSER_V;
    CS.books.get(rec.id).then((b) => { if (b) { b.parserV = PARSER_V; return CS.books.put(b); } }).catch(() => {});
    return edit;
  }
  function openBook(rec, edit) {
    if (!rec) return showEmpty();
    if (!edit) edit = parserUpgrade(rec) || undefined;
    const book = CS.parse(rec.md, rec.filename);
    applyNames(book, rec);
    state.book = book; state.rec = rec; state.searchIndex = null; state.returnTo = null;
    trackBook(rec);
    lastHead = ''; lastProg = ''; // new book: always rewrite the header
    $('book').innerHTML = renderBook(book);
    state.clauses = Array.from(document.querySelectorAll('#book .cl'));
    state.headings = Array.from(document.querySelectorAll('#book .chapter h1, #book .chapter h2, #book .chapter h3'));
    state.chapters = Array.from(document.querySelectorAll('#book .chapter'));
    // Words before each chapter, for whole-book progress.
    let acc = 0; state.wordsBefore = book.chapters.map((c) => { const b = acc; acc += c.words || 0; return b; }); state.totalWords = acc;
    const ctx = edit ? reanchor(rec.id, edit) : null;
    // Highlights and notes are painted into the fresh page; an anchor the text moved under is saved again.
    hideBar(); closeNote();
    state.anns = loadAnns(rec.id);
    const migrated = migratePins(rec.id, ctx);
    if (M.paint(state.clauses, state.anns, null, ctx) || migrated) saveAnns();
    state.place = loadPlace(rec.id); paintPlace();
    if (migrated) setTimeout(() => toast(`Your ${migrated === 1 ? 'pin is' : migrated + ' pins are'} now line highlight${migrated === 1 ? '' : 's'}`, '', null, 4200), 600);
    if (edit) edit.lost = state.anns.filter((a) => a.orphan).length;
    if (edit && edit.quiet && edit.lost) setTimeout(() => toast(`${edit.lost} annotation${edit.lost === 1 ? '' : 's'} could not be found after an update`), 400);
    kv.set('cs:last', rec.id); kv.set('cs:opened:' + rec.id, Date.now());
    paintEndCard();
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
      wakePoke();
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

  // Keep the reader's place across a change of layout (font, spacing, mode): note the clause at the
  // reading line and where it sits on screen, then scroll so it sits there again. Measuring and
  // restoring against the same point means repeated changes never creep, whatever the header does.
  function placeMark() {
    if (!state.book) return false;
    const i = topClause(); const el = state.clauses[i];
    return el ? { el, y: el.getBoundingClientRect().top } : false;
  }
  function placeRestore(m) {
    if (!m || !m.el.isConnected) return;
    const d = m.el.getBoundingClientRect().top - m.y;
    if (Math.abs(d) >= 1) { state.progScrollUntil = Date.now() + 300; scroller.scrollTop += d; }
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

  // Where the reader is: chapter index, progress through it (pc) and through the book by words (pb).
  function progressNow() {
    if (!state.book || !state.chapters.length) return null;
    const line = readLine(), ci = Math.max(0, lastAbove(state.chapters, line + 40));
    const chEl = state.chapters[ci], ch = state.book.chapters[ci];
    if (!chEl || !ch) return null;
    const r = chEl.getBoundingClientRect();
    const span = Math.max(1, r.height - (scroller.clientHeight - line));
    const pc = Math.min(1, Math.max(0, (line - r.top) / span));
    const pb = state.totalWords > 0 ? Math.min(1, (state.wordsBefore[ci] + ch.words * pc) / state.totalWords) : pc;
    return { ci, pc, pb, leftBook: state.totalWords * (1 - pb), leftCh: ch.words * (1 - pc) };
  }
  const nn = (k) => String(k).padStart(2, '0');
  // "6 h 28 min" as display figures: 6h 28m.
  function hmHTML(min) {
    min = Math.max(0, Math.round(min));
    const h = Math.floor(min / 60), m = min % 60;
    return h ? `${h}<i>h</i>${m ? ` ${m}<i>m</i>` : ''}` : `${Math.max(1, m)}<i>min</i>`;
  }
  let lastHead = '', lastP = '', lastProg = '';
  function updateHeader() {
    if (!state.book) return;
    layRibbon();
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
      if (h.tagName === 'H2') { sec = sec || h.textContent; break; }
    }
    const key = ci + '|' + sec;
    if (key !== lastHead) {
      lastHead = key;
      // The most specific place only; the chapter, time left and the rest are one tap away, in Contents.
      $('hSec').textContent = sec || ch.title;
    }
    const r = chEl.getBoundingClientRect();
    const span = Math.max(1, r.height - (scroller.clientHeight - line));
    const pc = Math.min(1, Math.max(0, (line - r.top) / span));
    // Progress through the chapter, or through the whole book (by words).
    const whole = S.prog === 'book' && state.totalWords > 0;
    const p = whole ? Math.min(1, (state.wordsBefore[ci] + ch.words * pc) / state.totalWords) : pc;
    // Runs on every scroll frame: touch the DOM only when something visible changed.
    const pv = p.toFixed(3);
    if (pv !== lastP) { lastP = pv; $('top').style.setProperty('--p', pv); }
    const prog = p >= 0.995 ? 'Done' : Math.round(p * 100) + '%';
    if (prog !== lastProg) { lastProg = prog; $('hProg').textContent = prog; }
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
    // A long smooth jump (Contents, search, a pin) can outlast its grace period: while it keeps
    // moving, keep treating it as ours so it doesn't hide the bars halfway.
    if (Date.now() < state.progScrollUntil) state.progScrollUntil = Math.max(state.progScrollUntil, Date.now() + 150);
    if (S.autohide && !document.body.classList.contains('sheet-open') && Date.now() > state.progScrollUntil) {
      if (dy > 6 && y > 80) setChrome(false);
      else if (dy < -6) setChrome(true);
    }
    if (y + scroller.clientHeight >= scroller.scrollHeight - 30) setChrome(true);
    lastY = y;
    if (Date.now() > state.progScrollUntil) noteActivity();
    updateHeader();
    savePosSoon();
    if (bar.mode) placeBar();
    wakePoke();
  }
  scroller.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  addEventListener('resize', () => updateHeader());

  /* ================= Taps ================= */
  // Single tap: bars (or page turns). Double-tap a clause: save your place there (again: clear it).
  // Swipe across a clause: highlight it (see Swipes). Press and hold: the system's own text selection, which leads to the highlight bar. Tap a highlight:
  // its bar (colour, note, copy, extend, remove).
  const reader = scroller;
  let press = null, lastTap = { t: 0, x: 0, y: 0, cl: null }, tapTimer = null;
  reader.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    press = { x: e.clientX, y: e.clientY, cl: e.target.closest('.cl'), moved: false };
  });
  reader.addEventListener('pointermove', (e) => {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) press.moved = true;
  });
  reader.addEventListener('pointercancel', () => { press = null; });
  reader.addEventListener('pointerup', (e) => {
    if (!press) return;
    const p = press; press = null;
    if (p.moved) return;
    if (e.target.closest('a, button, input, summary, .chapnav')) return;
    const mk = e.target.closest('mark.hl'), lh = !mk && e.target.closest('.cl.lh');
    const sel = window.getSelection();
    const now = Date.now();
    // Second tap on the same clause: save your place there (checked first, so it works even when
    // the first tap has already opened a highlight's bar).
    if (p.cl && lastTap.cl === p.cl && now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
      clearTimeout(tapTimer); lastTap = { t: 0, cl: null };
      hideBar();
      if (sel) sel.removeAllRanges();
      togglePlace(+p.cl.dataset.i);
      return;
    }
    // A tap while a highlight's bar is open closes it (and does nothing else unless it hits a highlight).
    if (bar.mode === 'hl') { hideBar(); if (!mk && !lh) { lastTap = { t: 0, cl: null }; return; } }
    if (sel && String(sel).length > 1 && !p.cl) return;
    if (sel && String(sel).length > 1) return; // user is selecting text
    lastTap = { t: now, x: e.clientX, y: e.clientY, cl: p.cl };
    clearTimeout(tapTimer);
    // Wait out a possible double-tap on a clause. A side tap away from any clause turns the
    // page at once, so quick taps there turn several pages.
    const zone = tapZone(e.clientX);
    if (mk || lh) { const id = mk ? mk.dataset.h : lh.dataset.lh; tapTimer = setTimeout(() => showHlBar(id), 280); return; }
    tapTimer = setTimeout(() => (zone ? turnPage(zone) : setChrome(state.chromeHidden)), zone && !p.cl ? 0 : 280);
  });
  reader.addEventListener('pointerdown', () => { wakePoke(); noteActivity(); }, { passive: true });
  // "Turns pages": left third back, right third forward, middle shows / hides the bars.
  function tapZone(x) {
    if (S.taps !== 'pages') return 0;
    const f = x / Math.max(1, innerWidth);
    return f < 0.3 ? -1 : f > 0.7 ? 1 : 0;
  }
  // Scroll by a screen, keeping a line and a half of overlap so the eye can find its place.
  // The bars hide first, so the page is measured without them.
  function turnPage(dir) {
    if (!state.book) return;
    setChrome(false);
    const lineH = S.fs * S.lh;
    const step = Math.max(120, scroller.clientHeight - $('sbar').offsetHeight - lineH * 2.5);
    state.progScrollUntil = Date.now() + 700;
    scroller.scrollBy({ top: dir * step, behavior: reduceMotion() ? 'auto' : 'smooth' });
  }
  reader.addEventListener('dblclick', (e) => { if (e.target.closest('.cl')) e.preventDefault(); });

  reader.addEventListener('click', (e) => {
    const nm = e.target.closest('.nm');
    if (nm) { e.preventDefault(); clearTimeout(tapTimer); openNote({ id: nm.dataset.h }); return; }
    if (e.target.closest('#endFinish, #endReview') && state.rec) { clearTimeout(tapTimer); openFinish(state.rec.id, 'end'); return; }
    const go = e.target.closest('.chapnav button');
    if (go && !go.disabled) { const ch = state.chapters[+go.dataset.go]; if (ch) { state.progScrollUntil = Date.now() + 900; ch.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }
  });

  /* ================= Line highlights ================= */
  // Swipe across a clause to highlight all of it, swipe back to wipe it off. A line highlight is an ordinary
  // annotation with line: true (see js/marks.js), so it has a colour, an optional note, and can be stretched
  // over neighbouring clauses. The colour is the last one used.
  const M = CS.marks;
  const colorOk = (c) => M.COLORS.some((x) => x[0] === c);
  M.setNames(kv.get('cs:colornames', {}));
  let lastColor = kv.get('cs:hlcolor', 'yellow'); if (!colorOk(lastColor)) lastColor = 'yellow';
  function useColor(c) { if (c && colorOk(c) && c !== lastColor) { lastColor = c; kv.set('cs:hlcolor', c); } }
  const clauseLen = (i) => M.clauseText(state.clauses[i]).length;
  const lineAt = (i) => state.anns.filter((a) => a.line && !a.orphan && a.s.i <= i && i <= a.e.i).sort((x, y) => y.t - x.t)[0];
  // Highlight clauses si..ei. Starting on a line that is highlighted already stretches that highlight; others of
  // the same colour that end up inside, and have no note, become part of it.
  function inkLines(si, ei, from) {
    let a = lineAt(from);
    if (a) {
      if (a.s.i <= si && ei <= a.e.i) return;
      si = Math.min(si, a.s.i); ei = Math.max(ei, a.e.i);
    } else a = { id: newId(), c: lastColor, note: '', line: true };
    const e = { i: ei, o: clauseLen(ei) }, text = M.quote(state.clauses, { i: si, o: 0 }, e);
    if (!text) return;
    changeAnns((anns) => anns.filter((x) => x.id !== a.id && !(x.line && !x.orphan && !x.note && x.c === a.c && si <= x.s.i && x.e.i <= ei))
      .concat(Object.assign({}, a, { s: { i: si, o: 0 }, e, text, t: Date.now() })));
    toast('Highlighted', 'Edit', () => showHlBar(a.id), 4500);
  }
  // Wipe clauses si..ei clean: a line highlight keeps the lines outside them, and highlighted words inside them go.
  function wipeLines(si, ei) {
    let notes = 0;
    const undo = changeAnns((anns) => anns.flatMap((a) => {
      if (a.orphan || !a.c || a.e.i < si || a.s.i > ei) return [a];
      if (!a.line) { if (a.s.i < si || a.e.i > ei) return [a]; if (a.note) notes++; return []; }
      const runs = M.cut(a.s.i, a.e.i, si, ei);
      if (!runs.length && a.note) notes++;
      return runs.map(([x, y], k) => {
        const s = { i: x, o: 0 }, e = { i: y, o: clauseLen(y) };
        return Object.assign({}, a, { s, e, text: M.quote(state.clauses, s, e) }, k ? { id: newId(), note: '' } : {});
      });
    }));
    toast(notes ? 'Highlight and note removed' : 'Highlight removed', 'Undo', undo);
  }

  /* ---- Swipes: across a line like a marker pen. Right inks it, left wipes it off; sliding up or down before letting
     go takes more lines. Up and down is scrolling, the screen's edges are iOS's, and a finger that rests first is
     selecting text, so a swipe has to set off sideways, soon, and away from the edges. ---- */
  const SWIPE_FULL = 150; // how far the finger travels to ink a whole line; half of it is enough to count
  let sw = null;
  const clauseAt = (x, y) => { const c = document.elementsFromPoint(x, y).map((n) => n.closest && n.closest('#book .cl')).find(Boolean); return c ? +c.dataset.i : -1; };
  const hasInk = (i) => !!lineAt(i) || state.anns.some((a) => a.c && !a.line && !a.orphan && a.s.i === i && a.e.i === i);
  // Show clause i with a share k of its ink drawn, without saving anything.
  function drawInk(i, k, go) {
    const cl = state.clauses[i], a = lineAt(i);
    if (a || sw.dir > 0) {
      if (!a) cl.classList.add('lh', 'lh-' + sw.color);
      const w = M.inkOn(cl);
      if (go) { if (!w.style.getPropertyValue('--k')) { w.style.setProperty('--k', a ? '100%' : '0%'); void w.offsetWidth; } }
      w.classList.toggle('go', !!go);
      w.style.setProperty('--k', k * 100 + '%');
    }
    cl.classList.toggle('wipe', sw.dir < 0 && k < 0.5);
  }
  const plainInk = (idx) => { for (const i of idx) if (state.clauses[i]) state.clauses[i].classList.remove('wipe'); M.paint(state.clauses, state.anns, idx); };
  function swipeTo(x, y) {
    sw.k = Math.max(0, Math.min(1, (x - sw.x) * sw.dir / SWIPE_FULL));
    const at = sw.k < 1 ? -1 : clauseAt(innerWidth / 2, y);
    if (at >= 0) sw.to = at;
    const lo = Math.min(sw.i, sw.to), hi = Math.max(sw.i, sw.to), on = sw.dir > 0;
    for (const i of sw.set) if (i < lo || i > hi) { sw.set.delete(i); sw.off.add(i); drawInk(i, on && !lineAt(i) ? 0 : 1, true); }
    for (let i = lo; i <= hi; i++) {
      if (on ? lineAt(i) : !hasInk(i)) continue;
      if (i === sw.i) { sw.set.add(i); drawInk(i, on ? sw.k : 1 - sw.k); }
      else if (!sw.set.has(i)) { sw.set.add(i); sw.off.delete(i); drawInk(i, on ? 1 : 0, true); }
    }
  }
  function swipeEnd(done) {
    const s = sw; if (!s) return;
    if (!s.on) { sw = null; return; }
    const lo = Math.min(s.i, s.to), hi = Math.max(s.i, s.to), yes = done && s.k >= 0.5, all = new Set([...s.set, ...s.off]);
    // Let the ink run to its end (or back), then paint what is saved.
    for (const i of s.set) drawInk(i, yes === s.dir > 0 ? 1 : 0, true);
    sw = null;
    const book = state.book;
    setTimeout(() => {
      if (state.book !== book) return;
      plainInk(all);
      if (!yes) return;
      if (s.dir > 0) inkLines(lo, hi, s.i); else wipeLines(lo, hi);
    }, reduceMotion() ? 0 : 280);
  }
  reader.addEventListener('touchstart', (e) => {
    if (sw) swipeEnd(false);
    const t = e.touches[0], s = getSelection();
    if (e.touches.length > 1 || !state.rec || (s && !s.isCollapsed) || t.clientX < 26 || t.clientX > innerWidth - 16) return;
    const cl = e.target.closest && e.target.closest('.cl');
    if (cl && cl.dataset.i != null) sw = { on: false, x: t.clientX, y: t.clientY, t: Date.now(), i: +cl.dataset.i, to: +cl.dataset.i, k: 0, set: new Set(), off: new Set(), color: lastColor };
  }, { passive: true });
  reader.addEventListener('touchmove', (e) => {
    if (!sw) return;
    const t = e.touches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y;
    if (!sw.on) {
      if (Math.hypot(dx, dy) < 10) return;
      if (Math.abs(dx) < 1.7 * Math.abs(dy) || Date.now() - sw.t > 450 || !e.cancelable || (dx < 0 && !hasInk(sw.i))) { sw = null; return; }
      sw.on = true; sw.dir = dx > 0 ? 1 : -1; sw.x += 10 * sw.dir;
      clearTimeout(tapTimer); hideBar();
    }
    e.preventDefault();
    swipeTo(t.clientX, t.clientY);
  }, { passive: false });
  reader.addEventListener('touchend', () => swipeEnd(true));
  reader.addEventListener('touchcancel', () => swipeEnd(false));

  /* ================= Your place ================= */
  // Double-tap a clause to save your place there: one per book, kept under cs:place:<id> as { i, text, t }, or null
  // once cleared. It is not a highlight and is not listed with them. (cs:pos:<id> is the scroll position, saved by itself.)
  const placeKey = (id) => 'cs:place:' + id;
  function loadPlace(id) {
    const p = kv.get(placeKey(id), undefined);
    // Before this was kept on its own, the newest line highlight was the place.
    if (p === undefined) {
      const a = state.anns.filter((x) => x.line && !x.orphan).sort((x, y) => y.t - x.t)[0];
      return a ? { i: a.s.i, text: M.clauseText(state.clauses[a.s.i]), t: a.t } : null;
    }
    if (!p || !Number.isInteger(p.i) || p.i < 0 || typeof p.text !== 'string') return null;
    const cl = state.clauses[p.i];
    if (cl && M.clauseText(cl) === p.text) return p;
    const i = M.findClause(state.clauses.map(M.clauseText), p.text, p.i);
    return i >= 0 ? Object.assign(p, { i }) : cl ? p : null;
  }
  function setPlace(p) { state.place = p; if (state.rec) kv.set(placeKey(state.rec.id), p); paintPlace(); }
  function togglePlace(i) {
    if (!state.rec || !state.clauses[i]) return;
    if (navigator.vibrate) navigator.vibrate(12);
    const was = state.place, id = state.rec.id, undo = () => { if (state.rec && state.rec.id === id) setPlace(was); };
    ribbon.classList.add('drop'); setTimeout(() => ribbon.classList.remove('drop'), 600);
    if (was && was.i === i) { setPlace(null); toast('Place cleared', 'Undo', undo); return; }
    setPlace({ i, text: M.clauseText(state.clauses[i]), t: Date.now() });
    if (was) toast('Place moved here', 'Undo', undo); else toast('Place saved');
  }
  const ribbon = $('ribbon');
  function paintPlace() {
    $('btnStop').classList.toggle('has', !!(state.place && state.clauses[state.place.i]));
    layRibbon();
  }
  // The thread: a line under each row of the saved clause's words, the last one running on to the ribbon. It is
  // measured from the page, and drawn again only when the rows have moved (another font, size, mode or place).
  let threadKey = '';
  function layThread(cl, book, ribbonX) {
    let box = $('thread');
    if (!cl) { if (box) box.remove(); threadKey = ''; return; }
    const range = document.createRange(), pn = cl.querySelector('.pn'), rows = [];
    range.selectNodeContents(cl); if (pn) range.setStartAfter(pn);
    for (const q of range.getClientRects()) {
      if (q.width < 1) continue;
      const row = rows.find((w) => Math.abs(w.y - q.bottom) < S.fs * 0.5);
      if (row) { row.l = Math.min(row.l, q.left); row.r = Math.max(row.r, q.right); row.y = Math.max(row.y, q.bottom); } else rows.push({ l: q.left, r: q.right, y: q.bottom });
    }
    // In Prose the next sentence follows on the same row, so the thread stops with the words.
    if (rows.length && S.mode !== 'prose') rows[rows.length - 1].r = ribbonX + 2;
    const bars = rows.map((w, k) => `<i style="left:${Math.round(w.l - book.left)}px;width:${Math.round(w.r - w.l)}px;top:${Math.round((w.y - book.top - 0.5) * 2) / 2}px;--n:${rows.length - 1 - k}"></i>`).join('');
    if (box && bars === threadKey) return;
    if (!box) { box = document.createElement('div'); box.id = 'thread'; box.setAttribute('aria-hidden', 'true'); $('book').appendChild(box); }
    box.className = ribbon.classList.contains('drop') ? 'new' : '';
    box.innerHTML = threadKey = bars;
  }
  // The ribbon ends at the saved line, or just under the clock once that line has scrolled off the top. While the
  // line is still below the screen there is nothing to hang from, so it waits out of sight.
  function layRibbon() {
    const cl = state.place && state.clauses[state.place.i], h = scroller.clientHeight, len = ribbon.offsetHeight;
    if (!cl) { layThread(null); ribbon.classList.remove('on'); ribbon.style.transform = `translate(${ribbon.dataset.x || 0}px, ${-len}px)`; $('ribbonTap').hidden = true; return; }
    const r = cl.getBoundingClientRect(), b = $('book').getBoundingClientRect(), pad = parseFloat(getComputedStyle($('book')).paddingRight);
    const w = Math.max(5, Math.min(12, S.margin / 2)), x = b.right - pad + (S.margin - w) / 2, min = $('top').offsetHeight, end = Math.round(r.bottom + 4), past = end < min;
    ribbon.dataset.x = x; ribbon.style.setProperty('--rw', w + 'px');
    ribbon.style.transform = `translate(${x}px, ${Math.max(min, end) - len}px)`;
    layThread(cl, b, x);
    ribbon.classList.toggle('on', r.top < h);
    $('ribbonTap').hidden = !past;
  }
  $('ribbonTap').addEventListener('click', () => { if (state.place) jumpWithReturn(state.place.i); });
  if ('ResizeObserver' in window) new ResizeObserver(() => layRibbon()).observe($('book'));

  // Pins from earlier versions become line highlights (the same clause, in the marker colour), once; the
  // old list is kept under cs:pins-old:<id>. A pin whose clause is gone keeps its text and shows up as
  // "could not be found" in the list, like any other annotation.
  function migratePins(id, ctx) {
    const pins = kv.get('cs:pins:' + id, []);
    if (!Array.isArray(pins) || !pins.length) return 0;
    let n = 0;
    for (const p of pins) {
      if (!p || !Number.isInteger(p.i) || p.i < 0 || typeof p.text !== 'string') continue;
      const cl = state.clauses[p.i], mine = cl && !p.orphan ? M.clauseText(cl) : null;
      const ok = mine != null && M.quote(state.clauses, { i: p.i, o: 0 }, { i: p.i, o: mine.length }) === p.text.replace(/\s+/g, ' ').trim();
      const o = ok ? mine.length : p.text.length;
      if (state.anns.some((a) => a.line && a.s.i === p.i && a.e.i === p.i)) continue;
      const a = { id: newId(), s: { i: p.i, o: 0 }, e: { i: p.i, o }, text: ok ? M.quote(state.clauses, { i: p.i, o: 0 }, { i: p.i, o }) : p.text.replace(/\s+/g, ' ').trim(), c: 'marker', note: '', t: p.t || Date.now(), line: true };
      if (!ok && ctx && ctx.lost) ctx.lost.add(a.id);
      state.anns.push(a); n++;
    }
    kv.set('cs:pins-old:' + id, pins); kv.set('cs:pins:' + id, []);
    if (n) saveAnns();
    return n;
  }

  /* ================= Highlights & notes ================= */
  const annKey = (id) => 'cs:hl:' + id;
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const swatch = (c) => (M.COLORS.find((x) => x[0] === c) || [])[2] || '';
  function loadAnns(id) {
    const raw = kv.get(annKey(id), []);
    const okPt = (p) => p && Number.isInteger(p.i) && Number.isInteger(p.o) && p.i >= 0 && p.o >= 0;
    return (Array.isArray(raw) ? raw : []).filter((a) => a && a.id && okPt(a.s) && okPt(a.e) && typeof a.text === 'string');
  }
  function saveAnns() { if (state.rec) kv.set(annKey(state.rec.id), state.anns.map(({ orphan, ...a }) => a)); }
  const findAnn = (id) => state.anns.find((a) => a.id === id);
  // Paint again just the clauses these annotations (old and new versions) touch.
  function repaint(...anns) {
    const idx = new Set(); for (const a of anns) for (const i of M.span(a)) idx.add(i);
    if (M.paint(state.clauses, state.anns, idx)) saveAnns();
  }
  // Replace the annotations with fn(annotations), several at once; returns what puts them back as they were.
  function changeAnns(fn) {
    const id = state.rec.id, before = state.anns, set = (from, to) => { state.anns = to; saveAnns(); repaint(...from.filter((a) => !to.includes(a)), ...to.filter((a) => !from.includes(a))); refreshAnnSheet(); };
    set(before, fn(before));
    return () => { if (state.rec && state.rec.id === id) set(state.anns, before); };
  }
  function addAnn(a) { state.anns.push(a); saveAnns(); repaint(a); refreshAnnSheet(); }
  function updateAnn(id, fn) {
    const a = findAnn(id); if (!a) return;
    const before = clone(a); fn(a); a.t = Date.now(); saveAnns(); repaint(before, a); refreshAnnSheet();
  }
  function removeAnn(id, msg) {
    const at = state.anns.findIndex((a) => a.id === id); if (at < 0) return;
    const [gone] = state.anns.splice(at, 1);
    saveAnns(); repaint(gone); refreshAnnSheet();
    toast(msg || (gone.c ? 'Highlight removed' : 'Note deleted'), 'Undo', () => { if (!findAnn(gone.id)) addAnn(gone); });
  }
  function refreshAnnSheet() { if (openId === 'pins') buildAnns(); }
  // A line highlight over clauses si..ei (whole clauses). Repaints; saving is the caller's job (a drag saves once, at its end).
  function setLines(a, si, ei) {
    const last = state.clauses.length - 1;
    si = Math.max(0, Math.min(si, last)); ei = Math.max(si, Math.min(ei, last));
    const before = clone(a);
    a.s = { i: si, o: 0 }; a.e = { i: ei, o: clauseLen(ei) };
    a.text = M.quote(state.clauses, a.s, a.e); a.t = Date.now();
    repaint(before, a);
  }

  /* ---- The highlight bar: shown under a text selection, or over a highlight that was tapped ---- */
  // It sits below the selection where there is room, so the iOS edit menu (above it) stays clear.
  // Over a line highlight it also has Extend up / down, and two handles appear on the block's edges.
  const bar = { el: $('selbar'), mode: null, sel: null, id: null };
  const BAR_ICONS = {
    note: M.NOTE_SVG,
    copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/></svg>',
    del: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l1 12.5h9l1-12.5"/></svg>',
    up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V6M6.5 11.5L12 6l5.5 5.5"/></svg>',
    down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v13M6.5 12.5L12 18l5.5-5.5"/></svg>',
    line: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="8" width="16" height="8" rx="2.5"/></svg>',
  };
  function barHTML(a) {
    const cur = a ? a.c : null;
    const colors = M.COLORS.map(([c, name, hex]) => `<button class="swb" data-color="${c}" aria-label="${esc(M.colorName(c))}" title="${esc(M.colorName(c))}" aria-pressed="${cur === c}" style="--c:${hex}"><i></i></button>`).join('');
    const main = colors + '<span class="sep" aria-hidden="true"></span>' +
      `<button data-act="note" aria-label="Note">${BAR_ICONS.note}</button><button data-act="copy" aria-label="Copy">${BAR_ICONS.copy}</button>`;
    if (!a) return `<div class="brow">${main}</div>`;
    const n = a.line ? a.e.i - a.s.i + 1 : 0;
    const cap = `<div class="cap" style="--c:${swatch(a.c) || 'var(--faint)'}"><i></i><span>${a.c ? esc(M.colorName(a.c)) : 'Note'}</span><em>${a.line ? n + (n === 1 ? ' line' : ' lines') : 'Highlight'}</em></div>`;
    const r2 = (a.line
      ? `<button data-act="up" class="lbl" aria-label="Extend up one line">${BAR_ICONS.up}<span>Up</span></button><button data-act="down" class="lbl" aria-label="Extend down one line">${BAR_ICONS.down}<span>Down</span></button>`
      : `<button data-act="whole" class="lbl" aria-label="Highlight the whole line">${BAR_ICONS.line}<span>Whole line</span></button>`) +
      `<button data-act="del" class="del" aria-label="Remove highlight">${BAR_ICONS.del}</button>`;
    return cap + `<div class="brow">${main}</div><div class="brow r2">${r2}</div>`;
  }
  function barRects() {
    if (bar.mode === 'hl') return M.rects(document, bar.id);
    const sel = getSelection();
    return sel && sel.rangeCount && !sel.isCollapsed ? Array.from(sel.getRangeAt(0).getClientRects()).filter((r) => r.width || r.height) : [];
  }
  function placeBar() {
    if (!bar.mode) return;
    const rs = barRects(); if (!rs.length) { hideBar(); return; }
    const el = bar.el, bw = el.offsetWidth, bh = el.offsetHeight;
    const first = rs[0], last = rs[rs.length - 1];
    const a = bar.mode === 'hl' ? findAnn(bar.id) : null, lineMode = !!(a && a.line);
    const gap = lineMode ? 34 : 16; // line highlights have handles at their edges: keep clear of them
    const topMin = (state.chromeHidden ? $('sbar').offsetHeight : $('top').getBoundingClientRect().bottom) + 8;
    const pill = $('pill').getBoundingClientRect();
    const botMax = (state.chromeHidden ? scroller.clientHeight - 16 : pill.top - 10);
    let y = last.bottom + gap;
    if (y + bh > botMax) y = first.top - bh - gap;
    y = Math.max(topMin, Math.min(y, botMax - bh));
    const cx = (bar.mode === 'sel' ? last.left + last.width / 2 : (first.left + last.right) / 2);
    const x = Math.max(8, Math.min(innerWidth - bw - 8, cx - bw / 2));
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    // The little pointer aims at the selection; it flips to the bottom edge when the bar sits above it.
    el.classList.toggle('above', y + bh <= first.top);
    el.style.setProperty('--ax', Math.round(Math.max(18, Math.min(bw - 18, cx - x))) + 'px');
    placeHandles(a);
  }
  function showBar(mode, data) {
    bar.mode = mode; bar.sel = mode === 'sel' ? data : null; bar.id = mode === 'hl' ? data : null;
    const a = mode === 'hl' ? findAnn(data) : null;
    bar.el.innerHTML = barHTML(a);
    bar.el.classList.add('show');
    placeBar();
  }
  function hideBar() { bar.mode = null; bar.sel = null; bar.id = null; bar.el.classList.remove('show'); $('lhandles').classList.remove('show'); }
  function showHlBar(id) { if (findAnn(id)) showBar('hl', id); }

  /* ---- Handles on a line highlight: drag one to stretch the block clause by clause ---- */
  const handles = $('lhandles');
  function placeHandles(a) {
    if (!a || !a.line || bar.mode !== 'hl') { handles.classList.remove('show'); return; }
    const rs = M.rects(document, a.id).filter((r) => r.width && r.height);
    if (!rs.length) { handles.classList.remove('show'); return; }
    const first = rs[0], last = rs[rs.length - 1];
    const pos = (btn, x, y) => { btn.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`; };
    const hs = handles.querySelectorAll('button');
    pos(hs[0], Math.max(14, first.left - 4), first.top - 9);
    pos(hs[1], Math.min(innerWidth - 14, last.right + 4), last.bottom + 9);
    handles.classList.add('show');
  }
  let drag = null;
  handles.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button'); if (!b || !bar.id) return;
    const a = findAnn(bar.id); if (!a || !a.line) return;
    e.preventDefault(); e.stopPropagation();
    try { b.setPointerCapture(e.pointerId); } catch {}
    drag = { id: a.id, end: b.dataset.end, b, x: e.clientX, y: e.clientY, raf: 0, moved: false };
    b.classList.add('drag'); bar.el.classList.remove('show');
    const tick = () => { if (!drag) return; dragStep(); drag.raf = requestAnimationFrame(tick); };
    drag.raf = requestAnimationFrame(tick);
  });
  handles.addEventListener('pointermove', (e) => { if (drag) { drag.x = e.clientX; drag.y = e.clientY; } });
  const dragEnd = () => {
    if (!drag) return;
    const d = drag; drag = null; cancelAnimationFrame(d.raf); d.b.classList.remove('drag');
    saveAnns(); refreshAnnSheet();
    if (findAnn(d.id)) showBar('hl', d.id);
  };
  handles.addEventListener('pointerup', dragEnd); handles.addEventListener('pointercancel', dragEnd);
  // One animation frame of a drag: scroll when the finger is near an edge, then snap the dragged end to the clause under it.
  function dragStep() {
    const a = findAnn(drag.id); if (!a) return;
    const topEdge = $('sbar').offsetHeight + 70, botEdge = innerHeight - 90;
    const speed = drag.y < topEdge ? -Math.min(16, (topEdge - drag.y) / 5) : drag.y > botEdge ? Math.min(16, (drag.y - botEdge) / 5) : 0;
    if (speed) { state.progScrollUntil = Date.now() + 300; scroller.scrollTop += speed; }
    // The knob sits just outside the block, at its edge: look a little inside it, mid-column (only the height matters).
    const hy = drag.y + (drag.end === 's' ? 16 : -16);
    const el = document.elementsFromPoint(Math.round(innerWidth * 0.55), hy).map((n) => n.closest && n.closest('.cl')).find((n) => n && n.dataset.i != null);
    if (!el) return;
    const i = +el.dataset.i;
    if (drag.end === 's') { if (i !== a.s.i && i <= a.e.i) { setLines(a, i, a.e.i); drag.moved = true; } }
    else if (i !== a.e.i && i >= a.s.i) { setLines(a, a.s.i, i); drag.moved = true; }
    placeHandles(a);
  }
  // Keep a newly reached clause on screen (extend buttons).
  function keepVisible(i) {
    const r = state.clauses[i].getBoundingClientRect();
    const top = $('top').getBoundingClientRect().bottom + 12, bot = $('pill').getBoundingClientRect().top - 12;
    const d = r.top < top ? r.top - top : r.bottom > bot ? r.bottom - bot : 0;
    if (d) { state.progScrollUntil = Date.now() + 700; scroller.scrollBy({ top: d, behavior: reduceMotion() ? 'auto' : 'smooth' }); }
  }

  // Text selection in the book -> anchor -> bar. Debounced: iOS fires this many times while the
  // handles are dragged.
  let selT = null;
  document.addEventListener('selectionchange', () => { clearTimeout(selT); selT = setTimeout(onSelection, 200); });
  function onSelection() {
    if (openId || noteCtx || !state.book) return;
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) { if (bar.mode === 'sel') hideBar(); return; }
    const r = sel.getRangeAt(0);
    const anchor = $('book').contains(r.commonAncestorContainer) ? M.rangeToAnchor(state.clauses, r) : null;
    if (!anchor) { if (bar.mode === 'sel') hideBar(); return; }
    showBar('sel', anchor);
  }
  // Keep the selection while a bar button is pressed.
  bar.el.addEventListener('pointerdown', (e) => e.preventDefault());
  bar.el.addEventListener('mousedown', (e) => e.preventDefault());
  bar.el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const mode = bar.mode, sel = bar.sel, id = bar.id;
    const a = id ? findAnn(id) : null;
    const text = a ? a.text : sel ? sel.text : '';
    if (b.dataset.color) {
      const c = b.dataset.color; useColor(c);
      if (a) { updateAnn(a.id, (x) => { x.c = c; }); if (a.line) showBar('hl', a.id); else hideBar(); return; }
      if (!sel) return;
      // Re-colouring a selection that lies inside one highlight changes that highlight.
      const inside = state.anns.find((x) => x.c && !x.line && cmpPt(x.s, sel.s) <= 0 && cmpPt(sel.e, x.e) <= 0);
      if (inside) updateAnn(inside.id, (x) => { x.c = c; });
      else addAnn({ id: newId(), s: sel.s, e: sel.e, text: sel.text, c, note: '', t: Date.now() });
      clearSelection(); hideBar(); return;
    }
    const act = b.dataset.act;
    if (act === 'copy') { copyText(text); if (mode === 'sel') clearSelection(); hideBar(); return; }
    if (act === 'note') { if (a) openNote({ id: a.id }); else if (sel) { clearSelection(); openNote({ pending: sel }); } return; }
    if (act === 'del' && a) { hideBar(); removeAnn(a.id); return; }
    if (!a) return;
    if (act === 'up' && a.s.i > 0) { setLines(a, a.s.i - 1, a.e.i); saveAnns(); refreshAnnSheet(); keepVisible(a.s.i); showBar('hl', a.id); }
    else if (act === 'down' && a.e.i < state.clauses.length - 1) { setLines(a, a.s.i, a.e.i + 1); saveAnns(); refreshAnnSheet(); keepVisible(a.e.i); showBar('hl', a.id); }
    else if (act === 'whole') { updateAnn(a.id, (x) => { x.s = { i: x.s.i, o: 0 }; x.e = { i: x.e.i, o: clauseLen(x.e.i) }; x.text = M.quote(state.clauses, x.s, x.e); x.line = true; }); showBar('hl', a.id); }
  });
  const cmpPt = (p, q) => p.i - q.i || p.o - q.o;
  function clearSelection() { const s = getSelection(); if (s) s.removeAllRanges(); }

  function copyText(t) {
    const done = () => toast('Copied');
    const fallback = () => {
      const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none'; document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch {}
      ta.remove(); toast(ok ? 'Copied' : 'Could not copy');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, fallback); else fallback();
  }

  /* ---- Note card ----
     A compact card docked directly above the keyboard, with the highlighted text quoted at the top. It is
     not a sheet: it is positioned from the visual viewport (the part of the screen the keyboard leaves), the
     field is focused without scrolling, and the page is put back at 0 if iOS moves it, so opening the
     keyboard never pushes the app. Autosaves as you type; Done (or a tap outside) just closes it. An empty
     note means no note. Opened from the bar, a note marker in the text, or the Annotations list. */
  let noteCtx = null, noteT = null, noteDockT = null;
  const card = $('notecard'), nta = $('noteText');
  function openNote(ctx) {
    hideBar();
    const a = ctx.id ? findAnn(ctx.id) : null;
    if (ctx.id && !a) return;
    if (noteCtx) closeNote();
    noteCtx = { id: a ? a.id : null, pending: ctx.pending || null, c: a ? a.c : (ctx.c || null) };
    $('noteQuote').textContent = a ? a.text : ctx.pending.text;
    nta.value = a ? a.note || '' : '';
    $('noteColors').hidden = true; $('noteColorBtn').setAttribute('aria-expanded', 'false');
    paintNoteColors();
    sizeNote();
    card.classList.add('open'); card.setAttribute('aria-hidden', 'false'); document.body.classList.add('note-open');
    noteCtx.expect = true; dockNote();
    nta.focus({ preventScroll: true }); nta.setSelectionRange(nta.value.length, nta.value.length);
    resetPage();
    // If no keyboard shows up (a hardware keyboard, a desktop), settle at the bottom of the screen.
    clearTimeout(noteDockT); noteDockT = setTimeout(() => { if (noteCtx) { noteCtx.expect = false; dockNote(); } }, 700);
  }
  function closeNote() {
    if (!noteCtx) return;
    clearTimeout(noteT); clearTimeout(noteDockT);
    saveNote();
    const ctx = noteCtx; noteCtx = null;
    const a = ctx.id && findAnn(ctx.id);
    card.classList.remove('open'); card.setAttribute('aria-hidden', 'true'); document.body.classList.remove('note-open');
    if (document.activeElement === nta) nta.blur();
    resetPage();
    // A note on a passage with no colour whose text was cleared is no annotation at all.
    if (a && !a.c && !a.note) removeAnn(a.id, 'Note removed');
    else refreshAnnSheet();
  }
  // Write the field to the annotation (while typing after a pause, and when the card closes).
  function saveNote() {
    if (!noteCtx) return;
    const txt = nta.value.replace(/^\s+|\s+$/g, ''), c = noteCtx;
    if (c.id) {
      const a = findAnn(c.id); if (!a || a.note === txt) return;
      a.note = txt; a.t = Date.now(); saveAnns(); repaint(a);
    } else if (c.pending && (txt || c.c)) {
      const a = { id: newId(), s: c.pending.s, e: c.pending.e, text: c.pending.text, c: c.c, note: txt, t: Date.now() };
      state.anns.push(a); saveAnns(); repaint(a); c.id = a.id; c.pending = null;
    }
  }
  nta.addEventListener('input', () => { sizeNote(); clearTimeout(noteT); noteT = setTimeout(saveNote, 300); });
  // The field grows with its text, up to about five lines, then scrolls.
  function sizeNote() { nta.style.height = 'auto'; nta.style.height = Math.min(nta.scrollHeight, 132) + 'px'; }
  function paintNoteColors() {
    const c = noteCtx.c;
    $('noteQuote').style.setProperty('--hlbar', c ? swatch(c) : 'var(--faint)');
    const dot = $('noteColorBtn').querySelector('i');
    dot.className = c ? '' : 'none'; dot.style.background = c ? swatch(c) : '';
    $('noteColorName').textContent = c ? M.colorName(c) : 'No colour';
    const sw = (id, name, color) => `<button role="radio" data-ncolor="${id}" aria-checked="${(c || '') === id}" aria-label="${esc(name)}" title="${esc(name)}" class="${(c || '') === id ? 'on' : ''}"><i style="background:${color}"></i></button>`;
    $('noteColors').innerHTML = sw('', 'No colour', 'transparent') + M.COLORS.map(([id, name, hex]) => sw(id, M.colorName(id), hex)).join('');
  }
  $('noteColorBtn').addEventListener('click', () => {
    const h = !$('noteColors').hidden; $('noteColors').hidden = h; $('noteColorBtn').setAttribute('aria-expanded', String(!h)); dockNote();
  });
  $('noteColors').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ncolor]'); if (!b || !noteCtx) return;
    const c = b.dataset.ncolor || null; noteCtx.c = c; if (c) useColor(c);
    if (noteCtx.id) { const a = findAnn(noteCtx.id); if (a) { a.c = c; a.t = Date.now(); saveAnns(); repaint(a); } }
    else if (c && noteCtx.pending) { saveNote(); }
    paintNoteColors();
  });
  // Buttons on the card keep the keyboard up (the field stays focused).
  for (const ev of ['pointerdown', 'mousedown']) card.addEventListener(ev, (e) => { if (e.target.closest('button')) e.preventDefault(); });
  $('noteSave').onclick = () => { const had = nta.value.trim(); closeNote(); if (had) toast('Note saved'); };
  $('nscrim').addEventListener('click', () => closeNote());
  $('noteDel').onclick = () => {
    if (!noteCtx) return;
    const id = noteCtx.id, a = id && findAnn(id);
    nta.value = ''; clearTimeout(noteT);
    if (!a) { closeNote(); return; }
    const before = clone(a);
    closeNote();
    // A note with a colour keeps its highlight; one without is removed by closeNote (with its own Undo).
    if (before.c) toast('Note deleted', 'Undo', () => updateAnn(id, (x) => { x.note = before.note; }));
  };
  // Put the card's bottom edge on the top of the keyboard. iOS reports the keyboard by shrinking the
  // visual viewport (and may pan it); the card follows the visual viewport, never the layout one.
  const EST_KB = () => Math.round(Math.min(innerHeight * 0.4, 340));
  function appHeight() { const v = html.style.getPropertyValue('--app-h'); return /px$/.test(v) ? parseFloat(v) : innerHeight; }
  function dockNote() {
    if (!noteCtx) return;
    const vv = window.visualViewport, appH = appHeight();
    const real = vv && innerHeight - vv.height > 80;
    let y, avail;
    if (real) { noteCtx.expect = false; y = vv.offsetTop + vv.height - 8; avail = vv.height; card.classList.remove('low'); }
    else if (noteCtx.expect) { y = appH - EST_KB(); avail = EST_KB() * 1.9; card.classList.remove('low'); }
    else { y = appH; avail = innerHeight; card.classList.add('low'); }
    html.style.setProperty('--ny', Math.round(y) + 'px');
    html.style.setProperty('--nmax', Math.max(150, Math.round(avail - (real ? 24 : 70))) + 'px');
  }
  // iOS may scroll the page itself to show the field: put it back.
  function resetPage() {
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
    const se = document.scrollingElement; if (se && (se.scrollTop || se.scrollLeft)) { se.scrollTop = 0; se.scrollLeft = 0; }
    if (document.body.scrollTop) document.body.scrollTop = 0;
  }
  addEventListener('scroll', () => { if (noteCtx || openId === 'finish') resetPage(); }, { passive: true });
  document.addEventListener('scroll', () => { if (noteCtx || openId === 'finish') resetPage(); }, { passive: true });
  // A stray touch on the card's quote or buttons never scrolls the page behind.
  card.addEventListener('touchmove', (e) => { if (!e.target.closest('textarea')) e.preventDefault(); }, { passive: false });

  /* ---- Annotations sheet: highlights and notes, grouped by chapter, with filters, search and sort ---- */
  function annItems() {
    const out = [];
    for (const a of state.anns) out.push({ kind: a.c ? 'hl' : 'note', key: 'a:' + a.id, i: a.s.i, o: a.s.o, a, text: a.text, note: a.note || '', c: a.c, t: a.t || 0 });
    return out.sort((x, y) => x.i - y.i || x.o - y.o);
  }
  // The type filter (All / Notes / Highlights) and the colour filter apply together; the search matches
  // the highlighted text and the note.
  const passesType = (it, f) => f === 'all' || (f === 'hl' && it.kind === 'hl') || (f === 'notes' && !!it.note);
  function visibleItems(items) {
    const q = state.annQuery.trim().toLowerCase();
    let out = items.filter((it) => passesType(it, state.annFilter) && (!state.annColor || it.c === state.annColor) &&
      (!q || it.text.toLowerCase().includes(q) || it.note.toLowerCase().includes(q)));
    if (state.annSort === 'recent') out = out.slice().sort((x, y) => y.t - x.t);
    return out;
  }
  const chapterOf = (i) => { const cl = state.clauses[i]; const ch = cl && cl.closest('.chapter'); return ch ? +ch.dataset.ch : 0; };
  const sectionOf = (i) => { const cl = state.clauses[i]; if (!cl) return ''; const hk = headingFor(cl); const h = hk >= 0 ? state.headings[hk] : null; return h && h.tagName !== 'H1' ? h.textContent : ''; };
  // "now", "5 min", "3 h", "2 d", "4 w", or a date.
  function ago(t) {
    if (!t) return '';
    const m = Math.max(0, (Date.now() - t) / 60000);
    if (m < 1) return 'now';
    if (m < 60) return Math.round(m) + ' min';
    if (m < 1440) return Math.round(m / 60) + ' h';
    if (m < 10080) return Math.round(m / 1440) + ' d';
    if (m < 525600) return Math.round(m / 10080) + ' w';
    return new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short' });
  }
  const PENCIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19l1-4L16.5 4.5a1.8 1.8 0 0 1 2.5 0l.5.5a1.8 1.8 0 0 1 0 2.5L9 18z"/><path d="M14.5 6.5l3 3"/></svg>';
  // Reading an article of a collection: its own notes, or the whole collection's (grouped by article).
  let annScope = 'book', annBooks = null;
  const inScope = () => annScope === 'col' && !!annBooks && !!state.rec && !!colOf(state.rec.col);
  function colItems() {
    const out = [];
    annBooks.forEach((b, n) => {
      if (b.id === state.rec.id) { annItems().forEach((it) => out.push(Object.assign(it, { b, n }))); return; }
      loadAnns(b.id).map((a) => ({ kind: a.c ? 'hl' : 'note', key: 'a:' + a.id, i: a.s.i, o: a.s.o, a, text: a.text, note: a.note || '', c: a.c, t: a.t || 0, b, n }))
        .sort((x, y) => x.i - y.i || x.o - y.o).forEach((it) => out.push(it));
    });
    return out;
  }
  const scopeItems = () => (inScope() ? colItems() : annItems());
  $('annScope').addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (b) { annScope = b.dataset.s; buildAnns(); } });
  // Open another article at one of its highlights; its own saved place is one tap away.
  function jumpToArticle(id, annId) {
    CS.books.get(id).then((b) => {
      if (!b) return;
      const pos = kv.get('cs:pos:' + id, null), mark = () => { const a = state.anns.find((x) => x.id === annId); if (a) scrollToClause(a.s.i, { block: 'center', smooth: false, pulse: true }); };
      closeSheet(); openBook(b);
      setTimeout(() => { mark(); toast(b.title, pos && !pos.top ? 'Go to my place' : '', () => { if (pos && !pos.top) scrollToClause(pos.i, { block: 'start', pulse: true }); }, 6000); }, 160);
    });
  }
  function buildAnns() {
    const col = state.rec && colOf(state.rec.col);
    $('annScope').hidden = !(state.book && col);
    if (col) {
      $('annScope').innerHTML = [['book', 'This article'], ['col', 'Whole collection']].map(([v, t]) => `<button type="button" role="radio" data-s="${v}" aria-checked="${annScope === v}" class="${annScope === v ? 'on' : ''}">${t}</button>`).join('');
      if (annScope === 'col' && !annBooks) { CS.books.all().then((all) => { annBooks = all.filter((b) => b.col === col.id).sort((x, y) => byName(x.title, y.title)); buildAnns(); }); return; }
    }
    if (!state.book) { $('annKick').textContent = 'Annotations'; $('annChips').innerHTML = ''; $('annExport').hidden = true; $('annNames').hidden = true; $('pinsBody').innerHTML = emptyHint('note', 'No book open', 'Open a book from the library to keep highlights and notes.'); return; }
    const items = scopeItems();
    $('annKick').textContent = `${inScope() ? col.title : state.book.title} · ${items.length} mark${items.length === 1 ? '' : 's'}`;
    $('annSortT').textContent = state.annSort === 'recent' ? 'Recent' : 'Book';
    const f = state.annFilter, cs = state.annColor;
    // Type chips, a divider, then the colours in use (named as you named them) and a pencil to rename them.
    const typed = items.filter((it) => !cs || it.c === cs);
    let h = [['all', 'All'], ['notes', 'Notes'], ['hl', 'Highlights']].map(([id, t]) => `<button role="radio" data-f="${id}" aria-checked="${f === id}" class="${f === id ? 'on' : ''}"><span>${t}<small>${typed.filter((it) => passesType(it, id)).length}</small></span></button>`).join('');
    const used = M.COLORS.filter(([c]) => items.some((it) => it.c === c) || c === cs);
    if (used.length) h += '<span class="sp" aria-hidden="true"></span>' + used.map(([c, , hex]) => `<button class="cc${cs === c ? ' on' : ''}" data-c="${c}" aria-pressed="${cs === c}" style="--c:${hex}"><span><i></i>${esc(M.colorName(c))}<small>${items.filter((it) => it.c === c && passesType(it, f)).length}</small></span></button>`).join('');
    h += `<button class="ed" id="annNameBtn" aria-label="Name your colours" aria-expanded="${!$('annNames').hidden}"><span>${PENCIL}</span></button>`;
    $('annChips').innerHTML = h;
    const shown = visibleItems(items);
    $('annExport').hidden = !shown.length;
    buildAnnList(items, shown);
  }
  function buildAnnList(items, shown) {
    items = items || scopeItems(); shown = shown || visibleItems(items);
    if (!items.length) { $('pinsBody').innerHTML = emptyHint('note', 'Nothing saved yet', 'Swipe across a line to highlight it, or press and hold to select words. Tap a highlight to add a note, change its colour or extend it.'); return; }
    if (!shown.length) { $('pinsBody').innerHTML = emptyHint('note', state.annQuery.trim() ? 'No matches' : { hl: 'No highlights here', notes: 'No notes here', all: 'Nothing here' }[state.annFilter], 'Try another word, or clear the filters.'); return; }
    // Grouped by chapter (in book order), each group headed by its number, title and count.
    const groups = [];
    const wide = inScope();
    for (const it of shown) { const ch = wide ? it.n : chapterOf(it.i); let g = groups.find((x) => x.ch === ch); if (!g) groups.push((g = { ch, items: [] })); g.items.push(it); }
    groups.sort((x, y) => x.ch - y.ch);
    let h = '';
    for (const g of groups) {
      h += `<h3 class="annch"><b>${nn(g.ch + 1)}</b><span>${esc(wide ? annBooks[g.ch].title : state.book.chapters[g.ch] ? state.book.chapters[g.ch].title : '')}</span><em>${nn(g.items.length)}</em></h3><ul class="list annlist">`;
      for (const it of g.items) {
        const other = wide && it.b.id !== state.rec.id; // another article: read here, edit there
        const sec = other ? '' : sectionOf(it.i), rec = it.a;
        const kindLabel = it.kind === 'note' ? 'Note' : (it.note ? 'Note · ' : '') + M.colorName(it.c) + (it.a.line ? ' line' : '');
        const edge = it.kind === 'hl' ? swatch(it.c) : 'var(--faint)';
        h += `<li class="ann k-${it.kind}${rec.orphan ? ' orphan' : ''}" style="--hlbar:${edge}"><div class="main" data-i="${it.i}"${other ? ` data-art="${it.b.id}" data-ann="${rec.id}"` : ''}>` +
          `<div class="q">${esc(it.text)}</div>` +
          (it.note ? `<div class="anote">${esc(it.note)}</div>` : '') +
          (rec.orphan ? '<div class="sub">This passage could not be found in the text any more.</div>' : '') +
          `<div class="loc"><span class="kind">${esc(kindLabel)}</span>${sec ? `<span>${esc(sec)}</span>` : ''}${rec.t ? `<span>${ago(rec.t)}</span>` : ''}</div>` +
          (other ? '</div></li>' : `</div><div class="acts"><button class="x" data-note="${it.key}" aria-label="${it.note ? 'Edit note' : 'Add note'}">${M.NOTE_SVG}</button>` +
          `<button class="x" data-del="${it.key}" aria-label="Delete">${X_ICON}</button></div></li>`);
      }
      h += '</ul>';
    }
    $('pinsBody').innerHTML = h;
  }
  const buildPins = buildAnns;
  $('annChips').addEventListener('click', (e) => {
    if (e.target.closest('#annNameBtn')) { toggleNames(); return; }
    const t = e.target.closest('[data-f]'), c = e.target.closest('[data-c]');
    if (t) state.annFilter = t.dataset.f;
    else if (c) state.annColor = state.annColor === c.dataset.c ? null : c.dataset.c;
    else return;
    buildAnns();
  });
  let annQT = null;
  $('annQ').addEventListener('input', () => { clearTimeout(annQT); annQT = setTimeout(() => { state.annQuery = $('annQ').value; buildAnns(); }, 120); });
  $('annSort').addEventListener('click', () => { state.annSort = state.annSort === 'recent' ? 'book' : 'recent'; kv.set('cs:annsort', state.annSort); buildAnns(); });
  // Naming the colours: "Question", "Idea"... They show wherever a colour is picked, in the filter, and in the export.
  function toggleNames() {
    const box = $('annNames');
    if (!box.hidden) { box.hidden = true; buildAnns(); return; }
    box.innerHTML = '<p>Give each colour a meaning, such as Question or Idea. The names show wherever you pick a colour.</p>' +
      M.COLORS.map(([c, , hex]) => `<label class="nrowc" style="--c:${hex}"><i></i><input data-cn="${c}" maxlength="24" placeholder="${esc(M.defaultName(c))}" value="${esc(M.isCustom(c) ? M.colorName(c) : '')}" aria-label="Name for ${esc(M.defaultName(c))}" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done"></label>`).join('') +
      '<button class="pbtn" id="annNamesDone">Done</button>';
    box.hidden = false; buildAnns();
  }
  $('annNames').addEventListener('input', (e) => {
    if (!e.target.closest('[data-cn]')) return;
    const names = {}; $('annNames').querySelectorAll('[data-cn]').forEach((x) => { if (x.value.trim()) names[x.dataset.cn] = x.value; });
    M.setNames(names); kv.set('cs:colornames', names);
  });
  $('annNames').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input')) e.target.blur(); });
  $('annNames').addEventListener('click', (e) => { if (e.target.closest('#annNamesDone')) toggleNames(); });
  $('pinsBody').addEventListener('click', (e) => {
    const del = e.target.closest('[data-del]');
    if (del) { removeAnn(del.dataset.del.split(':')[1]); return; }
    const nb = e.target.closest('[data-note]');
    if (nb) { openNote({ id: nb.dataset.note.split(':')[1] }); return; }
    const m = e.target.closest('.main');
    if (m && m.dataset.art) jumpToArticle(m.dataset.art, m.dataset.ann);
    else if (m) jumpWithReturn(+m.dataset.i);
  });

  /* ---- Export as Markdown (what the filters show): share sheet where there is one, else the clipboard, else a download ---- */
  const annTitle = () => (inScope() ? colOf(state.rec.col).title : state.book.title);
  function annotationsMarkdown() {
    const groups = [];
    // In book order, grouped by chapter, whatever the list's sort is.
    const wide = inScope();
    for (const it of visibleItems(scopeItems()).sort((x, y) => (wide ? x.n - y.n : 0) || x.i - y.i || x.o - y.o)) {
      const ch = wide ? it.b : state.book.chapters[chapterOf(it.i)], title = ch ? ch.title : '';
      let g = groups[groups.length - 1];
      if (!g || g.chapter !== title) groups.push((g = { chapter: title, items: [] }));
      g.items.push({ kind: it.kind === 'hl' ? 'highlight' : it.kind, text: it.text, note: it.note, color: it.c, sec: wide ? '' : sectionOf(it.i) });
    }
    const date = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
    return M.toMarkdown({ title: annTitle(), author: wide ? '' : state.book.author, date, groups });
  }
  function download(text, file) {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
    const a = document.createElement('a'); a.href = url; a.download = file; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('Saved ' + file);
  }
  function exportAnns() {
    if (!state.book) return;
    const md = annotationsMarkdown();
    const file = (annTitle().replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'book') + '-annotations.md';
    const fallback = () => {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(md).then(() => toast('Annotations copied as Markdown', 'Download', () => download(md, file), 6000), () => download(md, file));
      else download(md, file);
    };
    if (navigator.share) navigator.share({ title: annTitle() + ' annotations', text: md }).catch((err) => { if (!err || err.name !== 'AbortError') fallback(); });
    else fallback();
  }
  $('annExport').onclick = exportAnns;

  /* ---- Back to the saved place ---- */
  $('btnStop').addEventListener('click', () => {
    if (!state.place) { toast('Double-tap a line to save your place'); return; }
    jumpWithReturn(state.place.i);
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
    paintTocHead();
    if (tocEditing && state.book) return buildTocEdit();
    if (!state.book) { $('tocKick').textContent = 'Contents'; $('tocBody').innerHTML = emptyHint('toc', 'No book open', 'Open a book from the library to see its chapters.'); return; }
    const chs = state.book.chapters, P = progressNow() || { ci: 0, pc: 0, pb: 0, leftBook: state.totalWords, leftCh: 0 };
    $('tocKick').textContent = `${state.book.title} · ${chs.length} chapter${chs.length === 1 ? '' : 's'}`;
    const curCh = P.ci;
    const hi = lastAbove(state.headings, readLine() + 40);
    const curId = hi >= 0 ? state.headings[hi].id : '';
    const pctB = (x) => `${Math.round(x * 100)}<i>%</i>`;
    // Where you are: this chapter, the whole book, the time left.
    let h = '<div class="tocstats">' + (chs.length > 1
      ? `<div><span class="kick">Chapter ${curCh + 1}</span><b>${pctB(P.pc)}</b></div><div><span class="kick">Overall</span><b>${pctB(P.pb)}</b></div>`
      : `<div><span class="kick">Read</span><b>${pctB(P.pb)}</b></div><div><span class="kick">Length</span><b>${hmHTML(state.totalWords / wpm())}</b></div>`) +
      `<div><span class="kick">Time left</span><b>${hmHTML(P.leftBook / wpm())}</b></div></div>`;
    const item = (n) => {
      const kids = n.children && n.children.length ? '<ul>' + n.children.map(item).join('') + '</ul>' : '';
      const a = `<a href="#${n.id}" class="${n.id === curId ? 'cur' : ''}">${esc(n.title)}</a>`;
      return kids ? `<li><details ${n.children.some((c) => c.id === curId) || n.id === curId ? 'open' : ''}><summary>${a}<span class="chev">${CHEV}</span></summary>${kids}</details></li>` : `<li><div class="row1">${a}</div></li>`;
    };
    const ring = (p) => `<span class="ring" aria-label="${Math.round(p * 100)}% read"><svg viewBox="0 0 36 36" aria-hidden="true"><circle class="tr" cx="18" cy="18" r="16"/><circle class="pg" cx="18" cy="18" r="16" stroke-dasharray="${(p * 100.5).toFixed(1)} 200"/></svg><b>${Math.round(p * 100)}</b></span>`;
    h += '<ul class="toc">';
    chs.forEach((ch, k) => {
      const id = ch.heading ? ch.heading.id : ch.id, here = k === curCh;
      const sub = [...(ch.pre || []).map(esc), ch.toc.length > 1 ? `${ch.toc.length} sections` : '', here ? '<b>Reading</b>' : ''].filter(Boolean).join(' · ');
      const a = `<a href="#${id}" class="crow${here ? ' here' : ''}${id === curId || (here && !curId) ? ' cur' : ''}"><span class="ix">${nn(k + 1)}</span><span class="tt">${esc(ch.title)}</span>` +
        (sub ? `<span class="sub">${sub}</span>` : '') + `<span class="rt">${here && chs.length > 1 ? ring(P.pc) : fmtMin(ch.words / wpm())}</span></a>`;
      if (ch.toc.length) h += `<li class="ch"><details class="ch" ${here ? 'open' : ''}><summary>${a}<span class="chev">${CHEV}</span></summary><ul>${ch.toc.map(item).join('')}</ul></details></li>`;
      else h += `<li class="ch"><div class="row1">${a}</div></li>`;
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
    // Your notes are searched too (unless switched off), listed with the passage they belong to.
    const notes = qNotes ? state.anns.filter((a) => a.note).map((a) => {
      const disp = norm(a.note), ch = state.book.chapters[chapterOf(a.s.i)];
      return { i: a.s.i, disp, low: disp.toLowerCase(), loc: 'Your note · ' + (ch ? ch.title : ''), note: true };
    }) : [];
    for (const e of state.searchIndex.concat(notes)) {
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
  let searchT = null, qNotes = kv.get('cs:qnotes', true) !== false;
  const paintQNotes = () => $('qNotes').setAttribute('aria-checked', qNotes);
  paintQNotes();
  $('qNotes').addEventListener('click', () => { qNotes = !qNotes; kv.set('cs:qnotes', qNotes); paintQNotes(); runSearch(); });
  $('q').addEventListener('input', () => { clearTimeout(searchT); searchT = setTimeout(runSearch, 110); });
  $('q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('q').blur(); } });
  function runSearch() {
    $('qKick').textContent = state.book ? 'In ' + state.book.title : 'Search';
    const q = $('q').value.trim();
    if (!state.book) { $('searchMeta').textContent = 'Open a book first.'; return; }
    if (!q) { $('results').innerHTML = ''; $('searchMeta').textContent = 'Search every chapter. Close matches count too.'; return; }
    const res = search(q);
    $('searchMeta').textContent = res.length ? `${res.length} match${res.length === 1 ? '' : 'es'}${res.length > 80 ? ' · showing 80' : ''}` : 'No matches';
    $('results').innerHTML = res.slice(0, 80).map((r) => `<li data-i="${r.e.i}"${r.e.note ? ' class="isnote"' : ''}><div class="loc">${esc(r.e.loc)}</div><div class="snip">${snippet(r.e, r.ranges)}</div></li>`).join('');
  }
  $('results').addEventListener('click', (e) => { const li = e.target.closest('li'); if (li) jumpWithReturn(+li.dataset.i); });

  /* ================= Library ================= */
  const META_V = 3; // bump when the parser changes what a book's title / counts come out as
  function metaOf(md, filename) {
    const b = CS.parse(md, filename);
    return { title: b.title, author: b.author, part: b.part, words: b.words, chapters: b.chapters.length, clauses: b.clauses, metaV: META_V };
  }
  function addSample() {
    const rec = Object.assign({ id: 'sample', md: CS.SAMPLE, filename: '', added: Date.now() }, metaOf(CS.SAMPLE, ''));
    return CS.books.get('sample').catch(() => null).then((had) => {
      if (had) for (const k of ['cover', 'rename', 'authorRename', 'col', 'topics']) if (had[k] != null) rec[k] = had[k];
      if (rec.rename) rec.title = rec.rename;
      if (rec.authorRename != null) rec.author = rec.authorRename;
      return CS.books.put(rec); }).then(() => rec);
  }
  function addMarkdown(md, filename) {
    const id = CS.hash(md);
    const rec = Object.assign({ id, md, filename: filename || '', added: Date.now() }, metaOf(md, filename));
    // Adding the same text again keeps its cover.
    return CS.books.get(id).catch(() => null).then((had) => {
      if (had) for (const k of ['cover', 'rename', 'authorRename', 'col', 'topics']) if (had[k] != null) rec[k] = had[k];
      if (rec.rename) rec.title = rec.rename;
      if (rec.authorRename != null) rec.author = rec.authorRename;
      return CS.books.put(rec); }).then(() => rec);
  }
  // Several files at once: ask whether they belong together. col: straight into that collection.
  const isPdf = (f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf', isEpub = (f) => /\.epub$/i.test(f.name) || f.type === 'application/epub+zip', isBook = (f) => isPdf(f) || isEpub(f);
  const bareName = (n) => n.replace(/\.(pdf|epub)$/i, '');
  function addFiles(files, col) {
    const list = Array.from(files || []).filter((f) => isBook(f) || /\.(md|markdown|txt)$/i.test(f.name) || /text\//.test(f.type))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    if (!list.length) { toast('No text, PDF or EPUB files found'); return; }
    if (list.length === 1 && isBook(list[0])) { previewPdf(list[0], col); return; }
    if (col) { addToCol(list, col); return; }
    if (list.length > 1) { askHowToAdd(list); return; }
    addBooks(list);
  }
  /* ---- Shaping: plain English text becomes Codeshape on the device (js/shape.js, in a worker). Shaped text passes through. ---- */
  let shapers = [], shapeN = 0;
  const wantsShape = (t) => !CS.shape.isShaped(t) && CS.shape.isEnglish(t);
  // A long book is cut at its headings and shaped by three workers side by side.
  function shapeText(text, tell) {
    if (text.length < 60000) return shapePart(0, text, null, tell);
    const { list, how } = CS.shape.pieces(text, 24000), done = list.map(() => 0), out = [], total = text.length; let next = 0;
    const say = () => tell && tell(Math.min(1, done.reduce((n, d, i) => n + d * list[i].length, 0) / total));
    const lane = async (k) => { while (next < list.length) { const i = next++; out[i] = await shapePart(k, list[i], how, (d) => { done[i] = d; say(); }); done[i] = 1; say(); } };
    return Promise.all(Array.from({ length: Math.min(list.length, 3, Math.max(1, (navigator.hardwareConcurrency || 4) - 1)) }, (_, k) => lane(k)))
      .then(() => { shapers.splice(1).forEach((w) => w && w.terminate()); return out.join('\n'); });
  }
  function shapePart(k, text, how, tell) {
    return new Promise((ok, no) => {
      if (!shapers[k]) shapers[k] = new Worker('js/shape-worker.js');
      const w = shapers[k], id = ++shapeN;
      const end = (fn, v) => { w.removeEventListener('message', on); w.removeEventListener('error', bad); fn(v); };
      const on = ({ data: d }) => { if (d.id !== id) return; if (d.md != null) end(ok, d.md); else if (d.error) end(no, new Error(d.error)); else if (tell) tell(d.done); };
      const bad = () => { shapers[k] = null; w.terminate(); end(no, new Error('the shaper stopped')); };
      w.addEventListener('message', on); w.addEventListener('error', bad);
      w.postMessage({ id, text, how });
    });
  }
  // One text, ready to add. If shaping fails the text is still added, as it was.
  const ready = (t, name) => {
    if (!wantsShape(t)) return Promise.resolve(t);
    toast('Shaping…', '', null, 600000);
    return shapeText(t, (d) => toast(`Shaping${name ? ' ' + name : ''}… ${Math.round(d * 100)}%`, '', null, 600000)).catch(() => { shapeFailed = true; return t; });
  };
  let shapeFailed = false;
  const addedMsg = (msg) => { const f = shapeFailed; shapeFailed = false; return f ? msg + ', but it could not be shaped' : msg; };
  // One after another: the texts share one worker.
  const readIn = (list) => list.reduce((p, f, i) => p.then((recs) => textOf(f).then((t) => ready(t, list.length > 1 ? `${i + 1} of ${list.length}` : '')).then((md) => addMarkdown(md, bareName(f.name))).then((r) => giveCover(r, covers.get(f))).then((r) => recs.concat(r))), Promise.resolve([]));
  /* ---- PDFs and EPUBs: read on the device (js/pdfread.js, js/epub.js), tidied into a book. One at a time shows a preview first. ---- */
  const openPdf = (f) => { const kind = isEpub(f) ? 'EPUB' : 'PDF'; toast(`Reading ${kind}…`, '', null, 600000); return (isEpub(f) ? CS.epub : CS.pdfread).open(f, (d, p, of) => toast(of ? `Reading the scan… page ${p} of ${of}` : `Reading ${kind}… ${Math.round(d * 100)}%`, '', null, 3600000)); };
  const makeBook = (raw, keep) => (raw.docs ? CS.epub.build(raw, { keep }) : CS.pdfbook.build(raw.pages, Object.assign({ keep }, raw)));
  const textOf = (f) => (isBook(f) ? openPdf(f).then((r) => { if (r.cover) covers.set(f, r.cover); return CS.pdfbook.text(makeBook(r)); }) : f.text());
  // An EPUB brings its own cover; one you chose yourself stays.
  const covers = new WeakMap();
  const giveCover = (rec, blob) => (!blob || rec.cover ? Promise.resolve(rec) : fileToCover(blob).then(notBlank).then((data) => updateBook(rec.id, (b) => { b.cover = data; }).then(() => { rec.cover = data; return rec; })).catch(() => rec));
  const notBlank = (data) => new Promise((ok, no) => { const i = new Image(); i.onerror = no; i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 12; const g = c.getContext('2d'); g.drawImage(i, 0, 0, 12, 12); const d = g.getImageData(0, 0, 12, 12).data; for (let k = 4; k < d.length; k += 4) if (Math.abs(d[k] - d[0]) + Math.abs(d[k + 1] - d[1]) + Math.abs(d[k + 2] - d[2]) > 24) { ok(data); return; } no(); }; i.src = data; });
  let pdf = null; // the one being previewed: { raw, name, col, keep, book, set }
  function previewPdf(f, col) {
    openPdf(f).then((raw) => {
      if (openId === 'md') { toast('Finish editing first, then add the book'); return; }
      pdf = { raw, name: f.name, col, keep: new Set(), set: new Map() }; remakePdf();
      if (openId !== 'pdf') openSheet('pdf'); else buildPdf();
      $('toast').classList.remove('show');
    }).catch((err) => toast('Could not add: ' + err.message, '', null, 6000));
  }
  function remakePdf() {
    pdf.book = makeBook(pdf.raw, pdf.keep);
    pdf.book.sections.forEach((s) => { const k = s.page + s.title; if (pdf.set.has(k)) s.on = pdf.set.get(k); });
  }
  function buildPdf() {
    const b = pdf.book, on = b.sections.filter((s) => s.on), n = on.reduce((a, s) => a + s.words, 0);
    $('pdfTitle').textContent = b.title || bareName(pdf.name); $('pdfSub').textContent = `${plural(on.length, 'part')} · ${n.toLocaleString()} words`; $('pdfAdd').disabled = !n;
    const row = (at, k, checked, title, note) => `<li><button role="checkbox" aria-checked="${checked}" data-${at}="${k}"><i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9"/></svg></i><span><b>${esc(title)}</b><small>${esc(note)}</small></span></button></li>`;
    $('pdfBody').innerHTML = `<ul class="pdfl">${b.sections.map((s, i) => row('sec', i, s.on, s.title || 'Untitled', s.why ? s.why : s.words.toLocaleString() + ' words')).join('')}</ul>` +
      (b.out.length ? `<div class="libh"><span>Left out</span></div><ul class="pdfl">${b.out.map((o, i) => row('out', i, (o.keys || [o.key]).every((k) => pdf.keep.has(k)), o.text || o.why, (o.text ? o.why + ' · ' : '') + plural(o.pages, pdf.raw.docs ? 'place' : 'page'))).join('')}</ul>` : '');
  }
  $('pdfBody').addEventListener('click', (e) => {
    const t = e.target.closest('button[role=checkbox]'); if (!t) return;
    if (t.dataset.sec != null) { const s = pdf.book.sections[+t.dataset.sec]; s.on = !s.on; pdf.set.set(s.page + s.title, s.on); }
    else { const o = pdf.book.out[+t.dataset.out], back = t.getAttribute('aria-checked') !== 'true'; (o.keys || [o.key]).forEach((k) => pdf.keep[back ? 'add' : 'delete'](k)); remakePdf(); }
    const sel = t.dataset.sec != null ? `[data-sec="${t.dataset.sec}"]` : `[data-out="${t.dataset.out}"]`; buildPdf(); const f = $('pdfBody').querySelector(sel); if (f) f.focus({ preventScroll: true });
  });
  $('pdfAdd').onclick = () => {
    const p = pdf; if (!p) return; pdf = null; closeSheet();
    const text = CS.pdfbook.text(p.book), file = bareName(p.name);
    ready(text).then((md) => addMarkdown(md, file)).then((r) => { if (p.raw.scan) CS.pdfread.forget(); return giveCover(r, p.raw.cover); }).then((r) => (p.col ? updateBook(r.id, (b) => { if (b.col !== p.col) delete b.topics; b.col = p.col; }).then(() => r) : r))
      .then((r) => { toast(addedMsg('Added to library')); openBook(r); }).catch((err) => toast('Could not add: ' + err.message));
  };
  function addBooks(list) {
    readIn(list)
      .then((recs) => { toast(addedMsg(`Added ${recs.length} book${recs.length === 1 ? '' : 's'}`)); closeSheet(); openBook(recs[0]); })
      .catch((err) => toast('Could not add: ' + err.message));
  }
  /* ---- Covers ---- */
  // A book without an uploaded image gets a generated cover: one of seven recipes (styles.css .cv-*), chosen from a
  // hash of its title so it stays the same, with the author at the top, the title at the bottom and a footer.
  // An uploaded cover is shown exactly as uploaded, with nothing drawn over it.
  const RECIPES = ['amber', 'orb', 'rings', 'lilac', 'moss', 'cloud', 'mono'];
  function recipeOf(title) { let h = 2166136261; for (const c of String(title || '')) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return RECIPES[h % RECIPES.length]; }
  function coverHTML(b, cls) {
    if (b.cover) return `<div class="cover img ${cls || ''}"><img src="${b.cover}" alt="" decoding="sync" draggable="false"></div>`;
    const t = String(b.title || 'Untitled'), longest = Math.max(...t.split(/\s+/).map((w) => w.length));
    const size = t.length > 34 || longest > 11 ? ' xs' : t.length > 16 || longest > 8 ? ' s' : '';
    const n = b.chapters || 0;
    return `<div class="cover gen cv-${recipeOf(t)} ${cls || ''}"><div class="bg"></div><div class="g">` +
      `<div class="gk">${esc(b.author || 'Codeshape')}</div><div class="gt g-title${size}">${esc(t)}</div>` +
      `<div class="gf"><span>${esc(b.part || (n ? `${n} ch.` : ''))}</span><span>${b.words ? Math.max(1, Math.round(b.words / 1000)) + 'k' : ''}</span></div></div></div>`;
  }
  // The glow behind a large cover: two colours taken from it, drawn as plain gradients (--g1, --g2 on `el`). Not a
  // blurred copy of the cover: iPhones clip a live blur to hard edges, and pale covers turned it grey.
  const GLOWS = { amber: ['255,140,50', '170,50,10'], orb: ['60,95,240', '95,135,255'], rings: ['226,72,28', '190,120,60'], lilac: ['140,110,250', '85,55,200'], moss: ['70,190,120', '25,95,65'], cloud: ['110,135,185', '70,95,150'], mono: ['200,145,75', '105,90,70'] };
  const glowCache = new Map();
  function imgGlow(img) {
    const w = 16, h = 24, c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    // Upper and lower half: the average, counting vivid pixels far more than grey, black or white ones; then brought
    // to a middle brightness so a dark cover still glows and a white one doesn't glare.
    const half = (y0, y1) => {
      let r = 0, gr = 0, b = 0, n = 0;
      for (let i = y0 * w * 4; i < y1 * w * 4; i += 4) {
        const hi = Math.max(d[i], d[i + 1], d[i + 2]), k = 0.02 + ((hi - Math.min(d[i], d[i + 1], d[i + 2])) / 255) ** 1.5;
        r += d[i] * k; gr += d[i + 1] * k; b += d[i + 2] * k; n += k;
      }
      const m = [r / n, gr / n, b / n], top = Math.max(...m, 1), f = Math.min(6, Math.max(150, Math.min(215, top)) / top);
      return m.map((v) => Math.round(v * f)).join(',');
    };
    return [half(0, h / 2), half(h / 2, h)];
  }
  function paintGlow(el, cover) {
    if (!el || !cover) return;
    const set = (c) => { el.style.setProperty('--g1', c[0]); el.style.setProperty('--g2', c[1]); };
    const img = cover.querySelector('img');
    if (!img) { set(GLOWS[RECIPES.find((r) => cover.classList.contains('cv-' + r))] || GLOWS.mono); return; }
    if (glowCache.has(img.src)) { set(glowCache.get(img.src)); return; }
    const go = () => { try { const c = imgGlow(img); glowCache.clear(); glowCache.set(img.src, c); set(c); } catch (e) { set(GLOWS.mono); } };
    if (img.complete && img.naturalWidth) go(); else img.addEventListener('load', go, { once: true });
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

  /* ================= Finishing a book ================= */
  /* The end card closes the text; "Finish book" (or Mark as finished in the Library's ⋯ menu) opens the finish
     sheet. The review lives in cs:review:<id> (see js/review.js) and is saved as it changes, so closing the sheet
     any way keeps it. Finishing records the date at once. Stats are real or left out: days from the first activity
     (cs:started), active reading time (cs:time), and the counts of highlights and notes. */
  const R = CS.review;
  const reviewOf = (id) => R.clean(kv.get('cs:review:' + id, null));
  const saveReview = (id, rv) => kv.set('cs:review:' + id, rv);
  const isFin = (id) => !!reviewOf(id).finishedAt;
  const fmtDate = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  const starsHTML = (r, cls) => `<i class="stars ${cls || ''}" style="--r:${r}" role="img" aria-label="${r} out of 5 stars"></i>`;
  const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const finSheet = $('sheet-finish');

  // The end card at the bottom of the open book: Finish book, or (once finished) the rating and See your review.
  function paintEndCard() {
    const el = $('endcard'); if (!el || !state.rec) return;
    const rv = reviewOf(state.rec.id), title = esc(state.book ? state.book.title : state.rec.title || '');
    el.classList.toggle('done', !!rv.finishedAt);
    el.innerHTML = '<div class="end-mark" aria-hidden="true"><i></i></div><div class="end-t">The end</div>' + (title ? `<div class="end-s">${title}</div>` : '') +
      (rv.finishedAt
        ? `<div class="end-fin"><span class="end-ok">${CHECK}Finished ${esc(fmtDate(rv.finishedAt))}</span>${rv.rating ? starsHTML(rv.rating, 'md') : ''}</div><button class="btn" id="endReview">See your review</button>`
        : '<button class="btn primary" id="endFinish">' + (state.rec.col ? 'Finish article' : 'Finish book') + '</button>');
  }

  let fin = null, finT = null, celebrateT = null;
  function openFinish(id, from) {
    if (openId === 'finish') return;
    flushTime();
    CS.books.get(id).then((rec) => {
      if (!rec || openId === 'finish') return;
      const rv = reviewOf(id), fresh = !rv.finishedAt;
      if (fresh) {
        rv.finishedAt = Date.now();
        // Freeze this reading's own figures: when it began and the time spent (only where they were tracked).
        const st = kv.get('cs:started:' + id, 0);
        if (Number.isFinite(st) && st > 0) { rv.startedAt = st; const t = numKv('cs:time:' + id); if (t) rv.secs = Math.round(t); }
        saveReview(id, rv);
      }
      fin = { id, rec, from: from || null, fresh, rv };
      if (state.rec && state.rec.id === id) paintEndCard();
      openSheet('finish');
    });
  }
  function buildFinish() {
    if (!fin) return;
    const { id, rec, rv } = fin;
    $('finKick').textContent = fin.fresh ? 'Finished' : 'Your review';
    const anns = loadAnns(id).sort((a, b) => a.s.i - b.s.i || a.s.o - b.s.o);
    const cells = R.stats({ finishedAt: rv.finishedAt, startedAt: rv.startedAt, added: rec.added, secs: rv.secs, first: !rv.readings.length,
      highlights: anns.filter((a) => a.c).length, notes: anns.filter((a) => a.note).length });
    let h = `<div class="fin" data-id="${esc(id)}"><div class="fin-hero"><div class="fin-glow" aria-hidden="true"></div><div class="fin-cover">${coverHTML(rec, 'xl')}</div></div>` +
      `<h2 class="fin-t">${esc(rec.title)}</h2>${rec.author ? `<div class="fin-a">${esc(rec.author)}</div>` : ''}` +
      `<div class="fin-done" id="finStamp"><span>${CHECK}Finished</span><em>${esc(fmtDate(rv.finishedAt))}</em></div>` +
      (cells.length ? `<div class="fin-stats" id="finStats">${cells.map((c) => `<div><b>${esc(c.n)}</b><span>${esc(c.label)}</span></div>`).join('')}</div>` : '') +
      `<section class="fin-sec rating"><div class="kick">Your rating</div><div class="rate" id="finRate" role="slider" tabindex="0" aria-label="Rating, in half stars" aria-valuemin="0" aria-valuemax="5" aria-valuestep="0.5">${starsHTML(rv.rating, 'lg')}</div><div class="rate-v" id="finRateV"></div></section>` +
      `<section class="fin-sec"><div class="kick">It was</div><div class="ftags" id="finTags">${R.TAGS.map((t) => `<button type="button" class="ftag" data-tag="${esc(t)}" aria-pressed="${rv.tags.includes(t)}">${esc(t)}</button>`).join('')}</div></section>` +
      `<section class="fin-sec" id="finThoughtsSec"><div class="kick">Your thoughts</div><textarea id="finText" rows="5" placeholder="What will you remember?" aria-label="Your thoughts" autocapitalize="sentences" spellcheck="true">${esc(rv.thoughts)}</textarea></section>`;
    if (rv.readings.length) {
      h += '<section class="fin-sec"><div class="kick">Earlier readings</div><ul class="fhist">' + rv.readings.slice().reverse().map((r) =>
        `<li><div class="fh-h">Earlier reading · ${esc(fmtDate(r.finishedAt))}${R.starText(r.rating) ? ' · ' + R.starText(r.rating) : ''}</div>${r.tags.length ? `<div class="fh-t">${r.tags.map(esc).join(' · ')}</div>` : ''}${r.thoughts ? `<p>${esc(r.thoughts)}</p>` : ''}</li>`).join('') + '</ul></section>';
    }
    if (!fin.fresh) {
      h += `<section class="fin-sec"><div class="kick">Highlights and notes<span>${anns.length}</span></div>` + (anns.length ? '<ul class="list annlist finanns">' + anns.map((a) => {
        const open = state.rec && state.rec.id === id, sec = open ? sectionOf(a.s.i) : '';
        const kind = !a.c ? 'Note' : (a.note ? 'Note · ' : '') + M.colorName(a.c) + (a.line ? ' line' : '');
        return `<li class="ann ${a.c ? 'k-hl' : 'k-note'}${a.orphan ? ' orphan' : ''}" style="--hlbar:${a.c ? swatch(a.c) : 'var(--faint)'}"><div class="main" data-i="${a.s.i}" role="button" tabindex="0"><div class="q">${esc(a.text)}</div>${a.note ? `<div class="anote">${esc(a.note)}</div>` : ''}` +
          `<div class="loc"><span class="kind">${esc(kind)}</span>${sec ? `<span>${esc(sec)}</span>` : ''}</div></div></li>`;
      }).join('') + '</ul>' : '<p class="fin-none">Nothing highlighted or noted in this book yet.</p>') + '</section>' +
        '<div class="fin-acts"><button class="btn" id="finAgain">Read again</button><button class="fin-link" id="finUndo">Not finished yet</button></div>';
    }
    $('finBody').innerHTML = h + '</div>';
    paintGlow($('finBody').querySelector('.fin-glow'), $('finBody').querySelector('.fin-cover .cover'));
    finSheet.querySelector('.sbody').scrollTop = 0;
    paintRate(); sizeFin();
  }
  const finBody = $('finBody');
  function saveFin() { if (fin) saveReview(fin.id, fin.rv); }
  function paintRate() {
    const r = $('finRate'); if (!r || !fin) return;
    const v = fin.rv.rating;
    r.querySelector('.stars').style.setProperty('--r', v);
    r.setAttribute('aria-valuenow', v); r.setAttribute('aria-valuetext', v ? `${v} out of 5` : 'No rating');
    $('finRateV').textContent = v ? `${v} of 5` : 'Tap or drag across the stars';
    $('finRateV').classList.toggle('on', !!v);
  }
  // Rating: tap or drag across the stars, in halves; tapping the value you already have clears it.
  let rateDrag = null;
  const rateAt = (e) => { const b = $('finRate').getBoundingClientRect(); return R.valueAt(e.clientX - b.left, b.width); };
  finBody.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('#finRate'); if (!el || !fin || e.button > 0) return;
    rateDrag = { id: e.pointerId, x0: e.clientX, from: fin.rv.rating, v: rateAt(e), moved: false };
    try { el.setPointerCapture(e.pointerId); } catch {}
    fin.rv.rating = rateDrag.v; paintRate();
  });
  finBody.addEventListener('pointermove', (e) => {
    const d = rateDrag; if (!d || e.pointerId !== d.id) return;
    if (Math.abs(e.clientX - d.x0) > 6) d.moved = true;
    const v = rateAt(e); if (v !== fin.rv.rating) { fin.rv.rating = v; d.v = v; paintRate(); }
  });
  const rateEnd = (e) => {
    const d = rateDrag; if (!d || e.pointerId !== d.id) return; rateDrag = null;
    if (e.type === 'pointercancel') fin.rv.rating = d.from;
    else if (!d.moved && d.v === d.from) fin.rv.rating = 0;
    paintRate(); saveFin();
    if (navigator.vibrate) navigator.vibrate(8);
  };
  finBody.addEventListener('pointerup', rateEnd); finBody.addEventListener('pointercancel', rateEnd);
  finBody.addEventListener('keydown', (e) => {
    if (!e.target.closest('#finRate') || !fin) return;
    const k = e.key, r = fin.rv.rating;
    let v = null;
    if (k === 'ArrowRight' || k === 'ArrowUp') v = Math.min(5, r + 0.5);
    else if (k === 'ArrowLeft' || k === 'ArrowDown') v = Math.max(0, r - 0.5);
    else if (k === 'Backspace' || k === 'Delete' || k === '0') v = 0;
    if (v == null) return;
    e.preventDefault(); fin.rv.rating = v; paintRate(); saveFin();
  });
  // Tags
  finBody.addEventListener('click', (e) => {
    const t = e.target.closest('.ftag');
    if (t && fin) {
      const on = t.getAttribute('aria-pressed') !== 'true'; t.setAttribute('aria-pressed', on);
      fin.rv.tags = R.TAGS.filter((x) => (x === t.dataset.tag ? on : fin.rv.tags.includes(x)));
      saveFin(); return;
    }
    const a = e.target.closest('.finanns .main');
    if (a && fin) { jumpFromFinish(+a.dataset.i); return; }
    if (e.target.closest('#finAgain') && fin) { readAgain(fin.id); return; }
    if (e.target.closest('#finUndo') && fin) { unfinish(fin.id); }
  });
  finBody.addEventListener('keydown', (e) => { const a = e.target.closest('.finanns .main'); if (a && (e.key === 'Enter' || e.key === ' ') && fin) { e.preventDefault(); jumpFromFinish(+a.dataset.i); } });
  // A highlight or note in the review: close the sheet and go there.
  function jumpFromFinish(i) {
    const id = fin.id; fin.from = null;
    if (state.rec && state.rec.id === id) { jumpWithReturn(i); return; }
    CS.books.get(id).then((b) => {
      if (!b) return;
      closeSheet(); openBook(b);
      setTimeout(() => scrollToClause(i, { block: 'center', pulse: true }), 450);
    });
  }
  // Thoughts: grows with the text, saves as you type. Keyboard-safe like the note card: the field is scrolled to the
  // top of the sheet's body while it is focused, the body pads itself by the keyboard's height (--kb), and the page
  // is put back at 0 if iOS moves it (see resetPage and the visualViewport handler).
  const finTA = () => $('finText');
  function sizeFin() {
    const ta = finTA(); if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight + 2, parseFloat(ta.style.maxHeight) || 360) + 'px';
  }
  finBody.addEventListener('input', (e) => {
    if (e.target.id !== 'finText' || !fin) return;
    sizeFin(); fin.rv.thoughts = e.target.value.slice(0, 20000);
    clearTimeout(finT); finT = setTimeout(saveFin, 300);
    finEnsure();
  });
  finBody.addEventListener('focusin', (e) => {
    if (e.target.id !== 'finText') return;
    finSheet.classList.add('typing');
    resetPage(); setTimeout(() => { resetPage(); finEnsure(true); }, 60);
  });
  finBody.addEventListener('focusout', (e) => {
    if (e.target.id !== 'finText') return;
    clearTimeout(finT); saveFin();
    setTimeout(() => { if (document.activeElement !== finTA()) { finSheet.classList.remove('typing'); const ta = finTA(); if (ta) { ta.style.maxHeight = ''; sizeFin(); } } }, 80);
  });
  // With the field focused: bring its section to the top of the body and limit its height to what the keyboard leaves.
  function finEnsure(scroll) {
    const ta = finTA(); if (openId !== 'finish' || !ta || document.activeElement !== ta) return;
    const body = finSheet.querySelector('.sbody'), sec = $('finThoughtsSec');
    const vv = window.visualViewport, real = vv && innerHeight - vv.height > 80;
    const bottom = real ? vv.offsetTop + vv.height : appHeight();
    const bTop = body.getBoundingClientRect().top;
    if (scroll || real) {
      const d = sec.getBoundingClientRect().top - bTop - 4;
      if (Math.abs(d) > 1) body.scrollTop += d;
    }
    ta.style.maxHeight = Math.max(110, Math.round(bottom - ta.getBoundingClientRect().top - (real ? 14 : 80))) + 'px';
    sizeFin();
    // The caret line must stay visible while typing at the end of a long text.
    if (ta.selectionStart === ta.value.length) ta.scrollTop = ta.scrollHeight;
  }
  // Done: a small finish animation (the cover settles, "Finished" stamps in) the first time; then close.
  $('finDone').onclick = () => {
    if (!fin) { closeSheet(); return; }
    if (document.activeElement === finTA()) finTA().blur();
    clearTimeout(finT); saveFin();
    if (fin.fresh && !reduceMotion() && !celebrateT) {
      finSheet.classList.add('celebrate');
      celebrateT = setTimeout(() => { celebrateT = null; closeSheet(); }, 1150);
      return;
    }
    closeSheet();
  };
  // Called by closeSheet while the finish sheet is the open one.
  function finClosed() {
    clearTimeout(finT); clearTimeout(celebrateT); celebrateT = null;
    const f = fin;
    if (f) saveFin();
    fin = null;
    if (document.activeElement === finTA()) finTA().blur();
    setTimeout(() => finSheet.classList.remove('celebrate', 'typing'), 400);
    if (!f) return;
    if (state.rec && state.rec.id === f.id) paintEndCard();
    if (f.from === 'lib') setTimeout(() => { if (!openId) { stayInCol = true; openSheet('lib'); } }, 380);
  }
  // Start the book again from its first line: the finished review moves to the book's history, the place, start date and
  // reading time begin anew (the saved place too). Highlights and notes are kept.
  function readAgain(id) {
    flushTime();
    const keep = { review: kv.get('cs:review:' + id, null), pos: kv.get('cs:pos:' + id, null), place: kv.get(placeKey(id), undefined), started: kv.get('cs:started:' + id, undefined), time: kv.get('cs:time:' + id, undefined) };
    const rv = reviewOf(id);
    if (rv.finishedAt) {
      const e = { finishedAt: rv.finishedAt, rating: rv.rating, tags: rv.tags, thoughts: rv.thoughts };
      if (rv.startedAt) { e.startedAt = rv.startedAt; if (rv.secs != null) e.secs = rv.secs; }
      rv.readings.push(e);
    }
    const next = { finishedAt: null, rating: 0, tags: [], thoughts: '', readings: rv.readings };
    saveReview(id, next);
    kv.del('cs:pos:' + id); kv.set(placeKey(id), null); kv.del('cs:started:' + id); kv.del('cs:time:' + id);
    fin = null; // (so closing the sheet does not write the old review back)
    if (acc && acc.id === id) { acc.secs = 0; acc.started = false; acc.dirty = false; }
    if (openId) closeSheet();
    CS.books.get(id).then((b) => {
      if (!b) return;
      openBook(b);
      toast('Starting again from the first line', 'Undo', () => {
        const put = (k, v) => (v === undefined || v === null ? kv.del(k) : kv.set(k, v));
        put('cs:review:' + id, keep.review); put('cs:pos:' + id, keep.pos); if (keep.place === undefined) kv.del(placeKey(id)); else kv.set(placeKey(id), keep.place); put('cs:started:' + id, keep.started); put('cs:time:' + id, keep.time);
        if (state.rec && state.rec.id === id) { openBook(state.rec); } paintEndCard();
        if (openId === 'lib') buildLib();
      }, 6000);
    });
  }
  // "Not finished yet": clears the finished state (the rating, tags and thoughts stay for when it is finished).
  function unfinish(id) {
    const rv = reviewOf(id), was = rv.finishedAt, snap = { startedAt: rv.startedAt, secs: rv.secs };
    if (!was) return;
    rv.finishedAt = null; delete rv.startedAt; delete rv.secs;
    saveReview(id, rv);
    if (fin) fin.rv = rv;
    closeSheet();
    toast('Marked as not finished', 'Undo', () => { const r = reviewOf(id); r.finishedAt = was; if (snap.startedAt) r.startedAt = snap.startedAt; if (snap.secs != null) r.secs = snap.secs; saveReview(id, r); paintEndCard(); if (openId === 'lib') buildLib(); });
    if (state.rec && state.rec.id === id) paintEndCard();
  }

  /* ---- Reading progress per book (from its saved place) ---- */
  function progressOf(b) {
    const pos = kv.get('cs:pos:' + b.id, null);
    const total = b.clauses || 0;
    if (!pos || pos.top || !total) return 0;
    return Math.min(1, (pos.i + 1) / total);
  }
  function progressLine(b, p) {
    if (isFin(b.id)) return 'Finished';
    if (p >= 0.98) return 'At the end';
    const mins = fmtMin(b.words * (1 - p) / wpm());
    return p > 0 ? `${Math.round(p * 100)}% · ${mins} left` : `New · ${mins}`;
  }
  // The hero's figures: a big percentage and the time left.
  function heroProg(b, p) {
    const rv = reviewOf(b.id);
    if (rv.finishedAt) return `<b>Finished</b><em>${rv.rating ? starsHTML(rv.rating, 'md') : esc(fmtDate(rv.finishedAt))}</em>`;
    if (p >= 0.98) return '<b>At the end</b><em></em>';
    const mins = fmtMin(b.words * (1 - p) / wpm());
    return p > 0 ? `<b>${Math.round(p * 100)}<i>%</i></b><em>${mins.replace(/( h \d+) min$/, '$1')} left</em>` : `<b>New</b><em>${mins}</em>`;
  }

  /* ---- Library sheet ---- */
  let libBooks = [], libSeq = 0;
  function buildLib() {
    closeBookMenu(true);
    const seq = ++libSeq; // only the latest build paints
    Promise.all([CS.books.all(), CS.books.usingIndexedDB(), CS.cols.all()]).then(([all, idb, cs]) => {
      if (seq !== libSeq) return;
      cols = cs;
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
      if (libCol && !colOf(libCol)) libCol = null;
      paintColMode();
      if (libCol) { buildCol(); return; }
      // The shelf goes by what you are doing with a book, which the app already knows: reading it, not started, finished.
      // An article of a collection that is gone counts as a loose book.
      const loose = all.filter((b) => !colOf(b.col));
      const done = loose.filter((b) => isFin(b.id)), open = loose.filter((b) => !isFin(b.id) && b !== cur);
      const going = open.filter((b) => progressOf(b) > 0), next = open.filter((b) => !progressOf(b));
      const groups = cols.map((c) => ({ c, arts: all.filter((b) => b.col === c.id) })).map((x) => Object.assign(x, { t: Math.max(x.c.added || 0, ...x.arts.map(opened)) })).sort((x, y) => y.t - x.t);
      const n = loose.length + cols.length, reading = going.length + (cur && !isFin(cur.id) && progressOf(cur) > 0 ? 1 : 0);
      $('libKick').textContent = n ? `Library · ${[loose.length || !cols.length ? plural(loose.length, 'book') : '', cols.length ? plural(cols.length, 'collection') : ''].filter(Boolean).join(' · ')}` : 'Library';
      $('libSub').textContent = n ? [reading ? `${reading} reading` : '', done.length ? `${done.length} finished` : ''].filter(Boolean).join(' · ') || 'Nothing started yet' : 'No books yet';
      if (libAll) { buildAll(loose, groups, cur, seq); return; }

      // The spines need their covers' colours first (kept after the first time, so this is immediate from then on).
      withTones(done).then(() => {
        if (seq !== libSeq) return;
        if (cur) {
          const p = isFin(cur.id) ? 1 : progressOf(cur);
          const ci = state.book ? Math.max(0, lastAbove(state.chapters, readLine() + 40)) : 0;
          const nch = state.book ? state.book.chapters.length : cur.chapters;
          const at = colOf(cur.col) ? esc(colOf(cur.col).title) : nch > 1 ? `Chapter ${ci + 1} of ${nch}` : '';
          // An inverse card: the cover big, its colour bleeding into the card behind it.
          $('libHero').innerHTML = `<div class="hero" data-open="${cur.id}">${heroCover(cur, 'lg')}<div class="hero-i">` +
            `<div class="hero-k"><b>Continue</b></div><div class="hero-t">${esc(cur.title)}</div>` +
            (cur.author ? `<div class="hero-a">${esc(cur.author)}</div>` : '') +
            `<div class="hero-p">${at ? `<div class="hero-k">${at}</div>` : ''}<span>${heroProg(cur, p)}</span><div class="bar"><i style="width:${(p * 100).toFixed(1)}%"></i></div></div></div>` +
            `<button class="more" data-more="${cur.id}" aria-label="Options for ${esc(cur.title)}">${MORE}</button></div>`;
          paintGlow($('libHero').firstElementChild, $('libHero').querySelector('.cover'));
        } else $('libHero').innerHTML = '';

        // "All by color" stands beside the last heading: the finished shelf once there is one.
        const last = done.length ? 'fin' : groups.length ? 'cols' : next.length ? 'next' : 'read';
        const head = (id, t, k) => `<div class="libh"><h3>${t}<small>${k}</small></h3>${id === last && n > 1 ? '<button class="see" id="btnAll">All by color</button>' : ''}</div>`;
        $('libRead').innerHTML = !n ? `<button class="addrow" id="tileAdd"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>Add a book</button>`
          : going.length ? head('read', cur ? 'Also reading' : 'Reading', going.length) + `<ul class="tiles">${going.map((b) => bookTile(b, cur)).join('')}</ul>` : '';
        const row = $('libNext').querySelector('.tilerow'), left = row ? row.scrollLeft : 0;
        $('libNext').innerHTML = next.length ? head('next', 'Up next', next.length) + `<ul class="tilerow">${next.map((b) => bookTile(b, cur)).join('')}</ul>` : '';
        if (left) $('libNext').querySelector('.tilerow') && ($('libNext').querySelector('.tilerow').scrollLeft = left);
        $('libCols').innerHTML = groups.length ? head('cols', 'Collections', groups.length) + groups.map(({ c, arts }) => colCard(c, arts, cur)).join('') : '';
        $('libFin').innerHTML = done.length ? head('fin', 'Finished', done.length) + '<div id="bookcase"></div>' : '';
        finished = done; if (!done.some((b) => b.id === pulled)) pulled = null;
        buildCase();
        $('libSample').hidden = all.some((b) => b.id === 'sample');
        $('libNote').textContent = idb ? 'Books and covers are stored on this device and work offline.' : 'IndexedDB is unavailable here, so books are kept in local storage (smaller limit).';
        bkNote();
        if (backFrom) shelfBack();
      });
    });
  }
  // One book as its full cover, with its progress, name and the ⋯ menu below.
  function bookTile(b, cur) {
    const rv = reviewOf(b.id), done = !!rv.finishedAt, p = done ? 1 : progressOf(b), isCur = cur && b.id === cur.id;
    return `<li class="tile${isCur ? ' cur' : ''}${done ? ' done' : ''}" data-open="${b.id}"><div class="tile-c">${coverHTML(b)}</div>` +
      (!done && p > 0 && p < 0.98 ? `<div class="tbar"><i style="width:${(p * 100).toFixed(1)}%"></i></div>` : '') +
      `<div class="tile-i"><div class="tile-t">${esc(b.title)}</div>` +
      `<div class="tile-m"><span>${esc(b.author || (b.chapters ? plural(b.chapters, 'chapter') : ''))}</span><span class="st">${done ? 'Finished' : esc(progressLine(b, p).replace(/ left$/, ''))}</span>${done && rv.rating ? starsHTML(rv.rating, 'sm') : ''}</div>` +
      `<button class="more" data-more="${b.id}" aria-label="Options for ${esc(b.title)}">${MORE}</button></div></li>`;
  }

  /* ---- The finished shelf ----
     A finished book stands spine out, in the colour of its cover, so the pile that only grows takes the least room.
     Tapping a spine pulls the book out: its full cover stands in a tray right under that shelf, and the shelf keeps the
     gap. The spine itself stays in the page as the gap, so nothing else moves. js/shelf.js has the arithmetic. */
  const SH = CS.shelf;
  let finished = [], pulled = null, caseW = 0;
  // Spine colours of uploaded covers, kept in cs:tones as { id: [which cover, tone] }.
  const coverKey = (b) => b.cover.length + b.cover.slice(-10);
  const toneOf = (b) => {
    if (!b.cover) { const r = recipeOf(b.title || 'Untitled'), [g, ink] = SH.RECIPE[r]; return { g, ink, r }; }
    const t = tones[b.id]; return t && t[0] === coverKey(b) && t[1] || { g: '#3a3835', ink: '#ffffff', x: 0.5 };
  };
  let tones = kv.get('cs:tones', {}) || {};
  function withTones(list) {
    const need = list.filter((b) => b.cover && !(tones[b.id] && tones[b.id][0] === coverKey(b)));
    const one = (b) => new Promise((ok) => {
      const img = new Image(); img.onerror = ok;
      img.onload = () => {
        try {
          const w = 144, h = 216, c = document.createElement('canvas'); c.width = w; c.height = h;
          const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, w, h);
          tones[b.id] = [coverKey(b), SH.tone(g.getImageData(0, 0, w, h).data, w, h)];
        } catch {}
        ok();
      };
      img.src = b.cover;
    });
    const font = list.some((b) => b.cover) && document.fonts && document.fonts.load ? document.fonts.load('800 20px Archivo').catch(() => {}) : null;
    const work = Promise.all([font, ...need.map(one)]).then(() => {
      if (!need.length) return;
      for (const id of Object.keys(tones)) if (!libBooks.some((b) => b.id === id && b.cover) && !cols.some((c) => c.id === id)) delete tones[id];
      kv.set('cs:tones', tones);
    });
    return Promise.race([work, new Promise((ok) => setTimeout(ok, 2500))]); // a cover that will not load never holds up the Library
  }
  const PANEL_H = 114; // the framed panel of art on a spine (.sp-a)
  const ruler = document.createElement('canvas').getContext('2d');
  function spineOf(b) {
    const t = toneOf(b), art = !!b.cover, h = SH.height(b.title), name = SH.spineTitle(b.title);
    ruler.font = art ? '800 100px Archivo, Geist, sans-serif' : '640 100px Geist, sans-serif';
    const w = SH.width(b.words), f = SH.fit(name, w, h - 24 - PANEL_H - 11, (x) => Math.max(0.1, art ? ruler.measureText(x.toUpperCase()).width / 100 : ruler.measureText(x).width / 100 - 0.02 * x.length));
    return { b, t, h, f, w, at: reviewOf(b.id).finishedAt };
  }
  function spineHTML(x) {
    const { b, t, h, f, w } = x;
    // The panel of art: the cover drawn so that the part with the picture fills the panel, moved to its liveliest slice.
    const ch = PANEL_H / SH.PANEL.h, cw = ch / 1.5;
    const strip = b.cover ? `<img src="${b.cover}" alt="" draggable="false" style="width:${cw.toFixed(1)}px;height:${ch}px;left:${((w - 12) / 2 - t.x * cw).toFixed(1)}px;top:${(PANEL_H / 2 - 1 - SH.PANEL.y * ch).toFixed(1)}px">` : `<span class="cover gen cv-${t.r}"><span class="bg"></span><span class="g"></span></span>`;
    return `<button class="spine${b.cover ? ' art' : ' r-' + t.r}${x.lean ? ' lean' : ''}" data-spine="${b.id}" style="width:${w}px;--h:${h}px;--c:${t.g};--on:${t.ink}" aria-expanded="false" aria-label="${esc(b.title + (b.author ? ', ' + b.author : ''))}">` +
      `<span class="sp-t" style="font-size:${f.fs.toFixed(1)}px"><span>${f.lines.map(esc).join('<br>')}</span></span><span class="sp-a">${strip}</span></button>`;
  }
  function buildCase() {
    const el = $('bookcase'); if (!el) return;
    caseW = el.clientWidth;
    const room = caseW - 44, shelves = SH.pack(finished.map(spineOf), room, 2);
    // The last book of all leans on its neighbour when there is room for it.
    const end = shelves[shelves.length - 1]; if (end && end.items.length > 1 && room - end.used > 38) end.items[end.items.length - 1].lean = true;
    el.innerHTML = shelves.map((s) => `<div class="bshelf" role="group" aria-label="Finished in ${s.year}"><div class="books">${s.items.map(spineHTML).join('')}</div>` +
      `<div class="plank">${s.n ? `<span>${s.year}</span><span>${plural(s.n, 'book')}</span>` : ''}</div></div>`).join('');
    paintPulled(true);
  }
  const spineEl = (id) => [...$('libFin').querySelectorAll('.spine')].find((e) => e.dataset.spine === id);
  function paintPulled(still) {
    const el = $('bookcase'), old = el.querySelector('.tray'); if (old) old.remove();
    for (const s of el.querySelectorAll('.spine')) {
      const out = s.dataset.spine === pulled, was = s.classList.contains('out');
      s.classList.toggle('out', out); s.setAttribute('aria-expanded', out);
      s.classList.toggle('back', was && !out && !still);
      const by = s.previousElementSibling; s.classList.toggle('up', s.classList.contains('lean') && !!by && by.dataset.spine === pulled); // nothing left to lean on
    }
    const b = pulled && finished.find((x) => x.id === pulled), at = b && spineEl(pulled); if (!at) return;
    const rv = reviewOf(b.id), when = new Date(rv.finishedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    at.closest('.bshelf').insertAdjacentHTML('afterend', `<div class="tray${still ? ' still' : ''}" style="--c:${toneOf(b).g}"><div class="tray-c" data-open="${b.id}">${coverHTML(b)}</div><div class="tray-i"><div class="tray-t">${esc(b.title)}</div>` +
      (b.author ? `<div class="tray-a">${esc(b.author)}</div>` : '') + (rv.rating ? `<div class="tray-r">${starsHTML(rv.rating, 'md')}</div>` : '') + `<div class="kick">Finished ${esc(when)}</div>` +
      `<div class="tray-b"><button class="btn primary" data-open="${b.id}">Open</button><button class="tray-x" data-spine="${b.id}">Put back</button></div>` +
      `<button class="more" data-more="${b.id}" aria-label="Options for ${esc(b.title)}">${MORE}</button></div></div>`);
  }
  function pull(id) {
    const spine = spineEl(id); if (!spine) return;
    const tray = $('bookcase').querySelector('.tray');
    if (pulled === id) { // put it back
      pulled = null;
      const end = () => { paintPulled(); if (document.activeElement === document.body) spine.focus({ preventScroll: true }); };
      if (!tray || !tray.animate || reduceMotion()) { end(); return; }
      tray.style.overflow = 'hidden';
      const a = tray.animate([{ height: tray.offsetHeight + 'px', opacity: 1 }, { height: 0, marginTop: 0, paddingTop: 0, paddingBottom: 0, opacity: 0 }], { duration: 240, easing: 'ease-in-out' });
      a.onfinish = a.oncancel = () => { if (!pulled && tray.isConnected) end(); };
      return;
    }
    pulled = id;
    const shelf = spine.closest('.bshelf'), y = shelf.getBoundingClientRect().top;
    paintPulled();
    libBody.scrollTop += shelf.getBoundingClientRect().top - y; // a tray closing further up must not move the shelf in hand
    const view = libBody.getBoundingClientRect(), t = shelf.nextElementSibling.getBoundingClientRect();
    const by = Math.min(t.bottom - view.bottom, shelf.getBoundingClientRect().top - view.top - 14);
    if (by > 0) libBody.scrollBy({ top: by, behavior: reduceMotion() ? 'auto' : 'smooth' });
  }
  addEventListener('resize', () => { const el = $('bookcase'); if (openId === 'lib' && el && el.clientWidth && el.clientWidth !== caseW) buildCase(); });

  /* ---- All books: every cover at full size, collections included, by colour, name or latest ---- */
  let libAll = false, allTop = 0, allSort = 'color';
  function buildAll(loose, groups, cur, seq) {
    $('allSort').innerHTML = [['recent', 'Recent'], ['az', 'A–Z'], ['color', 'Color']].map(([k, t]) => `<button role="radio" data-sort="${k}" aria-checked="${k === allSort}" class="${k === allSort ? 'on' : ''}">${t}</button>`).join('');
    const opened = (b) => kv.get('cs:opened:' + b.id, 0) || b.added || 0;
    let list = [...loose.map((b) => ({ b, x: b, t: opened(b) })), ...groups.map((g) => ({ g, x: g.c, t: g.t }))].sort((p, q) => q.t - p.t);
    (allSort === 'color' ? withTones(list.map((i) => i.x)) : Promise.resolve()).then(() => {
      if (seq !== libSeq) return;
      if (allSort === 'az') list.sort((p, q) => byName(p.x.title, q.x.title));
      if (allSort === 'color') list = list.map((i) => ({ i, k: SH.order(toneOf(i.x).g) })).sort((p, q) => p.k - q.k).map((o) => o.i);
      $('allList').innerHTML = list.map((i) => (i.b ? bookTile(i.b, cur) : colTile(i.g.c, i.g.arts, cur))).join('');
      if (backFrom) shelfBack();
    });
  }
  function showAll(on) {
    if (on) { shelfTop = libBody.scrollTop; allSort = 'color'; }
    libAll = on; paintColMode(); buildLib();
    libBody.scrollTop = on ? 0 : shelfTop;
    const v = $(on ? 'allView' : 'shelfView'); if (v.animate && !reduceMotion()) v.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
  }
  $('allSort').addEventListener('click', (e) => { const b = e.target.closest('[data-sort]'); if (b) { allSort = b.dataset.sort; libBody.scrollTop = 0; buildLib(); } });
  const MORE = '<svg viewBox="0 0 24 24"><circle cx="5.5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.4" fill="currentColor" stroke="none"/></svg>';

  function openFromLib(id) { CS.books.get(id).then((b) => { if (!b) return; closeSheet(); if (!state.rec || state.rec.id !== id) openBook(b); }); }
  $('sheet-lib').addEventListener('click', (e) => {
    const more = e.target.closest('[data-more]');
    if (more) { e.stopPropagation(); (/^col:/.test(more.dataset.more) ? openColMenu : openBookMenu)(more.dataset.more); return; }
    if (e.target.closest('#tileAdd')) { pickFiles(null); return; }
    if (e.target.closest('#btnAll')) { showAll(true); return; }
    const op = e.target.closest('[data-open], [data-col], [data-spine]'); if (!op || e.target.closest('.bookmenu')) return;
    if (op.dataset.spine) pull(op.dataset.spine);
    else if (op.dataset.col) showCol(op.dataset.col, op.querySelector('.cover'));
    else openFromLib(op.dataset.open);
  });
  $('sheet-lib').addEventListener('contextmenu', (e) => {
    const t = e.target.closest('[data-open], [data-col], [data-spine]'); if (!t) return;
    e.preventDefault(); if (t.dataset.col) openColMenu(t.dataset.col); else openBookMenu(t.dataset.open || t.dataset.spine);
  });

  /* ---- Collections: articles that share one place on the shelf ----
     Each article is an ordinary book record with `col` (its collection's id) and `topics` (names you gave it), so it
     keeps its own place, highlights, notes and review. A topic exists as long as some article has it. */
  let cols = [], libCol = null, stayInCol = false /* back from the finish sheet */, colTopic = null, colQuery = '', shelfTop = 0;
  let colSort = kv.get('cs:colsort', 'recent') === 'az' ? 'az' : 'recent';
  const colOf = (id) => (id ? cols.find((c) => c.id === id) || null : null);
  const artsOf = (id) => libBooks.filter((b) => b.col === id);
  const topicsIn = (b) => (Array.isArray(b.topics) ? b.topics.filter((t) => typeof t === 'string' && t) : []);
  const isRead = (b) => isFin(b.id) || progressOf(b) >= 0.98;
  const byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
  const colCover = (c, arts, cls) => coverHTML({ title: c.title, cover: c.cover, author: 'Collection', part: plural(arts.length, 'article'), words: arts.reduce((n, b) => n + (b.words || 0), 0) }, cls);
  // The Continue card: an article without its own cover wears its collection's.
  const heroCover = (b, cls) => { const c = !b.cover && colOf(b.col); return c ? colCover(c, artsOf(c.id), cls) : coverHTML(b, cls); };
  function colTile(c, arts, cur) {
    const read = arts.filter(isRead).length, on = cur && cur.col === c.id;
    return `<li class="tile coltile${on ? ' cur' : ''}" data-col="${c.id}"><div class="tile-c">${colCover(c, arts)}</div>` +
      (read ? `<div class="tbar"><i style="width:${(read / arts.length * 100).toFixed(1)}%"></i></div>` : '') +
      `<div class="tile-i"><div class="tile-t">${esc(c.title)}</div><div class="tile-m"><span>${plural(arts.length, 'article')}</span><span class="st">${read} read</span></div>` +
      `<button class="more" data-more="${c.id}" aria-label="Options for ${esc(c.title)}">${MORE}</button></div></li>`;
  }
  // What to read on in a collection: the unread article opened last; if none has been opened, the first by name.
  function nextIn(arts) {
    const left = arts.filter((b) => !isRead(b)), going = left.find((b) => kv.get('cs:opened:' + b.id, 0) > 0);
    return { going, next: going || left.slice().sort((a, b) => byName(a.title, b.title))[0] };
  }
  const I_ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M12.5 6.5L18 12l-5.5 5.5"/></svg>';
  // On the shelf a collection has a row to itself: its cover, and beside it the article to read next.
  function colCard(c, arts) {
    const read = arts.filter(isRead).length, { going, next } = nextIn(arts);
    return `<div class="colcard" data-col="${c.id}"><div class="tile coltile"><div class="tile-c">${colCover(c, arts)}</div></div><div class="cc-i"><div class="cc-t">${esc(c.title)}</div>` +
      `<div class="kick">${plural(arts.length, 'article')}<br>${read} read</div>` + (read ? `<div class="tbar"><i style="width:${(read / arts.length * 100).toFixed(1)}%"></i></div>` : '') +
      (next ? `<div class="cc-n"><div class="kick">${going ? 'Continue' : read ? 'Next article' : 'Start with'}</div><button data-open="${next.id}"><span>${esc(next.title)}</span>${I_ARROW}</button></div>` : '') +
      `<button class="more" data-more="${c.id}" aria-label="Options for ${esc(c.title)}">${MORE}</button></div></div>`;
  }
  // Switch the sheet between the shelf and one collection.
  const libBody = $('sheet-lib').querySelector('.sbody');
  function paintColMode() {
    const c = colOf(libCol), sh = $('sheet-lib'), all = libAll && !c;
    sh.classList.toggle('in-col', !!c); sh.classList.toggle('in-all', all);
    if (!c) sh.classList.remove('scrolled', 'searching');
    if ($('colView').hidden === !!c || $('allView').hidden === all) swipeReset(); // the page changes: undo a swipe's offset
    $('colView').hidden = !c; $('allView').hidden = !all; $('allSort').hidden = !all; $('shelfView').hidden = !!c || all;
    $('colBack').hidden = !c && !all; $('colMore').hidden = !c; $('libKick').hidden = !!c || all; $('libSub').hidden = !!c || all;
    $('colBack').lastChild.textContent = c && libAll ? 'All books' : 'Library';
    $('libTitle').textContent = c ? c.title : all ? 'All books' : 'Your shelf'; // in a collection: the small title once the large one has scrolled away
    $('btnAdd').setAttribute('aria-label', c ? 'Add articles' : 'Add books');
  }
  // One cover moving between its place on the shelf and the large one in the collection: `el` starts where `from` was.
  const EASE_OUT = 'cubic-bezier(.22,.9,.28,1)';
  function flyCover(el, from) {
    if (!el || !from || !el.animate || reduceMotion()) return;
    const to = el.getBoundingClientRect(); if (!to.width || !from.width) return;
    el.animate([{ transformOrigin: '0 0', transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: 480, easing: EASE_OUT });
  }
  // cover: the tapped tile's, which grows into the collection's large cover.
  function showCol(id, cover) {
    if (!libCol) { if (libAll) allTop = libBody.scrollTop; else shelfTop = libBody.scrollTop; }
    libCol = id; colTopic = null; colQuery = ''; $('colQ').value = ''; colHero = '';
    if (!cover) { buildLib(); libBody.scrollTop = 0; return; }
    const from = cover.getBoundingClientRect();
    paintColMode(); libBody.scrollTop = 0; buildCol();
    const v = $('colView'); v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter');
    setTimeout(() => v.classList.remove('enter'), 1000);
    flyCover($('colHero').querySelector('.cover'), from);
  }
  let backFrom = null; // leaving a collection: where its large cover was, until the shelf is painted
  function leaveCol() {
    const c = $('colHero').querySelector('.cover'), r = c && c.getBoundingClientRect();
    backFrom = { id: libCol, rect: r && r.bottom > libBody.getBoundingClientRect().top ? r : null };
    libCol = null; buildLib();
  }
  function shelfBack() {
    const { id, rect } = backFrom; backFrom = null;
    libBody.scrollTop = libAll ? allTop : shelfTop;
    if (reduceMotion() || !libBody.animate) return;
    const tile = $(libAll ? 'allList' : 'libCols').querySelector(`[data-col="${id}"]`);
    for (const el of libAll ? $('allList').children : [$('libHero'), $('libRead'), $('libNext'), $('libFin'), ...$('libCols').children]) if (el !== tile) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
    if (!tile) return;
    tile.style.zIndex = 3; setTimeout(() => { tile.style.zIndex = ''; }, 500);
    flyCover(tile.querySelector('.cover'), rect);
  }
  const libGoBack = () => (libCol ? leaveCol() : showAll(false));
  $('colBack').onclick = libGoBack;
  // Swipe right from the left side: the same as the back button. The page follows the finger; past a third of the
  // width, or with a flick, it goes back (a collection's cover flies home from where the finger left it).
  // Up and down moves stay with the sheet's own drag handler, which leaves sideways ones alone.
  const SWIPE_ZONE = 44;
  function swipeReset() {
    $('sheet-lib').classList.remove('swiping', 'swipe-end');
    for (const v of [$('colView'), $('allView')]) { v.style.removeProperty('--swipe'); v.style.removeProperty('--swipe-o'); }
  }
  {
    const sh = $('sheet-lib');
    let g = null;
    const settle = () => { // not far enough: the page slides back
      sh.classList.add('swipe-end');
      g.view.style.setProperty('--swipe', '0px'); g.view.style.setProperty('--swipe-o', '1');
      const id = g.id; g = null;
      setTimeout(() => { if (id === swipeId) swipeReset(); }, 300);
    };
    let swipeId = 0;
    sh.addEventListener('touchstart', (e) => {
      if (g) { if (g.on) settle(); g = null; return; } // a second finger calls it off
      if (e.touches.length !== 1 || !(libCol || libAll) || !sh.classList.contains('open') || sh.classList.contains('menu-open')) return;
      const t = e.touches[0], left = sh.getBoundingClientRect().left;
      if (t.clientX - left > SWIPE_ZONE) return;
      g = { id: ++swipeId, view: $(libCol ? 'colView' : 'allView'), x0: t.clientX, y0: t.clientY, on: false, d: 0, lx: t.clientX, lt: performance.now(), v: 0 };
    }, { passive: true });
    sh.addEventListener('touchmove', (e) => {
      if (!g) return;
      const t = e.touches[0], dx = t.clientX - g.x0, dy = t.clientY - g.y0;
      if (!g.on) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        if (dx <= Math.abs(dy)) { g = null; return; }
        g.on = true; g.x0 += 6; swipeReset(); sh.classList.add('swiping');
      }
      if (e.cancelable) e.preventDefault();
      const now = performance.now();
      g.v = 0.6 * ((t.clientX - g.lx) / Math.max(1, now - g.lt)) + 0.4 * g.v;
      g.lx = t.clientX; g.lt = now; g.d = Math.max(0, t.clientX - g.x0);
      g.view.style.setProperty('--swipe', g.d.toFixed(1) + 'px');
      g.view.style.setProperty('--swipe-o', Math.max(0.15, 1 - g.d / sh.offsetWidth * 1.3).toFixed(3));
    }, { passive: false });
    sh.addEventListener('touchend', () => {
      if (!g) return;
      if (!g.on) { g = null; return; }
      const v = performance.now() - g.lt > 80 ? 0 : g.v; // the finger rested before it was lifted: no flick
      if (!(v > 0.3 && g.d > 12) && !(g.d > sh.offsetWidth / 3 && v > -0.2)) { settle(); return; }
      g = null; $('colQ').blur();
      libGoBack(); // the page stays where the finger left it until the shelf is painted (paintColMode)
    });
    sh.addEventListener('touchcancel', () => { if (g && g.on) settle(); g = null; });
  }
  libBody.addEventListener('scroll', () => {
    if (!libCol) return;
    const t = $('colHero').querySelector('.ch-t');
    $('sheet-lib').classList.toggle('scrolled', !!t && t.getBoundingClientRect().bottom < libBody.getBoundingClientRect().top + 4);
  }, { passive: true });
  // The large head: the cover on two loose sheets, the name, the figures, and one button to read on.
  let colHero = '';
  function buildColHero(arts) {
    const c = colOf(libCol), read = arts.filter(isRead).length;
    const hours = Math.round(arts.reduce((n, b) => n + (b.words || 0), 0) / wpm() / 6) / 10;
    const { going, next } = nextIn(arts);
    const h = `<div class="ch-c"><i></i><i></i>${colCover(c, arts)}</div><h2 class="ch-t">${esc(c.title)}</h2>` +
      `<div class="libsub" id="colSub">${arts.length ? `${plural(arts.length, 'article')} · ${read} read · ${hours || '<0.1'} h` : 'Nothing here yet'}</div>` +
      (read ? `<div class="bar ch-p"><i style="width:${(read / arts.length * 100).toFixed(1)}%"></i></div>` : '') +
      (next ? `<button class="btn primary ch-go" data-open="${next.id}">${I_ARROW}<span>${going ? 'Continue ·' : 'Start with'} ${esc(next.title)}</span></button>` : '');
    if (h === colHero) return; // nothing changed: keep the picture from blinking
    colHero = h; $('colHero').innerHTML = h;
    paintGlow($('sheet-lib'), $('colHero').querySelector('.cover'));
  }
  function buildCol() {
    const arts = artsOf(libCol);
    buildColHero(arts);
    const names = [...new Set(arts.flatMap(topicsIn))].sort(byName);
    if (colTopic && !names.includes(colTopic)) colTopic = null;
    $('colChips').hidden = !names.length;
    $('colChips').innerHTML = [[null, 'All', arts.length], ...names.map((t) => [t, t, arts.filter((b) => topicsIn(b).includes(t)).length])]
      .map(([v, t, n]) => `<button data-t="${v == null ? '' : esc(v)}" aria-pressed="${colTopic === v}" class="${colTopic === v ? 'on' : ''}"><span>${esc(t)}<small>${n}</small></span></button>`).join('');
    $('colSortT').textContent = colSort === 'az' ? 'A–Z' : 'Recent';
    buildColList(arts);
  }
  // An article's progress as a small dial: empty, part-filled, or a tick.
  const dial = (p) => (p >= 1 ? `<span class="dial ok" aria-hidden="true">${CHECK}</span>`
    : `<span class="dial" aria-hidden="true"><svg viewBox="0 0 36 36"><circle class="tr" cx="18" cy="18" r="16"/>${p > 0 ? `<circle class="pg" cx="18" cy="18" r="16" stroke-dasharray="${(Math.max(p, 0.03) * 100.5).toFixed(1)} 101"/>` : ''}</svg></span>`);
  function buildColList(arts) {
    arts = arts || artsOf(libCol);
    const q = norm(colQuery.trim().toLowerCase());
    let list = arts.filter((b) => (!colTopic || topicsIn(b).includes(colTopic)) && (!q || norm((b.title + ' ' + (b.author || '')).toLowerCase()).includes(q)));
    // Recent: what is still to read first (the last opened on top; libBooks is in that order), then what is read.
    list = colSort === 'az' ? list.slice().sort((a, b) => byName(a.title, b.title)) : [...list.filter((b) => !isRead(b)), ...list.filter(isRead)];
    $('colList').innerHTML = list.length ? list.map((b) => {
      const rv = reviewOf(b.id), done = !!rv.finishedAt, p = done ? 1 : progressOf(b), on = state.rec && state.rec.id === b.id;
      return `<li class="art${on ? ' cur' : ''}${isRead(b) ? ' read' : ''}" data-open="${b.id}">${dial(isRead(b) ? 1 : p)}<div class="art-i"><div class="art-t">${esc(b.title)}</div>` +
        `<div class="tile-m"><span class="st">${done ? 'Finished' : esc(progressLine(b, p))}</span>${topicsIn(b).length ? `<span>${topicsIn(b).map(esc).join(' · ')}</span>` : ''}${done && rv.rating ? starsHTML(rv.rating, 'sm') : ''}</div>` +
        `</div><button class="more" data-more="${b.id}" aria-label="Options for ${esc(b.title)}">${MORE}</button></li>`;
    }).join('') : `<li class="none">${arts.length ? 'No titles match.' : 'Tap Add to put articles in this collection.'}</li>`;
  }
  $('colQ').addEventListener('input', () => { colQuery = $('colQ').value; buildColList(); });
  // While searching, the large head makes way, so the field sits at the top, clear of the keyboard.
  $('colQ').addEventListener('focus', () => { $('sheet-lib').classList.add('searching'); libBody.scrollTop = 0; resetPage(); });
  $('colQ').addEventListener('blur', () => setTimeout(() => { if (!colQuery.trim() && document.activeElement !== $('colQ')) $('sheet-lib').classList.remove('searching'); }, 120));
  $('colSort').onclick = () => { colSort = colSort === 'az' ? 'recent' : 'az'; kv.set('cs:colsort', colSort); buildCol(); };
  $('colChips').addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) { colTopic = b.dataset.t || null; buildCol(); } });
  $('colMore').onclick = () => openColMenu(libCol);

  const I_COL = '<svg viewBox="0 0 24 24"><rect x="4.5" y="8.5" width="15" height="11" rx="2"/><path d="M6.5 5.8h11M8.5 3.3h7"/></svg>';
  const I_PLUS = '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
  const I_BOOK = '<svg viewBox="0 0 24 24"><path d="M6.5 4h11v16h-11z"/><path d="M9.5 4v16"/></svg>';
  // A small list of choices in the ⋯ panel: [[icon, label, fn, cls]]. head: a line of text above them.
  let choices = [];
  function choose(head, list) {
    menuFor = null; choices = list;
    $('bookMenu').classList.remove('renaming');
    $('bookMenu').innerHTML = `<div class="bm-k ch">${esc(head)}</div>` + list.map(([icon, label, , cls], i) => `<button data-ch="${i}" class="${cls || ''}">${icon}<span>${esc(label)}</span></button>`).join('') + '<button data-ch="x" class="cancel">Cancel</button>';
    $('bookMenu').scrollTop = 0;
    $('sheet-lib').classList.add('menu-open');
  }
  $('bookMenu').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ch]'); if (!b) return;
    if (b.dataset.ch === 'x') return closeBookMenu();
    const c = choices[+b.dataset.ch]; if (!c) return;
    if (/danger/.test(c[3] || '') && b.dataset.armed !== '1') { b.dataset.armed = '1'; b.querySelector('span').textContent = 'Tap again to delete everything in it'; b.classList.add('armed'); return; }
    c[2]();
  });
  // One text field, in the ⋯ panel at the top of the sheet (clear of the keyboard).
  function askName(head, value, save, done) {
    menuFor = null;
    const m = $('bookMenu'); m.classList.add('renaming'); $('sheet-lib').classList.add('menu-open');
    m.innerHTML = `<form class="rename" id="nameForm"><div class="bm-k">${esc(head)}</div><label>Name<input id="cnName" value="${esc(value || '')}" placeholder="Stanford Encyclopedia" autocomplete="off" enterkeyhint="done" maxlength="80"></label>` +
      `<div class="rn-row"><button type="button" data-ch="x" class="cancel">Cancel</button><button type="submit" class="save">${save}</button></div></form>`;
    const t = $('cnName'); t.focus({ preventScroll: true }); t.setSelectionRange(t.value.length, t.value.length);
    $('nameForm').onsubmit = (e) => {
      e.preventDefault();
      const v = t.value.replace(/\s+/g, ' ').trim(); if (!v) { t.focus(); return; }
      t.blur(); closeBookMenu(); done(v);
    };
  }
  function newCol(title) {
    const c = { id: 'col:' + newId(), kind: 'col', title, added: Date.now() };
    return CS.books.put(c).then(() => { cols.push(c); return c; });
  }
  // An article is named by its own heading (when it has just one top heading) rather than its file name; failing that,
  // the file name with its dashes read as spaces. A title in the file's frontmatter stays.
  function articleTitle(b) {
    const doc = CS.parse(b.md, b.filename);
    if (doc.meta && doc.meta.title) return '';
    if (doc.chapters.length === 1 && doc.chapters[0].heading) return doc.chapters[0].title;
    return /\s/.test(b.title) ? '' : b.title.replace(/[-_]+/g, ' ').trim();
  }
  function addToCol(list, id) {
    return readIn(list).then((recs) => Promise.all(recs.map((r) => updateBook(r.id, (b) => { if (b.col !== id) delete b.topics; b.col = id; if (!b.rename) { const t = articleTitle(b); if (t) b.title = b.rename = t; } })))
      .then(() => { showCol(id); toast(addedMsg(`Added ${plural(recs.length, 'article')}`)); }))
      .catch((err) => toast('Could not add: ' + err.message));
  }
  function askHowToAdd(list) {
    if (openId !== 'lib') openSheet('lib');
    if (openId !== 'lib') return; // the text editor is asking about unsaved changes
    Promise.all([CS.cols.all()]).then(([c]) => {
      cols = c;
      choose(`Add ${list.length} files`, [
        [I_COL, 'As a new collection', () => askName('New collection', '', 'Create', (t) => newCol(t).then((x) => addToCol(list, x.id)))],
        ...cols.map((x) => [I_PLUS, `To ${x.title}`, () => { closeBookMenu(); addToCol(list, x.id); }]),
        [I_BOOK, 'As separate books', () => { closeBookMenu(); addBooks(list); }],
      ]);
    });
  }
  function moveTo(id, col) {
    const was = libBooks.find((b) => b.id === id) || {}, old = { col: was.col, topics: was.topics };
    const put = (c, t) => updateBook(id, (b) => { if (c) b.col = c; else delete b.col; if (t) b.topics = t; else delete b.topics; }).then(() => { paintEndCard(); if (openId === 'lib') buildLib(); });
    return put(col, null).then(() => toast(col ? `Moved to ${colOf(col).title}` : 'Moved to your shelf', 'Undo', () => put(old.col, old.topics)));
  }
  function askMove(id) {
    const b = libBooks.find((x) => x.id === id); if (!b) return;
    const go = (c) => () => { closeBookMenu(); moveTo(id, c); };
    choose(b.title, [
      ...(colOf(b.col) ? [[I_BOOK, 'Take out, onto your shelf', go(null)]] : []),
      ...cols.filter((c) => c.id !== b.col).map((c) => [I_COL, c.title, go(c.id)]),
      [I_PLUS, 'New collection', () => askName('New collection', '', 'Create', (t) => newCol(t).then((c) => moveTo(id, c.id)))],
    ]);
  }
  // Topics of one article: tap the ones that fit, or type a new one. Saved at once.
  function showTopics(id) {
    const b = libBooks.find((x) => x.id === id); if (!b) return;
    menuFor = null;
    const m = $('bookMenu'); m.classList.add('renaming'); $('sheet-lib').classList.add('menu-open');
    let mine = topicsIn(b).slice();
    const known = () => [...new Set([...artsOf(b.col).flatMap(topicsIn), ...all0, ...mine])].sort(byName), all0 = mine.slice();
    m.innerHTML = `<form class="rename topics" id="topicForm"><div class="bm-k">Topics</div><div class="bm-s">${esc(b.title)}</div><div class="tchips" id="tChips"></div>` +
      '<label>New topic<input id="tNew" placeholder="Ethics" autocomplete="off" enterkeyhint="done" maxlength="40"></label><div class="rn-row"><button type="submit" class="save">Done</button></div></form>';
    const paint = () => { $('tChips').innerHTML = known().map((t) => `<button type="button" class="tchip${mine.includes(t) ? ' on' : ''}" data-topic="${esc(t)}" aria-pressed="${mine.includes(t)}">${esc(t)}</button>`).join(''); };
    const save = () => { const t = mine.slice(); updateBook(id, (r) => { if (t.length) r.topics = t; else delete r.topics; }); b.topics = t; };
    paint();
    $('tChips').onclick = (e) => { const c = e.target.closest('[data-topic]'); if (!c) return; const t = c.dataset.topic; if (!all0.includes(t)) all0.push(t); mine = mine.includes(t) ? mine.filter((x) => x !== t) : [...mine, t]; save(); paint(); };
    $('topicForm').onsubmit = (e) => {
      e.preventDefault();
      const f = $('tNew'), v = f.value.replace(/\s+/g, ' ').trim();
      if (!v) { f.blur(); closeBookMenu(); buildLib(); return; }
      const t = known().find((x) => x.toLowerCase() === v.toLowerCase()) || v;
      if (!mine.includes(t)) mine.push(t);
      f.value = ''; save(); paint();
    };
  }
  function openColMenu(id) {
    const c = colOf(id); if (!c) return;
    const arts = artsOf(id), cover = '<svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-8.5 8.5"/></svg>';
    choose(c.title, [
      ...(libCol === id ? [] : [[I_COL, 'Open', () => { closeBookMenu(); showCol(id); }]]),
      [I_PLUS, 'Add articles', () => { closeBookMenu(); pickFiles(id); }],
      ['<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>', 'Rename', () => askName('Rename collection', c.title, 'Save', (t) => updateBook(id, (x) => { x.title = t; }).then(() => { buildLib(); toast('Saved'); }))],
      [cover, c.cover ? 'Change cover image' : 'Choose cover image', () => { $('coverFile').dataset.for = id; $('coverFile').click(); }],
      ...(c.cover ? [[cover, 'Use generated cover', () => { closeBookMenu(); updateBook(id, (x) => { delete x.cover; }).then(buildLib); }]] : []),
      [I_BOOK, arts.length ? 'Undo collection, keep the articles' : 'Remove empty collection', () => {
        closeBookMenu();
        const keep = Object.assign({}, c), had = arts.map((b) => [b.id, b.topics]);
        Promise.all(had.map(([x]) => updateBook(x, (b) => { delete b.col; delete b.topics; }))).then(() => CS.books.del(id)).then(() => {
          libCol = null; buildLib(); paintEndCard();
          toast('Collection removed', 'Undo', () => CS.books.put(keep).then(() => Promise.all(had.map(([x, t]) => updateBook(x, (b) => { b.col = id; if (t) b.topics = t; })))).then(() => { paintEndCard(); if (openId === 'lib') buildLib(); }));
        });
      }],
      ...(arts.length ? [['<svg viewBox="0 0 24 24"><path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l1 12.5h9l1-12.5"/></svg>', `Delete with its ${plural(arts.length, 'article')}`, () => {
        closeBookMenu();
        Promise.all(arts.map((b) => CS.books.del(b.id))).then(() => CS.books.del(id)).then(() => {
          arts.forEach((b) => dropKeys(b.id)); libCol = null;
          if (state.rec && arts.some((b) => b.id === state.rec.id)) CS.books.all().then((a) => openBook(a[0]));
          buildLib(); toast('Collection deleted');
        });
      }, 'danger']] : []),
    ]);
  }

  /* ---- Per-book menu: cover, delete ---- */
  let menuFor = null;
  function openBookMenu(id) {
    const b = libBooks.find((x) => x.id === id); if (!b) return;
    menuFor = id;
    const p = progressOf(b), done = isFin(id);
    $('bookMenu').innerHTML = `<div class="bm-head">${coverHTML(b, 'sm')}<div><div class="bm-t">${esc(b.title)}</div>` +
      `<div class="bm-s">${[b.author, `${b.chapters} chapter${b.chapters === 1 ? '' : 's'}`, progressLine(b, p)].filter(Boolean).map(esc).join(' · ')}</div></div></div>` +
      `<button data-act="open"><svg viewBox="0 0 24 24"><path d="M4 5.5c3-1 5.5-.6 8 1.2 2.5-1.8 5-2.2 8-1.2v13c-3-1-5.5-.6-8 1.2-2.5-1.8-5-2.2-8-1.2z"/><path d="M12 6.7v13"/></svg>${state.rec && state.rec.id === id ? 'Keep reading' : 'Open'}</button>` +
      (done
        ? `<button data-act="review"><svg viewBox="0 0 24 24"><path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/></svg>Your review</button>` +
          `<button data-act="again"><svg viewBox="0 0 24 24"><path d="M5 12a7 7 0 1 1 2.2 5.1"/><path d="M5 18v-4.5h4.5"/></svg>Read again</button>`
        : `<button data-act="finish"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M8.3 12.3l2.6 2.6 4.8-5.2"/></svg>Mark as finished</button>`) +
      `<button data-act="move"><svg viewBox="0 0 24 24"><rect x="4.5" y="8.5" width="15" height="11" rx="2"/><path d="M6.5 5.8h11M8.5 3.3h7"/></svg>${b.col ? 'Move or take out' : 'Move to a collection'}</button>` +
      (b.col ? `<button data-act="topics"><svg viewBox="0 0 24 24"><path d="M4 11.5V5.5A1.5 1.5 0 0 1 5.5 4h6l8.5 8.5-7.5 7.5z"/><circle cx="8.6" cy="8.6" r="1.2"/></svg>Topics</button>` : '') +
      `<button data-act="sections"><svg viewBox="0 0 24 24"><path d="M14 3.5H7A2.5 2.5 0 0 0 4.5 6v12A2.5 2.5 0 0 0 7 20.5h10a2.5 2.5 0 0 0 2.5-2.5V9z"/><path d="M14 3.5V9h5.5M12 11.5v6M9 14.5h6"/></svg>Add sections</button>` +
      `<button data-act="edit"><svg viewBox="0 0 24 24"><path d="M8 7.5L3.5 12 8 16.5M16 7.5l4.5 4.5-4.5 4.5M13.5 5l-3 14"/></svg>Edit text</button>` +
      `<button data-act="rename"><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>Rename</button>` +
      `<button data-act="cover"><svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-8.5 8.5"/></svg>${b.cover ? 'Change cover image' : 'Choose cover image'}</button>` +
      (b.cover ? `<button data-act="uncover"><svg viewBox="0 0 24 24"><path d="M5 5l14 14"/><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/></svg>Use generated cover</button>` : '') +
      `<button data-act="del" class="danger"><svg viewBox="0 0 24 24"><path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l1 12.5h9l1-12.5"/></svg><span>${b.col ? 'Delete article' : 'Delete book'}</span></button>` +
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
  // Everything kept beside a book or article: place, highlights, review, reading time.
  function dropKeys(id) {
    if (acc && acc.id === id) acc = null;
    for (const k of ['pos', 'place', 'pins', 'pins-old', 'opened', 'review', 'started', 'time']) kv.del('cs:' + k + ':' + id);
    kv.del(annKey(id));
  }
  $('bmScrim').addEventListener('click', () => closeBookMenu());
  $('bookMenu').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]'); if (!btn || !menuFor) return;
    const id = menuFor, act = btn.dataset.act;
    if (act === 'cancel') return closeBookMenu();
    if (act === 'open') { closeBookMenu(); return openFromLib(id); }
    if (act === 'finish' || act === 'review') { closeBookMenu(); return openFinish(id, 'lib'); }
    if (act === 'again') { closeBookMenu(); return readAgain(id); }
    if (act === 'rename') return showRename(id);
    if (act === 'move') return askMove(id);
    if (act === 'topics') return showTopics(id);
    if (act === 'edit') {
      closeBookMenu();
      return CS.books.get(id).then((b) => { if (!b) return; if (!state.rec || state.rec.id !== id) openBook(b); openMdEditor(); });
    }
    if (act === 'sections') { $('sectionFile').dataset.for = id; $('sectionFile').click(); return; }
    if (act === 'cover') { $('coverFile').dataset.for = id; $('coverFile').click(); return; }
    if (act === 'uncover') { closeBookMenu(); updateBook(id, (b) => { delete b.cover; }).then(buildLib); return; }
    if (act === 'del') {
      // Two taps (confirm() is blocked in some embedded viewers).
      if (btn.dataset.armed !== '1') { btn.dataset.armed = '1'; btn.querySelector('span').textContent = 'Tap again to delete'; btn.classList.add('armed'); return; }
      const gone = libBooks.find((b) => b.id === id);
      closeBookMenu();
      CS.books.del(id).then(() => {
        dropKeys(id);
        if (state.rec && state.rec.id === id) CS.books.all().then((a) => openBook(a[0]));
        buildLib();
        toast(gone && gone.col ? 'Article deleted' : 'Book deleted');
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
  /* ---- Add sections: append more .md files to the end of an existing book ----
     The book keeps its id, cover, name, place, pins, highlights and notes: earlier clauses keep their
     numbers because new text only ever goes after them. Files are added in name order ("part 2" before
     "part 10"); each file's frontmatter is dropped, and a file whose text is already in the book is skipped. */
  const FRONT = /^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/;
  const normText = (t) => String(t).replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
  function appendSections(id, files) {
    const list = Array.from(files || []).filter((f) => /\.(md|markdown|txt)$/i.test(f.name) || /text\//.test(f.type))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    if (!list.length) { toast('No .md files found'); return Promise.resolve(); }
    return list.reduce((p, f) => p.then((a) => f.text().then((t) => ready(t)).then((t) => a.concat(t))), Promise.resolve([])).then((texts) => Promise.all([CS.books.get(id), texts])).then(([b, texts]) => {
      if (!b) return;
      const before = b.md;
      let md = normText(b.md).replace(/\s+$/, ''), added = 0, skipped = 0;
      for (const raw of texts) {
        const body = normText(raw).replace(FRONT, '').trim();
        if (!body || md.includes(body)) { skipped++; continue; }
        md += '\n\n' + body; added++;
      }
      if (!added) { toast(skipped > 1 ? 'Those sections are already in this book' : 'That section is already in this book'); return; }
      // Remember exactly where the reader is (clause and its offset on screen) to put them back after the re-render.
      const keep = () => {
        if (!(state.rec && state.rec.id === id)) return null;
        const i = topClause(), el = state.clauses[i];
        return el ? { i, y: el.getBoundingClientRect().top } : null;
      };
      const restore = (k) => {
        if (!k) return;
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => {
          const el = state.clauses[k.i]; if (!el) return;
          state.progScrollUntil = Date.now() + 600;
          scroller.scrollTop += el.getBoundingClientRect().top - k.y;
          savePosNow(); updateHeader();
        })));
      };
      const apply = (text) => updateBook(id, (r) => {
        r.md = text;
        Object.assign(r, metaOf(text, r.filename));
        if (r.rename) r.title = r.rename;
        if (r.authorRename != null) r.author = r.authorRename;
      }).then(() => CS.books.get(id)).then((r) => {
        if (state.rec && state.rec.id === id) { const k = keep(); openBook(r); restore(k); }
        if ($('sheet-lib').classList.contains('open')) buildLib();
      });
      return apply(md + '\n').then(() => {
        toast(`Added ${added} section${added === 1 ? '' : 's'}` + (skipped ? ` · ${skipped} already there` : ''), 'Undo', () => apply(before));
      });
    }).catch((err) => toast('Could not add: ' + err.message));
  }
  $('sectionFile').addEventListener('change', (e) => {
    const files = Array.from(e.target.files || []), id = e.target.dataset.for;
    e.target.value = '';
    if (!files.length || !id) return;
    closeBookMenu();
    appendSections(id, files);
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
  /* ---- Backup and restore (js/backup.js): one file with everything ---- */
  const bkNote = () => {
    const t = kv.get('cs:backup', 0), days = t ? Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86400000) : 0;
    $('bkNote').textContent = !t ? 'Never backed up' : 'Last: ' + (days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`);
  };
  const csValues = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (CS.backup.okKey(k)) o[k] = localStorage.getItem(k); } return o; };
  const backedUp = (msg) => { kv.set('cs:backup', Date.now()); bkNote(); toast(msg); };
  // On the phone: the share sheet (Save to Files, AirDrop, Mail). Elsewhere: a download.
  function handOver(file) {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      return navigator.share({ files: [file] }).then(() => backedUp('Backup saved')).catch((err) => {
        if (err && err.name === 'AbortError') return;
        // The phone wants a fresh tap once the file is ready.
        if (err && err.name === 'NotAllowedError') { toast('Backup ready', 'Save it', () => handOver(file), 20000); return; }
        saveFile(file);
      });
    }
    saveFile(file); return Promise.resolve();
  }
  function saveFile(file) {
    const url = URL.createObjectURL(file), a = document.createElement('a');
    a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 20000);
    backedUp('Saved ' + file.name);
  }
  $('btnBackup').onclick = () => {
    if (state.rec) savePosNow();
    flushTime();
    CS.books.raw().then((records) => {
      const now = new Date(), day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((v) => String(v).padStart(2, '0')).join('-');
      return handOver(new File([CS.backup.pack(records, csValues(), now.getTime())], `Codeshape backup ${day}.json`, { type: 'application/json' }));
    }).catch((err) => toast('Could not back up: ' + err.message));
  };
  $('btnRestore').onclick = () => $('bkFile').click();
  $('bkFile').addEventListener('change', (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    Promise.all([f.text(), CS.books.raw()]).then(([t, have]) => {
      const d = CS.backup.read(t), n = d.count, ids = new Set(d.records.map((r) => r.id));
      const both = have.filter((b) => b.kind !== 'col' && b.id !== 'sample' && ids.has(b.id)).length;
      const what = [plural(n.books, 'book'), n.cols ? plural(n.cols, 'collection') : '', n.notes ? (n.notes === 1 ? '1 highlight' : `${n.notes} highlights and notes`) : ''].filter(Boolean).join(', ');
      choose(`Backup${d.at ? ' from ' + fmtDate(d.at) : ''}`, [[I_COL, 'Restore this backup', () => { closeBookMenu(); restore(d); }]]);
      $('bookMenu').querySelector('.ch').insertAdjacentHTML('afterend', `<p class="bk-what">${esc(what)}. ${both ? `<b>${both === 1 ? '1 book here is' : both + ' books here are'} also in it and will go back to how ${both === 1 ? 'it was' : 'they were'} then</b>, notes included. ` : ''}Anything else on this device stays.${n.lost ? ` ${plural(n.lost, 'damaged item')} will be left out.` : ''}</p>`);
    }).catch((err) => toast(err.message, '', null, 4500));
  });
  function restore(d) {
    // Let go of the open book first, so closing the page doesn't write its old place over the restored one.
    clearTimeout(saveT); state.rec = null; acc = null;
    const keys = CS.backup.stale(d, Object.keys(csValues())), before = {};
    for (const k of new Set([...keys, ...Object.keys(d.kv)])) before[k] = localStorage.getItem(k);
    const put = (k, v) => (v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v));
    const undo = () => { for (const k of Object.keys(before)) localStorage.removeItem(k); for (const k of Object.keys(before)) put(k, before[k]); };
    new Promise((ok) => { keys.forEach((k) => put(k, null)); for (const k of Object.keys(d.kv)) put(k, d.kv[k]); ok(); })
      .then(() => CS.books.putAll(d.records))
      .then(() => { try { sessionStorage.setItem('cs:restored', '1'); } catch {} location.reload(); }, (err) => {
        undo(); toast('Could not restore, nothing was changed: ' + (err && err.message || 'no space left'), '', null, 6000);
        CS.books.all().then((all) => openBook(all.find((b) => b.id === kv.get('cs:last', null)) || all[0]));
      });
  }
  try { if (sessionStorage.getItem('cs:restored')) { sessionStorage.removeItem('cs:restored'); setTimeout(() => toast('Everything in the backup is back', '', null, 4000), 500); } } catch {}
  const pickFiles = (col) => { $('file').dataset.col = col || ''; $('file').click(); };
  $('btnAdd').onclick = () => pickFiles(libCol);
  $('file').addEventListener('change', (e) => { const fs = Array.from(e.target.files || []), col = e.target.dataset.col; e.target.value = ''; e.target.dataset.col = ''; addFiles(fs, col); });
  $('btnPaste').onclick = () => { $('pasteBox').hidden = !$('pasteBox').hidden; if (!$('pasteBox').hidden) { $('sheet-lib').querySelector('.sbody').scrollTop = 0; $('pasteText').focus(); } };
  $('btnPasteCancel').onclick = () => { $('pasteBox').hidden = true; $('pasteText').value = ''; };
  $('btnPasteAdd').onclick = () => {
    const md = $('pasteText').value;
    if (!md.trim()) return;
    const add = (t) => addMarkdown(t, /^---[\s\S]*?\ntitle\s*:/.test(t) || /^#\s/m.test(t) ? '' : 'Pasted ' + new Date().toLocaleDateString());
    $('btnPasteAdd').disabled = true;
    ready(md).then((t) => add(t).then((r) => {
      $('pasteText').value = ''; $('pasteBox').hidden = true; closeSheet(); openBook(r);
      if (t === md) toast(addedMsg('Added to library'));
      else toast('Shaped and added', 'Keep plain', () => add(md).then((q) => CS.books.del(r.id).then(() => openBook(q))), 6000);
    })).catch((err) => toast('Could not add: ' + err.message)).then(() => { $('btnPasteAdd').disabled = false; });
  };
  // Copied from a web page: its headings and lists come along.
  $('pasteText').addEventListener('paste', (e) => {
    const html = e.clipboardData && e.clipboardData.getData('text/html');
    if (!html || !CS.paste.structured(html) || CS.shape.isShaped(e.clipboardData.getData('text/plain'))) return;
    const t = CS.paste.fromHTML(html); if (!t.trim()) return;
    e.preventDefault(); const b = $('pasteText'); b.setRangeText(t, b.selectionStart, b.selectionEnd, 'end');
  });

  // Drag and drop (desktop / iPad)
  let dragDepth = 0;
  addEventListener('dragenter', (e) => { if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) { dragDepth++; document.body.classList.add('dragging'); e.preventDefault(); } });
  addEventListener('dragover', (e) => { if (document.body.classList.contains('dragging')) e.preventDefault(); });
  addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
  addEventListener('drop', (e) => { if (!document.body.classList.contains('dragging')) return; e.preventDefault(); dragDepth = 0; document.body.classList.remove('dragging'); addFiles(e.dataTransfer.files, openId === 'lib' ? libCol : null); });

  /* ================= Editing the book's text ================= */
  /* Every edit (a heading in Contents, or the whole text in the editor) is saved the same way: the new
     Markdown replaces the old, the book is parsed and drawn again, and the reader stays where they were.
     Clause numbers can shift, so pins, highlights and notes are found again by their text (reanchor). */
  const ED = CS.mdedit;
  // Called by openBook(rec, edit) once the new page is in place and before anything is painted.
  function reanchor(id, edit) {
    const newT = state.clauses.map(M.clauseText), oldT = edit.oldTexts || [];
    const map = M.remap(oldT, newT), last = newT.length - 1;
    const clamp = (i) => Math.max(0, Math.min(last, i));
    // Where old clause i is now: matched exactly, or placed by its nearest matched neighbour.
    const est = (i) => {
      const j = map(i); if (j >= 0) return j;
      for (let d = 1; d < 400; d++) {
        const a = i - d >= 0 ? map(i - d) : -1; if (a >= 0) return clamp(a + d);
        const b = i + d < oldT.length ? map(i + d) : -1; if (b >= 0) return clamp(b - d);
      }
      return clamp(i);
    };
    edit.est = est;
    const isAt = (i, text) => i >= 0 && i <= last && M.findClause([newT[i]], text, 0) === 0;
    // Pins hold a whole clause: the clause with the same text nearest to where it should be.
    const pins = kv.get('cs:pins:' + id, []);
    if (Array.isArray(pins) && pins.length) {
      for (const p of pins) {
        const g = est(p.i);
        let at = isAt(g, p.text) ? g : M.findClause(newT, p.text || '', g);
        // Found somewhere else: trust it if the text occurs once, or the clause next to it is the same.
        if (at >= 0 && at !== g && map(p.i) < 0) {
          const others = newT.filter((t, k) => k !== at && isAt(k, p.text)).length;
          const nb = (oldT[p.i - 1] != null && oldT[p.i - 1] === newT[at - 1]) || (oldT[p.i + 1] != null && oldT[p.i + 1] === newT[at + 1]);
          if (others && !nb) at = -1;
        }
        if (at < 0) { p.orphan = true; continue; }
        delete p.orphan; p.i = at;
        const cl = state.clauses[at], hk = headingFor(cl), chEl = cl.closest('.chapter');
        const ch = chEl && state.book.chapters[+chEl.dataset.ch];
        if (ch) p.ch = ch.title;
        p.sec = hk >= 0 && state.headings[hk].tagName !== 'H1' && +state.headings[hk].dataset.ch === +chEl.dataset.ch ? state.headings[hk].textContent : '';
      }
      pins.sort((a, b) => a.i - b.i);
      kv.set('cs:pins:' + id, pins);
    }
    // Highlights and notes: moved to where their clauses went, then checked against their quote by
    // paint() (nearby first, then the whole book).
    // When a clause it touched was changed or removed, it is looked up by its quote, and a place is only
    // taken if the text just around it agrees too (a short quote like "the Lord" is found everywhere).
    const anns = loadAnns(id), lost = new Set();
    const F = (t) => M.fold(t || '');
    const tail = (a, b) => { let k = 0; while (k < a.length && k < b.length && a[a.length - 1 - k] === b[b.length - 1 - k]) k++; return k; };
    const head = (a, b) => { let k = 0; while (k < a.length && k < b.length && a[k] === b[k]) k++; return k; };
    for (const a of anns) {
      const len = a.e.i - a.s.i;
      if (map(a.s.i) >= 0 && map(a.e.i) >= 0 && map(a.e.i) - map(a.s.i) === len) { a.s = { i: map(a.s.i), o: a.s.o }; a.e = { i: map(a.e.i), o: a.e.o }; continue; }
      const before = F((oldT[a.s.i] || '').slice(Math.max(0, a.s.o - 24), a.s.o)), after = F((oldT[a.e.i] || '').slice(a.e.o, a.e.o + 24));
      const need = Math.min(8, before.length + after.length);
      let best = null, bestScore = -1;
      for (const hit of M.findQuote(newT, a.text, est(a.s.i)).slice(0, 60)) {
        const sc = tail(before, F(newT[hit.s.i].slice(Math.max(0, hit.s.o - 24), hit.s.o))) + head(after, F(newT[hit.e.i].slice(hit.e.o, hit.e.o + 24)));
        if (sc > bestScore) { best = hit; bestScore = sc; }
      }
      if (best && bestScore >= need) { a.s = best.s; a.e = best.e; } else { lost.add(a.id); const s = est(a.s.i); a.s = { i: s, o: a.s.o }; a.e = { i: clamp(s + len), o: a.e.o }; }
    }
    if (anns.length) kv.set(annKey(id), anns);
    const pos = kv.get('cs:pos:' + id, null);
    if (pos && !pos.top && Number.isInteger(pos.i)) kv.set('cs:pos:' + id, Object.assign(pos, { i: est(pos.i) }));
    // The saved place stays where it was, even when that very line was edited.
    const pl = kv.get(placeKey(id), null);
    if (pl && Number.isInteger(pl.i) && newT.length) { const i = est(pl.i); kv.set(placeKey(id), Object.assign(pl, { i, text: newT[i] })); }
    return { texts: newT, lost };
  }
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const lostNote = (n) => (n ? ` · ${plural(n, 'annotation')} could not be found` : '');
  // Save new Markdown for the open book. msg: the toast (with Undo) to show; then() runs after the save.
  function saveBookMd(md, msg, then) {
    if (!state.rec) return Promise.resolve(null);
    const id = state.rec.id, before = state.rec.md;
    if (md === before) { if (then) then(); return Promise.resolve(null); }
    const edit = { oldTexts: state.clauses.map(M.clauseText) };
    const m = placeMark(), mi = m ? state.clauses.indexOf(m.el) : -1;
    return updateBook(id, (r) => {
      r.md = md;
      Object.assign(r, metaOf(md, r.filename));
      if (r.rename) r.title = r.rename;
      if (r.authorRename != null) r.author = r.authorRename;
    }).then(() => CS.books.get(id)).then((r) => {
      if (!r || !state.rec || state.rec.id !== id) return null;
      openBook(r, edit);
      // Put the reader back exactly: the clause that was at the reading line, at the same height.
      if (mi >= 0) requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => {
        const el = state.clauses[edit.est(mi)]; if (!el) return;
        state.progScrollUntil = Date.now() + 600;
        scroller.scrollTop += el.getBoundingClientRect().top - m.y;
        savePosNow(); updateHeader();
      })));
      if (openId === 'toc') buildToc();
      if ($('sheet-lib').classList.contains('open')) buildLib();
      if (then) then(edit);
      if (msg) toast(msg + lostNote(edit.lost), 'Undo', () => saveBookMd(before, 'Undone', then), edit.lost ? 7000 : 0);
      return edit;
    }).catch((err) => { toast('Could not save: ' + (err && err.message || err)); return null; });
  }

  /* ---- Contents: edit mode ----
     Each heading of the book's Markdown is a text field. A rename rewrites only that heading's line;
     the "…" menu changes its level, merges an empty label ("# II") into the heading after it, or deletes
     the heading line (the text under it stays). Every change can be undone from the toast. */
  let tocEditing = false, tocMenuN = -1;
  const LEVELS = [[1, 'Chapter'], [2, 'Section'], [3, 'Subsection']];
  function paintTocHead() {
    const b = $('tocEdit');
    b.textContent = tocEditing ? 'Done' : 'Edit';
    b.classList.toggle('save', tocEditing);
    b.hidden = !state.book;
    $('sheet-toc').classList.toggle('editing', tocEditing);
    $('tocSearch').hidden = tocEditing || !state.book;
  }
  function setTocEditing(on) {
    if (document.activeElement && document.activeElement.closest && document.activeElement.closest('#tocBody')) document.activeElement.blur();
    tocEditing = !!on && !!state.book; tocMenuN = -1;
    buildToc();
    $('sheet-toc').querySelector('.sbody').scrollTop = 0;
  }
  $('tocEdit').addEventListener('click', () => setTocEditing(!tocEditing));
  function buildTocEdit() {
    const body = $('tocBody'), sb = body.parentElement, keepTop = sb.scrollTop;
    const act = document.activeElement, focusN = act && act.classList && act.classList.contains('tin') ? +act.dataset.n : -1;
    const hs = ED.headings(state.rec.md);
    let h = '<p class="tehint">Rename a heading by typing over it. Use … to change its level, merge it or delete it.</p>';
    if (!hs.length) h += '<p class="tehint">This book has no headings yet. Add them in the text: a line that starts with # is a chapter, ## a section, ### a subsection.</p>';
    h += '<ul class="tedit">' + hs.map((x) => {
      const lv = Math.min(x.level, 4), merge = ED.canMerge(state.rec.md, x.n), open = tocMenuN === x.n;
      const name = (LEVELS.find((l) => l[0] === x.level) || [0, 'Heading ' + x.level])[1];
      return `<li class="te lv${lv}${x.empty ? ' empty' : ''}${open ? ' open' : ''}" data-n="${x.n}">` +
        `<div class="terow"><span class="tlv" title="${name}">${'#'.repeat(x.level)}</span>` +
        `<input class="tin" data-n="${x.n}" value="${esc(x.text)}" data-orig="${esc(x.text)}" aria-label="${name} title" autocomplete="off" enterkeyhint="done" spellcheck="true">` +
        `<button class="tmore" data-n="${x.n}" aria-label="Options for this heading" aria-expanded="${open}">${MORE}</button></div>` +
        (x.empty ? `<div class="tnote">${merge ? 'Nothing under it: a label? Merge it into the next heading.' : 'No text under it.'}</div>` : '') +
        (open ? `<div class="tmenu" role="group" aria-label="Heading options"><div class="tseg" role="radiogroup" aria-label="Level">` +
          LEVELS.map(([l, n]) => `<button role="radio" data-lv="${l}" aria-checked="${x.level === l}">${n}</button>`).join('') + '</div>' +
          (merge ? `<button class="tact" data-act="merge"><b>Merge into next</b><small>${x.level === 1 ? 'Shows it above the next chapter’s title' : 'Joins the two: “' + esc(x.text) + ' · …”'}</small></button>` : '') +
          `<button class="tact danger" data-act="del"><b>Delete heading</b><small>Only this line; the text under it stays</small></button></div>` : '') +
        '</li>';
    }).join('') + '</ul>' +
      '<button class="btn tetext" id="tocText"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>Edit text…</button>';
    body.innerHTML = h;
    sb.scrollTop = keepTop;
    if (focusN >= 0) { const inp = body.querySelector(`.tin[data-n="${focusN}"]`); if (inp) inp.focus({ preventScroll: true }); }
  }
  // Rename: on Enter or when the field loses focus.
  function commitHeading(inp) {
    const n = +inp.dataset.n, orig = inp.dataset.orig, text = inp.value.replace(/\s+/g, ' ').trim();
    if (text === orig.replace(/\s+/g, ' ').trim()) { inp.value = orig; return; }
    if (!text) { inp.value = orig; toast('A heading needs some text: use Delete heading to remove it'); return; }
    inp.dataset.orig = text;
    saveBookMd(ED.setHeading(state.rec.md, n, { text }), 'Heading renamed');
  }
  $('tocBody').addEventListener('change', (e) => { if (e.target.classList.contains('tin')) commitHeading(e.target); });
  $('tocBody').addEventListener('keydown', (e) => {
    if (!e.target.classList.contains('tin')) return;
    if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
    if (e.key === 'Escape') { e.stopPropagation(); e.target.value = e.target.dataset.orig; e.target.blur(); }
  });
  // Keep the focused heading clear of the keyboard: scroll its row to the top of the list.
  function tocRowToTop() {
    const a = document.activeElement; if (!a || !a.classList || !a.classList.contains('tin')) return;
    const sb = $('sheet-toc').querySelector('.sbody'), row = a.closest('.te');
    sb.scrollTop += row.getBoundingClientRect().top - sb.getBoundingClientRect().top - 8;
    if (window.scrollY) window.scrollTo(0, 0);
  }
  $('tocBody').addEventListener('focusin', (e) => {
    if (!e.target.classList.contains('tin')) return;
    if (tocMenuN >= 0) { tocMenuN = -1; const o = $('tocBody').querySelector('.te.open'); if (o) { o.classList.remove('open'); const m = o.querySelector('.tmenu'); if (m) m.remove(); } }
    setTimeout(tocRowToTop, 60); setTimeout(tocRowToTop, 400);
  });
  function tocChange(md, msg) { tocMenuN = -1; saveBookMd(md, msg); }
  $('tocBody').addEventListener('click', (e) => {
    if (!tocEditing) return;
    if (e.target.closest('#tocText')) { openMdEditor('toc'); return; }
    const more = e.target.closest('.tmore');
    if (more) { const n = +more.dataset.n; tocMenuN = tocMenuN === n ? -1 : n; buildTocEdit(); return; }
    const li = e.target.closest('.te'); if (!li) return;
    const n = +li.dataset.n, md = state.rec.md;
    const lv = e.target.closest('[data-lv]');
    if (lv) {
      const l = +lv.dataset.lv, cur = (ED.headings(md).find((x) => x.n === n) || {}).level;
      if (l !== cur) tocChange(ED.setHeading(md, n, { level: l }), 'Made a ' + LEVELS[l - 1][1].toLowerCase());
      return;
    }
    const act = e.target.closest('.tact');
    if (act && act.dataset.act === 'merge') tocChange(ED.mergeNext(md, n), 'Merged into the next heading');
    if (act && act.dataset.act === 'del') tocChange(ED.deleteHeading(md, n), 'Heading deleted · its text stays');
  });

  /* ---- The text editor: the book's Markdown, with find & replace and clean-ups ----
     Typing only marks the text as changed; counts and match marks are worked out a moment after
     typing stops, and nothing is parsed until Save. */
  const mde = { orig: '', back: null, armed: 0, list: [], cur: -1, err: '', panel: '', findT: null, statT: null };
  const ta = $('mdText'), mdBack = $('mdBack');
  const mdOpts = () => ({ regex: $('mdRegex').getAttribute('aria-checked') === 'true', cs: $('mdCase').getAttribute('aria-checked') === 'true' });
  const mdDirty = () => openId === 'md' && ta.value !== mde.orig;
  function openMdEditor(back) {
    if (!state.rec) return;
    mde.back = back || null;
    ta.value = state.rec.md;
    mde.orig = ta.value; mde.list = []; mde.cur = -1; disarmMd();
    openSheet('md');
    ta.scrollTop = 0; ta.setSelectionRange(0, 0);
    mdPanel(mde.panel); mdStats(); runMdFind();
  }
  function leaveMd(force) {
    if (!force && mdDirty()) { armMd(); return; }
    disarmMd();
    const back = mde.back; mde.back = null;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    ta.value = ''; mdBack.textContent = ''; mde.orig = '';
    if (back === 'toc') { tocEditing = true; openSheet('toc'); } else closeSheet(true);
  }
  // Two taps to throw edits away: the first turns Cancel into "Discard", for a few seconds.
  function armMd() {
    const b = $('mdCancel');
    if (mde.armed && Date.now() - mde.armed < 4000) return leaveMd(true);
    mde.armed = Date.now(); b.textContent = 'Discard'; b.classList.add('armed');
    toast('You have unsaved changes', 'Discard', () => leaveMd(true), 4000);
    clearTimeout(mde.armT); mde.armT = setTimeout(disarmMd, 4000);
  }
  function disarmMd() { mde.armed = 0; clearTimeout(mde.armT); $('mdCancel').textContent = 'Cancel'; $('mdCancel').classList.remove('armed'); }
  $('mdCancel').onclick = () => leaveMd(false);
  $('mdSave').onclick = () => {
    const text = ta.value;
    if (text === mde.orig) return leaveMd(true);
    const back = mde.back;
    mde.orig = text; // saved: leaving is safe now
    leaveMd(true);
    saveBookMd(text, 'Text saved', () => { if (back === 'toc' && openId === 'toc') buildToc(); });
  };
  function mdStats() {
    const v = ta.value, lines = v ? v.split('\n').length : 0;
    $('mdStats').textContent = `${lines.toLocaleString()} lines · ${Math.max(1, Math.round(v.length / 1024))} KB${mdDirty() ? ' · edited' : ''}`;
  }
  ta.addEventListener('input', () => {
    if (mde.armed) disarmMd();
    // The marks behind the text no longer line up: drop them until typing stops.
    if (mde.list.length) { mdBack.textContent = ''; mde.list = []; mde.cur = -1; }
    clearTimeout(mde.findT); clearTimeout(mde.statT);
    if ($('mdQ').value) mde.findT = setTimeout(() => runMdFind(true), 450);
    mde.statT = setTimeout(() => { mdStats(); if (mde.panel === 'fix') buildFixes(); }, 600);
  });
  ta.addEventListener('scroll', () => { mdBack.scrollTop = ta.scrollTop; }, { passive: true });

  // Panels under the head: Find, Clean up (one at a time, or none).
  function mdPanel(p) {
    mde.panel = p;
    $('mdFind').hidden = p !== 'find'; $('mdFix').hidden = p !== 'fix';
    $('mdTabFind').setAttribute('aria-pressed', p === 'find'); $('mdTabFix').setAttribute('aria-pressed', p === 'fix');
    if (p === 'fix') buildFixes();
    if (p !== 'find') { mde.list = []; mde.cur = -1; mdBack.textContent = ''; } else runMdFind(true);
  }
  $('mdTabFind').onclick = () => { mdPanel(mde.panel === 'find' ? '' : 'find'); if (mde.panel === 'find') $('mdQ').focus(); };
  $('mdTabFix').onclick = () => mdPanel(mde.panel === 'fix' ? '' : 'fix');

  // Find: every match is marked on a layer behind the (transparent) text; the current one is stronger.
  function paintMdMarks() {
    if (!mde.list.length) { mdBack.textContent = ''; return; }
    const v = ta.value; let h = '', pos = 0;
    mde.list.forEach(([s, e], k) => { h += esc(v.slice(pos, s)) + `<mark${k === mde.cur ? ' class="cur"' : ''}>${esc(v.slice(s, e))}</mark>`; pos = e; });
    mdBack.innerHTML = h + esc(v.slice(pos)) + '\n ';
    mdBack.scrollTop = ta.scrollTop;
  }
  function runMdFind(keepCur) {
    const q = $('mdQ').value;
    if (mde.panel !== 'find' || !q) { mde.list = []; mde.cur = -1; mde.err = ''; paintMdMarks(); paintMdCount(); return; }
    const r = ED.findAll(ta.value, q, mdOpts());
    const prev = mde.list[mde.cur];
    mde.list = r.list; mde.err = r.error || '';
    mde.cur = keepCur && prev ? mde.list.findIndex((m) => m[0] >= prev[0]) : -1;
    paintMdMarks(); paintMdCount();
  }
  function paintMdCount() {
    const n = mde.list.length, el = $('mdCount');
    el.classList.toggle('err', !!mde.err);
    el.textContent = mde.err ? 'Invalid pattern' : !$('mdQ').value ? '' : !n ? 'No matches' : mde.cur >= 0 ? `${mde.cur + 1} of ${n}` : plural(n, 'match').replace('matchs', 'matches');
    el.title = mde.err;
    $('mdPrev').disabled = $('mdNext').disabled = !n;
    $('mdRep').disabled = mde.cur < 0; $('mdAll').disabled = !n;
  }
  function mdGo(dir) {
    const n = mde.list.length; if (!n) return;
    if (mde.cur < 0) {
      // From the cursor (or the top of what's on screen) onwards.
      const from = ta.selectionStart || 0, k = mde.list.findIndex((m) => m[0] >= from);
      mde.cur = dir > 0 ? (k < 0 ? 0 : k) : ((k < 0 ? n : k) - 1 + n) % n;
    } else mde.cur = (mde.cur + dir + n) % n;
    paintMdMarks(); paintMdCount();
    const mk = mdBack.querySelector('mark.cur');
    if (mk) { ta.scrollTop = Math.max(0, mk.offsetTop - ta.clientHeight / 3); mdBack.scrollTop = ta.scrollTop; }
    const [s, e] = mde.list[mde.cur];
    try { ta.setSelectionRange(s, e); } catch {}
  }
  $('mdQ').addEventListener('input', () => { clearTimeout(mde.findT); mde.findT = setTimeout(() => runMdFind(false), 160); });
  $('mdQ').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(mde.findT); if (!mde.list.length) runMdFind(false); mdGo(e.shiftKey ? -1 : 1); } });
  $('mdR').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); mdReplace(); } });
  $('mdNext').onclick = () => mdGo(1);
  $('mdPrev').onclick = () => mdGo(-1);
  for (const id of ['mdRegex', 'mdCase']) $(id).onclick = () => { const b = $(id); b.setAttribute('aria-checked', b.getAttribute('aria-checked') !== 'true'); runMdFind(false); };
  function mdSetText(text, msg) {
    const prev = ta.value, top = ta.scrollTop;
    ta.value = text; ta.scrollTop = top;
    if (mde.armed) disarmMd();
    runMdFind(false); mdStats(); if (mde.panel === 'fix') buildFixes();
    if (msg) toast(msg, 'Undo', () => { if (openId !== 'md') return; ta.value = prev; ta.scrollTop = top; runMdFind(false); mdStats(); if (mde.panel === 'fix') buildFixes(); });
  }
  function mdReplace() {
    if (mde.cur < 0) { mdGo(1); return; }
    const at = mde.list[mde.cur], q = $('mdQ').value;
    const rep = ED.replacement(ta.value, at, q, $('mdR').value, mdOpts());
    ta.setRangeText(rep, at[0], at[1], 'end');
    if (mde.armed) disarmMd();
    // On to the next match after the one just replaced.
    const k = mde.cur, list = ED.findAll(ta.value, q, mdOpts()).list, after = at[0] + rep.length;
    mde.list = list; mde.cur = list.length ? Math.max(0, list.findIndex((m) => m[0] >= after)) : -1;
    if (mde.cur < 0 && list.length) mde.cur = 0;
    void k; paintMdMarks(); paintMdCount(); mdStats();
    const mk = mdBack.querySelector('mark.cur');
    if (mk) { ta.scrollTop = Math.max(0, mk.offsetTop - ta.clientHeight / 3); mdBack.scrollTop = ta.scrollTop; }
  }
  $('mdRep').onclick = mdReplace;
  $('mdAll').onclick = () => {
    const r = ED.replaceAll(ta.value, $('mdQ').value, $('mdR').value, mdOpts());
    if (!r.count) { toast('Nothing to replace'); return; }
    mdSetText(r.text, `Replaced ${r.count.toLocaleString()}`);
  };

  // Clean up: each fix shows how many places it would change and one example, and applies with Undo.
  const vis = (s) => s.replace(/[ \t]+$/, (m) => '·'.repeat(m.length));
  const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  function fixSample(a, b) {
    const A = a.split('\n'), B = b.split('\n');
    if (A.length !== B.length) return '';
    for (let k = 0; k < A.length; k++) if (A[k] !== B[k]) {
      // Show the part of the line around the first difference.
      let p = 0; while (p < A[k].length && A[k][p] === B[k][p]) p++;
      const from = Math.max(0, p - 24);
      return `<span class="was">${esc(cut((from ? '…' : '') + vis(A[k].slice(from)), 46))}</span><span class="now">${esc(cut((from ? '…' : '') + vis(B[k].slice(from)), 46)) || '(blank)'}</span>`;
    }
    return '';
  }
  function buildFixes() {
    const v = ta.value;
    $('mdFixList').innerHTML = ED.CLEANUPS.map((c) => {
      const r = c.run(v), n = r.count;
      return `<li><div class="fx"><b>${esc(c.label)}</b><small>${esc(c.note)}</small>${n ? `<div class="fxs">${fixSample(v, r.text)}</div>` : ''}</div>` +
        `<button class="btn small" data-fix="${c.id}" ${n ? '' : 'disabled'}>${n ? 'Fix ' + n.toLocaleString() : 'None'}</button></li>`;
    }).join('');
    $('mdPresets').innerHTML = ED.PRESETS.map((p, k) => `<button data-preset="${k}"><span>${esc(p.label)}</span></button>`).join('');
  }
  $('mdFix').addEventListener('click', (e) => {
    const f = e.target.closest('[data-fix]');
    if (f) { const c = ED.CLEANUPS.find((x) => x.id === f.dataset.fix), r = c.run(ta.value); if (r.count) mdSetText(r.text, `${c.label}: ${r.count.toLocaleString()} fixed`); return; }
    const p = e.target.closest('[data-preset]');
    if (p) {
      const pr = ED.PRESETS[+p.dataset.preset];
      $('mdQ').value = pr.find; $('mdR').value = pr.repl;
      $('mdRegex').setAttribute('aria-checked', !!pr.regex); $('mdCase').setAttribute('aria-checked', 'true');
      mdPanel('find');
    }
  });

  /* ================= Sheets ================= */
  let openId = null;
  const builders = { aa: buildAa, toc: buildToc, pins: () => { annBooks = null; buildPins(); },
    // Reading something from a collection: the Library opens at that collection if you left it there; else at the shelf.
    lib: () => { if (!stayInCol && !(state.rec && state.rec.col === libCol)) libCol = null; if (!stayInCol) { libAll = false; pulled = null; } stayInCol = false; buildLib(); }, search: () => runSearch(), finish: buildFinish, pdf: buildPdf };
  function openSheet(id) {
    if (openId === id) return closeSheet();
    // The text editor holds unsaved changes: ask first (two taps).
    if (openId === 'md' && mdDirty()) { armMd(); return; }
    if (id === 'toc' && openId !== 'md') tocEditing = false;
    if (openId) $('sheet-' + openId).classList.remove('open');
    openId = id;
    hideBar();
    builders[id] && builders[id]();
    setChrome(true);
    document.body.classList.add('sheet-open');
    document.body.dataset.sheet = id;
    $('sheet-' + id).classList.add('open');
    document.querySelectorAll('#pill button[data-sheet]').forEach((b) => { b.classList.toggle('on', b.dataset.sheet === id); b.setAttribute('aria-expanded', b.dataset.sheet === id); });
    if (id === 'search') { $('q').focus(); $('q').select(); }
    if (id === 'toc') requestAnimationFrame(() => { const c = $('tocBody').querySelector('.cur'); if (c) c.scrollIntoView({ block: 'center' }); });
  }
  // force: close the text editor even with unsaved changes (it has asked already).
  function closeSheet(force) {
    if (!openId) return;
    if (openId === 'md' && force !== true) return leaveMd(false);
    tocEditing = false;
    const was = openId;
    $('sheet-' + openId).classList.remove('open');
    openId = null;
    if (was === 'finish') finClosed();
    document.body.classList.remove('sheet-open');
    delete document.body.dataset.sheet;
    document.querySelectorAll('#pill button[data-sheet]').forEach((b) => { b.classList.remove('on'); b.setAttribute('aria-expanded', 'false'); });
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
  document.querySelectorAll('#pill button[data-sheet]').forEach((b) => b.addEventListener('click', () => openSheet(b.dataset.sheet)));
  $('where').onclick = () => openSheet('toc');
  $('tocSearch').onclick = () => openSheet('search');
  $('scrim').addEventListener('click', () => closeSheet());
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (noteCtx) { closeNote(); return; } if (bar.mode) { hideBar(); return; } if ($('sheet-lib').classList.contains('menu-open')) closeBookMenu(); else closeSheet(); }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f' && openId === 'md') { e.preventDefault(); mdPanel('find'); $('mdQ').focus(); $('mdQ').select(); return; }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f' && state.book) { e.preventDefault(); openSheet('search'); return; }
    // Hardware keyboard (iPad): arrows, Page Up / Down and the space bar turn pages.
    if (openId || e.metaKey || e.ctrlKey || e.altKey || (e.target.matches && e.target.matches('input, textarea, select, button, a, [contenteditable]'))) return;
    const k = e.key;
    if (k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) { e.preventDefault(); turnPage(1); }
    else if (k === 'ArrowLeft' || k === 'PageUp' || (k === ' ' && e.shiftKey)) { e.preventDefault(); turnPage(-1); }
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
      if (e.target.closest('input, textarea, select, .bookmenu, .bm-scrim, .rate')) { g = null; return; }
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
  // The on-screen keyboard's height over the app (0 when it's down), as --kb: sheets with text fields
  // keep their content above it. iOS shrinks only the visual viewport when the keyboard shows.
  if (window.visualViewport) {
    const vv = window.visualViewport;
    const kb = () => {
      const v = html.style.getPropertyValue('--app-h'), appH = /px$/.test(v) ? parseFloat(v) : innerHeight;
      const k = innerHeight - vv.height > 80 ? Math.max(0, Math.round(appH - vv.offsetTop - vv.height)) : 0;
      html.style.setProperty('--kb', k + 'px');
      dockNote(); if (noteCtx || document.activeElement === $('colQ')) resetPage();
      if (openId === 'finish') { resetPage(); finEnsure(); }
      if (k && openId === 'toc') tocRowToTop();
    };
    vv.addEventListener('resize', kb); vv.addEventListener('scroll', kb);
  }
  // iOS can draw a standalone page shifted down (stale scroll) until the first touch: settle it.
  const settle = () => { window.scrollTo(0, 1); window.scrollTo(0, 0); };
  addEventListener('load', settle);
  addEventListener('pageshow', settle);
  applySettings(false);
  addEventListener('pagehide', () => { clearTimeout(saveT); if (state.rec) { savePosNow(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state.rec) { savePosNow(); } });

  kv.del('cs:flow'); // settings of the removed Flow reading
  (kv.get('cs:init', false) ? Promise.resolve() : addSample().then(() => kv.set('cs:init', true)))
    .then(() => CS.books.all())
    .then((all) => CS.cols.all().then((c) => { cols = c; return all; }))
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
