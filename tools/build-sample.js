// Embeds sample.md into js/sample.js so the app works when opened straight from disk (no fetch).
const fs = require('fs');
const path = require('path');
const md = fs.readFileSync(path.join(__dirname, '..', 'sample.md'), 'utf8');
const out = `/* Generated from sample.md by tools/build-sample.js. Do not edit. */\n(self.CS = self.CS || {}).SAMPLE = ${JSON.stringify(md)};\n`;
const file = path.join(__dirname, '..', 'js', 'sample.js');
if (process.argv.includes('--check')) {
  if (fs.readFileSync(file, 'utf8') !== out) { console.error('js/sample.js is out of date: run npm run sample'); process.exit(1); }
} else fs.writeFileSync(file, out);
