'use strict';
/* The reason for a move, read off the board. This is the page's copy of describe() in tools/describe.py, used when you play on
   past the end of a line. tools/test_explain.js checks that both give the same text. A board here is { e4: { p: 'wp' }, ... }. */
const Explain = (() => {
  const V = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 99 }, N = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  const F = s => s.charCodeAt(0) - 97, R = s => s[1] - 1, S = (f, r) => f < 0 || r < 0 || f > 7 || r > 7 ? null : 'abcdefgh'[f] + (r + 1);
  const D = { b: [[1, 1], [1, -1], [-1, 1], [-1, -1]], r: [[1, 0], [-1, 0], [0, 1], [0, -1]] }; D.q = D.k = [...D.b, ...D.r]; D.n = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  const CENTRE = ['d4', 'e4', 'd5', 'e5'], order = (a, b) => R(a) - R(b) || F(a) - F(b);
  const other = c => c === 'w' ? 'b' : 'w', join = x => x.length === 1 ? x[0] : x.slice(0, -1).join(', ') + ' and ' + x.at(-1);
  function attacks(b, s) {
    const [c, k] = b[s].p, f = F(s), r = R(s), out = [];
    if (k === 'p') for (const d of [-1, 1]) out.push(S(f + d, r + (c === 'w' ? 1 : -1)));
    else for (const [x, y] of D[k]) for (let i = 1; i < 8; i++) { const t = S(f + x * i, r + y * i); if (!t) break; out.push(t); if (b[t] || k === 'n' || k === 'k') break; }
    return out.filter(Boolean).sort(order);
  }
  const all = (b, c, k) => Object.keys(b).filter(s => b[s].p[0] === c && (!k || b[s].p[1] === k)).sort(order);
  const attackers = (b, c, s) => all(b, c).filter(a => attacks(b, a).includes(s));
  const king = (b, c) => all(b, c, 'k')[0];
  function pinned(b, c, s) {           // moving off the line would expose the king
    const k = king(b, c); if (!k || s === k) return false; const n = { ...b }; delete n[s];
    return attackers(n, other(c), k).some(a => 'brq'.includes(n[a].p[1]) && !attacks(b, a).includes(k) && attacks(b, a).includes(s));
  }
  function hanging(b, s) {
    const [c, k] = b[s].p, att = attackers(b, other(c), s).filter(a => !pinned(b, other(c), a)); if (!att.length) return false;
    return Math.min(...att.map(a => V[b[a].p[1]])) < V[k] || !attackers(b, c, s).length;
  }
  const passed = (b, s, c) => !all(b, other(c), 'p').some(q => Math.abs(F(q) - F(s)) <= 1 && (c === 'w' ? R(q) > R(s) : R(q) < R(s)));
  const pins = (b, me) => all(b, other(me)).filter(s => !'pk'.includes(b[s].p[1]) && pinned(b, other(me), s));
  const file = (b, f, me) => all(b, me, 'p').some(q => F(q) === f) ? null : all(b, other(me), 'p').some(q => F(q) === f) ? 'half-open' : 'open';
  const home = (b, s, c) => R(s) === (c === 'w' ? 0 : 7) && ({ n: [1, 6], b: [2, 5] }[b[s].p[1]] || []).includes(F(s));
  const points = b => Object.values(b).reduce((n, x) => n + ('pk'.includes(x.p[1]) ? 0 : V[x.p[1]]), 0);

  /* b, a: boards before and after. m: a chess.js verbose move. prev: the move before it. canCastle: any castling right left. */
  function move(b, a, m, prev, canCastle) {
    const me = m.color, foe = other(me), p = m.piece, fr = m.from, to = m.to, ep = m.flags.includes('e'), cap = ep ? null : m.captured, out = [], light = points(b) <= 26, w = me === 'w';
    if (m.san.endsWith('#')) return 'Checkmate.';
    if (/[kq]/.test(m.flags)) return 'Brings the king to safety and the rook into the game.';
    if (m.promotion) out.push(`Makes a new ${N[m.promotion]}.`);
    const check = m.san.endsWith('+'), inCheck = attackers(b, foe, king(b, me)).length > 0, was = !'pk'.includes(p) && hanging(b, fr), safe = !hanging(a, to);
    if (ep) out.push('Takes en passant.');
    else if (cap) {
      if (prev && prev.captured && prev.to === to) out.push(`Takes back on ${to}.`);
      else if (V[cap] > V[p] || !attackers(a, foe, to).length) out.push(cap !== 'p' ? `Wins the ${N[cap]} on ${to}.` : `Takes the pawn on ${to}.`);
      else if (V[cap] === V[p]) out.push(p !== 'p' ? `Trades ${N[p]} for ${N[cap]} on ${to}.` : `Trades pawns on ${to}.`);
      else out.push(`Takes on ${to}.`);
    }
    if (check) out.push(out.length ? 'It comes with check.' : 'A check that gains time.');
    const old = attacks(b, fr), now = attacks(a, to), before = pins(b, me), fresh = pins(a, me).filter(s => !before.includes(s));
    if (fresh.length && 'brq'.includes(p)) out.push(`Pins the ${N[a[fresh[0]].p[1]]} on ${fresh[0]} to the king.`);
    const hits = now.filter(s => a[s] && a[s].p[0] === foe && a[s].p[1] !== 'k' && !old.includes(s) && !fresh.includes(s) && (V[a[s].p[1]] > V[p] || !attackers(a, foe, s).length)).sort((x, y) => V[a[y].p[1]] - V[a[x].p[1]]);
    if (hits.length && safe) out.push((out.length ? 'It also hits ' : 'Attacks ') + join(hits.slice(0, 2).map(s => `the ${N[a[s].p[1]]} on ${s}`)) + '.');
    if (was && !cap && !ep && safe && out.length < 2) out.push(out.length ? `It also gets the ${N[p]} out of danger.` : `The ${N[p]} was under attack and finds a safe square.`);
    if (!check && out.length < 2) {
      const saved = all(b, me).filter(s => s !== fr && b[s].p[1] !== 'k' && hanging(b, s) && a[s] && !hanging(a, s)).sort((x, y) => V[b[y].p[1]] - V[b[x].p[1]]);
      if (saved.length) out.push((out.length ? 'It also protects ' : 'Protects ') + `the ${N[b[saved[0]].p[1]]} on ${saved[0]}.`);
    }
    if (out.length >= 2 || (out.length && cap)) return out.slice(0, 2).join(' ');
    const back = w ? 0 : 7, f = F(to), r = R(to);
    if (home(b, fr, me)) {
      const c = CENTRE.filter(s => now.includes(s)), k = king(b, me);
      out.push(out.length ? 'It develops a piece.' : `Develops the ${N[p]}${c.length ? ` and controls ${join(c.slice(0, 2))}` : ''}.`);
      if (canCastle && F(k) === 4 && [5, 6].includes(F(fr)) && !a[S(5, back)] && !a[S(6, back)] && out.length < 2) out.push('Castling is now possible.');
    } else if (p === 'n' && !out.length) {
      const weak = !all(a, foe, 'p').some(q => Math.abs(F(q) - f) === 1 && (w ? R(q) > r : R(q) < r)), held = attackers(a, me, to).some(q => a[q].p[1] === 'p');
      if (weak && (w ? [3, 4, 5] : [2, 3, 4]).includes(r)) out.push(`An outpost on ${to}. No enemy pawn can chase it away${held ? ', and a pawn supports it.' : '.'}`);
    } else if (p === 'r' && !out.length) {
      const t = file(a, f, me);
      if (t && f !== F(fr)) out.push(`Takes the ${t} ${to[0]}-file.`);
      else if (f !== F(fr) && all(a, me, 'r').some(q => F(q) === f && q !== to)) out.push('Doubles the rooks.');
      else if (f !== F(fr) && R(fr) === back && r === back) out.push(`Puts the rook behind the ${to[0]}-pawn, where it can support an advance.`);
    } else if (p === 'p' && !out.length) {
      const t = now.filter(s => a[s]?.p === foe + 'p'), sup = now.filter(s => a[s]?.p === me + 'p' && CENTRE.includes(s));
      if (t.length) out.push(`A pawn break. It challenges the pawn on ${t[0]}.`);
      else if (passed(b, fr, me) && light) out.push('Pushes the passed pawn.');
      else if (sup.length) out.push(`Backs up the pawn on ${sup[0]}.`);
      const free = (x, s) => attacks(x, s).some(q => !x[q] || x[q].p[0] !== me), opened = all(b, me, 'b').filter(s => R(s) === back && !free(b, s) && free(a, s));
      if (opened.length) out.push(`${out.length ? 'It also opens' : 'Opens'} a diagonal for the ${opened[0]} bishop.`);
      if (!out.length) out.push((w ? r >= 4 : r <= 3) || CENTRE.includes(to) ? `Gains space ${f < 3 ? 'on the queenside' : f > 4 ? 'on the kingside' : 'in the centre'}.` : `Takes ${join(now)} away from ${w ? 'Black' : 'White'}'s pieces.`);
    } else if (p === 'k' && !out.length) {
      const k = king(a, foe), dist = (x, y) => Math.max(Math.abs(F(x) - F(y)), Math.abs(R(x) - R(y))), near = [...all(a, 'b', 'p'), ...all(a, 'w', 'p')].filter(q => dist(q, to) < dist(q, fr));
      if (light && ((F(k) === f && Math.abs(R(k) - r) === 2) || (R(k) === r && Math.abs(F(k) - f) === 2))) out.push(inCheck ? 'Steps out of check and faces the other king.' : 'Takes the opposition, so the other king has to give way.');
      else if (inCheck) out.push('Steps out of check.' + (light && near.length ? ` It heads towards the pawn on ${near[0]}.` : ''));
      else if (light) out.push(near.length ? `Brings the king closer to the pawn on ${near[0]}.` : 'Activates the king. In an ending it is a strong piece.');
      else out.push(`Moves the king to ${to}.`);
    }
    if (!out.length) {
      const d = s => Math.max(Math.abs(F(s) - 3.5), Math.abs(R(s) - 3.5));
      out.push(d(to) < d(fr) ? `Brings the ${N[p]} to a more central square.` : now.length - old.length >= 2 ? `Gives the ${N[p]} more room.` : `Regroups the ${N[p]} to ${to}.`);
    }
    return out.slice(0, 2).join(' ');
  }
  /* [subtle, clearer] for the best move m: the kind of idea, then a bit more, never the move itself. Copy of hints() in describe.py. */
  function hints(b, a, m, inCheck, gives) {
    const me = m.color, foe = other(me), p = m.piece, to = m.to, n = N[p], light = Object.values(b).reduce((x, q) => x + ('pk'.includes(q.p[1]) ? 0 : V[q.p[1]]), 0) <= 26;
    if (inCheck) return ['You are in check, so first ask which answer keeps your pieces working.', `The ${n} has the best answer to the check.`];
    if (/[kq]/.test(m.flags)) return ['Something more basic comes first. How safe is your king?', 'Look at your king and rook.'];
    if (gives) return ['You can make this forcing. Which moves leave your opponent little choice?', `Look for a check with the ${n}.`];
    if (m.captured) return ['Before you make a quiet move, look at what can be taken.', p !== 'p' ? `There is a capture with the ${n} that works well.` : 'A pawn capture works well here.'];
    if (p !== 'k' && hanging(b, m.from)) return ['One of your pieces is under attack. Take care of it first.', `It is the ${n}. Find it a better square.`];
    const hit = attacks(a, to).filter(s => a[s]?.p[0] === foe && !'pk'.includes(a[s].p[1]) && V[a[s].p[1]] > V[p]);
    if (hit.length) return ['You can gain time by attacking something.', `The ${N[a[hit[0]].p[1]]} on ${hit[0]} can be harassed.`];
    if (home(b, m.from, me)) return ['It makes sense to develop another piece first.', all(b, me, p).filter(q => home(b, q, me)).length > 1 ? `One of your undeveloped ${n}s wants to come out.` : `Your ${n} on ${m.from} is still at home.`];
    if (p === 'p') {
      const t = attacks(a, to).filter(s => a[s]?.p === foe + 'p'); if (t.length) return ["Think about pawn breaks. Where can you challenge your opponent's pawns?", `Their pawn on ${t[0]} can be challenged.`];
      const w = F(to) < 3 ? 'queenside' : F(to) > 4 ? 'kingside' : 'centre'; return ['A pawn move helps your pieces here.', `Look at your pawns ${w === 'centre' ? 'in' : 'on'} the ${w}.`];
    }
    if (p === 'k') return [light ? 'Your king can do more in this ending.' : 'A small safety move comes first.', 'It is a king move.'];
    if (p === 'r') return ['One of your heavy pieces is not doing much yet.', `Look at the rook on ${m.from} and the files it could use.`];
    return ['Which of your pieces is doing the least right now?', `Your ${n} on ${m.from} can find a better square.`];
  }
  return { move, hints };
})();
if (typeof module !== 'undefined') module.exports = Explain;
