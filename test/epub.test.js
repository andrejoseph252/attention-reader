const test = require('node:test'), assert = require('node:assert'), zlib = require('node:zlib');
const E = require('../js/epub.js'), text = require('../js/pdfbook.js').text;
// a zip file, half of it packed and half stored
function zip(files) {
  const parts = [], dir = []; let at = 0;
  Object.entries(files).forEach(([n, body], i) => {
    const name = Buffer.from(n), raw = Buffer.from(body), data = i % 2 ? zlib.deflateRawSync(raw) : raw, h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(i % 2 ? 8 : 0, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(name.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(i % 2 ? 8 : 0, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, name, data); dir.push(c, name); at += 30 + name.length + data.length;
  });
  const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(dir.length / 2, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return new Blob([...parts, d, e]);
}
const box = '<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>';
const opf = (docs, more = '', meta = '') => `<package><metadata><dc:title>The Walled Garden</dc:title><dc:creator opf:role="aut">Reed, Ada</dc:creator>${meta}</metadata><manifest>${docs.map((d, i) => `<item id="d${i}" href="${d}" media-type="application/xhtml+xml"/>`).join('')}${more}</manifest><spine>${docs.map((d, i) => `<itemref idref="d${i}"/>`).join('')}</spine></package>`;
const page = (b, css = '') => `<html><head><title>x</title><style>${css}</style></head><body>${b}</body></html>`;
const long = (k, n = 9) => Array.from({ length: n }, (_, i) => `<p>Paragraph ${k} ${i} says that the keeper of the garden went down to the wall, and saw that the gate which he had shut the night before was standing open again in the rain.</p>`).join('\n');
const read = async (files, keep) => { const b = E.build(await E.open(zip(Object.assign({ mimetype: 'application/epub+zip', 'META-INF/container.xml': box }, files))), { keep }); return { b, t: text(b) }; };

test('a well made EPUB: chapters under their part, italics, notes at the end of the chapter, verse, a play, front matter left out', async () => {
  const nav = `<nav epub:type="toc"><ol><li><a href="t.xhtml">Title</a></li><li><a href="p1.xhtml">Part I</a><ol><li><a href="c1.xhtml">I: The Gate</a></li><li><a href="c2.xhtml">II: The Wall</a></li></ol></li></ol></nav>`;
  const files = {
    'OPS/book.opf': opf(['t.xhtml', 'copy.xhtml', 'p1.xhtml', 'c1.xhtml', 'c2.xhtml', 'n.xhtml'], '<item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/><item id="pic" href="cover.png" properties="cover-image" media-type="image/png"/>'), 'OPS/nav.xhtml': page(nav), 'OPS/cover.png': 'x'.repeat(900),
    'OPS/t.xhtml': page('<section epub:type="titlepage"><h1>The Walled Garden</h1><p>Ada Reed</p></section>'), 'OPS/copy.xhtml': page('<p>Copyright © 2020 Ada Reed. All rights reserved.</p>'), 'OPS/p1.xhtml': page('<section epub:type="part"><h2>Part I</h2></section>'),
    'OPS/c1.xhtml': page(`<section epub:type="chapter"><hgroup><h3>I</h3><p epub:type="title">The Gate</p></hgroup><p>He read <i>On Rivers</i>, and<a href="n.xhtml#n1" epub:type="noteref">1</a> was <em>not</em> sur<span epub:type="pagebreak" id="p9">9</span>prised.</p>${long('a', 30)}</section>`),
    'OPS/c2.xhtml': page(`<section epub:type="chapter"><hgroup><h3>II</h3><p epub:type="title">The Wall</p></hgroup><blockquote><p><span>The water is a door,</span><br/><span>The hill is a chair.</span></p></blockquote>${long('b', 30)}<table><tr><td epub:type="z3998:persona">Keeper</td><td>Who opened the gate?</td></tr></table></section>`),
    'OPS/n.xhtml': page('<section epub:type="endnotes"><h2>Endnotes</h2><ol><li id="n1"><p>A book about rivers. <a href="c1.xhtml#r1" epub:type="backlink">↩</a></p></li></ol></section>'),
  };
  const { b, t } = await read(files);
  assert.strictEqual(b.title, 'The Walled Garden'); assert.strictEqual(b.author, 'Ada Reed');
  assert.match(t, /# Part I\n\n# I\n\n# The Gate\n\nHe read \*On Rivers\*, and was \*not\* surprised\./);
  assert.match(t, /### Notes\n\n1\. A book about rivers\.\n\n# II\n\n# The Wall/, 'the note is in its own chapter');
  assert.match(t, /The water is a door,\\\nThe hill is a chair\.\n/); assert.match(t, /Keeper: Who opened the gate\?/);
  assert.ok(!/Copyright|Endnotes|↩/.test(t)); assert.deepStrictEqual(b.sections.filter((s) => s.on).length, 2);
  assert.ok((await E.open(zip(Object.assign({ 'META-INF/container.xml': box }, files)))).cover.type === 'image/png');
  assert.match((await read(files, new Set(['marks']))).t, /and1 was/, 'note numbers can be put back');
});

test('an EPUB with no heading tags: chapters, italics, notes and verse known only by their styles', async () => {
  const css = '.k{text-align:center;font-size:160%;font-weight:bold}.it{font-style:italic}.up{vertical-align:super;font-size:70%}.fn{font-size:.8em}.dc{font-size:3em}.tx{text-indent:1em}.v{margin-left:2em}';
  const ch = (k, name) => page(`<p class="k">${name}</p><p class="tx"><span class="dc">T</span>he book <span class="it">On Walls</span> lay open.<span class="up"><a href="#f1" id="r1">1</a></span></p>${long(k, 14).replace(/<p>/g, '<p class="tx">')}<p class="v">The water is a door,</p><p class="v">The hill is a chair,</p><p class="v">And nobody is there.</p><p class="tx">After that they slept.</p><p class="fn"><a href="#r1" id="f1">1</a>. A note on walls ${k}.</p>`, css);
  const { b, t } = await read({ 'OPS/book.opf': opf(['a.xhtml', 'b.xhtml', 'c.xhtml'], '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>'), 'OPS/toc.ncx': '<ncx><navMap>' + ['a', 'b', 'c'].map((x, i) => `<navPoint><navLabel><text>${['The Gate', 'The Wall', 'The Pond'][i]}</text></navLabel><content src="${x}.xhtml"/></navPoint>`).join('') + '</navMap></ncx>', 'OPS/a.xhtml': ch('a', 'The Gate'), 'OPS/b.xhtml': ch('b', 'The Wall'), 'OPS/c.xhtml': ch('c', 'The Pond') });
  assert.deepStrictEqual(b.sections.filter((s) => s.on).map((s) => s.title), ['The Gate', 'The Wall', 'The Pond']);
  assert.match(t, /# The Wall\n\nThe book \*On Walls\* lay open\.\n/);
  assert.match(t, /The water is a door,\\\nThe hill is a chair,\\\nAnd nobody is there\.\n\nAfter that they slept\.\n\n### Notes\n\n1\. A note on walls b\.\n/);
});

test('an old e-text EPUB: licence, printed page numbers and note numbers go; chapters cut across files stay whole', async () => {
  const one = `<div class="pg-boilerplate"><p>This eBook is for anyone.</p></div><h1>THE WALLED GARDEN</h1><h2><a id="c1"></a>CHAPTER I<br/>The Gate</h2><p>\nIt was late, and the [men <span class="pagenum">[Pg 7]</span>waited]<a href="b.html#F1" class="fnanchor">[1]</a> there&mdash;all of them&nbsp;tired.\n</p>${long('a', 12)}<h2><a id="c2"></a>CHAPTER II<br/>The Wall</h2>${long('b', 6)}`;
  const two = `${long('c', 6)}<h2>FOOTNOTES:</h2><div class="footnote"><p><a id="F1"></a><a href="a.html#x"><span class="label">[1]</span></a> Some say women.</p><p>And children.</p></div><div class="pg-boilerplate"><p>END</p></div>`;
  const { t } = await read({ 'OPS/book.opf': opf(['a.html', 'b.html'], '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>'), 'OPS/toc.ncx': '<ncx><navMap><navPoint><navLabel><text>CHAPTER I The Gate</text></navLabel><content src="a.html#c1"/></navPoint><navPoint><navLabel><text>CHAPTER II The Wall</text></navLabel><content src="a.html#c2"/></navPoint></navMap></ncx>', 'OPS/a.html': page(one), 'OPS/b.html': page(two) });
  assert.match(t, /# CHAPTER I\n\n# The Gate\n\nIt was late, and the \[men waited\] there—all of them tired\./);
  assert.match(t, /### Notes\n\n1\. Some say women\.\n\nAnd children\.\n\n# CHAPTER II\n\n# The Wall/);
  assert.ok(!/eBook|Pg 7|FOOTNOTES|END\b/.test(t)); assert.ok(t.indexOf('Paragraph b 5') < t.indexOf('Paragraph c 0'));
});

test('files that cannot be read say why', async () => {
  await assert.rejects(E.open(new Blob(['not a book'])), /could not be read/);
  const f = { 'META-INF/container.xml': box, 'OPS/book.opf': opf(['a.xhtml']), 'OPS/a.xhtml': page(long('a')) };
  await assert.rejects(E.open(zip(Object.assign({ 'META-INF/encryption.xml': '<encryption><enc:EncryptedData><enc:CipherData><enc:CipherReference URI="OPS/a.xhtml"/></enc:CipherData></enc:EncryptedData></encryption>' }, f))), /locked/);
  await assert.rejects(E.open(zip(Object.assign({}, f, { 'OPS/a.xhtml': page('<img src="1.jpg"/>') }))), /made of pictures/);
});
