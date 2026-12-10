// "Human-like" player used to calibrate levels: knows only common words and picks
// randomly among its top few candidates rather than always finding the best play.
export function botMove(eng, rng, { topK = 9 } = {}) {
  const words = eng.findWords({ trie: eng.hintTrie, minLen: 3, maxLen: 8, limit: 600 });
  if (!words.length) return null;
  const scored = words.map(w => {
    const sc = eng.scoreWord(w.path, w.word);
    const n = w.path.length;
    const sp = n >= 7 ? 450 : n === 6 ? 280 : n === 5 ? 170 : 0;
    // humans favour short-to-mid words; discount very long finds
    const findable = n >= 7 ? 0.3 : n === 6 ? 0.5 : n === 5 ? 0.8 : 1;
    return { w, v: (sc.pts + sp + eng.objectiveValue(w.path)) * findable };
  }).sort((a, b) => b.v - a.v);
  const top = scored.slice(0, topK);
  return top[Math.floor(rng() * top.length)].w;
}
