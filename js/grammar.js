/* A small English grammar reader: words -> part of speech, what each hangs on, and how. Runs on the device, no network.
 * A plain-JavaScript port of the tokenizer, tagger and parser of spaCy's en_core_web_sm 3.8.0 (Explosion, MIT licence),
 * whose weights are packed into data/english.bin by tools/pack-grammar.py. One sentence at a time. */
(function (root) {
  'use strict';
  /* ---- hashes ---- */
  const M64 = 0xffffffffffffffffn, MUL = 0xc6a4a7935bd1e995n, enc = new TextEncoder();
  function hash64(str) { // MurmurHash64A, seed 1
    const d = enc.encode(str), len = d.length; let h = (1n ^ (BigInt(len) * MUL)) & M64, i = 0;
    for (; i + 8 <= len; i += 8) { let k = 0n; for (let j = 7; j >= 0; j--) k = (k << 8n) | BigInt(d[i + j]); k = (k * MUL) & M64; k ^= k >> 47n; k = (k * MUL) & M64; h = ((h ^ k) * MUL) & M64; }
    if (i < len) { let k = 0n; for (let j = len - i - 1; j >= 0; j--) k = (k << 8n) | BigInt(d[i + j]); h = ((h ^ k) * MUL) & M64; }
    h ^= h >> 47n; h = (h * MUL) & M64; h ^= h >> 47n; return h;
  }
  const mixed = (h) => { h ^= h >> 33n; h = (h * 0xff51afd7ed558ccdn) & M64; h ^= h >> 33n; h = (h * 0xc4ceb9fe1a85ec53n) & M64; return h ^ (h >> 33n); };
  function hash128(key, seed) { // MurmurHash3 128 of one 64-bit key, as four 32-bit numbers
    const sd = BigInt(seed); let h1 = (key * 0x87c37b91114253d5n) & M64; h1 = ((h1 << 31n) | (h1 >> 33n)) & M64;
    h1 = ((h1 * 0x4cf5ad432745937fn) & M64) ^ sd ^ 8n; let h2 = sd ^ 8n;
    h1 = (h1 + h2) & M64; h2 = (h2 + h1) & M64; h1 = mixed(h1); h2 = mixed(h2); h1 = (h1 + h2) & M64; h2 = (h2 + h1) & M64;
    return [h1 & 0xffffffffn, h1 >> 32n, h2 & 0xffffffffn, h2 >> 32n].map(Number);
  }

  /* ---- words ---- */
  const P = String.raw`§%=—–…,:;!?¿¡()\[\]{}<>_#*&'"”“${'`'}‘´’‚„»«©®°™`, CUR = '$£€¥₹';
  const PRE = new RegExp(String.raw`^(?:\.\.+|\+(?!\d)|(?:US|C|A)\$|[${P}${CUR}])`, 'u');
  const SUF = new RegExp(String.raw`(?:\.\.+|['’][sS]|——|(?<=\d)\+|(?<=\d)(?:km²|km|kg|mg|mm|cm|ha|m²|m|g|ms|kB|KB|MB|GB|TB|mph|kmh|km\/h)|(?<=\d)[${CUR}]|(?<=[\p{Ll}\d%²\-+)\]"”“${'`'}‘´’‚„»«'])\.|(?<=\p{Lu}\p{Lu})\.|[${P}])$`, 'u');
  const INF = new RegExp(String.raw`\.\.+|…|(?<=\d)[+\-*^](?=[\d-])|(?<=[\p{Ll}"”“${'`'}‘´’‚„»«'])\.(?=[\p{Lu}"”“${'`'}‘´’‚„»«'])|(?<=\p{L}),(?=\p{L})|(?<=\p{L})(?:---|--|——|[-–—~])(?=\p{L})|(?<=[\p{L}\d])[:<>=\/](?=\p{L})`, 'gu');
  const shape = (s) => { let o = '', last = '', run = 0; for (const c of s) { const x = /\p{L}/u.test(c) ? (/\p{Lu}/u.test(c) ? 'X' : 'x') : /\p{Nd}/u.test(c) ? 'd' : c; run = x === last ? run + 1 : 0; last = x; if (run < 4) o += x; } return o; };

  function load(buffer) {
    const dv = new DataView(buffer), hl = dv.getUint32(4, true), man = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, hl))), base = 8 + hl;
    if (dv.getUint32(0, true) !== 0x4e455343) throw new Error('grammar file is damaged');
    const mat = (n) => { const m = man[n], sc = new Float32Array(buffer, base + m.o, m.rows), q = m.bits === 8 ? new Int8Array(buffer, base + m.o + 4 * m.rows, m.rows * m.cols) : new Int16Array(buffer, base + m.o + 4 * m.rows, m.rows * m.cols); const out = new Float32Array(q.length); for (let r = 0, i = 0; r < m.rows; r++) for (let c = 0; c < m.cols; c++, i++) out[i] = q[i] * sc[r]; return out; };
    const vec = (n) => new Float32Array(buffer.slice(base + man[n].o, base + man[n].o + 4 * man[n].n));
    const E = [0, 1, 2, 3, 4, 5].map((i) => ({ w: mat('e' + i), rows: man['e' + i].rows, seed: man['e' + i].seed }));
    const L = [0, 1, 2, 3, 4].map((i) => ({ W: mat('m' + i), b: vec('mb' + i), G: vec('g' + i), B: vec('b' + i) }));
    const tagW = mat('tag'), tagB = vec('tagb'), loW = mat('lo'), loB = vec('lob'), aff = mat('aff'), affB = vec('affb'), pad = vec('pad'), upW = mat('up'), upB = vec('upb');
    const norms = new Map(); { let o = base + man.norm.o; for (let i = 0; i < man.norm.n; i++, o += 16) norms.set(dv.getBigUint64(o, true), dv.getBigUint64(o + 8, true)); }
    const special = new Map(); for (const e of man.x.exc.split('|')) { const parts = e.split('=').map((p) => p.split('~')); special.set(parts.map((p) => p[0]).join(''), parts); }
    const TAGS = man.x.tags, MOVES = man.x.moves.map((m) => [m[0], m.slice(2)]), baseNorm = man.x.base;

    function words(text) {
      const out = [], push = (t, at, norm) => out.push({ t, at, norm });
      const emit = (s, at) => { const sp = special.get(s); if (!sp) return false; let o = at; for (const [t, nm] of sp) { push(t, o, nm); o += t.length; } return true; };
      const re = /\S+/gu; let m;
      while ((m = re.exec(text))) {
        let s = m[0], at = m.index; const tail = [];
        while (s && !special.has(s)) {
          const n = s.length; let x;
          if ((x = PRE.exec(s))) { if (x[0].length === s.length && s.length > 0) break; push(x[0], at); at += x[0].length; s = s.slice(x[0].length); if (special.has(s)) break; }
          if ((x = SUF.exec(s)) && x[0].length < s.length) { s = s.slice(0, -x[0].length); tail.push([x[0], at + s.length]); }
          if (s.length === n) break;
        }
        if (s && !emit(s, at)) {
          let o = 0, y; INF.lastIndex = 0;
          while ((y = INF.exec(s))) { if (y.index === 0) continue; if (y.index > o) push(s.slice(o, y.index), at + o); push(y[0], at + y.index); o = y.index + y[0].length; }
          if (o < s.length) push(s.slice(o), at + o);
        }
        for (const [t, a] of tail.reverse()) push(t, a);
      }
      return out;
    }

    /* First layer, summed per feature and remembered by word: most words repeat. */
    const cache = [new Map(), new Map(), new Map(), new Map(), new Map(), new Map()], NP = 288;
    function feature(f, id, slot) {
      const c = cache[slot], k = id; let v = c.get(k); if (v) return v;
      if (c.size > 6000) c.clear();
      const e = E[slot], x = new Float32Array(96); for (const h of hash128(id, e.seed)) { const o = (h % e.rows) * 96; for (let i = 0; i < 96; i++) x[i] += e.w[o + i]; }
      v = new Float32Array(NP); const W = L[0].W, off = slot * 96;
      for (let r = 0; r < NP; r++) { let s = 0; const o = r * 576 + off; for (let i = 0; i < 96; i++) s += W[o + i] * x[i]; v[r] = s; }
      c.set(k, v); return v;
    }
    const ids = new Map(); const id = (s) => { let h = ids.get(s); if (h === undefined) { if (ids.size > 20000) ids.clear(); h = hash64(s); ids.set(s, h); } return h; };
    const normId = (w) => { if (w.norm) return id(w.norm); if (baseNorm[w.t]) return id(baseNorm[w.t]); return norms.get(id(w.t)) ?? id(w.t.toLowerCase()); };
    function maxnorm(pre, l, out, o) { // max of three pieces, then layer norm
      let mu = 0; for (let i = 0; i < 96; i++) { const a = pre[3 * i] + l.b[3 * i], b = pre[3 * i + 1] + l.b[3 * i + 1], c = pre[3 * i + 2] + l.b[3 * i + 2]; const v = a > b ? (a > c ? a : c) : b > c ? b : c; out[o + i] = v; mu += v; }
      mu /= 96; let va = 0; for (let i = 0; i < 96; i++) { const d = out[o + i] - mu; va += d * d; }
      const s = 1 / Math.sqrt(va / 96 + 1e-8); for (let i = 0; i < 96; i++) out[o + i] = (out[o + i] - mu) * s * l.G[i] + l.B[i];
    }
    function vectors(ws, text) {
      const n = ws.length, N = n + 8; let X = new Float32Array(N * 96); const pre = new Float32Array(NP);
      ws.forEach((w, k) => {
        const next = text[w.at + w.t.length], ch = Array.from(w.t);
        const fs = [normId(w), id(ch[0]), id(ch.slice(-3).join('')), id(shape(w.t)), next === ' ' ? 1n : 0n, 0n];
        pre.fill(0); fs.forEach((f, s) => { const v = feature(f, f, s); for (let i = 0; i < NP; i++) pre[i] += v[i]; });
        maxnorm(pre, L[0], X, (k + 4) * 96);
      });
      const y = new Float32Array(96);
      for (let q = 1; q < 5; q++) {
        const l = L[q], W = l.W, Y = new Float32Array(N * 96);
        for (let k = 0; k < N; k++) {
          const from = k ? 0 : 96, to = k < N - 1 ? 288 : 192, xo = (k - 1) * 96;
          for (let r = 0; r < NP; r++) { let s = 0, s2 = 0, s3 = 0, s4 = 0; const o = r * 288; for (let i = from; i < to; i += 4) { s += W[o + i] * X[xo + i]; s2 += W[o + i + 1] * X[xo + i + 1]; s3 += W[o + i + 2] * X[xo + i + 2]; s4 += W[o + i + 3] * X[xo + i + 3]; } pre[r] = s + s2 + s3 + s4; }
          maxnorm(pre, l, y, 0); for (let i = 0; i < 96; i++) Y[k * 96 + i] = X[k * 96 + i] + y[i];
        }
        X = Y;
      }
      return X.subarray(4 * 96, (n + 4) * 96);
    }

    function parse(text) {
      const ws = words(text), n = ws.length; if (!n) return [];
      const X = vectors(ws, text), T = ws.map((w) => ({ t: w.t, at: w.at, tag: '', dep: 'ROOT', h: -1 }));
      for (let k = 0; k < n; k++) { let best = -Infinity; for (let c = 0; c < TAGS.length; c++) { let s = tagB[c]; for (let i = 0; i < 96; i++) s += tagW[c * 96 + i] * X[k * 96 + i]; if (s > best) { best = s; T[k].tag = TAGS[c]; } } }
      // each word's part in each of the eight places the parser looks at
      const F = new Float32Array(n * 1024), z = new Float32Array(64);
      for (let k = 0; k < n; k++) {
        for (let r = 0; r < 64; r++) { let s = loB[r]; for (let i = 0; i < 96; i++) s += loW[r * 96 + i] * X[k * 96 + i]; z[r] = s; }
        for (let r = 0; r < 1024; r++) { let s = 0; const o = r * 64; for (let i = 0; i < 64; i++) s += aff[o + i] * z[i]; F[k * 1024 + r] = s; }
      }
      const st = [], rb = [], la = T.map(() => []), ra = T.map(() => []), un = new Uint8Array(n); let bi = 0;
      const B = (i) => (i < rb.length ? rb[rb.length - 1 - i] : bi + i - rb.length < n ? bi + i - rb.length : -1), S = (i) => (i < st.length ? st[st.length - 1 - i] : -1);
      const last = (a, i) => (i < 0 || !a[i].length ? -1 : a[i][a[i].length - 1]);
      const push = () => { st.push(rb.length ? rb.pop() : bi++); };
      const arc = (h, c, d) => { const old = T[c].h; if (old >= 0) { const a = old > c ? la[old] : ra[old], q = a.lastIndexOf(c); if (q >= 0) a.splice(q, 1); } (h > c ? la[h] : ra[h]).push(c); T[c].h = h; T[c].dep = d; };
      const H = new Float32Array(128), hid = new Float32Array(64);
      for (let guard = 0; guard < 6 * n + 20; guard++) {
        const left = n - bi + rb.length; if (!st.length && !left) break;
        const b0 = B(0), s0 = S(0), ctx = [b0, B(1), s0, S(1), S(2), last(la, b0), last(la, s0), last(ra, s0)];
        H.set(affB); for (let f = 0; f < 8; f++) { const w = ctx[f], src = w < 0 ? pad : F, o = w < 0 ? f * 128 : w * 1024 + f * 128; for (let i = 0; i < 128; i++) H[i] += src[o + i]; }
        for (let i = 0; i < 64; i++) hid[i] = Math.max(H[2 * i], H[2 * i + 1]);
        const first = b0 === 0, ok = { S: !st.length || (left >= 2 && !first && !un[b0]), D: st.length > 0 && (!left || st.length > 1), L: st.length > 0 && left > 0 && !first, B: false };
        ok.R = ok.L; let best = -Infinity, mv = null;
        for (let c = 0; c < MOVES.length; c++) { if (!ok[MOVES[c][0]]) continue; let s = upB[c]; for (let i = 0; i < 64; i++) s += upW[c * 64 + i] * hid[i]; if (s > best) { best = s; mv = MOVES[c]; } }
        if (!mv) break;
        if (mv[0] === 'S') push();
        else if (mv[0] === 'D') { if (T[s0].h >= 0 || st.length === 1) st.pop(); else { un[s0] = 1; rb.push(st.pop()); } }
        else if (mv[0] === 'L') { arc(b0, s0, mv[1]); un[b0] = 0; st.pop(); } else { arc(s0, b0, mv[1]); push(); }
      }
      T.forEach((t, i) => { if (t.h < 0) { t.h = i; t.dep = 'ROOT'; } });
      // arcs that cross others were learned under a joint label "dep||label of the real head"
      for (let i = 0; i < n; i++) {
        if (!T[i].dep.includes('||')) continue;
        const [d, hd] = T[i].dep.split('||'); let q = [T[i].h], found = -1;
        for (let g = 0; q.length && found < 0 && g < n; g++) { const nx = []; for (const h of q) for (let c = 0; c < n && found < 0; c++) if (T[c].h === h && c !== h && c !== i) { if (T[c].dep === hd) found = c; else nx.push(c); } q = nx; }
        T[i].dep = d; if (found >= 0) T[i].h = found;
      }
      return T;
    }
    return { words, parse, hash64, normId, id };
  }
  const api = { load };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else (root.CS = root.CS || {}).grammar = api;
})(typeof self !== 'undefined' ? self : this);
