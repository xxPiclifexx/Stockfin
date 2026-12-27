// Chess rules for the page. Squares are 0..63, a8 = 0, h1 = 63 (the order FEN uses).
"use strict";
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const sqName = s => "abcdefgh"[s & 7] + (8 - (s >> 3));
const sqIndex = n => "abcdefgh".indexOf(n[0]) + (8 - n[1]) * 8;
const isWhite = p => p < "a";
const KNIGHT = [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];
const DIAG = [[1,1],[1,-1],[-1,1],[-1,-1]], LINE = [[1,0],[-1,0],[0,1],[0,-1]], ALL = [...DIAG, ...LINE];

class Position {
  constructor(fen = START) {
    const [b, turn, castle, ep, half, full] = fen.trim().split(/\s+/);
    this.b = Array(64).fill("");
    const rows = b.split("/");
    if (rows.length !== 8) throw Error("That is not a valid position.");
    rows.forEach((row, r) => {
      let f = 0;
      for (const c of row) {
        if (/[1-8]/.test(c)) f += +c;
        else if (/[pnbrqk]/i.test(c) && f < 8) this.b[r * 8 + f++] = c;
        else throw Error("That is not a valid position.");
      }
      if (f !== 8) throw Error("That is not a valid position.");
    });
    this.white = turn !== "b";
    // keep only castling rights that match where the kings and rooks stand
    const at = (n, p) => this.b[sqIndex(n)] === p;
    this.castle = [...(castle || "-")].filter(c =>
      c === "K" ? at("e1","K") && at("h1","R") : c === "Q" ? at("e1","K") && at("a1","R") :
      c === "k" ? at("e8","k") && at("h8","r") : c === "q" ? at("e8","k") && at("a8","r") : false).join("");
    this.ep = ep && /^[a-h][36]$/.test(ep) ? sqIndex(ep) : -1;
    this.half = +half || 0;
    this.full = +full || 1;
    const n = c => this.b.filter(x => x === c).length;
    if (n("K") !== 1 || n("k") !== 1) throw Error("Each side needs exactly one king.");
    if (this.b.some((p, i) => /p/i.test(p) && (i < 8 || i > 55))) throw Error("A pawn can't stand on the first or last rank.");
    if (this.attacked(this.king(!this.white), this.white)) throw Error("The side that just moved is still in check.");
  }
  copy() {
    const p = Object.create(Position.prototype);
    return Object.assign(p, this, { b: this.b.slice() });
  }
  king(white) { return this.b.indexOf(white ? "K" : "k"); }
  attacked(s, byWhite) {
    const f = s & 7, r = s >> 3, b = this.b;
    const get = (df, dr) => f + df >= 0 && f + df < 8 && r + dr >= 0 && r + dr < 8 ? b[(r + dr) * 8 + f + df] : null;
    const mine = (p, kinds) => p && isWhite(p) === byWhite && kinds.includes(p.toLowerCase());
    const back = byWhite ? 1 : -1;
    if (mine(get(-1, back), "p") || mine(get(1, back), "p")) return true;
    if (KNIGHT.some(([x, y]) => mine(get(x, y), "n"))) return true;
    if (ALL.some(([x, y]) => mine(get(x, y), "k"))) return true;
    for (const [dirs, kinds] of [[DIAG, "bq"], [LINE, "rq"]])
      for (const [x, y] of dirs)
        for (let i = 1; i < 8; i++) {
          const p = get(x * i, y * i);
          if (p === null) break;
          if (p) { if (mine(p, kinds)) return true; break; }
        }
    return false;
  }
  inCheck() { return this.attacked(this.king(this.white), !this.white); }
  // every legal move as { from, to, promo }
  moves() {
    const out = [], b = this.b, w = this.white;
    const add = (from, to, promo = "") => {
      const n = this.play({ from, to, promo });
      if (!n.attacked(n.king(w), !w)) out.push({ from, to, promo });
    };
    for (let s = 0; s < 64; s++) {
      const p = b[s];
      if (!p || isWhite(p) !== w) continue;
      const f = s & 7, r = s >> 3, k = p.toLowerCase();
      if (k === "p") {
        const d = w ? -8 : 8, last = w ? 0 : 7, home = w ? 6 : 1;
        const put = to => (to >> 3) === last ? [..."qrbn"].forEach(x => add(s, to, x)) : add(s, to);
        if (!b[s + d]) { put(s + d); if (r === home && !b[s + 2 * d]) add(s, s + 2 * d); }
        for (const x of [-1, 1]) {
          if (f + x < 0 || f + x > 7) continue;
          const t = s + d + x;
          if (b[t] ? isWhite(b[t]) !== w : t === this.ep && (t >> 3) === (w ? 2 : 5)) put(t);
        }
        continue;
      }
      const slide = "brq".includes(k);
      for (const [x, y] of k === "n" ? KNIGHT : k === "b" ? DIAG : k === "r" ? LINE : ALL)
        for (let i = 1; i < (slide ? 8 : 2); i++) {
          const nf = f + x * i, nr = r + y * i;
          if (nf < 0 || nf > 7 || nr < 0 || nr > 7) break;
          const t = nr * 8 + nf;
          if (b[t] && isWhite(b[t]) === w) break;
          add(s, t);
          if (b[t]) break;
        }
      if (k === "k" && !this.attacked(s, !w)) {
        if (this.castle.includes(w ? "K" : "k") && !b[s + 1] && !b[s + 2] && !this.attacked(s + 1, !w)) add(s, s + 2);
        if (this.castle.includes(w ? "Q" : "q") && !b[s - 1] && !b[s - 2] && !b[s - 3] && !this.attacked(s - 1, !w)) add(s, s - 2);
      }
    }
    return out;
  }
  // the position after a move (the move is not checked)
  play({ from, to, promo }) {
    const n = this.copy(), b = n.b, p = b[from], k = p.toLowerCase(), w = this.white;
    n.half = k === "p" || b[to] ? 0 : this.half + 1;
    if (k === "p" && to === this.ep) b[to + (w ? 8 : -8)] = "";
    b[to] = promo ? (w ? promo.toUpperCase() : promo) : p;
    b[from] = "";
    if (k === "k" && Math.abs(to - from) === 2) {
      const [a, z] = to > from ? [from + 3, from + 1] : [from - 4, from - 1];
      b[z] = b[a]; b[a] = "";
    }
    const lost = { 60: "KQ", 4: "kq", 63: "K", 56: "Q", 7: "k", 0: "q" };
    n.castle = [...this.castle].filter(c => !(lost[from] || "").includes(c) && !(lost[to] || "").includes(c)).join("");
    n.ep = -1;
    if (k === "p" && Math.abs(to - from) === 16)
      // recorded only when a pawn stands ready to take, so repetitions are counted right
      for (const x of [-1, 1]) {
        const f = (to & 7) + x;
        if (f >= 0 && f < 8 && b[to + x] === (w ? "p" : "P")) n.ep = (from + to) / 2;
      }
    if (!w) n.full++;
    n.white = !w;
    return n;
  }
  key() {
    let s = "";
    for (let r = 0; r < 8; r++) {
      let e = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.b[r * 8 + f];
        if (p) { if (e) s += e; e = 0; s += p; } else e++;
      }
      if (e) s += e;
      if (r < 7) s += "/";
    }
    return `${s} ${this.white ? "w" : "b"} ${this.castle || "-"} ${this.ep < 0 ? "-" : sqName(this.ep)}`;
  }
  fen() { return `${this.key()} ${this.half} ${this.full}`; }
  find(uci) {
    const m = { from: sqIndex(uci), to: sqIndex(uci.slice(2)), promo: uci[4] || "" };
    return this.moves().find(x => x.from === m.from && x.to === m.to && x.promo === m.promo);
  }
  san(m) {
    const p = this.b[m.from], k = p.toUpperCase(), takes = this.b[m.to] || (k === "P" && m.to === this.ep);
    let s;
    if (k === "K" && Math.abs(m.to - m.from) === 2) s = m.to > m.from ? "O-O" : "O-O-O";
    else if (k === "P") s = (takes ? sqName(m.from)[0] + "x" : "") + sqName(m.to) + (m.promo ? "=" + m.promo.toUpperCase() : "");
    else {
      const twins = this.moves().filter(x => x.to === m.to && x.from !== m.from && this.b[x.from] === p);
      const a = sqName(m.from);
      const d = !twins.length ? "" : !twins.some(x => (x.from & 7) === (m.from & 7)) ? a[0]
        : !twins.some(x => (x.from >> 3) === (m.from >> 3)) ? a[1] : a;
      s = k + d + (takes ? "x" : "") + sqName(m.to);
    }
    const n = this.play(m);
    return s + (n.inCheck() ? (n.moves().length ? "+" : "#") : "");
  }
  bare() {
    const men = this.b.map((p, i) => [p.toLowerCase(), ((i & 7) + (i >> 3)) & 1]).filter(x => x[0] && x[0] !== "k");
    if (men.length <= 1) return !men.length || "bn".includes(men[0][0]);
    return men.every(m => m[0] === "b" && m[1] === men[0][1]);
  }
}
if (typeof module !== "undefined") module.exports = { Position, START, sqName, sqIndex };
