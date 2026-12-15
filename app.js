(function () {
  const $ = (id) => document.getElementById(id);
  const S = { doc: null, flow: [], pos: 0, playing: false, timer: null, key: '', score: 0, asked: 0, t0: 0, words: 0 };
  const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

  const settings = Object.assign({ mode: 'rsvp', wpm: 250, chunk: 1, size: 2.6, bionic: false }, store.get('ar:settings', {}));
  function applySettings() {
    $('mode').value = settings.mode; $('wpm').value = settings.wpm; $('chunk').value = settings.chunk;
    $('size').value = settings.size; $('bionic').checked = settings.bionic;
    document.documentElement.style.setProperty('--fs', settings.size + 'rem');
    if (S.doc) { $('rsvp').style.display = settings.mode === 'rsvp' ? 'flex' : 'none'; $('article').style.display = settings.mode === 'guided' ? 'block' : 'none'; render(); }
    store.set('ar:settings', settings);
  }
  const bind = (id, key, conv) => $(id).addEventListener('change', (e) => { settings[key] = conv(e.target); applySettings(); });
  bind('mode', 'mode', (t) => t.value); bind('chunk', 'chunk', (t) => +t.value); bind('size', 'size', (t) => +t.value);
  bind('wpm', 'wpm', (t) => Math.min(1200, Math.max(60, +t.value || 250))); bind('bionic', 'bionic', (t) => t.checked);

  const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const bionic = (w) => { const n = Math.ceil(w.length / 2.5); return `<b>${esc(w.slice(0, n))}</b>${esc(w.slice(n))}`; };
  const orp = (len) => (len <= 1 ? 0 : len <= 5 ? 1 : len <= 9 ? 2 : len <= 13 ? 3 : 4);

  function load(text) {
    stop();
    S.doc = AR.parse(text); S.flow = AR.flatten(S.doc);
    if (!S.flow.length) { alert('No readable text found in that file.'); S.doc = null; return; }
    S.key = 'ar:pos:' + hash(text);
    if (S.doc.meta.wpm && !store.get('ar:settings', null)) settings.wpm = +S.doc.meta.wpm || settings.wpm;
    S.pos = Math.min(store.get(S.key, 0), S.flow.length - 1); S.score = S.asked = S.words = 0;
    $('ttl').textContent = S.doc.title;
    buildArticle();
    $('drop').style.display = 'none'; $('reader').style.display = 'block'; $('end').style.display = 'none';
    applySettings();
  }

  function buildArticle() {
    let html = '', i = 0;
    S.doc.sections.forEach((s) => {
      html += `<h2>${esc(s.title)}</h2>`;
      s.blocks.forEach((b) => {
        if (b.type === 'q') { i++; return; }
        html += '<p>' + b.words.map((w) => `<span class="w" data-i="${i++}">${esc(w.t)}</span>`).join(' ') + '</p>';
      });
    });
    $('article').innerHTML = html;
  }

  function chunkAt(pos) {
    const t = S.flow[pos]; if (!t || t.kind !== 'w') return [];
    const out = [];
    for (let i = pos; i < S.flow.length && out.length < settings.chunk; i++) {
      const w = S.flow[i];
      if (w.kind !== 'w' || w.sec !== t.sec || w.blk !== t.blk) break;
      out.push(w);
    }
    return out;
  }

  function render() {
    if (!S.doc) return;
    const t = S.flow[S.pos], ch = chunkAt(S.pos);
    $('bar').firstElementChild.style.width = (100 * S.pos / S.flow.length) + '%';
    $('sec').textContent = S.doc.sections[(t || S.flow[S.flow.length - 1]).sec].title;
    if (ch.length) {
      if (settings.mode === 'rsvp') {
        if (ch.length === 1) {
          const w = ch[0].t, m = w.search(/[A-Za-z0-9À-ÿ]/); const k = Math.max(0, m) + orp(w.replace(/[^A-Za-z0-9À-ÿ]/g, '').length);
          $('rsvp').innerHTML = `<div class="grid"><span class="l">${esc(w.slice(0, k))}</span><span class="m">${esc(w[k] || '')}</span><span>${esc(w.slice(k + 1))}</span></div>`;
        } else $('rsvp').innerHTML = `<div class="grid"><span class="c">${ch.map((c) => esc(c.t)).join(' ')}</span></div>`;
      } else {
        document.querySelectorAll('#article .on').forEach((e) => e.classList.remove('on'));
        const spans = document.querySelectorAll('#article .w');
        spans.forEach((e, idx) => { if (settings.bionic && !e.dataset.b) { e.innerHTML = bionic(e.textContent); e.dataset.b = 1; } else if (!settings.bionic && e.dataset.b) { e.textContent = e.textContent; delete e.dataset.b; } });
        ch.forEach((_, n) => { const e = document.querySelector(`#article [data-i="${S.pos + n}"]`); if (e) e.classList.add('on'); });
        const first = document.querySelector(`#article [data-i="${S.pos}"]`); if (first) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }
  }

  function delayFor(ch) {
    const base = 60000 / settings.wpm;
    return ch.length * base * (ch[ch.length - 1].pause || 1);
  }

  function step(dir) {
    const t = S.flow[S.pos];
    if (dir > 0) {
      const n = Math.max(1, chunkAt(S.pos).length); S.words += chunkAt(S.pos).length; S.pos = Math.min(S.flow.length, S.pos + n);
    } else {
      let p = S.pos - 1; while (p > 0 && S.flow[p].kind === 'q') p--; S.pos = Math.max(0, p);
    }
    store.set(S.key, S.pos >= S.flow.length ? 0 : S.pos);
    if (S.pos >= S.flow.length) return finish();
    if (S.flow[S.pos].kind === 'q') return ask(S.flow[S.pos].q);
    render();
  }

  function tick() {
    if (!S.playing) return;
    const ch = chunkAt(S.pos);
    S.timer = setTimeout(() => { step(1); if (S.playing) tick(); }, ch.length ? delayFor(ch) : 0);
  }
  function play() { if (!S.doc) return; if (S.pos >= S.flow.length) S.pos = 0; if (!S.t0) S.t0 = Date.now(); if (S.flow[S.pos].kind === 'q') return ask(S.flow[S.pos].q); S.playing = true; $('play').textContent = 'Pause'; $('quiz').style.display = 'none'; render(); tick(); }
  function stop() { S.playing = false; clearTimeout(S.timer); $('play').textContent = 'Resume'; }

  function ask(q) {
    stop(); $('play').textContent = 'Continue';
    const el = $('quiz'); el.style.display = 'block';
    el.innerHTML = `<h3>${esc(q.question)}</h3>` + q.options.map((o, i) => `<button class="opt" data-i="${i}">${esc(o.text)}</button>`).join('');
    let answered = false;
    el.querySelectorAll('.opt').forEach((b) => b.addEventListener('click', () => {
      if (answered) return; answered = true; S.asked++;
      const o = q.options[+b.dataset.i]; if (o.correct) S.score++;
      b.classList.add(o.correct ? 'good' : 'bad');
      el.querySelectorAll('.opt').forEach((x, i) => { if (q.options[i].correct) x.classList.add('good'); });
    }));
    S.flow[S.pos].done = false;
  }
  function continueAfterQuiz() { $('quiz').style.display = 'none'; S.pos++; store.set(S.key, S.pos); if (S.pos >= S.flow.length) return finish(); play(); }

  function finish() {
    stop(); $('play').textContent = 'Read again'; store.set(S.key, 0);
    const mins = Math.max((Date.now() - S.t0) / 60000, 0.01), words = S.flow.filter((f) => f.kind === 'w').length;
    $('end').style.display = 'block';
    $('end').innerHTML = `<b>Done.</b><p>${words} words at about ${Math.round(words / mins)} WPM` + (S.asked ? ` · comprehension ${S.score}/${S.asked}` : '') + '</p>';
    $('bar').firstElementChild.style.width = '100%'; S.t0 = 0;
  }

  $('play').addEventListener('click', () => {
    if ($('quiz').style.display === 'block') return continueAfterQuiz();
    if (S.playing) stop(); else { $('end').style.display = 'none'; play(); }
  });
  $('back').addEventListener('click', () => { stop(); step(-1); });
  $('fwd').addEventListener('click', () => { stop(); if (S.flow[S.pos].kind === 'q') continueAfterQuiz(), stop(); else step(1); });
  $('restart').addEventListener('click', () => { stop(); S.pos = 0; S.score = S.asked = 0; S.t0 = 0; $('quiz').style.display = 'none'; $('end').style.display = 'none'; $('play').textContent = 'Start'; render(); });

  document.addEventListener('keydown', (e) => {
    if (!S.doc || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); $('play').click(); }
    else if (e.key === 'ArrowRight') $('fwd').click(); else if (e.key === 'ArrowLeft') $('back').click();
    else if (e.key === 'ArrowUp') { settings.wpm = Math.min(1200, settings.wpm + 25); applySettings(); }
    else if (e.key === 'ArrowDown') { settings.wpm = Math.max(60, settings.wpm - 25); applySettings(); }
    else if (e.key.toLowerCase() === 'm') { settings.mode = settings.mode === 'rsvp' ? 'guided' : 'rsvp'; applySettings(); }
  });

  const readFile = (f) => f && f.text().then(load);
  $('load').addEventListener('click', () => $('file').click());
  $('file').addEventListener('change', (e) => readFile(e.target.files[0]));
  ['dragover', 'dragenter'].forEach((n) => document.addEventListener(n, (e) => { e.preventDefault(); $('drop').classList.add('over'); }));
  ['dragleave', 'drop'].forEach((n) => document.addEventListener(n, () => $('drop').classList.remove('over')));
  document.addEventListener('drop', (e) => { e.preventDefault(); readFile(e.dataTransfer.files[0]); });
  $('sample').addEventListener('click', () => fetch('sample.md').then((r) => r.text()).then(load).catch(() => alert('Could not load the sample (open the page over http, not file://).')));
  applySettings();
})();
