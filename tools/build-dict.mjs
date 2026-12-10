// Builds public/data/words.txt (all valid words) and public/data/common.txt (common words,
// used for hints and level calibration) from the SCOWL-derived "wordlist-english" package.
// Usage: node tools/build-dict.mjs <path-to-node_modules>
import fs from 'node:fs';
import path from 'node:path';
const nm = process.argv[2] || 'node_modules';
const wl = path.join(nm, 'wordlist-english');
const load = (v, n) => JSON.parse(fs.readFileSync(path.join(wl, `${v}-words-${n}.json`), 'utf8'));
const block = new Set(JSON.parse(fs.readFileSync(path.join(nm, 'naughty-words/en.json'), 'utf8'))
  .filter(w => /^[a-z]+$/.test(w)));
const ok = w => /^[a-z]{3,12}$/.test(w) && !block.has(w) && !/q(?!u)/.test(w);
const collect = levels => {
  const s = new Set();
  for (const n of levels) for (const v of ['english', 'american']) for (const w of load(v, n)) if (ok(w)) s.add(w);
  return [...s].sort();
};
const common = collect([10, 20, 35]);
const all = collect([10, 20, 35, 40, 50, 55, 60, 70]);
const out = path.resolve('public/data');
fs.writeFileSync(path.join(out, 'words.txt'), all.join('\n'));
fs.writeFileSync(path.join(out, 'common.txt'), common.join('\n'));
console.log('words', all.length, 'common', common.length);
