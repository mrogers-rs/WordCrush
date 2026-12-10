// Letter distribution, point values and the balanced letter generator.
export const VALUES = {
  a: 1, b: 3, c: 3, d: 2, e: 1, f: 4, g: 2, h: 4, i: 1, j: 8, k: 5, l: 1, m: 3,
  n: 1, o: 1, p: 3, q: 10, r: 1, s: 1, t: 1, u: 2, v: 5, w: 4, x: 8, y: 4, z: 10, '*': 0,
};
const VOWELS = 'aeiou';
const VOWEL_W = { a: 9, e: 12, i: 8, o: 8, u: 3.5 };
const CONS_W = {
  t: 8, n: 7.5, r: 7.5, s: 8, l: 5.5, d: 4.5, h: 3.2, c: 3.2, m: 3, p: 3, g: 2.6, b: 2, f: 1.6,
  y: 1.8, w: 1.6, k: 0.9, v: 0.6, x: 0.12, j: 0.08, q: 0.08, z: 0.1,
};
const pick = (w, rng) => {
  let tot = 0; for (const k in w) tot += w[k];
  let x = rng() * tot;
  for (const k in w) { x -= w[k]; if (x <= 0) return k; }
  return 'e';
};
export const isVowel = ch => VOWELS.includes(ch);
export const display = ch => (ch === 'q' ? 'Qu' : ch === '*' ? '★' : ch.toUpperCase());
export const spelled = ch => (ch === 'q' ? 'qu' : ch);

// counts: {letter: n, vowels: n, total: n} of letter tiles currently on the board
export function nextLetter(counts, rng, vowelTarget = 0.4) {
  const ratio = counts.total ? counts.vowels / counts.total : vowelTarget;
  let wantVowel = rng() < vowelTarget;
  if (ratio < vowelTarget - 0.07) wantVowel = true;
  else if (ratio > vowelTarget + 0.08) wantVowel = false;
  for (let tries = 0; tries < 6; tries++) {
    const ch = pick(wantVowel ? VOWEL_W : CONS_W, rng);
    const have = counts[ch] || 0;
    const cap = wantVowel ? 5 : ('qxjzvk'.includes(ch) ? 1 : 3);
    if (have < cap) return ch;
  }
  return pick(wantVowel ? VOWEL_W : CONS_W, rng);
}
