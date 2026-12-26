'use strict';
/* The opponent in Play on and Win it: a strong club player who slips but does not hang things. Rival.pick(xs, fen) takes the engine's lines
   ([{ cp, pv }], best first, from the opponent's side) and returns the one to play.
   - Usually a good move, sometimes an inaccuracy or a mistake (up to 10% winning chances or two pawns).
   - Never a move that leaves something to be taken for free, or allows mate, when there was better.
   - Rarely a bigger error, and only one whose punishment takes finding. HIDDEN says how often each kind of punishment was the answer to a
     blunder of that sort in the player's own games (558 of them; tools/test_rival.js explains the numbers). */
const Rival = (() => {
  const Chess = typeof window === 'undefined' ? null : window.ChessLib.Chess, V = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const HIDDEN = { take: 74, trade: 64, fork: 54, kick: 52, tempo: 44, safety: 39, recapture: 24, sac: 23, target: 21, lines: 19, space: 16, check: 16, clear: 16, guard: 16, break: 12, improve: 12, king: 8 };
  const win = c => 100 / (1 + Math.exp(-0.00368208 * c)), clip = x => Math.max(-1500, Math.min(1500, x.cp));
  const map = g => Object.fromEntries(g.board().flat().filter(Boolean).map(p => [p.square, { p: p.color + p.type }]));
  const go = (g, u) => g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  /* What the other side can simply take after move u, in pawns, less what u itself took. 99: mate in one. */
  function gift(fen, u, C = Chess) {
    const g = new C(fen), m = go(g, u), b = map(g), side = g.turn(), l = g.moves({ verbose: true }); if (l.some(x => x.san.endsWith('#'))) return 99;
    return Math.max(0, ...l.filter(x => x.captured).map(x => Insight.exch(b, x.to, side))) - (m.captured ? V[m.captured] : 0);
  }
  /* Material lost along the engine's own line: the move, the reply, the answer. Catches pieces that look protected but are not. */
  function drop(fen, pv, C = Chess) {
    const g = new C(fen); let s = 0; pv.slice(0, 3).forEach((u, i) => { const m = go(g, u); s += (i % 2 ? 1 : -1) * ((V[m.captured] || 0) + (m.promotion ? 8 : 0)); }); return s;
  }
  function kind(fen, x, C = Chess) {                                 // what punishes the move
    const g = new C(fen), m = go(g, x.pv[0]), b = map(g), r = go(g, x.pv[1]);
    return Insight.feats(b, x.pv[1], { say: 'foe', prev: x.pv[0], took: !!m.captured, mate: r.san.endsWith('#') })[0].key;
  }
  function draw(l, rnd) { let r = rnd() * l.reduce((a, x) => a + x[1], 0); for (const x of l) if ((r -= x[1]) <= 0) return x[0]; return l[0][0]; }
  function pick(xs, fen, rnd = Math.random, C = Chess) {
    const top = clip(xs[0]); if (xs[0].cp > 9990) return xs[0];
    const all = xs.map(x => ({ x, loss: win(top) - win(clip(x)), cp: top - clip(x) })), free = a => a.cp >= 70 && (gift(fen, a.x.pv[0], C) >= 2 || drop(fen, a.x.pv, C) >= Math.max(2, drop(fen, xs[0].pv, C) + 2)), mated = a => a.x.cp < -9000 && xs[0].cp > -9000;
    const hard = rnd() < 0.08 && all.filter(a => a.loss > 10 && a.loss <= 28 && a.cp <= 450 && a.x.pv[1] && !mated(a) && !free(a)).map(a => [a.x, HIDDEN[kind(fen, a.x, C)] || 0]).filter(a => a[1]);
    if (hard && hard.length) return draw(hard, rnd);
    const fine = all.map(a => [a.x, Math.max(a.loss, a.cp / 20), a]).filter(([, d, a]) => d <= 10 && !mated(a) && !free(a)).map(([x, d]) => [x, Math.exp(-d / 4)]);
    return fine.length ? draw(fine, rnd) : xs[0];
  }
  return { pick, gift, drop, kind };
})();
if (typeof module !== 'undefined') module.exports = Rival;
