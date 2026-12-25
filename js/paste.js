/* Copied web pages carry their structure as HTML: keep the headings, paragraphs and lists, as plain Markdown. Words only: no styles, links or images. */
(function (root) {
  'use strict';
  const SKIP = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|SVG|IMG|BUTTON|SELECT|INPUT|HEAD|TITLE)$/i, BLOCK = /^(P|DIV|SECTION|ARTICLE|MAIN|HEADER|FOOTER|ASIDE|BLOCKQUOTE|FIGURE|FIGCAPTION|DL|DT|DD|TABLE|TR|PRE|UL|OL|NAV|CENTER|FORM|HR)$/i;
  function fromHTML(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html'), out = []; let cur = '', pre = '';
    const flush = () => { const t = cur.replace(/\s+/g, ' ').trim(); if (t) out.push(pre + t); cur = ''; pre = ''; };
    const walk = (n, list) => {
      if (n.nodeType === 3) { cur += n.nodeValue; return; }
      if (n.nodeType !== 1 || SKIP.test(n.tagName)) return;
      const t = n.tagName, h = /^H([1-6])$/i.exec(t);
      if (/^BR$/i.test(t)) { cur += ' '; return; }
      if (h) { flush(); n.childNodes.forEach((c) => walk(c, list)); const s = cur.replace(/\s+/g, ' ').trim(); cur = ''; if (s) out.push('#'.repeat(+h[1]) + ' ' + s); return; }
      if (/^LI$/i.test(t)) { flush(); pre = '  '.repeat(Math.max(0, list - 1)) + '- '; n.childNodes.forEach((c) => walk(c, list)); flush(); return; }
      if (BLOCK.test(t)) { if (cur.trim()) flush(); const deeper = /^(UL|OL)$/i.test(t) ? list + 1 : list; n.childNodes.forEach((c) => walk(c, deeper)); if (cur.trim()) flush(); return; }
      n.childNodes.forEach((c) => walk(c, list));
    };
    walk(doc.body, 0); flush();
    return out.reduce((s, l, i) => s + (i ? (/^\s*- /.test(l) && /^\s*- /.test(out[i - 1]) ? '\n' : '\n\n') : '') + l, '');
  }
  // Worth using only when the page really had structure; a copied plain passage is better as its own text.
  const structured = (html) => /<(h[1-6]|p|li)[\s>]/i.test(html);
  (root.CS = root.CS || {}).paste = { fromHTML, structured };
})(self);
