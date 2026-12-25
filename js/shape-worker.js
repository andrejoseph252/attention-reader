/* Shapes text off the main thread, so the page stays smooth. In: { id, text }. Out: { id, done } while it works, then { id, md } or { id, error }. */
importScripts('grammar.js', 'clause.js', 'breaks.js', 'shape.js');
let ready = null;
const grammar = () => (ready = ready || fetch('../data/english.bin').then((r) => { if (!r.ok) throw new Error('grammar file missing'); return r.arrayBuffer(); }).then((b) => CS.grammar.load(b)).catch((e) => { ready = null; throw e; }));
// without the learned breaks the rules still do the work
const learned = fetch('../data/breaks.json').then((r) => r.json()).then((m) => { CS.clause.learned = CS.breaks.use(CS.clause, m); }).catch(() => {});
onmessage = ({ data: { id, text, how } }) => learned.then(grammar).then((g) => {
  let said = 0;
  const r = CS.shape.run(text, g, CS.clause, (done) => { const now = Date.now(); if (now - said > 150) { said = now; postMessage({ id, done }); } }, how);
  postMessage({ id, md: r.md });
}).catch((e) => postMessage({ id, error: String((e && e.message) || e) }));
