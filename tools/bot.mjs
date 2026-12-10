// "Human-like" player used to calibrate levels. It sees every match but only common
// words, discounts long words (people find them less often), and picks randomly among
// its top few candidates rather than always finding the best play.
export function botMove(eng, rng, { topK = 5 } = {}) {
  const words = eng.findWords({ trie: eng.hintTrie, minLen: 3, maxLen: 6, limit: 250 });
  const matches = eng.findMatches();
  const cands = [...words, ...matches];
  if (!cands.length) return null;
  const scored = cands.map(m => {
    const n = m.path.length;
    const findable = m.type === 'word' ? (n <= 3 ? 0.8 : n === 4 ? 0.65 : n === 5 ? 0.45 : 0.3) : 1;
    return { m, v: (eng.moveValue(m) + 50) * findable * (0.85 + rng() * 0.3) };
  }).sort((a, b) => b.v - a.v);
  const top = scored.slice(0, topK);
  return top[Math.floor(rng() * top.length)].m;
}
