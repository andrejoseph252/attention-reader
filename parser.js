/* Parser for the Attention Reader Markdown format. Pure: works in browser (global AR) and Node (module). */
(function (root) {
  function stripInline(s) {
    return s
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/<[^>]+>/g, '')
      .replace(/[*`~]+/g, '')
      .replace(/(^|\s)_+/g, '$1')
      .replace(/_+(?=\s|$)/g, '');
  }

  function parseFrontmatter(text) {
    const meta = {};
    const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
    if (!m) return { meta, body: text };
    m[1].split(/\r?\n/).forEach((line) => {
      const kv = line.match(/^([A-Za-z_]+)\s*:\s*(.*)$/);
      if (kv) meta[kv[1].toLowerCase()] = kv[2].trim();
    });
    return { meta, body: text.slice(m[0].length) };
  }

  function pauseFor(word) {
    if (/[.!?…]["')\]]*$/.test(word)) return 2;
    if (/[,;:—–-]["')\]]*$/.test(word)) return 1.4;
    return 1;
  }

  function parse(text) {
    const { meta, body } = parseFrontmatter(String(text).replace(/\r\n?/g, '\n'));
    const doc = { title: meta.title || '', meta, sections: [] };
    let section = null, para = [], question = null, fence = false;

    const ensureSection = () => section || (section = pushSection('Introduction'));
    const pushSection = (title) => {
      const s = { title, blocks: [] };
      doc.sections.push(s);
      return s;
    };
    const flushPara = () => {
      if (!para.length) return;
      const words = stripInline(para.join(' ')).split(/\s+/).filter(Boolean)
        .map((t) => ({ t, pause: pauseFor(t) }));
      para = [];
      if (!words.length) return;
      words[words.length - 1].pause = Math.max(words[words.length - 1].pause, 2.5);
      ensureSection().blocks.push({ type: 'p', words });
    };
    const flushQuestion = () => {
      if (question && question.options.length >= 2) ensureSection().blocks.push(question);
      question = null;
    };

    for (const raw of body.split('\n')) {
      const line = raw.trimEnd();
      if (/^\s*(```|~~~)/.test(line)) { fence = !fence; continue; }
      if (fence) continue;
      const h = line.match(/^(#{1,6})\s+(.*)$/);
      if (h) {
        flushPara(); flushQuestion();
        const title = stripInline(h[2]).trim();
        if (h[1].length === 1 && !doc.title) doc.title = title;
        else if (h[1].length === 1 && !doc.sections.length) { /* extra top heading before content: ignore */ }
        else section = pushSection(title);
        continue;
      }
      if (!line.trim()) { flushPara(); flushQuestion(); continue; }
      if (/^\?\s+/.test(line)) {
        flushPara(); flushQuestion();
        question = { type: 'q', question: stripInline(line.replace(/^\?\s+/, '')).trim(), options: [] };
        continue;
      }
      if (question) {
        const o = line.match(/^\s*([+-])\s+(.*)$/);
        if (o) question.options.push({ text: stripInline(o[2]).trim(), correct: o[1] === '+' });
        continue;
      }
      if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) continue;
      para.push(line.replace(/^\s*(?:[-*+]|\d+[.)]|>)\s+/, ''));
    }
    flushPara(); flushQuestion();
    doc.sections = doc.sections.filter((s) => s.blocks.length);
    doc.title = doc.title || 'Untitled';
    return doc;
  }

  /* Flatten into tokens the reader steps through. */
  function flatten(doc) {
    const flow = [];
    doc.sections.forEach((s, si) => s.blocks.forEach((b, bi) => {
      if (b.type === 'q') flow.push({ kind: 'q', q: b, sec: si });
      else b.words.forEach((w) => flow.push({ kind: 'w', t: w.t, pause: w.pause, sec: si, blk: bi }));
    }));
    return flow;
  }

  const api = { parse, flatten, stripInline };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AR = api;
})(typeof self !== 'undefined' ? self : this);
