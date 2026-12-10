// Compact array-backed trie (first-child / next-sibling). Light enough for mobile,
// fast enough to enumerate every word on a board in a few milliseconds.
export class Trie {
  constructor(words = []) {
    this.cap = 1 << 16;
    this.fc = new Int32Array(this.cap).fill(-1);
    this.ns = new Int32Array(this.cap).fill(-1);
    this.ch = new Uint8Array(this.cap);
    this.term = new Uint8Array(this.cap);
    this.count = 1;
    this.size = 0;
    for (const w of words) this.add(w);
  }
  grow() {
    const n = this.cap * 2;
    const g = (a, T, fill) => { const b = new T(n); if (fill !== undefined) b.fill(fill); b.set(a); return b; };
    this.fc = g(this.fc, Int32Array, -1); this.ns = g(this.ns, Int32Array, -1);
    this.ch = g(this.ch, Uint8Array); this.term = g(this.term, Uint8Array);
    this.cap = n;
  }
  child(node, code) {
    for (let k = this.fc[node]; k !== -1; k = this.ns[k]) if (this.ch[k] === code) return k;
    return -1;
  }
  add(word) {
    let node = 0;
    for (let i = 0; i < word.length; i++) {
      const code = word.charCodeAt(i) - 97;
      let nx = this.child(node, code);
      if (nx === -1) {
        if (this.count >= this.cap) this.grow();
        nx = this.count++;
        this.ch[nx] = code; this.ns[nx] = this.fc[node]; this.fc[node] = nx;
      }
      node = nx;
    }
    if (!this.term[node]) { this.term[node] = 1; this.size++; }
  }
  // Walk a string (may be multi-char like "qu") from node; -1 if absent.
  walk(node, s) {
    for (let i = 0; i < s.length && node !== -1; i++) node = this.child(node, s.charCodeAt(i) - 97);
    return node;
  }
  has(word) { const n = this.walk(0, word); return n !== -1 && this.term[n] === 1; }
  static fromText(text) { return new Trie(text.split('\n').filter(Boolean)); }
}
