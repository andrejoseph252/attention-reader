/* Flow reading: the book types itself out from where you are, at a pace you set.
 *
 * Text already read stays on the page (optionally a little dimmed); the clause being read appears a
 * word, a few words or a whole clause at a time; what comes after is hidden (or faint), while keeping
 * its place so nothing jumps. The page follows gently so the newest words stay at eye level.
 * Tap the text to pause / play; scrolling by hand pauses. Settings are kept in localStorage 'cs:flow'.
 */
(function () {
  'use strict';
  const CS = window.CS, A = CS.app, $ = (id) => document.getElementById(id);
  const body = document.body, scroller = A.scroller;
  const DEF = { wpm: 260, chunk: 'word', ahead: 'hidden', dim: true, pauses: true, fade: false };
  const F = Object.assign({}, DEF, CS.kv.get('cs:flow', {}));
  F.wpm = Math.max(80, Math.min(900, +F.wpm || DEF.wpm));
  const saveF = () => CS.kv.set('cs:flow', F);

  // Everything in the book that can be hidden, with the number of the first clause at or after it:
  // an element is shown once reading reaches that clause.
  const SEL = '.book-head, .chapter > h1, .chrule, h2, h3, h4, h5, h6, hr, pre, .chapnav, .tg, blockquote, .inset, .cl, .endcard';
  let items = [], cur = -1, words = [], wpos = 0, timer = null, playing = false, active = false;
  let follow = false, raf = 0, curEl = null;

  function index() {
    items = [];
    const pending = [];
    for (const el of document.querySelectorAll('#book ' + SEL.split(', ').join(', #book '))) {
      if (el.classList.contains('cl')) {
        const i = +el.dataset.i;
        for (const p of pending) items.push({ el: p, f: i });
        pending.length = 0;
        items.push({ el, f: i });
      } else pending.push(el);
    }
    const n = A.state.clauses.length;
    for (const p of pending) items.push({ el: p, f: n });
  }
  function applyVisibility() {
    for (const it of items) {
      it.el.classList.toggle('fl-future', it.f > cur);
      it.el.classList.toggle('fl-read', it.el.classList.contains('cl') && it.f < cur);
    }
  }
  function showUpTo(i) { // cheap step forward: only items whose first clause is i change
    for (const it of items) if (it.f === i) it.el.classList.remove('fl-future');
    const prev = A.state.clauses[i - 1]; if (prev) prev.classList.add('fl-read');
  }

  /* ---- Splitting the current clause into words (undone as soon as the clause is complete) ---- */
  function split(cl) {
    const walker = document.createTreeWalker(cl, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement.closest('.pn, .nm, .note-mark, button') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    const nodes = []; let n; while ((n = walker.nextNode())) nodes.push(n);
    const out = [];
    for (const t of nodes) {
      const parts = t.data.split(/(\s+)/);
      if (parts.length === 1 && !parts[0]) continue;
      const frag = document.createDocumentFragment();
      for (const part of parts) {
        if (!part) continue;
        if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); continue; }
        const s = document.createElement('span'); s.className = 'fw'; s.textContent = part;
        frag.appendChild(s); out.push(s);
      }
      t.parentNode.replaceChild(frag, t);
    }
    return out;
  }
  function unsplit(cl) {
    if (!cl) return;
    for (const s of cl.querySelectorAll('span.fw')) s.replaceWith(document.createTextNode(s.textContent));
    cl.normalize();
    cl.classList.remove('fl-cur');
  }

  /* ---- Timing ---- */
  const chunkSize = () => (F.chunk === 'few' ? 3 : F.chunk === 'clause' ? Infinity : 1);
  function delayFor(chunk, endOfClause, cl) {
    const base = 60000 / F.wpm;
    let ms = base * Math.max(1, chunk.length);
    if (F.pauses) {
      const last = chunk[chunk.length - 1].textContent;
      if (/[.!?…]["”’)\]]*$/.test(last)) ms += base * 1.2;
      else if (/[,;:—–]["”’)\]]*$/.test(last)) ms += base * 0.5;
      if (endOfClause) {
        ms += base * 0.4;
        const next = A.state.clauses[+cl.dataset.i + 1];
        if (next && next.closest('.tg') !== cl.closest('.tg')) ms += base * 1.4; // end of a thought group
        if (next && next.closest('.chapter') !== cl.closest('.chapter')) ms += base * 3;
      }
    }
    return ms;
  }

  let lastW = null;
  function startClause(i) {
    lastW = null; unsplit(curEl);
    cur = i; curEl = A.state.clauses[i];
    if (!curEl) { finish(); return false; }
    showUpTo(i);
    curEl.classList.add('fl-cur');
    words = split(curEl); wpos = 0;
    if (playing) headUpdate();
    return true;
  }
  function step() {
    timer = null;
    if (!playing) return;
    if (wpos >= words.length) {
      if (!startClause(cur + 1)) return;
      if (!words.length) { timer = setTimeout(step, 60000 / F.wpm); return; }
    }
    const chunk = words.slice(wpos, wpos + chunkSize());
    wpos += chunk.length;
    // A thin caret after the newest word shows where the reading has got to.
    if (lastW) lastW.classList.remove('last');
    lastW = chunk[chunk.length - 1]; if (lastW) lastW.classList.add('last');
    chunk.forEach((w, k) => { w.style.animationDelay = (k * 40) + 'ms'; w.classList.add('in'); });
    const done = wpos >= words.length;
    follow = true; kick();
    timer = setTimeout(() => {
      if (done) { lastW = null; unsplit(curEl); curEl.classList.add('fl-read'); }
      step();
    }, delayFor(chunk, done, curEl));
  }

  /* ---- Keeping the newest words at eye level (eased, one frame at a time) ---- */
  function target() {
    const w = words[Math.max(0, wpos - 1)] || curEl; if (!w) return null;
    const r = w.getBoundingClientRect();
    const eye = scroller.clientHeight * 0.42;
    return scroller.scrollTop + (r.bottom - eye);
  }
  function kick() { if (!raf) raf = requestAnimationFrame(tick); }
  let ours = 0;
  function tick() {
    raf = 0;
    if (!follow || !active) return;
    const t = target(); if (t == null) return;
    const max = scroller.scrollHeight - scroller.clientHeight;
    const goal = Math.max(0, Math.min(max, t));
    const d = goal - scroller.scrollTop;
    if (d > 0.5) { // only ever moves forward: earlier text scrolls up and away, gently
      A.state.progScrollUntil = Date.now() + 400;
      ours = Date.now();
      scroller.scrollTop += Math.max(0.6, d * 0.12);
      kick();
    }
  }

  /* ---- Play / pause / start / stop ---- */
  function setPlaying(on) {
    playing = on && active;
    clearTimeout(timer); timer = null;
    body.classList.toggle('fl-playing', playing);
    $('flPlay').innerHTML = playing ? ICON.pause : ICON.play;
    $('flPlay').setAttribute('aria-label', playing ? 'Pause' : 'Play');
    A.setChrome(!playing); // the header (place, progress) comes back while paused
    headUpdate();
    if (playing) { follow = true; kick(); timer = setTimeout(step, 250); }
    else { follow = false; if (raf) { cancelAnimationFrame(raf); raf = 0; } } // paused: the page is yours, nothing pulls it
    A.wakePoke && A.wakePoke();
  }
  function start() {
    if (!A.state.book || active) return;
    if (document.body.classList.contains('sheet-open')) A.closeSheet(true);
    active = true;
    body.classList.add('flow');
    applyAhead();
    index();
    let i = A.topClause(); if (i < 0) i = 0;
    cur = i; applyVisibility();
    startClause(i);
    $('flowbar').hidden = false;
    requestAnimationFrame(() => body.classList.add('fl-on'));
    updateSpeed();
    setPlaying(true);
    if (!F.hinted) { F.hinted = true; saveF(); A.toast('Tap to pause \u00b7 drag up or down to change speed', '', null, 4200); }
  }
  function stop() {
    if (!active) return;
    setPlaying(false);
    active = false; follow = false;
    unsplit(curEl); curEl = null;
    for (const it of items) it.el.classList.remove('fl-future', 'fl-read', 'fl-cur');
    items = [];
    body.classList.remove('flow', 'fl-on', 'fl-playing', 'fl-faint', 'fl-dim', 'fl-fade');
    $('flowbar').hidden = true; $('flowopts').hidden = true;
    A.setChrome(true);
    A.savePosNow();
  }
  // The last line is read: stop Flow (everything shows again, taps are the page's own) and bring the end card into view.
  function finish() { stop(); A.showEnd(); }
  function back() { // back to the start of this clause, or the previous one if it had barely begun
    if (!active) return;
    const was = playing; setPlaying(false);
    const to = wpos <= 2 && cur > 0 ? cur - 1 : cur;
    unsplit(curEl); curEl = null;
    cur = to; applyVisibility(); startClause(to);
    const r = A.state.clauses[to].getBoundingClientRect();
    scroller.scrollTop += r.top - scroller.clientHeight * 0.36;
    if (was) setPlaying(true);
  }
  function applyAhead() {
    body.classList.toggle('fl-faint', F.ahead === 'faint');
    body.classList.toggle('fl-dim', !!F.dim);
    body.classList.toggle('fl-fade', !!F.fade);
  }

  /* ---- Controls ---- */
  const ICON = {
    play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M8 5.5h2.8v13H8zM13.2 5.5H16v13h-2.8z" fill="currentColor" stroke="none"/></svg>',
  };
  const STEPS = [120, 150, 180, 210, 240, 260, 280, 300, 330, 360, 400, 450, 500, 560, 620, 700, 800];
  function updateSpeed() { $('flWpm').textContent = F.wpm; headUpdate(); }
  // The status line that stands in for the header while playing: what is happening, and how far through.
  function headUpdate() {
    const h = $('flhead'); if (!h) return;
    const p = parseFloat($('top').style.getPropertyValue('--p')) || 0;
    h.innerHTML = `<span><b>Flow · playing</b></span><span>${F.wpm} wpm · ${Math.round(p * 100)}%</span>`;
  }
  // Settings (Aa → Flow) change the same values the bar and the options popover do.
  function set(k, v) {
    if (!(k in F) && !['wpm', 'chunk', 'ahead', 'fade', 'dim', 'pauses'].includes(k)) return;
    if (k === 'wpm') v = Math.max(STICK.min, Math.min(STICK.max, Math.round(+v) || F.wpm));
    F[k] = v; saveF(); applyAhead(); updateSpeed();
    if (!$('flowopts').hidden) buildOpts();
  }
  function speed(dir) {
    const k = STEPS.findIndex((s) => s >= F.wpm);
    const at = k < 0 ? STEPS.length - 1 : (STEPS[k] === F.wpm ? k : (dir > 0 ? k - 1 : k));
    F.wpm = STEPS[Math.max(0, Math.min(STEPS.length - 1, at + dir))];
    saveF(); updateSpeed();
  }
  function buildOpts() {
    const seg = (key, opts) => `<div class="seg" data-fk="${key}" role="radiogroup">` + opts.map(([v, t]) =>
      `<button type="button" role="radio" data-v="${v}" aria-checked="${F[key] === v}" class="${F[key] === v ? 'on' : ''}">${t}</button>`).join('') + '</div>';
    const sw = (key, label, note) => `<label class="flsw"><span><b>${label}</b><small>${note}</small></span>` +
      `<input type="checkbox" data-fk="${key}" ${F[key] ? 'checked' : ''}></label>`;
    $('flowopts').innerHTML = '<div class="flo-h">Flow</div>' +
      '<div class="flo-l">Appears</div>' + seg('chunk', [['word', 'Word by word'], ['few', 'A few words'], ['clause', 'By clause']]) +
      '<div class="flo-l">Text ahead</div>' + seg('ahead', [['hidden', 'Hidden'], ['faint', 'Faint']]) +
      sw('fade', 'Fade words in', 'Off: words just appear') +
      sw('dim', 'Soften what\'s read', 'Earlier text stays, a little dimmer') +
      sw('pauses', 'Natural pauses', 'Rest a beat at commas, sentence ends and new thoughts');
  }
  function build() {
    const bar = document.createElement('div');
    bar.id = 'flowbar'; bar.hidden = true; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Flow reading');
    bar.innerHTML =
      '<button id="flBack" aria-label="Back to the start of the clause"><svg viewBox="0 0 24 24"><path d="M11 7l-5 5 5 5M18 7l-5 5 5 5"/></svg></button>' +
      '<button id="flPlay" class="play" aria-label="Pause"></button>' +
      '<div class="flspd"><button id="flSlower" aria-label="Slower"><svg viewBox="0 0 24 24"><path d="M6 12h12"/></svg></button>' +
      '<div class="flw"><b id="flWpm"></b><small>wpm</small></div>' +
      '<button id="flFaster" aria-label="Faster"><svg viewBox="0 0 24 24"><path d="M12 6v12M6 12h12"/></svg></button></div>' +
      '<button id="flOpts" aria-label="Flow options" aria-expanded="false"><svg viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg></button>' +
      '<span class="flsep" aria-hidden="true"></span><button id="flExit" aria-label="Stop flow reading"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
    document.body.appendChild(bar);
    const head = document.createElement('div'); head.id = 'flhead'; head.setAttribute('aria-hidden', 'true');
    document.body.appendChild(head);
    const opts = document.createElement('div');
    opts.id = 'flowopts'; opts.hidden = true;
    document.body.appendChild(opts);

    $('flPlay').onclick = () => setPlaying(!playing);
    $('flBack').onclick = back;
    $('flSlower').onclick = () => speed(-1);
    $('flFaster').onclick = () => speed(1);
    $('flExit').onclick = stop;
    $('flOpts').onclick = () => {
      const open = $('flowopts').hidden;
      if (open) buildOpts();
      $('flowopts').hidden = !open; $('flOpts').setAttribute('aria-expanded', String(open));
    };
    opts.addEventListener('click', (e) => {
      const b = e.target.closest('.seg button'); if (!b) return;
      const key = b.parentElement.dataset.fk; F[key] = b.dataset.v; saveF(); buildOpts(); applyAhead();
    });
    opts.addEventListener('change', (e) => { const k = e.target.dataset.fk; if (!k) return; F[k] = e.target.checked; saveF(); applyAhead(); });
  }

  /* ---- Gestures ----
     Tap the text: pause / play.
     While playing, drag anywhere: a speed stick, like a game's thumbstick. A track appears where the thumb went down
     and the knob follows it up or down. It sets how fast the speed changes, not the speed itself: hold it up and the
     speed keeps climbing, let it back to the middle and it holds. A dead zone and a soft (squared) curve give it some
     tension, so small wobbles do nothing; past the end of the track the knob just holds at full.
     While paused, a drag scrolls as usual (to look back). */
  const STICK = { r: 55, dead: 11, rate: 150, min: 80, max: 900 }; // px, px, wpm per second at full tilt
  let touch = null, stickEl = null;
  function stickUI() {
    if (stickEl) return stickEl;
    stickEl = document.createElement('div'); stickEl.id = 'flstick'; stickEl.setAttribute('aria-hidden', 'true');
    stickEl.innerHTML = '<i class="fls-up">+</i><i class="fls-dn">−</i><span class="fls-rl u"></span><span class="fls-rl"></span><span class="fls-tk"></span>' +
      '<span class="fls-ln"></span><b class="fls-k"></b><div class="fls-r"><div><b class="fls-w"></b><small>WPM</small></div><span class="fls-c"></span></div>';
    document.body.appendChild(stickEl); return stickEl;
  }
  function stickTilt(t) { // -1 (full down, slower) .. 1 (full up, faster), after the dead zone and curve
    const dy = Math.max(-STICK.r, Math.min(STICK.r, t.y - t.cy)), len = Math.abs(dy);
    t.ky = dy;
    if (len < STICK.dead) return 0;
    const m = (len - STICK.dead) / (STICK.r - STICK.dead);
    return -Math.sign(dy) * m * m;
  }
  function stickDraw(t) {
    const el = stickUI();
    el.style.left = t.cx + 'px'; el.style.top = t.cy + 'px';
    el.querySelector('.fls-k').style.transform = `translate(-50%, calc(-50% + ${t.ky}px))`;
    el.querySelector('.fls-w').textContent = Math.round(t.wpm / 5) * 5;
    const ln = el.querySelector('.fls-ln'), up = t.ky < 0;
    ln.style.height = Math.abs(t.ky) + 'px'; ln.style.marginTop = up ? t.ky + 'px' : '0';
    const rate = Math.round(Math.abs(t.tilt) * STICK.rate / 5) * 5;
    el.querySelector('.fls-c').textContent = t.tilt > 0 ? `Faster +${rate}/s` : t.tilt < 0 ? `Slower −${rate}/s` : 'Holding';
    el.classList.toggle('lft', t.cx < 170); el.classList.toggle('up', t.tilt > 0); el.classList.toggle('dn', t.tilt < 0);
  }
  function stickTick(now) {
    const t = touch; if (!t || !t.stick) return;
    const dt = Math.min(0.05, (now - t.last) / 1000); t.last = now;
    t.tilt = stickTilt(t);
    t.wpm = Math.max(STICK.min, Math.min(STICK.max, t.wpm + t.tilt * STICK.rate * dt));
    const w = Math.round(t.wpm / 5) * 5;
    if (w !== F.wpm) { F.wpm = w; updateSpeed(); }
    stickDraw(t);
    requestAnimationFrame(stickTick);
  }
  function stickEnd() {
    if (stickEl) stickEl.classList.remove('on');
    saveF();
  }
  scroller.addEventListener('pointerdown', (e) => {
    if (!active) return;
    touch = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false, stick: false };
  }, true);
  scroller.addEventListener('pointermove', (e) => {
    const t = touch; if (!t || e.pointerId !== t.id) return;
    t.x = e.clientX; t.y = e.clientY;
    if (t.moved || Math.hypot(t.x - t.x0, t.y - t.y0) <= 10) return;
    t.moved = true;
    if (!playing) return; // paused: an ordinary scroll
    // Playing: this drag is the speed stick. The track is centred where the thumb went down.
    t.stick = true; t.cx = t.x0; t.cy = t.y0; t.wpm = F.wpm; t.tilt = 0; t.ky = 0; t.last = performance.now();
    try { scroller.setPointerCapture(e.pointerId); } catch (_) { /* fine without */ }
    stickDraw(t); stickUI().classList.add('on');
    requestAnimationFrame(stickTick);
  }, true);
  const lift = (e) => {
    if (!active) return;
    const t = touch; touch = null;
    e.stopPropagation(); // the reader's own taps (bars, page turns, pins) are off while flowing
    if (t && t.stick) { stickEnd(); return; }
    if (e.type !== 'pointerup' || !t || t.moved) return;
    if (!$('flowopts').hidden) { $('flowopts').hidden = true; return; }
    if (e.target.closest('a, button, input')) return;
    setPlaying(!playing);
  };
  scroller.addEventListener('pointerup', lift, true);
  // While playing (or while the stick is held) a drag must not scroll the page: cancel the touch's moves. Decided per
  // touch at its start, so a touch begun while paused always scrolls normally. (Not CSS touch-action: see styles.css.)
  let holdTouch = false;
  scroller.addEventListener('touchstart', () => { holdTouch = active && playing; }, { passive: true, capture: true });
  scroller.addEventListener('touchmove', (e) => {
    if (holdTouch || (touch && touch.stick)) { if (e.cancelable) e.preventDefault(); }
  }, { passive: false, capture: true });
  scroller.addEventListener('touchend', () => { holdTouch = false; }, { passive: true, capture: true });
  scroller.addEventListener('pointercancel', lift, true);
  scroller.addEventListener('wheel', () => { if (playing && Date.now() - ours > 200) setPlaying(false); }, { passive: true });
  addEventListener('keydown', (e) => {
    if (!active || e.target.closest('input, textarea')) return;
    if (e.key === ' ' || e.key === 'k') { e.preventDefault(); e.stopPropagation(); setPlaying(!playing); }
    else if (e.key === 'Escape') { e.stopPropagation(); stop(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); back(); }
    else if (e.key === 'ArrowUp' || e.key === '+' || e.key === '=') { e.preventDefault(); e.stopPropagation(); speed(1); }
    else if (e.key === 'ArrowDown' || e.key === '-') { e.preventDefault(); e.stopPropagation(); speed(-1); }
  }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) setPlaying(false); });

  build();
  $('btnFlow').addEventListener('click', start);
  CS.flow = { start, stop, set, get active() { return active; }, get playing() { return playing; }, settings: F, _cur: () => cur };
})();
