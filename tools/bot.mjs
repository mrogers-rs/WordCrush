// "Human-like" player used to build levels. It sees every match but only common words,
// discounts long words (people find them less often), and picks among its top few moves.
export function botMove(eng, rng, { topK = 3 } = {}) {
  const cands = eng.allMoves(120);
  if (!cands.length) return eng.hint();
  const scored = cands.map(m => {
    const n = m.path.length;
    const findable = m.type === 'word' ? (n <= 3 ? 0.85 : n === 4 ? 0.7 : n === 5 ? 0.5 : 0.35) : 1;
    return { m, v: (eng.moveValue(m) + 50) * findable * (0.8 + rng() * 0.4) };
  }).sort((a, b) => b.v - a.v);
  const top = scored.slice(0, topK);
  return top[Math.floor(rng() * top.length)].m;
}
