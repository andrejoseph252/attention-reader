/* Where to cut a parsed sentence, and how deep each line sits.
 * tokens: [{ t: text, tag: Penn tag, dep: label, h: head index (own index for the root) }] -> [{ at: token index, d: depth, k: why }]
 * A subordinate clause ("that…", "who…", "because…") is a span one step in from the clause it hangs on; where it ends, the
 * outer clause returns to its own level. Nothing is cut inside brackets or a pair of dashes. */
(function (root) {
  'use strict';
  const set = (s) => new Set(s.split(' '));
  const REL = set('who whom whose which that where when why whereby wherein');
  const MARK = set('because if since although though while whereas unless until when whenever where wherever as so once before after lest provided even whether except given insofar'), EVEN = set('even only just simply precisely partly largely except');
  const FIN = set('VBZ VBP VBD MD'), OPEN = set('“ " ‘ ( ['), CLAUSE = set('relcl ccomp acl advcl csubj csubjpass pcomp xcomp conj ROOT parataxis');
  const PUNCT = /^[^\p{L}\p{N}]+$/u;

  function cuts(T, opt) {
    const n = T.length, off = (opt && opt.off) || {};
    const low = T.map((x) => x.t.toLowerCase()), pun = T.map((x) => PUNCT.test(x.t));
    const L = T.map((_, i) => i), R = L.slice(), kids = T.map(() => []);
    T.forEach((x, i) => { if (x.h !== i) kids[x.h].push(i); });
    for (let pass = 0, moved = true; moved && pass < n; pass++) {
      moved = false;
      for (let i = 0; i < n; i++) { const h = T[i].h; if (L[i] < L[h]) { L[h] = L[i]; moved = true; } if (R[i] > R[h]) { R[h] = R[i]; moved = true; } }
    }
    // brackets and paired dashes: left whole (unless the whole sentence is in brackets)
    const whole = /^[([]$/.test(low[0]) && T.slice(1).findIndex((x) => /^[)\]]$/.test(x.t)) >= n - 4;
    const inside = new Array(n).fill(false), dash = [];
    let p = 0;
    for (let i = whole ? 1 : 0; i < (whole ? n - 1 : n); i++) {
      if (low[i] === ')' || low[i] === ']') p = Math.max(0, p - 1);
      if (p) inside[i] = true;
      if (low[i] === '(' || low[i] === '[') p++;
      if (!p && /^[–—]$|^--$/.test(low[i])) dash.push(i);
    }
    if (dash.length === 2) for (let i = dash[0]; i <= dash[1]; i++) inside[i] = true;
    const finite = (h) => FIN.has(T[h].tag) || kids[h].some((k) => /^aux/.test(T[k].dep) && FIN.has(T[k].tag));
    const subject = (h) => kids[h].some((k) => /^(nsubj|nsubjpass|expl|csubj)$/.test(T[k].dep));
    const verb = (h) => /^(VB|MD)/.test(T[h].tag);
    const words = (a, b) => { let c = 0; for (let i = a; i <= b; i++) if (!pun[i]) c++; return c; };
    const skip = (a, b) => { while (a < b && pun[a] && !OPEN.has(low[a])) a++; return a; };
    const head = (i) => { let h = T[i].h, g = 0; while (!CLAUSE.has(T[h].dep) && T[h].h !== h && g++ < 40) h = T[h].h; return h; };
    const trim = (b) => b;

    let iff = -1;
    let zero = 0; while (zero < n - 1 && pun[zero]) zero++; // the first real word
    const spans = [], brk = new Map(), used = new Set();
    const add = (a, b, k) => { if (off[k] || a > b || inside[a] || words(a, b) < 2) return; const key = a + ':' + b; if (used.has(key)) return; used.add(key); spans.push({ a, b, k }); };
    const cut = (a, k) => { if (!off[k] && a > 0 && !inside[a] && !brk.has(a)) brk.set(a, k); };

    for (let i = 0; i < n; i++) {
      if (inside[i]) continue;
      const w = low[i], x = T[i];
      // that: complement or relative
      if (w === 'that' && (x.tag === 'IN' || x.tag === 'WDT')) {
        let a = i, h = x.dep === 'mark' ? x.h : head(i);
        const prev = low[i - 1];
        if (/^(so|such|now|given|provided|except|in|only|and|or|but|not)$/.test(prev) && !/^(and|or|but|not)$/.test(prev)) a = i - 1;
        let b = h > i ? R[h] : n - 1;
        if (/^(and|or|but|nor)$/.test(prev)) {
          // "…that X, and that Y": the second stands beside the nearest earlier "that"
          const up = spans.filter((s) => s.a < i && low[s.a] === 'that' && x.tag === (s.k === 'rel' ? 'WDT' : 'IN')).pop();
          if (up) { up.b = Math.max(up.b, b); for (const s of spans) if (s !== up && s.a < i && s.b >= i && s.a > up.a) s.b = i - 2; cut(i - 1, 'andthat'); continue; }
          a = i - 1;
        }
        add(a, b, x.tag === 'WDT' ? 'rel' : 'that');
        continue;
      }
      // who, which, whose, in which…
      if (REL.has(w) && w !== 'that' && /^W/.test(x.tag)) {
        let h = head(i), a = i;
        const led = /^(who|whom|whose|which)$/.test(w) && (low[i - 1] === ',' || (/^(of|in|for|to|on|by|with|from|about|under|at)$/.test(low[i - 1]) && (low[i - 2] === ',' || low[i - 3] === ',' || low[i - 4] === ',')));
        if ((T[h].dep === 'relcl' || led) && h >= i) {
          a = led ? i : Math.max(L[h], i - 4); a = skip(a, i);
          if (led) while (a > i - 4 && low[a - 1] !== ',') a--;
          else for (let k = i - 1; k >= a; k--) if (low[k] === ',') { a = k + 1; break; }
          add(a, R[h], 'rel'); continue;
        }
      }
      if (w === 'if' && low[i + 1] === 'and' && low[i + 2] === 'only' && low[i + 3] === 'if') {
        const h = Math.max(head(i), head(i + 3)); add(i, h > i ? Math.max(R[h], i + 5) : n - 1, 'adv'); brk.set(i + 1, 'none'); brk.set(i + 3, 'none'); iff = i + 3; continue;
      }
      if (x.dep === 'advcl' || (x.dep === 'ccomp' && /^(because|although|though|since|while)$/.test(low[skip(L[i], i)]))) {
        let a = skip(L[i], i); const b = R[i];
        const mark = kids[i].find((k) => k < i && /^(mark|advmod)$/.test(T[k].dep) && MARK.has(low[k]) && !pun[k]);
        if (mark != null) a = mark;
        const lead = low[a], mk = kids[i].filter((k) => k <= i && /^(mark|advmod)$/.test(T[k].dep) && MARK.has(low[k]));
        while (a > 0 && (EVEN.has(low[a - 1]) || (low[a - 1] === 'and' && low[a - 2] === 'if' && 0))) a--;
        if (low[a] === 'only' && low[a - 1] === 'and' && low[a - 2] === 'if') { a -= 2; brk.set(a + 1, 'none'); }
        if (lead === 'than' || (lead === 'as' && /^(if|though)$/.test(low[a + 1])) || (low[a - 1] === 'as' && /^(if|though)$/.test(lead)) || (lead === 'as' && a > 0 && low[a - 1] === ',' && low[b + 1] === ',' && words(a, b) < 7) || a === iff || (iff >= 0 && a <= iff && a >= iff - 3)) continue;
        if (lead === 'as') {
          if (low[a - 2] === 'as') { a -= 2; if (/^(just|only)$/.test(low[a - 1] || '')) a--; } // as soon as, as long as
          else if (/^(same|such|so)$/.test(low[a - 1] || '') || low.slice(Math.max(0, a - 7), a).includes('as')) continue; // the same as; as far down as
        }
        if (lead === 'if' && low[a - 1] === 'what') continue;
        if (/^(before|after)$/.test(lead)) { if (/^(from|until|since)$/.test(low[a - 1] || '')) continue; if (/^(shortly|soon|right|just|even|immediately)$/.test(low[a - 1] || '')) a--; else if (low[a - 1] === 'long') continue; }
        if (finite(i) && a > 1 && /^(and|but|or)$/.test(low[a - 1])) a--; // "but when I got out"
        if (mk.length || MARK.has(lead)) {
          if (finite(i) ? !(lead === 'as' && !subject(i)) : !/^(as|so|where|once|before|after)$/.test(lead) && words(a, b) > 3) add(a, b, finite(i) ? 'adv' : 'advnf');
        } else if (/^VB[GN]$/.test(x.tag) && low[a - 1] === ',' && i - a <= 1 && words(a, b) > 3) add(a, b, 'part');
        continue;
      }
      if (w === 'regardless' && low[i + 2] === 'whether') { add(i, Math.max(R[i], R[head(i + 2)] > i ? R[T[i + 2].h] : 0), 'adv'); continue; }
      if (x.dep === 'prep' && w === 'because' && words(i, R[i]) > 3) { add(i, R[i], 'becauseof'); continue; }
      if (x.dep === 'prep' && w === 'including' && low[i - 1] === ',' && words(i, R[i]) > 4) { add(i, R[i], 'incl'); continue; }
      if (x.dep === 'ccomp' && finite(i) && verb(x.h)) {
        const a = skip(L[i], i);
        if (/^(whether|how|why|what|where|when)$/.test(low[a]) && a > x.h && words(a, R[i]) > 5) add(a, R[i], 'wh');
      }
    }
    // joined clauses. but, yet, so step in from a main clause; and, or stay level, or step in too where sentences are
    // set close together (opt.close), so that a line on the left edge always begins a sentence
    for (let i = 0; i < n; i++) {
      if (T[i].dep !== 'conj' || inside[i]) continue;
      const cc = kids[T[i].h].filter((k) => T[k].dep === 'cc' && k < i).pop();
      let a = skip(L[i], i); if (cc != null && cc < a && !inside[cc]) a = cc;
      if (inside[a]) continue;
      if (low[a - 1] === 'and' || low[a - 1] === 'or') a--;
      let top = T[i].h; while (T[top].dep === 'conj') top = T[top].h;
      if (T[a].tag !== 'CC' && !(subject(i) && low[a - 1] === ',')) continue;
      const comma = /^[,;–—]$/.test(low[a - 1] || ''), w = low[a], both = verb(i) && verb(top), size = words(a, R[i]);
      const contrast = /^(but|yet|so|nor)$/.test(w) || (w === 'and' && /^(so|yet|thus|therefore|hence)$/.test(low[a + 1]));
      if (both && finite(i) && (subject(i) || contrast || (comma && size > 3) || size > 7)) {
        if (/^(but|yet|so|whereas)$/.test(w) && low[a - 1] === ',') { if (!spans.some((s) => s.a <= a && s.b >= a)) add(a, R[i], 'but'); else cut(a, 'but2'); } else if (opt && opt.close && a > 0 && !spans.some((s) => s.a <= a && s.b >= a)) add(a, R[i], 'and'); else cut(a, 'and');
      } else if (((w === 'but' && /^(also|rather|even)$/.test(low[a + 1])) || w === 'nor') && size > 2 && comma) cut(a, 'butx');
    }
    for (let i = 1; i < n - 1; i++) {
      if (inside[i]) continue;
      if (low[i] === ':') { let v = false; for (let k = i + 1; k < n; k++) v = v || FIN.has(T[k].tag); if (v || words(i + 1, n - 1) > 9) add(i + 1, n - 1, 'colon'); }
      if (low[i] === ';') cut(i + 1, 'semi');
    }

    // "Any being that has X has Y": a sentence needs a main verb. If every one of them has ended up inside a clause that
    // hangs on the opening words, the clause gives back its second.
    const finAt = (k) => FIN.has(T[k].tag) && !inside[k];
    for (const s of spans.filter((q) => q.k === 'rel' && q.a > 0).slice(0, 2)) {
      const up = spans.filter((q) => q !== s && q.a < s.a && q.b >= s.b).pop(), from = up ? up.a : 0, to = up ? up.b : n - 1;
      const out = (k) => k < s.a || k > s.b;
      let main = false; for (let k = from; k <= to; k++) if (out(k) && finAt(k) && !spans.some((q) => q !== s && q !== up && q.a > from && q.a <= k && q.b >= k)) main = true;
      if (main) continue;
      let seen = 0, open = false, at = -1;
      for (let k = s.a + 1; k <= s.b && at < 0; k++) {
        if (inside[k]) continue;
        if (open === false && seen && (REL.has(low[k]) || MARK.has(low[k])) && /^(W|IN)/.test(T[k].tag) && !/^(as|so|before|after|for)$/.test(low[k])) { open = true; continue; }
        if (!finAt(k)) continue;
        if (open) { open = false; continue; }
        if (seen && T[k - 1].tag !== 'CC' && !/^(PRP|MD|W\w+|TO)$/.test(T[k - 1].tag) && !(T[k - 1].tag === 'RB' && T[k - 2].tag === 'CC')) at = k; else seen++;
      }
      if (at > 0 && /^(never|always|still|also|often|usually|really|just|simply|rarely|seldom|surely|certainly|probably)$/.test(low[at - 1])) at--;
      if (at > 0 && words(s.a, at - 1) > 1) { for (const q of spans) if (q.a > s.a && q.a < at && q.b >= at) q.b = at - 1; for (const k of [...brk.keys()]) if (k === at) brk.delete(k); s.b = at - 1; }
    }

    // An opening "If…," runs to its comma, whatever the parser made of the words before it.
    for (const s of spans) {
      if (s.k !== 'adv' || s.b >= n - 2 || !(s.a === zero || low[s.a - 1] === ',' || low[s.a - 1] === 'that' || (s.a < 3 && T[s.a - 1].tag === 'CC'))) continue;
      let e = s.b; while (e < n - 1 && !(low[e] === ',' && !inside[e])) e++;
      if (e < n - 2 && low[s.b] !== ',' && low[s.b + 1] !== ',' && e - s.b < 14) { for (const u of spans) if (u !== s && u.a > s.a && u.a <= s.b && u.b >= s.b) u.b = e; s.b = e; }
    }

    // Lay the spans over the words. A line starts where the set of enclosing spans changes, or at a joined clause.
    spans.sort((s, u) => s.a - u.a || u.b - s.b);
    const key = T.map((_, i) => spans.map((s, q) => (s.a <= i && i <= s.b ? q : '')).filter((q) => q !== '').join());
    const depth = T.map((_, i) => spans.filter((s) => s.a <= i && i <= s.b).length);
    const out = [{ at: 0, d: depth[zero], k: 'start' }];
    let now = key[zero];
    // Stepping back out needs something to step out for: a verb, or a joining word, before the next line.
    const resumes = (i) => { for (let k = i; k < n; k++) { if (k > i && (brk.has(k) || depth[k] > depth[i])) break; if (!inside[k] && /^(VB|MD)/.test(T[k].tag)) return true; } return T[i].tag === 'CC' && words(i, stop(i)) > 4; };
    const stop = (i) => { let k = i + 1; while (k < n && !brk.has(k) && depth[k] === depth[i]) k++; return k - 1; };
    for (let i = zero + 1; i < n; i++) {
      if (inside[i] || (pun[i] && !OPEN.has(low[i]))) continue;
      if (/^[([]$/.test(low[i]) || (pun[i] && OPEN.has(low[i]))) continue;
      let at = i; while (at > 0 && OPEN.has(low[at - 1])) at--;
      const s = spans.find((q) => q.a === i), joined = brk.has(i) && brk.get(i) !== 'none';
      if (key[i] === now && !joined) continue;
      if (!s && !joined && !resumes(i)) continue;
      now = key[i];
      const last = out[out.length - 1];
      if (at <= last.at) continue;
      // "or if…": a lone joining word goes with the clause it introduces
      if (s && words(last.at, i - 1) < 2 && /^(CC)$/.test(T[last.at].tag) && !/^(but|yet)$/.test(low[last.at]) ) { last.d = depth[i]; last.k = s.k; continue; }
      out.push({ at, d: depth[i], k: s ? s.k : joined ? brk.get(i) : 'back' });
    }
    // one lone word between two cuts goes with what follows it
    for (let q = out.length - 2; q > 0; q--) if (/^(semi|and|but|but2|colon)$/.test(out[q].k) && words(out[q].at, out[q + 1].at - 1) < 2 && out[q + 1].d <= out[q].d) { out[q].d = out[q + 1].d; out.splice(q + 1, 1); }
    // a stray last word goes back to its line
    if (out.length > 1 && words(out[out.length - 1].at, n - 1) < 2) out.pop();
    return out;
  }
  const api = { cuts };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else (root.CS = root.CS || {}).clause = api;
})(typeof self !== 'undefined' ? self : this);
