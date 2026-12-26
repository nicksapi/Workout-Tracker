'use strict';
/* The concepts behind moves and positions, read off the board. A board is { e4: { p: 'wp' }, ... } as in explain.js.
   feats(): what a move does, as { key, does, vague }. `does` finishes "Find a move that ...", `vague` says it without naming squares.
   position(): who is better and why, and which plans there are. Texts speak to the player: "your" is the player's side. */
const Insight = (() => {
  const { V, N, F, R, S, CENTRE, other, join, attacks, all, attackers, king, pinned, passed, file, home, points } = Explain.lib;
  const FILES = 'abcdefgh', cap = s => s[0].toUpperCase() + s.slice(1), w8 = x => ({ p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }[x]);
  /* key: [name, first hint, plan to consider, the rule to remember] */
  const C = {
    mate: ['Checkmate', 'Their king has very few squares left. Look at every check.', 'Go straight for the king: look at every check.', 'When the king is short of squares, look at every check to the end.'],
    take: ['Loose piece', 'Count attackers and defenders on their pieces and pawns. Something can be won.', 'One of their pieces or pawns looks loose. Count attackers and defenders, then check what happens after you take it.', 'Count attackers and defenders on every move. Material that is not protected enough comes before any plan.'],
    recapture: ['Take back', 'They just took something. Which way of taking back helps your position most?', 'Restore the balance: something of yours was just taken.', 'Take back first, unless you have something bigger. If you can choose, take in the way that helps your pieces or your centre.'],
    trade: ['The right trade', 'Look at the possible trades. One of them helps you more than it helps them.', 'Trade something: swap off a piece that is worth more to them than yours is to you.', 'Do not trade automatically. Ask which of the two pieces does more work, and what the trade leaves behind.'],
    sac: ['Sacrifice', 'Material is not everything here. What would they have to give back if they took?', 'Look at moves that seem to lose something. One of them may work.', 'A sacrifice needs a concrete follow-up: a check, a double attack or mate. Calculate it to the end.'],
    lines: ['Open the position', 'Pawns are in contact. Ask who benefits when the lines open.', 'Resolve the pawn contact: open lines if your pieces are ready for them.', 'Open lines favour the side with more active pieces and the safer king.'],
    fork: ['Double attack', 'Look for a square from which one piece attacks two things.', 'Look for a double attack: two of their pieces may be reachable from one square.', 'One move can only answer one threat. That is why a double attack wins material.'],
    pin: ['Pin', 'Look at which of their pieces stand on one line with their king.', 'Use the lines towards their king: a piece in front of it can be pinned.', 'A pinned piece neither moves nor protects properly. Put more pressure on it.'],
    check: ['Forcing move', 'You can leave them with very little choice. Which moves force a reply?', 'Play forcing moves: a check can bring your piece to a better place for free.', 'A check is only good if it gains something: a better square, time, or a worse place for their king.'],
    safety: ['Piece in danger', 'One of your pieces is in danger. Where does it stay useful and safe?', 'Look after the piece that is under attack.', 'When a piece has to move, look for a square where it does a job, not only for a safe one.'],
    tempo: ['Gain time', 'One of their pieces can be attacked and has to react.', 'Gain time: improve your position while you attack something.', 'A move that improves your position and forces a reply is worth two moves.'],
    kick: ['Chase a piece', 'One of their pieces stands well. Can you ask it to leave?', 'Chase away their best placed piece.', 'A well placed enemy piece should not stay for free. A pawn is the cheapest way to move it.'],
    guard: ['Protect first', 'Count attackers and defenders on your own side. Something needs more support.', 'Shore up your weak spot before you start anything.', 'Fix what is loose before you attack. Most tactics work because something is not protected.'],
    support: ['Reinforce the centre', 'Your centre is your most valuable asset. What could it use?', 'Reinforce your centre, so that your pieces can leave it alone later.', 'A centre that is well protected lets the rest of your pieces attack freely.'],
    king: ['King safety', 'Before you start anything: how safe is your king?', 'Bring your king to safety and connect your rooks.', 'Castle before the centre opens. It also brings a rook into play.'],
    ksafe: ['Safer king', 'Look at the squares around your king. Is it in the best place?', 'Put your king on a safer square before the position opens.', 'A quiet king move is worth most before the attack arrives, not after.'],
    develop: ['Development', 'Count the pieces that have moved. Who is ahead?', 'Finish your development, so that every piece takes part.', 'Every piece still at home is a piece you play without. Develop towards the centre.'],
    break: ['Pawn break', 'Your pieces need open lines. Where can a pawn challenge their pawns?', 'Prepare or play a pawn break to change the structure.', 'In a closed position the pawns decide where the play is. A break opens lines for the pieces behind it.'],
    file: ['Open file', 'Rooks need files without your own pawns. Which one is free?', 'Bring a rook to a file where it can work.', 'A rook behind its own pawn does little. Put it on an open file before they do.'],
    seventh: ['Seventh rank', 'A rook can get behind their pawns.', 'Get a rook behind their pawns.', 'A rook on the seventh rank attacks pawns from the side and keeps the king on the back rank.'],
    outpost: ['Outpost', 'There is a square in the centre or on their side that their pawns can no longer attack.', 'Settle a knight on a square where no pawn can chase it.', 'A knight on an outpost can only be removed by a trade. It often outweighs a rook that has no file.'],
    passer: ['Passed pawn', 'One of your pawns has no enemy pawn in its way.', 'Use the passed pawn: it ties their pieces down with every step.', 'A passed pawn has to be stopped by pieces. That gives you a free hand elsewhere.'],
    blockade: ['Stop the pawn', 'Their most dangerous asset is a pawn. Where can you stop it?', 'Stop their passed pawn before it gets further.', 'Block a passed pawn early, with a knight or the king if you can.'],
    attack: ['Attack the king', 'Look at their king. Which of your pieces is not yet aimed at it?', 'Bring one more piece towards their king before you strike.', 'An attack needs more attackers than defenders. Bring the next piece before you give anything up.'],
    target: ['Weak pawn', 'One of their pawns cannot be protected by another pawn.', 'Put pressure on a weak pawn, so their pieces have to guard it.', 'A pawn that no other pawn can protect ties pieces down. Attack it more often than they can protect it.'],
    prepare: ['Prepare the advance', 'You have a good pawn advance, but it needs support first.', 'Prepare a pawn advance, so that it cannot be stopped.', 'Ask what the advance needs, and play that move first.'],
    clear: ['Make room', 'One of your pieces is stuck behind another one.', 'Make room for a piece that cannot get out yet.', 'Sometimes the best move is not about the piece that moves but about the one behind it.'],
    space: ['Space', 'Look at which side of the board your pawns point to. There you can take more room.', 'Take space on the side where you are stronger.', 'Space gives your pieces more squares and takes squares from theirs. Do not take more than you can protect.'],
    restrict: ['Take squares away', 'Ask what they would like to do next. A small move may prevent it.', 'Take a square away from their pieces before they can use it.', 'Preventing their best plan can be as strong as following your own.'],
    luft: ['Room for the king', 'Look at your back rank and at the squares near your king.', 'Give your king some air, so your rooks are free to leave.', 'One pawn step in quiet times prevents a back rank mate later. Do it when nothing is urgent.'],
    kactive: ['Active king', 'With so few pieces left, your king is a fighting piece.', 'Bring your king towards the pawns.', 'In an ending the king is worth about as much as a minor piece. Bring it to the pawns.'],
    opposition: ['Opposition', 'The kings are close. Whose turn it is matters more than where you want to go.', 'Take squares away from their king.', 'When the kings face each other with one square between them, the side that has to move gives way.'],
    improve: ['Better square', 'One of your pieces has too few squares. Where would it see more of the board?', 'Improve your least active piece while nothing is urgent.', 'When there is nothing to attack, improve the piece that sees the fewest squares.'],
    reroute: ['Take the long way', 'One of your pieces needs two moves to reach its best square. Which square is that?', 'Bring a piece to a better square, even if it takes two moves.', 'First pick the square where a piece belongs, then find the way there.'],
    sidestep: ['Step out of the line', 'Look at the lines that point at your king.', 'Move your king out of a dangerous line.', 'Leave a dangerous line before something happens on it.'],
    endcheck: ['Answer the check', 'You are in check. Which answer costs you least and keeps your pieces working?', 'Answer the check in the way that keeps your pieces working.', 'You can move the king, block or take. Compare all three.'],
  };
  const apply = (b, u) => {
    const a = { ...b }, f = u.slice(0, 2), t = u.slice(2, 4), x = a[f]; delete a[f];
    if (x.p[1] === 'p' && f[0] !== t[0] && !a[t]) delete a[t[0] + f[1]];
    if (x.p[1] === 'k' && Math.abs(F(f) - F(t)) === 2) { const l = F(t) === 2, r = (l ? 'a' : 'h') + f[1]; a[(l ? 'd' : 'f') + f[1]] = a[r]; delete a[r]; }
    a[t] = u[4] ? { p: x.p[0] + u[4] } : x; return a;
  };
  function exch(b, s, c) {                                           // what side c wins by taking on s, with every recapture counted
    if (!b[s]) return 0; const xs = attackers(b, c, s).filter(a => !pinned(b, c, a)).sort((x, y) => V[b[x].p[1]] - V[b[y].p[1]]); if (!xs.length) return 0;
    const n = { ...b }; n[s] = n[xs[0]]; delete n[xs[0]]; return Math.max(0, V[b[s].p[1]] - exch(n, s, other(c)));
  }
  const free = (b, s) => attacks(b, s).filter(q => b[q]?.p[0] !== b[s].p[0]).length;
  const dist = (x, y) => Math.max(Math.abs(F(x) - F(y)), Math.abs(R(x) - R(y)));
  const ring = (b, c) => { const k = king(b, c); return k ? [k, ...attacks(b, k)] : []; };
  const rel = (s, c) => c === 'w' ? R(s) : 7 - R(s);                 // rank from that side's view, 0 to 7
  const castled = (b, c) => { const k = king(b, c); return k && rel(k, c) === 0 && F(k) !== 3 && F(k) !== 4 ? (F(k) > 4 ? 'short' : 'long') : ''; };
  const count = (b, c) => all(b, c).reduce((n, s) => n + w8(b[s].p[1]), 0);
  const chase = (b, s, c) => [-1, 1].some(d => { for (const n of [1, 2]) { const y = c === 'w' ? -1 : 1, q = S(F(s) + d, R(s) + y), o = q && S(F(q), R(q) + y * n), mid = q && S(F(q), R(q) + y); if (q && !b[q] && o && b[o]?.p === c + 'p' && (n === 1 || rel(o, c) === 1 && !b[mid])) { const x = { ...b, [q]: b[o] }; delete x[o]; if (!exch(x, q, other(c))) return true; } } return false; });
  const weakPawns = (b, c) => { const ps = all(b, c, 'p'); return ps.filter(s => !ps.some(q => Math.abs(F(q) - F(s)) === 1 && rel(q, c) <= rel(s, c))); };
  const pushes = (b, s) => { const c = b[s].p[0], y = c === 'w' ? 1 : -1, o = S(F(s), R(s) + y), t = S(F(s), R(s) + 2 * y); return o && !b[o] ? (rel(s, c) === 1 && !b[t] ? [o, t] : [o]) : []; };
  const breaks = (b, c) => all(b, c, 'p').flatMap(s => pushes(b, s).flatMap(q => attacks({ ...b, [q]: b[s] }, q).filter(t => b[t]?.p === other(c) + 'p' && !attackers(b, c, t).some(x => b[x].p[1] === 'p')).map(t => ({ from: s, to: q, t })))).filter((x, i, l) => l.findIndex(y => y.t === x.t) === i);

  /* What the move does, strongest first. o: { prev: last move uci, took: it was a capture, next: your next move in the line, castle: you may still castle, say: 'foe' when the opponent moves } */
  function feats(b, u, o = {}) {
    const f = u.slice(0, 2), t = u.slice(2, 4), me = b[f].p[0], foe = other(me), p = b[f].p[1], a = apply(b, u), out = [], your = o.say === 'foe' ? 'their' : 'your', their = o.say === 'foe' ? 'your' : 'their', them = o.say === 'foe' ? 'you' : 'them';
    const add = (key, does, vague) => { if (!out.some(x => x.key === key)) out.push({ key, does, vague: vague || does }); }, nm = (s, x = b) => N[x[s].p[1]], at = s => `${nm(s, a)} on ${s}`;
    const light = points(b) <= 26, ep = p === 'p' && f[0] !== t[0] && !b[t], victim = ep ? 'p' : b[t]?.p[1], k = king(b, me), fk = king(a, foe), inCheck = attackers(b, foe, k).length > 0, check = attackers(a, me, fk).length > 0;
    const lead = count(b, me) - count(b, foe), others = all(b, me).filter(s => s !== f && a[s]);
    if (p === 'k' && Math.abs(F(f) - F(t)) === 2) { add('king', 'brings the king to safety and a rook into play', 'makes the king safe'); return out; }
    if (o.mate) add('mate', 'gives mate');
    if (victim) {
      const back = exch(a, t, foe), gain = V[victim] - back, re = o.took && o.prev?.slice(2, 4) === t;
      if (gain > 0 && !re) add('take', `wins the ${N[victim]}${ep ? '' : ` on ${t}`}`, victim === 'p' ? 'wins a pawn' : 'wins material');
      else if (re) add('recapture', p === 'p' && CENTRE.includes(t) ? 'takes back and keeps a pawn in the centre' : p === 'p' && !all(a, me, 'p').some(q => F(q) === F(f)) ? `takes back and opens the ${f[0]}-file` : CENTRE.includes(t) ? `takes back and brings the ${N[p]} to the centre` : 'takes back and keeps material level', 'takes back');
      else {
        const lost = all(a, foe).find(s => s !== t && a[s].p[1] !== 'k' && !ep && attacks(b, t).includes(s) && exch(a, s, me) > 0 && exch(b, s, me) === 0), rec = attackers(a, foe, t);
        if (gain < 0) add('sac', `gives up ${your} ${N[p]} on ${t} for something bigger`, 'gives up material for something bigger');
        else if (victim === 'p' && p === 'p') add('lines', !all(a, foe, 'p').some(q => F(q) === F(t)) && !all(a, me, 'p').some(q => F(q) === F(t) && q !== t) ? `trades pawns and opens the ${t[0]}-file` : 'trades pawns and opens lines for the pieces', 'trades pawns to open lines');
        else if (lost) add('trade', `removes the piece that protects ${their} ${nm(lost)} on ${lost}`, 'removes an important defender');
        else if (lead >= 2) add('trade', `trades pieces, which helps because ${o.say === 'foe' ? 'they are' : 'you are'} ahead in material`, 'trades pieces while ahead');
        else if (rec.length && rec.every(q => a[q].p[1] === 'p') && all(a, foe, 'p').some(q => F(q) === F(t))) add('trade', `trades and leaves ${them} with doubled pawns`, `damages ${their} pawns`);
        else add('trade', `trades ${your} ${N[p]} for ${their} ${free(b, t) > free(b, f) ? 'more active ' : ''}${N[victim]}`, 'makes a useful trade');
      }
    }
    if (inCheck && !victim) add('endcheck', p === 'k' ? 'steps out of check' : 'blocks the check with a useful piece', 'answers the check');
    const old = attacks(b, f), now = attacks(a, t), safe = exch(a, t, foe) === 0;
    const hits = safe ? now.filter(s => a[s]?.p[0] === foe && a[s].p[1] !== 'k' && !old.includes(s) && (V[a[s].p[1]] > V[p] || exch(a, s, me) > 0)).sort((x, y) => V[a[y].p[1]] - V[a[x].p[1]]) : [];
    if (safe && hits.length + (check && now.includes(fk) ? 1 : 0) >= 2 && !victim) add('fork', check ? `gives check and attacks ${their} ${at(hits[0])}` : `attacks ${their} ${at(hits[0])} and ${at(hits[1])} together`, 'attacks two things at once');
    if ('brq'.includes(p)) { const s = all(a, foe).find(s => !'pk'.includes(a[s].p[1]) && now.includes(s) && pinned(a, foe, s) && !pinned(b, foe, s)); if (s) add('pin', `pins ${their} ${at(s)} to the king`, `pins one of ${their} pieces`); }
    if (p !== 'k' && p !== 'p' && !victim && exch(b, f, foe) > 0 && safe) add('safety', hits.length ? `saves ${your} ${N[p]} and attacks ${their} ${at(hits[0])}` : `saves ${your} ${N[p]}, which was under attack`, `brings ${your} attacked piece to safety`);
    if (hits.length && !(p === 'p' && a[hits[0]].p[1] === 'p')) { const v = a[hits[0]].p[1]; add(p === 'p' && v !== 'p' ? 'kick' : v === 'p' ? 'target' : 'tempo', `attacks ${their} ${at(hits[0])}`, p === 'p' && v !== 'p' ? `chases one of ${their} pieces` : v === 'p' ? `attacks one of ${their} pawns` : `attacks one of ${their} pieces`); }
    const offer = safe && !victim && 'nbrq'.includes(p) && now.find(s => a[s]?.p[0] === foe && !old.includes(s) && V[a[s].p[1]] === V[p]); if (offer) add('trade', `offers to trade your ${N[p]} for their ${at(offer)}`.replace('your', your).replace('their', their), 'offers a useful trade');
    if (check && !hits.length) add('check', `gives check and ${p === 'k' ? 'opens a line' : `brings the ${N[p]} to a better square with gain of time`}`, 'forces a reply');
    const saved = others.filter(s => b[s].p[1] !== 'k' && exch(b, s, foe) > 0 && exch(a, s, foe) === 0).sort((x, y) => V[b[y].p[1]] - V[b[x].p[1]]);
    if (saved.length && !check) add('guard', victim ? `removes the piece that attacked ${your} ${nm(saved[0])} on ${saved[0]}` : `protects ${your} ${nm(saved[0])} on ${saved[0]}`, `protects something ${o.say === 'foe' ? 'of theirs' : 'of yours'} that is attacked`);
    const run = all(b, foe, 'p').filter(s => passed(b, s, foe) && rel(s, foe) >= 3).sort((x, y) => rel(y, foe) - rel(x, foe))[0];
    if (run && p !== 'p') { const y = foe === 'w' ? 1 : -1, q = S(F(run), R(run) + y); if (t === q) add('blockade', `blocks ${their} passed pawn on ${run}`, `stops ${their} passed pawn`); else if (light && p === 'k' && dist(t, q) < dist(f, q)) add('blockade', `brings the king closer to ${their} passed pawn on ${run}`, `helps to stop ${their} passed pawn`); else if (light && now.includes(q) && !old.includes(q)) add('blockade', `controls the square in front of ${their} passed pawn on ${run}`, `helps to stop ${their} passed pawn`); }
    if (p === 'p') {
      if (u[4]) add('passer', `makes a new ${N[u[4]]}`, 'promotes');
      if (passed(b, f, me) && !victim && (light || rel(t, me) >= 4)) add('passer', `pushes the passed pawn on the ${f[0]}-file`, 'uses the passed pawn');
      const c = now.filter(s => a[s]?.p === foe + 'p'); if (c.length && !victim) add('break', `challenges ${their} pawn on ${c[0]}`, `challenges ${their} pawns with a pawn`);
    }
    if (!victim && !safe && p !== 'p' && p !== 'k' && exch(a, t, foe) >= 2) add('sac', `puts the ${N[p]} where it can be taken, because taking it does not work`, 'offers something they should not take');
    if (home(b, f, me)) { const c = CENTRE.filter(s => now.includes(s)), castles = o.castle && k && F(k) === 4 && [5, 6].includes(F(f)) && [5, 6].every(x => !a[S(x, R(f))]); add('develop', `develops ${your} ${N[p]}${castles ? ' and makes castling possible' : c.length ? ` towards ${join(c.slice(0, 2))}` : ''}`, castles ? 'develops a piece and prepares castling' : 'brings a new piece into play'); }
    if (p === 'r' || p === 'q' && light) {
      const l = file(a, F(t), me); if (p === 'r' && rel(t, me) === 6 && rel(f, me) < 6) add('seventh', `gets behind ${their} pawns on the ${rel(t, 'w') + 1}th rank`.replace('2th', '2nd'), `gets behind ${their} pawns`);
      if (l && t[0] !== f[0]) add('file', `takes the ${l} ${t[0]}-file`, 'puts a rook on a file where it can work'); else if (p === 'r' && t[0] !== f[0] && all(a, me, 'r').some(q => q !== t && q[0] === t[0])) add('file', `doubles the rooks on the ${t[0]}-file`, 'lets the rooks work together');
    }
    if (p === 'n' && safe && rel(t, me) >= 3 && rel(t, me) <= 5 && F(t) > 0 && F(t) < 7 && !all(a, foe, 'p').some(q => Math.abs(F(q) - F(t)) === 1 && rel(q, foe) < rel(t, foe))) add('outpost', `settles on ${t}, where no pawn can chase it`, 'cannot be chased away by a pawn');
    if (p === 'k' && !inCheck) {
      if (light) { if (F(fk) === F(t) && Math.abs(R(fk) - R(t)) === 2 || R(fk) === R(t) && Math.abs(F(fk) - F(t)) === 2) add('opposition', 'faces the other king, so it has to give way', 'takes squares away from the other king'); const ps = [...all(a, 'w', 'p'), ...all(a, 'b', 'p')].filter(q => dist(q, t) < dist(q, f)).sort((x, y) => dist(x, t) - dist(y, t)); add('kactive', ps.length ? `brings the king closer to the pawn on ${ps[0]}` : 'brings the king into play', 'makes the king active'); }
      else { const lines = s => all(b, foe).filter(q => 'brq'.includes(b[q].p[1]) && (F(q) === F(s) && b[q].p[1] !== 'b' || Math.abs(F(q) - F(s)) === Math.abs(R(q) - R(s)) && b[q].p[1] !== 'r')).length; if (lines(f) > lines(t)) add('sidestep', `takes the king off a line that one of ${their} pieces controls`, 'takes the king out of a dangerous line'); else add('ksafe', 'puts the king on a safer square', 'makes the king safer'); }
    }
    const rg = ring(b, foe), aim = (x, s) => attacks(x, s).filter(q => rg.includes(q)).length;
    if (!light && 'nbrq'.includes(p) && aim(a, t) > aim(b, f) && aim(a, t) >= (p === 'q' ? 2 : 1) && safe) add('attack', `aims the ${N[p]} at ${their} king`, `brings a piece closer to ${their} king`);
    const xray = s => { const n = { ...a }; for (const q of all(a, me)) if (q !== t && q !== king(a, me)) delete n[q]; return attacks(n, t).includes(s); };
    if (!light && !victim && 'brq'.includes(p) && !out.length && xray(fk)) add('attack', `lines up with ${their} king`, `points towards ${their} king`);
    if (!victim && p !== 'k') {
      const key = all(b, me, 'p').filter(s => CENTRE.includes(s) && a[s] && s !== f && attackers(b, foe, s).length && now.includes(s) && !old.includes(s))[0]; if (key) add('support', `gives ${your} pawn on ${key} more support`, `supports ${your} centre`);
    }
    const nx = o.next;                                               // the point may only show on the next move
    if (nx && b[nx.slice(0, 2)] || nx?.slice(0, 2) === t) {
      const nf = nx.slice(0, 2), nt = nx.slice(2, 4);
      if (nf === t && 'nbrq'.includes(p) && !check && !victim) add('reroute', `gets within reach of ${nt}`, 'gets closer to its best square');
      else if (b[nf]?.p === me + 'p' && !b[nt] && nf !== f && (now.includes(nt) || p === 'p' && attacks(a, t).includes(nt))) add('prepare', `prepares the advance of the ${nf[0]}-pawn`, 'prepares a pawn advance');
      else if (b[nf]?.p === me + 'k' && Math.abs(F(nf) - F(nt)) === 2) add('king', 'gets ready to castle', 'gets the king ready to castle');
    }
    const freed = others.filter(s => 'bqr'.includes(b[s].p[1])).map(s => [s, free(a, s) - free(b, s)]).sort((x, y) => y[1] - x[1])[0];
    if (freed && freed[1] >= 3) add('clear', `opens the way for ${your} ${nm(freed[0])} on ${freed[0]}`, 'gives another piece more room');
    if (p === 'p' && !victim) {
      const mk = king(b, me), wing = F(t) < 3 ? 'on the queenside' : F(t) > 4 ? 'on the kingside' : 'in the centre';
      if (castled(b, me) && dist(mk, f) <= 1 && rel(t, me) === 2) add('luft', `gives the king some air${now.some(s => attackers(b, foe, s).length) ? ` and takes ${now.filter(s => attackers(b, foe, s).length)[0]} away from ${their} pieces` : ''}`, 'makes the king safer from surprises');
      const sup = now.find(s => a[s]?.p === me + 'p' && rel(s, me) >= 3); if (sup) add('support', `backs up ${your} pawn on ${sup}`, `supports ${your} pawns`);
      const tk = now.find(s => !a[s] && attackers(b, foe, s).some(q => 'nbq'.includes(b[q].p[1])));
      if (rel(t, me) >= 3) add('space', `takes space ${wing}`, 'takes more space'); else if (tk) add('restrict', `takes ${tk} away from ${their} pieces`, `takes a good square away from ${their} pieces`); else add('space', `gets ready to take space ${wing}`, 'prepares to take space');
    }
    if ('nbrq'.includes(p) && !victim) {
      const c = CENTRE.filter(s => now.includes(s) && !old.includes(s) && a[s]?.p[0] !== me), def = now.filter(s => a[s]?.p[0] === me && a[s].p[1] !== 'k' && !old.includes(s) && attackers(b, foe, s).length)[0];
      if (def) add('guard', `gives ${your} ${nm(def)} on ${def} more protection`, `reinforces one of ${your} own pieces or pawns`);
      const m = free(a, t) - free(b, f); if (m >= 2) add('improve', c.length ? `sees more of the board and controls ${join(c.slice(0, 2))}` : 'sees more of the board', 'has more squares'); else if (c.length) add('improve', `takes control of ${join(c.slice(0, 2))}`, 'controls more of the centre');
      const wp = weakPawns(a, foe).find(s => now.includes(s) && !old.includes(s)); if (wp) add('target', `puts pressure on ${their} weak pawn on ${wp}`, `puts pressure on one of ${their} weak pawns`);
    }
    if (!out.length) add('improve', p === 'k' ? 'moves the king to a calmer square' : `keeps the ${N[p]} out of the way of ${your} other pieces`, 'keeps your pieces flexible');
    return out;
  }
  /* What is wrong with a move, in words that finish "It ...". Empty when nothing shows on the board. */
  function flaws(b, u, better, prev, took) {
    const f = u.slice(0, 2), t = u.slice(2, 4), me = b[f].p[0], foe = other(me), p = b[f].p[1], a = apply(b, u), out = [], got = b[t] ? V[b[t].p[1]] : 0, down = exch(a, t, foe) - got;
    if (p !== 'k' && down > 0) out.push(p === 'p' ? 'can be taken there' : V[p] - down > 0 && attackers(a, me, t).length ? 'can be taken there by something cheaper' : 'can simply be taken there');
    const left = all(b, me).filter(s => s !== f && a[s] && b[s].p[1] !== 'k' && exch(a, s, foe) > 0 && exch(b, s, foe) === 0).sort((x, y) => V[b[y].p[1]] - V[b[x].p[1]])[0]; if (left) out.push(`leaves your ${N[b[left].p[1]]} on ${left} without enough protection`);
    const still = !left && all(b, me).filter(s => s !== f && a[s] && b[s].p[1] !== 'k' && exch(a, s, foe) >= 2 && exch(b, s, foe) > 0).sort((x, y) => V[b[y].p[1]] - V[b[x].p[1]])[0]; if (still) out.push(`does nothing about your ${N[b[still].p[1]]} on ${still}, which is under attack`);
    if (took && prev && prev.slice(2, 4) !== t && exch(b, prev.slice(2, 4), me) > 0) out.push('does not take back');
    if (!out.length && 'nbrq'.includes(p) && !got && chase(a, t, foe)) out.push('can be chased away by a pawn there');
    const y = me === 'w' ? -1 : 1, bh = S(F(t), R(t) + y); if ('nbrq'.includes(p) && bh && a[bh]?.p === me + 'p' && rel(bh, me) === 1 && [2, 3, 4].includes(F(t))) out.push(`stands in the way of your ${t[0]}-pawn`);
    if (p === 'p' && castled(b, me) && dist(king(b, me), f) <= 1 && points(b) > 26 && !got) out.push('loosens the pawns in front of your king');
    const stuck = all(b, me).filter(s => s !== f && 'bqr'.includes(b[s].p[1]) && a[s] && free(b, s) - free(a, s) >= 3)[0]; if (stuck) out.push(`gets in the way of your ${N[b[stuck].p[1]]} on ${stuck}`);
    if (better && 'nbrq'.includes(p) && better.slice(0, 2) === f && free(apply(b, better), better.slice(2, 4)) - free(a, t) >= 3) out.push('has fewer squares there');
    const both = better && better !== u ? flaws(b, better, null, prev, took) : [];    // a flaw the best move shares explains nothing
    return out.filter(x => !both.includes(x)).slice(0, 2);
  }

  /* The plans one side has, strongest first: { key, w, text, inf }. text speaks to the player, inf finishes "Black would like to ...". */
  function plans(b, me, castle) {
    const foe = other(me), light = points(b) <= 26, out = [], add = (key, w, text, inf) => out.push({ key, w, text, inf }), nm = s => N[b[s].p[1]], on = s => `${nm(s)} on ${s}`, k = king(b, me), fk = king(b, foe), lead = count(b, me) - count(b, foe);
    const loose = all(b, me).filter(s => b[s].p[1] !== 'k' && exch(b, s, foe) > 0).sort((x, y) => exch(b, y, foe) - exch(b, x, foe)), win = all(b, foe).filter(s => b[s].p[1] !== 'k' && exch(b, s, me) > 0).sort((x, y) => exch(b, y, me) - exch(b, x, me));
    if (loose.length) add(b[loose[0]].p[1] === 'p' ? 'guard' : 'safety', 9, `Your ${on(loose[0])} is under attack. Move it, protect it, or answer with something bigger.`, `save the ${on(loose[0])}`);
    if (win.length) add('take', 8, C.take[2], `win your ${on(win[0])}`);
    const und = ['n', 'b'].flatMap(x => all(b, me, x).filter(s => home(b, s, me)));
    if (!light && castle && F(k) === 4) { const ready = [[5, 6], [1, 2, 3]].some(l => l.every(x => !b[S(x, R(k))])); add('king', ready ? 6 : 4.5, ready ? 'Your king is still in the centre, and the way to castle is free.' : 'Your king is still in the centre. Clear the way so that it can castle.', 'castle'); }
    if (und.length) add('develop', und.length > 1 ? 6 : 4.4, und.length > 2 ? `${und.length} of your knights and bishops are still at home. Get them out before you start anything.` : `Your ${join(und.map(on))} ${und.length > 1 ? 'have' : 'has'} not moved yet. ${und.length > 1 ? 'Find good squares for them.' : 'It could join in.'}`, und.length > 1 ? 'finish development' : `develop the ${on(und[0])}`);
    const br = breaks(b, me).filter(x => F(x.t) > 0 && F(x.t) < 7); if (br.length && !light) add('break', 4 + (br.some(x => CENTRE.includes(x.t)) ? 1 : 0), `Their pawn${br.length > 1 ? 's' : ''} on ${join(br.slice(0, 2).map(x => x.t))} can be challenged with a pawn. Ask whether your pieces are ready for open lines.`, `break against your pawn on ${br[0].t}`);
    const cont = all(b, me, 'p').filter(s => attacks(b, s).some(q => b[q]?.p === foe + 'p')); if (cont.length) add('lines', 4.2, 'Pawns are in contact. You can take, push past or keep the tension. Ask who benefits when lines open.', 'open lines with a pawn trade');
    const of = [...FILES].map((c, i) => [c, file(b, i, me)]).filter(x => x[1]), rk = all(b, me, 'r'); if (of.length && rk.length) { const fr = of.filter(x => !rk.some(r => r[0] === x[0])).sort((x, y) => (y[1] === 'open') - (x[1] === 'open')); if (fr.length) add('file', fr[0][1] === 'open' ? 4.3 : 3.3, `The ${fr[0][0]}-file is ${fr[0][1]}, and you have no rook on it yet.`, `use the ${fr[0][1]} ${fr[0][0]}-file`); }
    if (!light) {
      const rg = ring(b, foe), near = all(b, me).filter(s => 'nbrq'.includes(b[s].p[1]) && attacks(b, s).some(q => rg.includes(q))), sh = castled(b, foe) ? [-1, 0, 1].filter(d => { const x = F(fk) + d; return x >= 0 && x < 8 && !all(b, foe, 'p').some(q => F(q) === x); }).length : 0;
      if (near.length >= 2) add('attack', 2.5 + near.length * .8 + sh * .6, `${cap(['', '', 'two', 'three', 'four', 'five', 'six', 'seven'][near.length] || 'many')} of your pieces already point at the squares around their king${sh ? ', and its pawn cover has a hole' : ''}. Can another one join?`, 'attack your king');
      else if (!castled(b, foe) && F(fk) === 4 && castled(b, me)) add('lines', 4.6, 'Their king is still in the centre and yours is safe. Open lines help you now.', 'open lines against your king');
      if (castled(b, me) && castled(b, foe) && castled(b, me) !== castled(b, foe)) add('space', 4.8, 'The kings are on opposite sides, so your pawns on their king\'s side are free to run. Speed counts.', 'push pawns at your king');
    }
    const wk = weakPawns(b, foe).filter(s => file(b, F(s), me) || light || attackers(b, me, s).length); if (wk.length) add('target', attackers(b, me, wk[0]).length ? 3.8 : 3, `Their pawn on ${wk[0]} cannot be protected by another pawn. It is a target for your pieces.`, `put pressure on your pawn on ${wk[0]}`);
    const ps = all(b, me, 'p').filter(s => passed(b, s, me)).sort((x, y) => rel(y, me) - rel(x, me))[0], fp = all(b, foe, 'p').filter(s => passed(b, s, foe) && rel(s, foe) >= 3).sort((x, y) => rel(y, foe) - rel(x, foe))[0];
    if (ps) add('passer', light ? 5.5 : rel(ps, me) >= 4 ? 4.4 : 2.5, `Your pawn on ${ps} is a passed pawn. Support it and it ties their pieces down.`, `push the passed pawn on ${ps}`);
    if (fp) add('blockade', light ? 5.4 : 3.6 + (rel(fp, foe) >= 5 ? 2 : 0), `Their passed pawn on ${fp} is a danger. Keep a piece in front of it.`, `stop your passed pawn on ${fp}`);
    if (light && !all(b, foe, 'q').length) add('kactive', rel(k, me) < 3 ? 5.2 : 3.5, `Your king on ${k} is a fighting piece now. Which pawns could it reach?`, 'bring the king into play');
    if (lead >= 2) add('trade', 3.9, 'You are ahead in material, so every fair trade of pieces brings you closer to a win.', 'trade pieces');
    const lazy = all(b, me).filter(s => 'nbr'.includes(b[s].p[1]) && !home(b, s, me) && !(b[s].p[1] === 'r' && (und.length || F(k) === 4))).map(s => [s, free(b, s)]).sort((x, y) => x[1] - y[1])[0];
    if (lazy && lazy[1] <= 3) add('improve', 3.4 + (lazy[1] <= 1 ? .8 : 0), `Your ${on(lazy[0])} has only ${lazy[1] ? ['', 'one square', 'two squares', 'three squares'][lazy[1]] : 'no squares'} to go to. Think about a better place for it.`.replace('only no squares', 'no squares'), `find a better square for the ${on(lazy[0])}`);
    const ns = all(b, me, 'n'), holes = []; if (ns.length && !light) for (const c of 'cdef') for (const r of me === 'w' ? [4, 5] : [5, 4].map(x => 9 - x)) { const s = c + r; if (b[s]?.p[0] !== me && attackers(b, me, s).some(q => b[q].p[1] === 'p') && !all(b, foe, 'p').some(q => Math.abs(F(q) - F(s)) === 1 && rel(q, foe) < rel(s, foe))) holes.push(s); }
    if (holes.length) add('outpost', 4.1, `No enemy pawn can attack ${holes[0]} any more, and your own pawn covers it. That is a home for a knight.`, `put a knight on ${holes[0]}`);
    return out.sort((x, y) => y.w - x.w);
  }
  /* o: { cp: score for the player, good: moves close to the best, gap: what the next best costs, castle, foeCastle, best: { u, key, san } } -> html parts */
  function position(b, me, o) {
    const foe = other(me), Foe = foe === 'w' ? 'White' : 'Black', light = points(b) <= 26, pl = plans(b, me, o.castle), out = [];
    const hot = o.took && o.prev && exch(b, o.prev.slice(2, 4), me) > 0;     // in the middle of a trade the material count means nothing
    const good = c => {                                              // what speaks for a side
      const x = other(c), r = [], d = count(b, c) - count(b, x), mv = z => all(b, z).filter(s => 'nbrq'.includes(b[s].p[1])).reduce((n, s) => n + free(b, s), 0), un = z => ['n', 'b'].flatMap(t => all(b, z, t).filter(s => home(b, s, z))).length;
      if (d > 0 && !hot) r.push(d === 1 ? 'an extra pawn' : 'more material'); if (!light && castled(b, c) && !castled(b, x)) r.push('the safer king'); if (un(x) - un(c) >= 2 && !light) r.push('a lead in development'); if (mv(c) - mv(x) >= 7) r.push('more active pieces');
      const ps = all(b, c, 'p').filter(s => passed(b, s, c) && rel(s, c) >= 4); if (ps.length) r.push(`a passed pawn on ${ps[0]}`); if (all(b, c, 'b').length === 2 && all(b, x, 'b').length < 2) r.push('the bishop pair');
      const sp = z => all(b, z, 'p').filter(s => rel(s, z) >= 3 && F(s) > 1 && F(s) < 6).length; if (sp(c) - sp(x) >= 2 && !light) r.push('more space'); if (weakPawns(b, x).length - weakPawns(b, c).length >= 2) r.push('the healthier pawns'); return r.slice(0, 2);
    };
    const m = good(me), t = good(foe), e = o.cp, w = e == null ? '' : e > 600 ? 'You are winning' : e > 200 ? 'You are clearly better' : e > 60 ? 'You are a little better' : e >= -60 ? 'The position is about level' : e >= -200 ? 'You are a little worse' : e >= -600 ? 'You are clearly worse' : 'You are in serious trouble';
    const yo = m.length ? `you have ${join(m)}` : '', th = t.length ? `${Foe} has ${join(t)}` : '';
    let s = w; if (w) s += e > 60 ? (yo ? `: ${yo}.` : '.') + (th ? ` ${th}.` : '') : e < -60 ? (th ? `: ${th}.` : '.') + (yo ? ` ${cap(yo)}.` : '') : (yo && th ? `: ${yo}, ${th}.` : yo || th ? `, although ${yo || th}.` : '.'); else s = [yo, th].filter(Boolean).map(x => cap(x) + '.').join(' ');
    out.push(s);
    const hide = x => o.best && (x.includes(' ' + o.best.u.slice(2, 4)) || x.includes(o.best.san)), pick = [];
    const line = x => ({ key: x.key, text: hide(x.text) ? C[x.key][2] : x.text });
    if (o.best) { const x = pl.find(x => x.key === o.best.key); pick.push(x ? line(x) : { key: o.best.key, text: C[o.best.key][2] }); }
    for (const x of pl) if (pick.length < 3 && !pick.some(y => y.key === x.key)) pick.push(line(x));
    const slow = all(b, me).filter(s => 'nbrq'.includes(b[s].p[1])).sort((x, y) => free(b, x) - free(b, y))[0], more = [slow && !pick.some(y => y.key === 'improve') && { key: 'improve', text: `Your ${N[b[slow].p[1]]} on ${slow} sees the fewest squares of all your pieces. Could it do more somewhere else?` }, { key: 'restrict', text: 'Ask what they want to do next. A small move that prevents it can be the strongest plan.' }].filter(Boolean);
    for (const x of more) if (pick.length < 2 && !pick.some(y => y.key === x.key)) pick.push(line(x));
    const seed = Object.keys(b).join('').length + F(king(b, me)) + (o.best ? o.best.u.charCodeAt(0) + o.best.u.charCodeAt(3) : 0); for (let i = 0; i < seed % 3; i++) pick.push(pick.shift());     // the right one is not always first
    const fw = plans(b, foe, o.foeCastle).filter(x => !['safety', 'guard'].includes(x.key))[0], kind = o.good == null ? '' : o.good === 1 && o.gap >= 12 ? 'Only one move really works here, so calculate it through.' : o.good <= 3 ? 'Only a few moves keep the balance. Compare your candidates.'.replace('keep the balance', e > 60 ? 'keep your advantage' : 'hold up') : 'Several moves are fine, so choose by plan.';
    return { state: s, plans: pick, foe: fw ? `${Foe} would like to ${fw.inf}.` : '', kind };
  }
  const name = k => C[k][0], hint = k => C[k][1], rule = k => C[k][3];
  return { feats, flaws, position, loose: k => ['take', 'recapture', 'trade', 'fork', 'pin', 'mate', 'tempo', 'kick', 'check', 'guard', 'safety', 'passer', 'attack', 'sac', 'lines', 'target', 'break', 'file', 'seventh', 'outpost', 'blockade', 'develop', 'king', 'endcheck'].includes(k), plans, name, hint, rule, apply, exch, keys: Object.keys(C) };
})();
if (typeof module !== 'undefined') module.exports = Insight;
