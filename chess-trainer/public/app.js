'use strict';
/* Data, made by tools/build.py: data/index.json lists the positions, data/trees-N.json holds their move trees. A node is
   { m:'uci,san,score,status,enemyReply;...', c:why the main move, h:[subtle hint, clearer hint], w:{uci:why this alternative},
     n:{ uci:[replyUci, replySan, nextNode, why the reply] }, e:[White's plan, Black's plan] once a side line is over }
   status: m = main move, a = also great (playable on), g = also good (no line of its own), k = playable, x = mistake, b = blunder */
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const CATS = {
  opening: ['Openings', 'Play the opening', 'Find the right developing moves. Your opponent answers with common replies.'],
  transform: ['Transform', 'Make something of this position', 'The opening is over and you are equal or slightly better. Find the plan.'],
  defense: ['Defend', 'Handle the attack', 'Your opponent is coming at you. Find the moves that hold and hit back.'],
  endgame: ['Endgames', 'Play the ending', 'Find the moves that keep the win or save the draw.'],
  threat: ['Spot threats', 'What does your opponent want?', 'You overlooked a threat here in your own game. Find it first, then answer it.'],
  win: ['Win it', 'Win this won position', 'You were winning here in your own game. Play it out against the engine.'],
};
const MINE = ["King's Indian Defense", "Queen's Gambit Declined", 'Sicilian Defense', 'Four Knights', 'Caro-Kann', 'Scandinavian', 'French Defense', "King's Indian Attack", 'Modern Defense', "Owen's Defense", "Queen's Gambit"];
const CYCLE = ['win', 'threat', 'opening', 'transform', 'defense', 'endgame'];

/* ---------- saved progress: this browser, plus the viewer's own private record when the page offers one ---------- */
const KEY = 'chess-trainer-v1';
let S = { mode: 'all', fam: '', side: '', ends: true, sound: true, eng: true, co: { key: 'sic', how: 'learn' }, turn: 0, streak: 0, best: 0, rec: {}, streakT: 0 };   // streakT: when a position was last finished
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch {}
let cloud = null, timer = 0, timeDoc = null;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {}
  if (cloud) { clearTimeout(timer); timer = setTimeout(push, 1500); }
}
let pushing = false;
async function push() {
  if (pushing) { timer = setTimeout(push, 1500); return; }
  pushing = true;
  try { await cloud.set({ rec: S.rec, streak: S.streak, best: S.best, streakT: S.streakT || 0, con: S.con || {} }); } catch {}
  pushing = false;
}
async function connect() {
  try {
    if (!window.claude?.use) return;
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
    if (!db || !user) return;
    const mine = 'data/users/' + await user.id(); timeDoc = db.doc(mine + '/time'); syncTime();
    const doc = db.doc(mine + '/progress'), snap = await doc.get();
    if (snap.metadata?.fromCache) return;
    if (snap.exists) {
      const d = snap.data();
      for (const [id, r] of Object.entries(d.rec || {})) if (!S.rec[id] || S.rec[id].t < r.t) S.rec[id] = { ...r };
      S.con ||= {}; for (const [k, c] of Object.entries(d.con || {})) if (!S.con[k] || S.con[k].n < c.n) S.con[k] = { ...c };
      if ((d.streakT || 0) > (S.streakT || 0)) { S.streak = d.streak || 0; S.streakT = d.streakT; }
      S.best = Math.max(S.best, d.best || 0);
    }
    cloud = doc; save(); stats();
  } catch {}
}

/* ---------- board ---------- */
const board = $('board');
let flip = false, els = new Map(), marks = [], G = null, all = [], nextId = 1;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const xy = sq => { const f = sq.charCodeAt(0) - 97, r = 8 - sq[1]; return flip ? [7 - f, 7 - r] : [f, r]; };
const put = (el, x, y) => { el.style.transform = `translate(${x * 100}%,${y * 100}%)`; };
function fromFen(fen) {
  const m = {}; let r = 8, f = 0;
  for (const c of fen.split(' ')[0]) {
    if (c === '/') { r--; f = 0; } else if (c > '0' && c < '9') f += +c;
    else { m['abcdefgh'[f++] + r] = { p: (c < 'a' ? 'w' : 'b') + c.toLowerCase(), id: nextId++ }; }
  }
  return m;
}
function play(map, uci) {
  const m = { ...map }, a = uci.slice(0, 2), b = uci.slice(2, 4), pc = m[a];
  if (pc.p[1] === 'p' && a[0] !== b[0] && !m[b]) delete m[b[0] + a[1]];
  if (pc.p[1] === 'k' && a[0] === 'e' && 'gc'.includes(b[0])) {
    const rf = (b[0] === 'g' ? 'h' : 'a') + a[1], rt = (b[0] === 'g' ? 'f' : 'd') + a[1];
    if (Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) === 2) { m[rt] = m[rf]; delete m[rf]; }
  }
  delete m[a];
  m[b] = uci[4] ? { p: pc.p[0] + uci[4], id: pc.id } : pc;
  return m;
}
function draw(map, last) {
  const live = new Set();
  for (const [sq, pc] of Object.entries(map)) {
    let el = els.get(pc.id); live.add(pc.id);
    if (!el) { el = document.createElement('div'); el.className = 'pc'; els.set(pc.id, el); board.append(el); put(el, ...xy(sq)); }
    if (el.dataset.p !== pc.p) { el.dataset.p = pc.p; el.innerHTML = `<svg viewBox="0 0 45 45">${PIECES[pc.p]}</svg>`; }
    put(el, ...xy(sq));
  }
  for (const [id, el] of els) if (!live.has(id)) { el.remove(); els.delete(id); }
  unmark(); if (last) for (const s of last) mark(s, 'last', true);
}
function mark(sq, cls, under) {
  const d = document.createElement('div'); d.className = (cls.startsWith('dot') ? '' : 'sq ') + cls; put(d, ...xy(sq));
  under ? board.prepend(d) : board.append(d); marks.push(d);
}
function unmark(cls) { marks = marks.filter(d => { if (!cls ? true : cls === 'arrows' && d.classList.contains('own') ? false : d.classList.contains(cls)) { d.remove(); return false; } return true; }); }
function arrow(uci, color) {
  const [a, b] = [xy(uci.slice(0, 2)), xy(uci.slice(2, 4))].map(p => p.map(v => v + .5)), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
  const e = [b[0] - ux * .42, b[1] - uy * .42], w = .24;
  const d = document.createElement('div'); d.innerHTML = `<svg class="arrows" viewBox="0 0 8 8" opacity=".85"><path d="M${a}L${e}" stroke="${color}" stroke-width=".17" stroke-linecap="round"/><path d="M${b[0] - ux * .05},${b[1] - uy * .05}L${e[0] - uy * w},${e[1] + ux * w}L${e[0] + uy * w},${e[1] - ux * w}Z" fill="${color}"/></svg>`;
  const s = d.firstChild; board.append(s); marks.push(s);
}
const BADGE = { best: ['★', '#81b64c'], great: ['!', '#749bbf'], good: ['✓', '#95b776'], inacc: ['?!', '#f7c631'], mistake: ['?', '#ffa459'], blunder: ['??', '#fa412d'] };
const KIND = { m: 'best', a: 'great', g: 'good', k: 'inacc', x: 'mistake', b: 'blunder' };
function badge(sq, kind) {
  const [t, c] = BADGE[kind], [x, y] = xy(sq), d = document.createElement('div'); d.className = 'badge'; d.textContent = t; d.style.background = c;
  d.style.left = `${Math.min(x * 12.5 + 9.6, 94.6)}%`; d.style.top = `${Math.max(y * 12.5 - 2.4, .4)}%`; board.append(d); marks.push(d);
}
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }, FULL = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const strip = {};
function strips(map) {
  const n = { w: {}, b: {} }; let diff = 0;
  for (const { p } of Object.values(map)) { n[p[0]][p[1]] = (n[p[0]][p[1]] || 0) + 1; diff += (p[0] === 'w' ? 1 : -1) * VAL[p[1]]; }
  for (const c of 'wb') {
    const foe = c === 'w' ? 'b' : 'w', el = $((c === 'w') === flip ? 'top' : 'bottom'), up = c === 'w' ? diff : -diff;
    const took = G?.p.fen ? '' : 'pnbrq'.split('').map(k => { const x = Math.max(0, FULL[k] - (n[foe][k] || 0)); return x ? `<span>${`<svg viewBox="0 0 45 45">${PIECES[foe + k]}</svg>`.repeat(x)}</span>` : ''; }).join('');
    const html = `<i class="chip ${c}"></i><b>${c === 'w' ? 'White' : 'Black'}${G?.p.side === c ? ' (you)' : ''}</b>${took}${up > 0 ? `<em>+${up}</em>` : ''}`;
    if (strip[el.id] !== html) el.innerHTML = strip[el.id] = html;
  }
}
function coords() {
  board.querySelectorAll('.co').forEach(e => e.remove());
  for (let i = 0; i < 8; i++) {
    const f = document.createElement('span'), r = document.createElement('span');
    f.className = 'co ' + (i % 2 ? 'on-l' : 'on-d'); f.textContent = 'abcdefgh'[flip ? 7 - i : i]; f.style.cssText = `left:auto;top:auto;bottom:0;right:${(7 - i) * 12.5}%`;
    r.className = 'co ' + (i % 2 ? 'on-d' : 'on-l'); r.textContent = flip ? i + 1 : 8 - i; r.style.cssText = `top:${i * 12.5}%`;
    board.append(f, r);
  }
}
let audio, noise;
function click(kind = 'move') {                                     // wooden taps: a short filtered noise burst over a low knock
  if (!S.sound) return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (!noise) { noise = audio.createBuffer(1, audio.sampleRate * .1, audio.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const now = audio.currentTime, env = (v, at, len) => { const g = audio.createGain(); g.gain.setValueAtTime(v, now + at); g.gain.exponentialRampToValueAtTime(.001, now + at + len); g.connect(audio.destination); return g; };
    const tone = (f, len, v, at = 0, type = 'sine') => { const o = audio.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, now + at); if (f < 400) o.frequency.exponentialRampToValueAtTime(f * .6, now + at + len); o.connect(env(v, at, len)); o.start(now + at); o.stop(now + at + len); };
    const knock = (at, f, v, len = .05) => { const s = audio.createBufferSource(), b = audio.createBiquadFilter(); s.buffer = noise; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 1.4; s.connect(b).connect(env(v, at, len)); s.start(now + at); s.stop(now + at + len); tone(210, .06, v * .55, at); };
    if (kind === 'bad') tone(170, .2, .22, 0, 'triangle'); else if (kind === 'done') { tone(523, .18, .12, 0, 'triangle'); tone(784, .3, .12, .12, 'triangle'); }
    else if (kind === 'take') { knock(0, 2600, .75, .04); knock(.045, 1500, .55); } else if (kind === 'castle') { knock(0, 1700, .5); knock(.12, 1500, .5); }
    else if (kind === 'check') { knock(0, 2100, .6); tone(880, .09, .06, .02, 'triangle'); } else knock(0, 1700, .55);
  } catch {}
}
const heard = san => { if (G.heard) G.heard = false; else sound(san); };                    // a move already heard while the engine was judging it
const sound = san => click(/[+#]/.test(san) ? 'check' : san.includes('x') ? 'take' : san[0] === 'O' ? 'castle' : 'move');

/* ---------- a round ---------- */
const tenth = cp => { const x = Math.round(cp / 10) / 10; return (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(1); };
const score = cp => Math.abs(cp) > 9000 ? (cp > 0 ? 'mate for you' : 'mate against you') : tenth(cp);
const more = () => { const t = $('text'); t.classList.toggle('more', t.scrollHeight - t.clientHeight - t.scrollTop > 6); };   // fade the lower edge while there is more to read
const say = html => { if (G) G.msg = html; tell(html); };
/* What just happened goes into the coach's bubble at the top, the rest into the text. The parts for the bubble carry the class talk. */
function tell(html) {
  const t = document.createElement('template'); t.innerHTML = html; const l = [...t.content.children].filter(e => e.classList.contains('talk')); l.forEach(e => e.remove());
  if (!l.length) { const p = document.createElement('p'); p.innerHTML = lead(); l.push(p); }
  const b = $('bubble'), was = b.textContent; b.className = ''; b.replaceChildren(...l); fit(); $('say').replaceChildren(t.content); $('text').scrollTop = 0; requestAnimationFrame(more);
  if (b.textContent !== was && !calm.matches) b.animate?.([{ transform: 'scale(.97)', opacity: .5 }, { transform: 'none', opacity: 1 }], 150);
}
const calm = matchMedia('(prefers-reduced-motion:reduce)'), fit = () => { const b = $('bubble'); b.classList.remove('small'); if (b.scrollHeight > b.clientHeight + 1) b.classList.add('small'); };   // the bubble keeps its size, so the board never moves
addEventListener('resize', () => fit());
function lead() {                                                    // when nothing has happened yet
  if (!G) return ''; const me = called(G.p.side), foe = called(foeOf(G.p)), h = G.hist[G.view];
  if (G.view < G.hist.length - 1) return h.uci ? `<b>${esc(h.san)}</b> was played on the way to this position.` : '<b>The start.</b> Step forward to see how the position came about.';
  return G.done ? '<b>This one is finished.</b> Press Next when you are ready.' : G.ask ? `<b>What does ${foe} want to do?</b> Make that move with ${foe}'s pieces.` : G.win ? `<b>You are ${me} and winning.</b> Bring it home.` : G.free ? `<b>Your move as ${me}.</b>` : `<b>You are ${me}.</b> What would you play here?`;
}
const RATED = { best: 'is the best move', great: 'is a great move', good: 'is a good move', inacc: 'is playable', mistake: 'is a mistake', blunder: 'is a blunder' };
const verdict = (kind, san, cp, text) => `<div class="talk"><p class="head"><i class="tag" style="background:${BADGE[kind][1]}">${BADGE[kind][0]}</i><b>${esc(san)} ${RATED[kind]}</b>${cp == null ? '' : `<span>${score(cp)}</span>`}</p><p>${text}</p></div>`;
$('text').addEventListener('scroll', more, { passive: true }); addEventListener('resize', more);
const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const row = (side, san, why) => `<p class="mv talk"><i class="chip ${side}"></i><span><b>${esc(san)}</b> ${esc(why)}</span></p>`;
const recall = h => h.kind ? verdict(h.kind, h.san, h.cp == null ? null : white(h.cp), esc(h.why)) : row(h.side, h.san, h.why);
const foeOf = p => p.side === 'w' ? 'b' : 'w', called = c => c === 'w' ? 'White' : 'Black';
const pair = (xs, cls = '') => ['w', 'b'].map((c, i) => xs[i] ? `<p class="mv ${cls}"><i class="chip ${c}"></i><span>${xs[i]}</span></p>` : '').join('');
const brief = (p, plans = '') => p.cat === 'coach' ? coachBrief() : p.cat === 'threat' ? `<p>${esc(p.intro)}</p><h3>${G.ask || !G.s0 ? 'First' : 'Now'}</h3><p>${G.ask || !G.s0 ? `Imagine it is ${called(foeOf(p))}'s turn. What would ${called(foeOf(p))} play? Make that move on the board with ${called(foeOf(p))}'s pieces. After that you find your answer.` : `Find your best move. The threat is <b>${esc(p.th[0][1])}</b>.`}</p>` : p.cat === 'win' ? `<h3>What you have</h3><p>${esc(p.have)} The engine says ${score(p.a)}.</p><h3>How to win it</h3><p>${esc(p.how)}</p><p>Play against the engine until the win is safe: ${score(goal(p))} on two turns in a row, or mate. The bar above fills as you get closer.</p>` : `<h3>The bigger picture</h3><p>${esc(p.big)}</p><h3>Right now</h3><p>${esc(p.intro)}</p>` + pair(p.aims.map(esc)) + plans + (p.op[0] ? `<h3>Openings played</h3><div class="ops">${pair(p.op.map(x => `<b>${esc(x)}</b>`))}</div>` : '');
const depth = n => { let k = 0; while (n) { k++; const m = open(n).m.find(x => x[3] === 'm'), y = n.n?.[m[0]]; n = y && (Array.isArray(y[0]) ? y[0][2] : y[2]); } return k; };
function open(n) { if (typeof n.m === 'string') n.m = n.m.split(';').map(x => { const a = x.split(','); a[2] = +a[2]; return a; }); return n; }
const parts = {};
const part = k => parts[k] ||= fetch(`data/trees-${k}.json`).then(r => { if (!r.ok) throw 0; return r.json(); });
const book = async key => books[key] ||= await fetch(`data/coach-${key}.json`).then(r => { if (!r.ok) throw 0; return r.json(); });
async function tree(p) {
  part(p.part);
  try { return (await parts[p.part])[p.id]; } catch (e) { delete parts[p.part]; throw e; }
}
/* ---------- concepts: what the position asks for, what a move achieves and what it misses (texts from insight.js) ---------- */
const uciOf = m => m.from + m.to + (m.promotion || '');
function ctx() {                                                     // everything the texts need about the position on the board, before a move
  const n = G.node; if (n.ix) return n.ix;
  const b = cur().map, me = G.p.side, r = game().fen().split(' ')[2], has = c => (c === 'w' ? /[KQ]/ : /[kq]/).test(r), o = { prev: cur().uci, took: took(), castle: has(me) }, main = mainOf(n), x = { b, me, o, foeCastle: has(foeOf(G.p)) };
  if (!main) return x;
  let y = n.n?.[main[0]]; if (y && Array.isArray(y[0])) y = y[0]; o.next = y ? mainOf(open(y[2]))?.[0] : n.lines?.[0].pv[2]; o.mate = main[1].endsWith('#');
  const ls = n.m.filter(m => m[3]).map(m => winp(bestOf(n)) - winp(m[2])).sort((p, q) => p - q);
  return n.ix = { ...x, main, best: Insight.feats(b, main[0], o), cp: bestOf(n), good: ls.filter(l => l <= 6).length, gap: ls[1] ?? 99 };
}
function plansHtml(full = true) {                                    // shown before every move: who is better and why, and which plans to weigh. Never the move.
  const x = ctx(), p = Insight.position(x.b, x.me, { ...x.o, cp: x.cp, good: x.good, gap: x.gap, foeCastle: x.foeCastle, best: x.main && { u: x.main[0], san: x.main[1].replace(/[+#]/, ''), key: x.best[0].key } });
  return `<div class="plans">${full && p.state ? `<h3>The position</h3><p>${esc(p.state)} ${esc(p.foe)}</p>` : ''}<h3>Plans to weigh</h3><ul>${p.plans.map(q => `<li>${esc(q.text)}</li>`).join('')}</ul>${p.kind ? `<p>${esc(p.kind)}</p>` : ''}</div>`;
}
const spoils = (t, m) => new RegExp('(^|[^a-z])' + m[0].slice(2, 4) + '\\b').test(t) || t.includes(m[1].replace(/[+#]/, ''));
const gist = (x, clear) => { const f = x.best[0]; return clear && !spoils(f.does, x.main) ? f.does : f.vague; };
/* A nudge for a move that is not the main one: what it does, what it misses and what the right one achieves. */
function nudge(uci) {
  const x = ctx(), m = x.main[0], a = NAME[x.b[uci.slice(0, 2)].p[1]], b = NAME[x.b[m.slice(0, 2)].p[1]], again = G.tries++ > 0, bad = Insight.flaws(x.b, uci, m, x.o.prev, x.o.took), mine = Insight.feats(x.b, uci, { ...x.o, next: null }), aim = gist(x, again), but = bad.length ? ` From ${uci.slice(2, 4)} it ${bad.join('. It also ')}.`.replace(/ there\b/g, '') : '';
  if (uci.slice(0, 2) === m.slice(0, 2)) {                          // right piece, wrong square: name what only the right square does
    const has = mine.map(f => f.key), f = x.best.find(f => !has.includes(f.key) && f.key !== 'develop'), does = f && (again && !spoils(f.does, x.main) ? f.does : f.vague);
    return `${a === 'pawn' ? 'That is the right pawn to move' : `The ${a} is the right piece`}.${but} ${does ? `Look for a ${a === 'pawn' ? 'move with it that' : 'square from which it'} ${does}.` : a === 'king' ? 'Compare the squares: where is it safe, and where does it stay close to the pawns that matter?' : a === 'pawn' ? 'Compare one step with two, and pushing with taking.' : 'The idea is right too. Compare the squares: what does it attack, protect and control from each of them?'}`;
  }
  const own = !bad.length && mine[0].vague ? ` Your move ${mine[0].vague}.` : bad.length ? ` It ${bad.join('. It also ')}.` : '';
  if (a === b) return `A ${a} move makes sense, but look at another ${a}.${own} The better one ${aim}.`;
  if (mine[0].key === x.best[0].key && mine[0].key !== 'endcheck') return `The idea is right: ${Insight.name(mine[0].key).toLowerCase()}. ${bad.length ? `But your move has a flaw: it ${bad.join('. It also ')}. A` : 'But a'} different piece does it better.${again ? ` Look for a move that ${aim}.` : ''}`;
  return `${own.trim()} ${bad.length ? '' : 'That is a fair idea, but something matters more right now. '}${again ? `Look for a move that ${aim}.` : Insight.hint(x.best[0].key)}`.trim();
}
/* What the opponent's answer does to you, for a move that fails. */
function punish(uci, rep) {                                          // rep in notation, as the trees store it
  try { const g = game(), m = sanOf(g, uci), r = g.move(rep), f = Insight.feats(Insight.apply(cur().map, uci), uciOf(r), { say: 'foe', prev: uci, took: !!m.captured, mate: r.san.endsWith('#') })[0]; return Insight.loose(f.key) ? f.does : ''; } catch { return ''; }
}
/* After the right move: the concept with its rule, and why the move you tried, or a tempting one, is worse. Call it before the move is made. */
const heardOf = new Set();
function lesson(uci) {
  const x = ctx(), n = G.node, own = uci === x.main[0] ? x.best : Insight.feats(x.b, uci, x.o), k = own[0].key, foe = called(foeOf(G.p)); let t = '';
  const tried = G.tried && G.tried[0] !== uci ? G.tried : null, tempting = !tried && n.m.find(m => 'xb'.includes(m[3] || '-') && m[4] && m[2] > -1e8 && (x.b[m[0].slice(2, 4)] || /[+]/.test(m[1]) || m[0].slice(0, 2) === uci.slice(0, 2) || ['tempo', 'kick', 'attack', 'break', 'fork'].includes(Insight.feats(x.b, m[0], { ...x.o, next: null })[0].key)) && punish(m[0], m[4]));
  const w = tried || tempting; if (w) {
    const bad = Insight.flaws(x.b, w[0], uci, x.o.prev, x.o.took), hit = w[4] && punish(w[0], w[4]);
    t = `<p><b>Why not ${esc(w[1])}?</b> ${hit ? `${foe} answers ${esc(w[4])}, which ${esc(hit)}.` : bad.length ? `It ${esc(bad.join('. It also '))}.` : `It ${esc(Insight.feats(x.b, w[0], { ...x.o, next: null })[0].vague)}. The move you played does more: it ${esc(own.slice(0, 2).map(f => f.does).join(', and it '))}.`}</p>`;
  }
  const rule = G.stepMiss || !heardOf.has(k); heardOf.add(k); return `<p class="idea"><b>${esc(Insight.name(k))}.</b>${rule ? ' ' + esc(Insight.rule(k)) : ''}</p>` + t;
}
function learnedIdea(k, ok) { const c = (S.con ||= {})[k] ||= { n: 0, ok: 0 }; c.n++; if (ok) c.ok++; (G.ideas ||= []).push([k, ok]); }
const acts = list => { if (G) G.acts = list; buttons(list); };
const buttons = list => { const box = $('acts'); box.replaceChildren(...list.map(([t, f, cls]) => { const b = document.createElement('button'); b.textContent = t; b.onclick = f; if (cls) b.className = cls; return b; })); nextLabel(); };
const learning = () => G?.how === 'learn' && S.mode === 'coach';
function nextLabel() { const on = G && (G.done || G.free && !G.win && !G.trunk); $('next').textContent = learning() ? 'Next lesson' : on ? 'Next' : 'Skip'; $('next').className = on ? 'go' : ''; }      // always there, whatever the other buttons do
const top0 = () => { if (phone.matches && !full && scrollY) scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }); };       // back to the board on a phone
$('next').onclick = () => { top0(); if (G || S.mode === 'coach') learning() ? nextLesson() : next(); };
const cur = () => G.hist[G.hist.length - 1];
const mainOf = n => n.m.find(x => x[3] === 'm');

const white = cp => G.p.side === 'w' ? cp : -cp, bestOf = n => Math.max(...n.m.map(x => x[2]));

let opening = 0;
async function start(p) {
  if (p.cat === 'coach') return coachStart(G.how, G.replay(), G.lesson);
  clearTimeout(G?.tm); stopReplay(); engineOff(); const id = ++opening; if (G) G.wait = true;
  const w = p.cat === 'win'; let t; try { t = w ? { m: '' } : p.tree || await tree(p); } catch { t = null; }
  if (id !== opening) return;
  if (!t) { $('task').textContent = 'This position did not load'; say('<p class="talk">Check your connection and try again.</p>'); acts([['Try again', () => start(p), 'go']]); return; }
  els.forEach(e => e.remove()); els.clear(); unmark(); notes.length = 0;
  G = { p, node: w ? null : open(t), hist: [{ map: fromFen(p.fen || START), san: '' }], done: false, wait: true, step: 0, marks: [], miss: 0, stepMiss: false, hint: 0, tries: 0, pre: p.pre.length, view: 0, n: p.n, main: true };
  for (const [u, s] of p.pre) push1(u, s);
  cur().cp = white(w ? p.a : bestOf(G.node));
  flip = p.side === 'b'; coords();
  const c = CATS[p.cat];
  $('where').textContent = `${p.fam} · you are ${called(p.side)} · ${w ? 'from your game on ' + p.title.match(/, (.+?):/)[1] : p.n + (p.cat === 'threat' ? ' moves after the threat' : ' moves')}`;
  $('task').textContent = p.kind === 'you' && p.was && !w && p.cat !== 'threat' ? p.title.split(':')[0] : p.cat === 'opening' ? p.title.split(':')[0] : c[1];   // the rest of a title can give the idea away
  steps();
  const h = G.hist, back = h.length > 1 ? h.length - 2 : 0;       // show their last move arriving
  G.view = back; show(); acts([]);
  say(brief(p, w || p.cat === 'threat' ? '' : plansHtml(false)));
  G.tm = setTimeout(() => { G.view = h.length - 1; show(); if (back) sound(cur().san); w ? beginWin() : p.cat === 'threat' ? ask() : ready(); }, back ? 450 : 0);
  try { localStorage.setItem(KEY + '-now', p.id); } catch {}
}
function push1(uci, san, extra) { G.hist.push({ map: play(cur().map, uci), uci, san, ...extra }); }
function ready() { if (!G.ask) cur().at = state(); G.wait = false; G.peek = false; G.hint = G.tries = 0; panel(); G.stepMiss = false; idle(); }
function idle() { acts([['Hint', hint], [G.ask ? 'Show threat' : 'Show move', reveal], ...(!G.ask && turnAt(G.hist.length - 2) >= 0 ? [['Take back', takeBack]] : G.step || G.tries ? [['Summary', () => { if (!G.wait) { live(); say((G.ask ? '' : plansHtml()) + (G.free ? G.last : brief(G.p))); } }]] : []), G.win ? ['Give up', () => { G.fid++; winDone(false); }] : G.trunk && ['Main line', home]].filter(Boolean)); }
function show() {
  const h = G.hist[G.view]; draw(h.map, h.uci && [h.uci.slice(0, 2), h.uci.slice(2, 4)]); sel = null; list(); strips(h.map);
  if (h.kind) badge(h.uci.slice(2, 4), h.kind);
  const old = G.view < G.hist.length - 1;                          // looking back: show the reason for that move
  tell(old ? (h.why ? recall(h) : '') + (G.view >= G.pre || h.why ? brief(G.p) : '') : G.msg || '');
  $('first').disabled = $('prev').disabled = G.view === 0; $('last').disabled = $('fwd').disabled = G.view === G.hist.length - 1 && !G.kept;
  $('text').scrollTop = 0; panel();
  const v = G.view; if (old && !film && !G.wait && !G.ask) { const foe = game(v).turn() !== G.p.side; buttons([[foe ? `Move for ${called(foeOf(G.p))}` : 'Play from here', () => h.at ? rewind(v) : branch(v), 'go'], ['Back to the latest', live]]); G.off = true; } else if (G.off) { G.off = false; buttons(G.acts); }
}
function list() {
  const box = $('moves'); let no = +(G.p.fen || START).split(' ')[5], w = (G.p.fen || START).split(' ')[1] === 'w'; const out = [];
  G.hist.forEach((h, i) => {
    if (!i) return;
    let s = null; if (w || i === 1) { s = document.createElement('span'); s.textContent = no + (w ? '.' : '…'); }
    const b = document.createElement('button'); b.textContent = h.san; if (i <= G.pre) b.className = 'pre'; if (i === G.end + 1) b.classList.add('free');
    if (i === G.view) b.setAttribute('aria-current', 'true');
    b.onclick = () => go(i); if (s) { s.append(b); out.push(s, ' '); } else out.push(b, ' ');
    if (!w) no++; w = !w;
  });
  box.replaceChildren(...out);
  const c = box.querySelector('[aria-current]'); if (c) box.scrollTop = c.offsetTop - box.offsetTop - 50;
}
function steps() { const { n, marks } = G.trunk || G; $('steps').innerHTML = Array.from({ length: n }, (_, i) => `<i class="${marks[i] || ''}"></i>`).join(''); }      // your own line leaves the puzzle's progress as it was

async function tryMove(uci) {
  if (G.foe) return foeTry(uci);
  if (G.ask) return guess(uci);
  if (G.how === 'learn' && !G.free) return learnTry(uci);
  if (G.free && !await judge(uci)) return;
  const mv = G.node.m.find(x => x[0] === uci); if (!mv) return;
  const [, san, cp, st, rep] = mv, main = mainOf(G.node), last = !G.node.n, kind = KIND[st];
  const mine = (G.win ? G.hist.length - 1 === G.end : G.step === (G.s0 || 0)) && G.p.was === uci ? '<p>This is the move you played in your game.</p>' : '';
  unmark('hint'); unmark('arrows');
  if (st === 'm') return accept(mv, false);
  if (st === 'g' && last) return accept(mv, true);
  if (st === 'a') {
    const pref = cp > main[2] + 5, rank = G.node.m.filter(x => x[2] > cp).length + 1;
    return accept(mv, true, `<p>${pref ? `The engine likes it even a touch more than the main move (${score(cp)} against ${score(main[2])}).` : `It is ${rank <= 2 ? 'the second-best move' : 'one of the best moves'}: ${score(cp)}, against ${score(main[2])} for the main move.`} Take it back if you want to look for the main move.</p>`);
  }
  const clue = nudge(uci), soft = st === 'g' || st === 'k', ans = rep && answer(uci, rep); G.tried = mv;
  if (!soft) slip();
  G.wait = true; push1(uci, san); draw(cur().map, [uci.slice(0, 2), uci.slice(2, 4)]); strips(cur().map); badge(uci.slice(2, 4), kind); bar(white(cp));
  soft ? heard(san) : (G.heard = false, click('bad')); G.hist.pop();
  const best = score(Math.max(...G.node.m.map(x => x[2])));
  say(verdict(kind, san, cp, (st === 'g' ? 'This line goes another way.' : st === 'k' ? `There is something better (${best}). No penalty.` : `You go from ${best} to ${score(cp)}.`) + (ans ? ans.text : '')) + mine + `<p class="clue">${esc(clue)}</p>`);
  if (ans) G.tm = setTimeout(() => { if (!G.retry) return; unmark('badge'); draw(ans.map, [ans.u.slice(0, 2), ans.u.slice(2, 4)]); strips(ans.map); if (ans.u.slice(2, 4) !== uci.slice(2, 4)) badge(uci.slice(2, 4), kind); sound(ans.san); bar(white(cp)); }, 650);
  const undo = () => { clearTimeout(G.tm); G.retry = null; };
  G.retry = () => { undo(); G.wait = false; show(); idle(); say(`<p class="clue talk">${esc(clue)}</p>` + plansHtml()); };
  acts([['Try again', () => G.retry(), 'go'], st === 'g' ? ['Go on with the line', () => { undo(); accept(main, true); }] : ['Show move', () => { undo(); G.wait = false; show(); reveal(); }]]);
}
/* Spot threats: first show the opponent's idea by moving their piece, then the position is a normal puzzle. */
function ask() {
  const f = game().fen().split(' '); f[1] = foeOf(G.p); f[3] = '-'; const real = G.node;
  G.ask = real; G.n = G.p.n + 1; steps();
  G.node = { m: new Chess(f.join(' ')).moves({ verbose: true }).map(m => [m.from + m.to + (m.promotion || ''), m.san]) }; ready(); say(brief(G.p));
}
function guess(uci) {
  const hit = G.p.th.find(x => x[0] === uci), san = G.node.m.find(x => x[0] === uci)[1]; if (hit) return found(hit, true);
  const some = G.p.tg.includes(uci), who = called(foeOf(G.p)); if (!some) { G.miss++; G.stepMiss = true; click('bad'); }
  show(); idle(); say(`<p class="talk"><b>${esc(san)}</b> ${some ? 'would hurt too, but there is something stronger. No penalty.' : `is not the main worry. ${who} has something much stronger.`}</p><p class="clue talk">${esc(G.p.h[some ? 1 : 0])}</p>`);
}
function found(t, ok) {
  const p = G.p, who = called(foeOf(p)); G.node = G.ask; G.ask = null; G.s0 = G.step = 1; G.marks[0] = G.stepMiss ? 'miss' : 'ok'; G.hint = 0; G.stepMiss = false; cur().at = state(); steps(); if (ok) click('done');
  const go = p.line.length > 1 && t === p.th[0] ? ` It could go ${esc(p.line.join(' '))}, with you moving in between.` : '';
  G.msg = ''; show(); idle(); arrow(t[0], '#e0533d'); say(`<p class="talk"><b>${ok ? 'Yes,' : 'The threat is'} ${esc(t[1])}${ok ? ' is the threat' : ''}.</b> ${esc(t[2])}</p>${go && `<p>${go}</p>`}<p><b>Now it is your move.</b> Stop it, make it harmless or find something stronger.</p>` + plansHtml());
}
/* The opponent's answer to a move that is not kept: what it is, how the board looks after it and what it does. */
function answer(uci, rep) {
  try {
    const g = game(), m = sanOf(g, uci), b = play(cur().map, uci), has = (g.turn() === 'w' ? /[KQ]/ : /[kq]/).test(g.fen().split(' ')[2]), r = g.move(rep), u = uciOf(r), map = play(b, u), hurt = punish(uci, rep);
    const does = Explain.move(b, map, r, { to: uci.slice(2, 4), captured: !!m.captured }, has);
    return { u, san: r.san, map, plain: hurt ? hurt[0].toUpperCase() + hurt.slice(1) + '.' : does, text: ` ${called(foeOf(G.p))} answers <b>${esc(r.san)}</b>${hurt ? `, which ${esc(hurt)}` : ''}.${hurt ? '' : ' ' + esc(does)}` };
  } catch { return null; }
}
/* Going back: every position where it was your turn remembers its state in `at`, so you can play something else from there. */
const KEEP = ['node', 'step', 'free', 'done', 'win', 'main', 'end', 'last', 'n', 'foe', 'trunk'], state = () => Object.fromEntries(KEEP.map(k => [k, G[k]]));
const turnAt = v => { while (v >= 0 && !G.hist[v].at) v--; return v; };
const redo = () => !!G.trunk || G.hist.length - 1 < (G.seen || 0);                // a turn you already answered: practice, it changes nothing in your record
const slip = () => { if (!redo()) G.miss++; G.stepMiss = true; };
const photo = () => ({ ...state(), hist: G.hist.slice(), marks: G.marks.slice(), acts: G.acts, msg: G.msg });
function rewind(i) {
  if (i < 0 || G.wait) return; stopReplay(); clearTimeout(G.tm); G.fid = (G.fid || 0) + 1;
  const kept = G.trunk && !G.hist[i].at.trunk ? G.trunk : photo(); if (kept === G.trunk) G.kept = null;
  G.hist.length = i + 1; Object.assign(G, G.hist[i].at); G.tried = null; G.view = i; unmark('hint'); unmark('arrows'); G.kept ||= kept;
  if (G.win) { G.win = { safe: 0 }; meter(white(cur().cp ?? white(G.p.a))); } else { G.marks.length = Math.min(G.marks.length, G.step); steps(); }
  show(); say('<p class="talk"><b>Your move again.</b> Try something else. The forward arrow returns to the line you had.</p>' + plansHtml()); ready();
}
function unwind(k = G.kept) { if (!k || G.wait) return; stopReplay(); clearTimeout(G.tm); G.fid++; Object.assign(G, k); G.kept = null; G.view = G.hist.length - 1; unmark('hint'); unmark('arrows'); steps(); if (G.win) meter(white(cur().cp ?? white(G.p.a))); show(); acts(k.acts); say(k.msg); panel(); }
/* Your own line: from any earlier position you can move either side, the opponent too. It is judged live like Play on, counts for nothing,
   and G.trunk holds the line you left, so that you can return to it. */
function branch(i) {
  if (G.wait || G.ask) return false; stopReplay(); clearTimeout(G.tm); G.fid = (G.fid || 0) + 1; const t = G.trunk || photo(), a = turnAt(i), s = a < 0 ? 0 : (G.hist[a].at.step || 0) + (a < i ? 1 : 0), mine = game(i).turn() === G.p.side;
  G.hist = [...G.hist.slice(0, i), { ...G.hist[i], at: undefined }]; if (G.win || t.win) { G.marks = []; G.step = 0; } else { G.step = s; G.marks = G.marks.slice(0, s); }
  Object.assign(G, { trunk: t, free: true, done: false, win: null, foe: false, kept: null, tried: null, end: i, view: i, last: '' }); G.n = Math.max(1, G.step); steps(); unmark('hint'); unmark('arrows');
  if (mine) { G.msg = ''; show(); myTurn('<p class="talk"><b>Your own line.</b> Play any move. It does not count.</p>'); return true; }
  const who = called(foeOf(G.p)); G.foe = true; G.node = { m: game().moves({ verbose: true }).map(m => [m.from + m.to + (m.promotion || ''), m.san]) }; G.wait = false; show();
  acts([['Engine moves', () => { if (G.wait) return; live(); G.foe = false; acts([]); foeMove(''); }, 'go'], ['Main line', home]]); say(`<p class="talk"><b>You move for ${who} now.</b> Play any move with ${who}'s pieces, then answer it yourself. The engine judges your answer. None of this counts.</p>`); return true;
}
function home() { const t = G.trunk; if (!t || G.wait) return; G.trunk = null; unwind(t); if (G.how === 'learn' && !G.free && !G.done && G.node?.m?.length) arrow(mainOf(G.node)[0], '#ffaa00'); }
function foeTry(uci) {                                               // the move you chose for the opponent
  const i = G.hist.length - 1, t = G.trunk, was = t.hist[i + 1], side = foeOf(G.p), old = t.hist[i - 1]?.at, l = old?.node?.n?.[G.hist[i].uci], y = l && [].concat(Array.isArray(l[0]) ? l : [l]).find(x => x[0] === uci && x[2]), san = G.node.m.find(x => x[0] === uci)[1];
  if (t.hist[i] && was?.uci === uci && t.hist[i].uci === G.hist[i].uci) { home(); if (G.hist[i + 1]?.at && i + 1 < G.hist.length - 1) rewind(i + 1); return; }      // the move that was played: back to that line
  G.foe = false; if (y) {                                            // a reply the course knows: go on with its own texts
    Object.assign(G, { node: open(y[2]), free: false, kept: null }); push1(uci, san, { why: y[3], side, cp: white(bestOf(G.node)) }); G.view = i + 1; G.n = G.step + depth(G.node); steps(); show(); sound(san); say(row(side, san, y[3]) + plansHtml()); ready(); return;
  }
  const why = reason(uci); push1(uci, san, { why, side }); G.view = i + 1; show(); sound(san); const html = row(side, san, why); over() ? ended(html) : myTurn(html);
}
const takeBack = () => { if (G && !G.wait && !G.ask) rewind(turnAt(G.hist.length - 2)); };

function accept(mv, alt, note = '') {
  const [uci, san, cp, st, rep] = mv, node = G.node, again = redo(), kind = KIND[st], foe = foeOf(G.p);
  const live = G.free, why = live ? reason(uci) : st === 'm' ? node.c : node.w?.[uci] || 'About as strong as the main move here.', plans = node.e;
  if (st === 'a') G.main = false; const idea = lesson(uci); if (!G.trunk) G.seen = Math.max(G.seen || 0, G.hist.length); G.kept = null; const end = !live && !node.n?.[uci] && rep && answer(uci, rep), first = G.first ||= []; if (!live && !again) learnedIdea(ctx().best[0].key, !G.stepMiss); G.tried = null;
  G.wait = true; push1(uci, san, { kind, why, side: G.p.side, cp: white(cp) }); G.view = G.hist.length - 1; show(); heard(san);
  if (!G.win) G.marks[G.step] = again && first[G.step] || (first[G.step] = G.stepMiss ? 'miss' : alt ? 'alt' : 'ok'); G.step++;
  if (G.co && !again) learned(!G.stepMiss); const nx = G.co ? node.n?.[uci] && pickReply(node.n[uci]) : node.n?.[uci], html = verdict(kind, san, cp, esc(why)) + note + (G.bad && G.step === 1 ? `<p>That is what was wrong with ${esc(G.hist.at(-2).san)}.</p>` : '') + idea; if (!G.win) { G.n = G.step + (live ? 1 : nx ? depth(nx[2]) : 0); steps(); }
  say(html); acts([]);
  if (live) return played(html, cp);
  if (!nx) {                                                         // the last move gets its answer too
    if (G.co) seal(); if (!end) return finish(html, cp, plans);
    G.tm = setTimeout(() => { push1(end.u, end.san, { why: end.plain, side: foe, cp: white(cp) }); G.view = G.hist.length - 1; show(); sound(end.san); finish(html + row(foe, end.san, end.plain), cp, plans); }, 420); return;
  }
  G.tm = setTimeout(() => {
    G.node = open(nx[2]); push1(nx[0], nx[1], { why: nx[3], side: foe, cp: white(bestOf(G.node)) }); G.view = G.hist.length - 1; show(); sound(nx[1]);
    say(html + row(foe, nx[1], nx[3]) + (G.co ? chapterNews(nx) : '') + plansHtml()); ready();
  }, 420);
}
function finish(html, cp, plans) {
  if (G.trunk) { G.done = true; G.wait = false; G.last = ''; say(html + '<p><b>This line ends here.</b> Go back to the main line or play on.</p>'); endActs(); panel(); return; }
  G.done = true; G.wait = false; G.end = G.hist.length - 1; const p = G.p, clean = !G.miss; record(clean);
  $('task').textContent = p.title;
  const on = G.main && !p.next ? '' : G.main ? `<h3>What comes next</h3><p>${esc(p.next)}</p>` : plans ? `<h3>What comes next in this line</h3>${pair(plans.map(esc))}` : '';
  const miss = [...new Set((G.ideas || []).filter(x => !x[1]).map(x => x[0]))], got = [...new Set((G.ideas || []).map(x => x[0]).filter(k => !miss.includes(k)))], nm = l => l.map(k => Insight.name(k).toLowerCase()).join(', ');
  const ideas = got.length + miss.length ? `<h3>Concepts in this one</h3><p>${got.length ? `You found: ${esc(nm(got))}.` : ''}${miss.length ? ` Look at again: <b>${esc(nm(miss))}</b>. ${esc(Insight.rule(miss[0]))}` : ''}</p>` : '';
  G.last = `<p><b>${clean ? 'Solved without a mistake.' : `Finished with ${G.miss} ${G.miss === 1 ? 'miss' : 'misses'}. This one will come back soon.`}</b> You end at ${score(cp)}.</p>${on}${ideas}`
    + (p.plan ? `<h3>${G.main ? 'Remember' : 'The idea of the main line'}</h3><p>${esc(p.plan)}</p>` : '') + (p.note ? `<p>${esc(p.note)}</p>` : '');
  say(html + G.last); endActs(); panel();
}
const over = () => game().isGameOver();
function endActs() {
  acts([...(G.trunk ? [['Main line', home, 'go']] : []), ...(over() ? [] : [['Play on', playOn]]), ...(turnAt(G.hist.length - 2) >= 0 ? [['Take back', takeBack]] : []), ['Restart', () => start(G.p)]]);
  const a = document.createElement('a'); a.href = 'https://lichess.org/analysis/' + toFen(cur().map) + '_' + game().turn(); a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Lichess'; a.title = 'Analyse on Lichess'; $('acts').append(a);
}
function toFen(m) {
  return [8, 7, 6, 5, 4, 3, 2, 1].map(r => { let s = '', e = 0; for (const f of 'abcdefgh') { const q = m[f + r]; if (!q) { e++; continue; } if (e) s += e; e = 0; s += q.p[0] === 'w' ? q.p[1].toUpperCase() : q.p[1]; } return s + (e || ''); }).join('/');
}
async function hint() {
  if (G.foe || G.wait || G.done && !G.free) return; live(); if (G.ask) { const h = G.p.h[Math.min(G.hint++, 2)]; say(`<p class="clue talk">${esc(h || 'Look at the marked piece.')}</p>`); if (!h) mark(G.p.th[0][0].slice(0, 2), 'hint'); return; } if (G.free && !await thought()) return; const u = mainOf(G.node)[0]; G.hint++; unmark('hint');
  if (G.hint < 3) { say(`<p class="clue talk">${G.hint < 2 ? esc(Insight.hint(ctx().best[0].key)) : `Look for a move that ${esc(gist(ctx(), true))}.`}</p>` + plansHtml()); return; }
  mark(u.slice(0, 2), 'hint'); if (G.hint > 3) mark(u.slice(2, 4), 'hint');
  say((G.hint > 3 ? '<p class="talk">That piece goes to the marked square.</p>' : '<p class="talk">Look at the marked piece. Press Hint again to see where it goes.</p>') + plansHtml());
}
async function reveal() {
  if (G.foe || G.wait) return; live(); if (G.ask) { slip(); return found(G.p.th[0], false); } if (G.free && !await thought()) return; const m = mainOf(G.node); slip();
  unmark('hint'); arrow(m[0], '#ffaa00'); say(`<p class="talk">The move is <b>${esc(m[1])}</b>. ${G.free ? esc(reason(m[0])) + ' ' : ''}Play it on the board to go on.</p>` + plansHtml());
}
function live() { if (G.view !== G.hist.length - 1) { G.view = G.hist.length - 1; show(); } }

/* ---------- playing on after the end, against the engine in this page ---------- */
const { Chess } = window.ChessLib;
function game(i = G.hist.length - 1) {                               // the full game state after history entry i, with castling and en passant
  const h = G.hist[i]; if (h.fen) return new Chess(h.fen);
  let k = i; while (k && !G.hist[k].fen) k--;
  const g = new Chess(G.hist[k].fen || G.p.fen || START); while (k < i) { const u = G.hist[++k].uci; g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); G.hist[k].fen = g.fen(); }
  return g;
}
const winp = cp => 100 / (1 + Math.exp(-.00368208 * Math.max(-1500, Math.min(1500, cp))));
const sanOf = (g, u) => g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
const took = () => Object.keys(G.hist.at(-2)?.map || {}).length > Object.keys(cur().map).length;
function reason(uci) {                                               // why a move makes sense, read off the board. Call it before the move is made.
  const g = game(), b = cur(), has = (g.turn() === 'w' ? /[KQ]/ : /[kq]/).test(g.fen().split(' ')[2]), prev = b.uci && { to: b.uci.slice(2, 4), captured: took() };
  try { return Explain.move(b.map, play(b.map, uci), sanOf(g, uci), prev, has); } catch { return ''; }
}
const look = async (fen, o) => { const g = G; for (let i = 0; i < 4 && G === g; i++) { try { const x = await Engine.run(fen, o); if (x.length && !x.cut) return x; } catch { return []; } } return []; };   // a newer request can cut one short
function gone(html) { G.free = null; G.win = null; G.wait = false; G.done = true; document.body.classList.add('noeng'); G.last ||= ''; endActs(); say(html + G.last); }
async function booted() {                                            // true when the engine runs and the user is still here
  const g = G, id = G.fid; try { await Engine.boot(); } catch { if (G === g && g.fid === id) gone('<p><b>The engine could not start in this browser.</b> You can still play the position on with the Lichess link below.</p>'); return; }
  return G === g && g.fid === id;
}
async function playOn() {                                            // after a puzzle: the same game goes on, judged live instead of from the stored tree
  live(); G.free = true; G.fid = (G.fid || 0) + 1; G.wait = true; acts([]); const mine = game().turn() === G.p.side, t = mine ? `<p class="talk"><b>You play on from here.</b> Your move as ${called(G.p.side)}. Press Next whenever you want to move on.</p>` : `<p class="talk">${called(foeOf(G.p))} is thinking.</p>`; say(t);
  if (await booted()) mine ? myTurn(t) : foeMove('');
}
/* The opponent's moves come from rival.js: about as strong as an 1800 to 2000 player, with slips but without hanging pieces. */
async function foeMove(html) {
  const g = G, id = G.fid; G.wait = true; panel(); game();
  const t = performance.now(), xs = await look(cur().fen, { ms: 500, multipv: 8 });
  await new Promise(ok => setTimeout(ok, Math.max(0, 420 - performance.now() + t))); if (G !== g || g.fid !== id) return;
  if (!xs.length) return gone('<p>The engine stopped answering. You can play the position on with the Lichess link.</p>');
  const x = Rival.pick(xs, cur().fen), u = x.pv[0], why = reason(u), k = game(), side = k.turn(), san = sanOf(k, u).san;
  push1(u, san, { why, side, cp: white(-x.cp), fen: k.fen() }); G.view = G.hist.length - 1; show(); sound(san); html += row(side, san, why); if (G.win) meter(-x.cp);
  over() ? ended(html) : myTurn(html);
}
/* Your turn: every legal move can be picked up at once while the engine grades them in the same format as a stored node. */
function myTurn(html) {
  const g = game(), n = { m: g.moves({ verbose: true }).map(m => [m.from + m.to + (m.promotion || ''), m.san, -1e9]) }; G.node = n; const b = cur(); n.fen = b.fen;
  n.think = look(b.fen, { ms: 1200, multipv: 8 }).then(xs => {
    if (!xs.length) return false; n.lines = xs; const top = xs[0].pv[0];
    for (const x of xs) { const m = n.m.find(m => m[0] === x.pv[0]); if (m) rate(n, m, x.cp, x.pv[1]); }
    n.m.find(m => m[0] === top)[3] = 'm'; b.cp = white(xs[0].cp); if (G?.node === n && G.hist[G.view] === b) bar(b.cp); return true;
  });
  ready(); say((html || G.msg) + plansHtml());
}
function rate(n, m, cp, rep) {
  const best = n.lines[0].cp, loss = winp(best) - winp(cp = Math.min(cp, best)); m[2] = cp;
  m[3] = loss <= 2.5 || cp >= 500 && best - cp <= 300 || cp > 9000 ? 'a' : loss <= 6 || cp >= 400 && best >= 400 ? 'k' : loss < 20 ? 'x' : 'b';
  if (rep) try { const g = new Chess(n.fen); if (sanOf(g, m[0])) m[4] = sanOf(g, rep).san; } catch {}
}
async function thought() { const g = G, n = G.node, ok = await n.think; if (G !== g || G.node !== n || G.wait) return false; if (!ok) gone('<p>The engine stopped answering. You can play the position on with the Lichess link.</p>'); return ok; }
async function judge(uci) {
  const g = G, n = G.node, m = n.m.find(x => x[0] === uci), fen = cur().fen; if (!m) return false;
  unmark('hint'); unmark('arrows'); G.wait = true; document.querySelectorAll('#acts button').forEach(b => { b.disabled = true; }); G.fid++; const id = G.fid; push1(uci, m[1]); G.view = G.hist.length - 1; show(); sound(m[1]); G.heard = true;
  let ok = await n.think; if (G !== g || g.fid !== id) return false;
  if (ok && m[2] === -1e9) {                                        // not among the engine's first eight: look at it on its own
    const k = new Chess(fen); sanOf(k, uci); const [x] = await look(k.fen(), { ms: 500 }); if (G !== g || g.fid !== id) return false;
    G.hist.pop(); if (x) rate(n, m, -x.cp, x.pv[0]); else ok = false;
  } else G.hist.pop();
  G.view = G.hist.length - 1; list(); G.wait = false; if (!ok) { show(); gone('<p>The engine stopped answering. You can play the position on with the Lichess link.</p>'); }
  return ok;
}
function played(html, cp) {
  G.fid++; if (G.win && !over()) { meter(cp); G.win.safe = cp >= goal(G.p) ? G.win.safe + 1 : 0; if (G.win.safe >= 2 || cp > 9000 || G.hist.length - G.end > 60 && cp >= 300) return winDone(true, html, cp); }
  over() ? ended(html) : foeMove(html);
}
function ended(html) {
  const g = game(), mate = g.isCheckmate(), mine = mate && g.turn() !== G.p.side; if (G.win) return winDone(mine, html, mine ? 10000 : mate ? -10000 : 0);
  G.wait = false; G.free = null; G.done = true; click('done'); say(html + `<p class="talk"><b>${mate ? `Checkmate. ${mine ? 'You' : 'The engine'} won.` : g.isStalemate() ? 'Stalemate, a draw.' : 'The game is drawn.'}</b></p>`); endActs(); panel();
}

/* Win it: a position you were winning in your own game, played out until the win is safe. */
const goal = p => Math.max(700, p.a + 250);
function meter(cp) { const k = Math.max(0, Math.min(6, Math.floor((winp(cp) - 60) / (winp(goal(G.p)) - 60) * 6 + 1e-6))); G.marks = Array.from({ length: 6 }, (_, i) => i < k ? 'ok' : ''); G.n = 6; steps(); }
async function beginWin() {
  G.end = G.hist.length - 1; G.win = { safe: 0 }; G.free = true; G.fid = 1; G.last = brief(G.p); game(); meter(G.p.a); acts([]); panel();
  if (await booted()) myTurn(brief(G.p));
}
function record(clean) {
  if (G.counted) { click('done'); return; } G.counted = true;          // a second try after taking back is practice
  const id = G.p.id, r = S.rec[id] || { n: 0, ok: 0, run: 0 };
  r.n++; if (clean) { r.ok++; r.run++; S.streak++; } else { r.run = 0; S.streak = 0; }
  r.t = S.streakT = Date.now(); S.rec[id] = r; S.best = Math.max(S.best, S.streak); save(); stats(); click('done');
}
function winDone(ok, html = '', cp) {
  const p = G.p, moves = Math.ceil((G.hist.length - 1 - G.end) / 2), clean = ok && !G.miss; G.win = null; G.free = null; G.wait = false; G.done = true; live(); record(clean);
  $('task').textContent = p.title;
  const no = Math.floor(p.pre.length / 2) + 1, dot = p.side === 'w' ? '. ' : '… ';
  G.last = `<p><b>${ok ? `Won${cp > 9000 ? '' : ', the rest is easy'}. ${moves} ${moves === 1 ? 'move' : 'moves'}${G.miss ? ` and ${G.miss} ${G.miss === 1 ? 'slip' : 'slips'}` : ' without a slip'}.` : 'Not won this time.'}</b> ${clean ? '' : 'This one will come back soon.'}</p>`
    + `<h3>What happened in your game</h3><p>You played <b>${no}${dot}${esc(p.ps)}</b> and went from ${score(p.a)} to ${score(p.z)}${p.reply ? `. The answer was <b>${esc(p.reply)}</b>` : ''}. The game ended in a ${p.res === 'D' ? 'draw' : 'loss'}.</p><p>Strongest was <b>${no}${dot}${esc(p.best[0])}</b>${p.best[1] ? `, for example ${esc(p.best.slice(1).join(' '))}` : ''}.</p><h3>Remember</h3><p>${esc(p.how)}</p>`;
  say(html + G.last); endActs(); show(); panel();
}

/* ---------- full screen: evaluation bar and engine lines at the side ---------- */
let full = false, real = false, epoch = 0, wait = 0, told = 0;
const engineOff = () => { epoch++; clearTimeout(wait); try { Engine.stop(); } catch {} };
function bar(cp) {
  const el = $('bar'), w = cp === undefined ? 50 : Math.max(3, Math.min(97, winp(cp))); el.firstElementChild.style.height = w + '%'; el.classList.toggle('flip', flip);
  el.lastElementChild.textContent = cp === undefined ? '' : Math.abs(cp) > 9000 ? 'M' : Math.abs(cp) >= 1000 ? Math.round(Math.abs(cp) / 100) : (Math.abs(cp) / 100).toFixed(1); el.lastElementChild.className = cp < 0 ? 'neg' : '';
}
const said = cp => Math.abs(cp) > 9000 ? (cp > 0 ? 'M' : '−M') + (10000 - Math.abs(cp)) : tenth(cp);
function lines(h, xs) {
  const g0 = h.fen, sign = g0.split(' ')[1] === 'w' ? 1 : -1;
  $('lines').innerHTML = xs.slice(0, 3).map(x => {
    const g = new Chess(g0); let no = +g0.split(' ')[5], t = '';
    try { x.pv.slice(0, 9).forEach((u, i) => { const w = g.turn() === 'w', m = sanOf(g, u); t += (w ? no + '. ' : i ? '' : no + '… ') + m.san + ' '; if (!w) no++; }); } catch {}
    return `<li><b class="${x.cp * sign < 0 ? 'neg' : ''}">${said(x.cp * sign)}</b><span>${esc(t)}</span></li>`;
  }).join(''); $('deep').textContent = xs[0] ? 'depth ' + xs[0].depth : '';
}
/* The bar follows every position you look at. A position without a stored score gets a short look by the engine. */
const known = i => G.hist[i].cp ?? G.hist.slice(0, i).reverse().find(x => x.cp !== undefined)?.cp ?? G.hist.slice(i).find(x => x.cp !== undefined)?.cp;
async function measure(i) {
  const g = G, h = G.hist[i]; if (h.cp !== undefined || h.asked || G.wait && !film && !G.done) return; h.asked = true; let xs = [];
  try { const k = game(i); if (k.isGameOver()) { h.cp = k.isCheckmate() ? (k.turn() === 'w' ? -10000 : 10000) : 0; } else { if (G.free) { await G.node?.think; if (G !== g || G.wait) { h.asked = false; return; } } xs = await Engine.run(k.fen(), { ms: 180 }); if (xs.length && !xs.cut) h.cp = xs[0].cp * (k.turn() === 'w' ? 1 : -1); } } catch {}
  if (h.cp === undefined) h.asked = false; else if (G === g && G.hist[G.view] === h) bar(h.cp);
}
function panel() {
  if (!G) return; nextLabel(); bar(known(G.view)); clearTimeout(wait); const lined = full && S.eng; if (!lined) measure(G.view); if (!full) return; const h = G.hist[G.view], live = G.view === G.hist.length - 1, mine = live && !G.peek && (G.free || G.how !== 'learn') && (G.free ? !G.wait : !G.done), note = t => { $('lines').replaceChildren(); $('deep').textContent = ''; $('enote').textContent = t; };
  const id = ++epoch;
  $('eng').setAttribute('aria-checked', S.eng); $('peek').hidden = !(S.eng && mine) || G.wait && !G.free;
  if (!S.eng) return note('Engine is off.');
  if (mine) { measure(G.view); return note(G.free && !G.win ? 'Hidden while it is your move.' : 'Hidden while you solve. Showing counts as a miss.'); }
  if (G.free && G.wait && live) return note('Thinking.');
  game(G.view); h.fen ||= G.p.fen || START;
  if (new Chess(h.fen).isGameOver()) return note('The game is over here.');
  if (h.lines) { note(''); return lines(h, h.lines); }
  note('Thinking.');
  wait = setTimeout(async () => {
    const mineTurn = G.free && !G.wait && live, opts = { ms: 2500, multipv: 3, info: xs => { const t = performance.now(); if (id === epoch && xs.length && t - told > 200) { told = t; $('enote').textContent = ''; lines(h, xs); } } };
    let xs; try { xs = mineTurn ? (await G.node.think, G.node.lines || []) : await Engine.run(h.fen, opts); } catch { if (id === epoch) note('The engine could not start in this browser. The bar shows the stored scores.'); return; }
    if (id !== epoch) return; if (xs.length) { h.lines = xs; $('enote').textContent = ''; lines(h, xs); if (h.cp === undefined) { h.cp = xs[0].cp * (h.fen.split(' ')[1] === 'w' ? 1 : -1); bar(h.cp); } } else note('');
  }, 180);
}
$('eng').onclick = () => { S.eng = !S.eng; save(); if (!S.eng) engineOff(); panel(); };
$('peek').onclick = () => { if (!G || G.wait) return; G.peek = true; if (!G.free || G.win) slip(); panel(); };
function setFull(on) {
  if (full === on) return; full = on; document.body.classList.toggle('full', on); $('full').setAttribute('aria-pressed', on); $('full').querySelector('span').textContent = on ? 'Exit' : 'Full screen'; $('full').title = on ? 'Leave full screen' : 'Full screen';
  if (on) { try { document.documentElement.requestFullscreen?.().then(() => { real = true; }, () => {}); } catch {} }
  else { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); real = false; if (!G?.free) engineOff(); }
  place(); scrollTo(0, 0); panel(); fit();
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && real) setFull(false); });
$('full').onclick = () => setFull(!full);

/* ---------- replay: run through the moves on the board ---------- */
let film = 0;
function stopReplay() { clearInterval(film); film = 0; $('replay').setAttribute('aria-pressed', false); }
$('replay').onclick = () => {
  if (film) return stopReplay(); if (!G || G.wait && !G.done || G.hist.length < 2) return;
  G.view = G.hist.length - 1 > G.pre ? G.pre : 0; show(); $('replay').setAttribute('aria-pressed', true);     // before your first move it shows how the position came about
  film = setInterval(() => { if (G.view >= G.hist.length - 1) return stopReplay(); G.view++; show(); sound(G.hist[G.view].san); if (G.view >= G.hist.length - 1) stopReplay(); }, G.hist.length - 1 > G.pre ? 1100 : 600);
};

/* ---------- picking the next position ---------- */
function pool(cat) {
  return all.filter(p => p.cat === cat && (!S.side || p.side === S.side) &&
    (!S.fam || (S.fam === 'you' ? p.kind === 'you' : S.fam === 'mine' ? MINE.includes(p.fam) || cat === 'endgame' : p.fam === S.fam)));
}
function next() {
  if (S.mode === 'coach') return coachStart(S.co.how);
  let cats = S.mode === 'all' ? CYCLE.filter(c => (c !== 'endgame' || S.ends) && (c !== 'win' || !document.body.classList.contains('noeng'))) : [S.mode];
  cats = cats.filter(c => pool(c).length);
  if (!cats.length) { say('<p class="talk">No positions match those filters. Choose another opening or colour.</p>'); acts([['Show all openings', () => { S.fam = S.side = ''; $('fam').value = $('colour').value = ''; save(); next(); }, 'go']]); return; }
  const cat = cats[S.turn++ % cats.length], now = Date.now(), DAY = 864e5;
  let ps = pool(cat); if (ps.length > 1) ps = ps.filter(p => p !== G?.p);
  const w = ps.map(p => {
    const r = S.rec[p.id]; let v = ({ you: 5, main: 3 }[p.kind] || 1) * (MINE.includes(p.fam) ? 2 : 1);
    if (!r) return v * 4;
    const age = now - r.t, due = r.run ? DAY * 2 ** r.run : 6e5;    // missed: ten minutes. solved: 2, 4, 8... days
    return age > due ? v * (r.run ? 3 : 9) : v * .05 * (age / due + .01);
  });
  let x = Math.random() * w.reduce((a, b) => a + b, 0), i = 0; while (i < ps.length - 1 && (x -= w[i]) > 0) i++;
  save(); start(ps[i]);
}

/* ---------- openings coach: a repertoire tree where the opponent's replies branch ---------- */
let courses = [], books = {};
const keyOf = path => { let h = 5381; for (const c of path.join('')) h = (h * 33 ^ c.charCodeAt(0)) >>> 0; return 'c:' + h.toString(36); };       // one memory per decision
const replyNode = (list, u) => list?.find(y => y[0] === u);
function urgency(path) { const m = S.rec[keyOf(path)]; if (!m) return 2; const age = Date.now() - m.t; return m.run ? (age > 864e5 * 2 ** m.run ? 1.5 : .15) : age > 6e4 ? 5 : 1; }
function subtree(path, n, f) { f(path); for (const [u, l] of Object.entries(n.n || {})) for (const y of l) subtree([...path, u, y[0]], y[2], f); }
function pickReply(list) {                                           // common replies come up more, and so do lines you missed or have not seen
  const path = G.hist.slice(1).map(h => h.uci); if (G.script?.length) { const y = replyNode(list, G.script.shift()); if (y) return y; }
  if (list.some(y => y[5] !== 2)) list = list.filter(y => y[5] !== 2);   // a reply that just hangs something teaches little
  const w = list.map(y => { let m = 0; subtree([...path, y[0]], y[2], q => { m = Math.max(m, urgency(q)); }); return Math.sqrt(y[4] + .02) * m; });
  let x = Math.random() * w.reduce((a, b) => a + b, 0), i = 0; while (i < list.length - 1 && (x -= w[i]) > 0) i++; return list[i];
}
function learned(ok) { const k = keyOf(G.hist.slice(1).map(h => h.uci).slice(0, -1)), m = S.rec[k] || { n: 0, ok: 0, run: 0 }; m.n++; ok ? (m.ok++, m.run++) : m.run = 0; m.t = Date.now(); S.rec[k] = m; }
function chapter() { const p = G.hist.slice(1).map(h => h.uci); return G.co.ch.filter(c => c.path.every((u, i) => p[i] === u)).sort((a, b) => b.path.length - a.path.length)[0]; }
function near() {                                                    // the closest chapter also for a line that has none of its own
  const c = chapter(); if (c) return c; const p = G.hist.slice(1).map(h => h.uci), same = c => { let i = 0; while (c.path[i] && c.path[i] === p[i]) i++; return i; };
  return [...G.co.ch].sort((a, b) => same(b) - same(a))[0];
}
function chapterNews() { const c = chapter(); if (!c || c === G.chap) return ''; G.chap = c; return `<h3>${esc(c.t)}</h3><p>${esc(c.big)}</p>`; }
function coachBrief() { const c = G.co && chapter(); return c ? `<h3>${esc(c.t)}</h3><p>${esc(c.big)}</p><h3>Your plan</h3><p>${esc(c.next)}</p>` : `<h3>${esc(G.co.title)}</h3><p>${esc(G.co.intro)}</p>`; }
function seal() { const c = near(); G.p = { ...G.p, title: G.how === 'punish' ? G.p.title : c.t, next: c.next }; }
function coachMenu() {
  if (!courses.length) return; if (!courses.some(c => c.key === S.co.key)) S.co.key = courses[0].key;
  $('course').innerHTML = [['w', 'As White'], ['b', 'As Black']].map(([k, t]) => `<optgroup label="${t}">${courses.filter(c => c.side === k).map(c => `<option value="${c.key}">${esc(c.title)}</option>`).join('')}</optgroup>`).join(''); $('course').value = S.co.key;
  $('course').onchange = e => { S.co.key = e.target.value; S.co.at = ''; save(); coachStart(S.co.how); };
  for (const b of $('how').children) b.onclick = () => { S.co.how = b.dataset.how; save(); coachStart(S.co.how); };
  $('chapter').onchange = e => { S.co.at = e.target.value; save(); coachStart(S.co.how); };
}
function coachPanel() {
  const c = G.co; for (const b of $('how').children) b.setAttribute('aria-pressed', b.dataset.how === S.co.how);
  $('chapter').innerHTML = '<option value="">All of it</option>' + c.ch.map((x, i) => `<option value="${i}">${esc(x.t)}</option>`).join(''); $('chapter').value = G.lesson ?? (S.co.at || '');
  let all = 0, ok = 0; const walk = (l, p) => l.forEach(y => subtree([...p, y[0]], y[2], q => { all++; if (S.rec[keyOf(q)]?.run) ok++; })); walk(c.r, c.root.map(x => x[0]));
  $('known').textContent = `You know ${ok} of ${all} positions in this opening.`; $('known').style.setProperty('--k', ok / all);
}
/* Next in Learn: the chapter after the one you are in, also when you played on from it. */
function nextLesson() {
  const c = G?.co; if (!c || G.p.id !== 'c-' + S.co.key) return coachStart(S.co.how);
  const own = S.co.at !== '' && S.co.at != null, i = own ? +S.co.at : G.lesson ?? (G.hist.length - 1 > G.pre ? c.ch.indexOf(near()) : -1), k = (i + 1) % c.ch.length;
  if (own) { S.co.at = String(k); save(); } coachStart('learn', null, k);
}
async function coachStart(how, script, lesson) {
  clearTimeout(G?.tm); stopReplay(); engineOff(); const id = ++opening, key = S.co.key; if (G) G.wait = true; let c;
  try { c = await book(key); } catch { c = null; }
  if (id !== opening) return; if (!c) { $('task').textContent = 'This opening did not load'; say('<p class="talk">Check your connection and try again.</p>'); acts([['Try again', () => coachStart(how), 'go']]); return; }
  els.forEach(e => e.remove()); els.clear(); unmark(); notes.length = 0; how ||= 'learn';
  const at = c.ch[lesson ?? S.co.at], root = c.root.map(x => x[0]); let to = at ? at.path : root, bad = null;                 // where the line starts
  if (how === 'punish') {
    const ps = c.punish.filter(x => !at || at.path.every((u, i) => x[0][i] === u)), w = ps.map(x => urgency(x[0]) * Math.sqrt(x[2] + 1));
    if (script) bad = c.punish.find(x => x[0].join() === script.bad); else if (ps.length) { let x = Math.random() * w.reduce((a, b) => a + b, 0), i = 0; while (i < ps.length - 1 && (x -= w[i]) > 0) i++; bad = ps[i]; if (ps.length > 1 && G?.bad === bad) bad = ps[(i + 1) % ps.length]; }
    if (bad) to = bad[0].slice(0, -1);
  }
  const pre = []; let list = c.r, node = null;                       // walk the tree to the starting point, collecting the moves
  for (let i = root.length; i < to.length; i++) {
    if (list) { const y = replyNode(list, to[i]); if (!y) break; pre.push([y[0], y[1], y[3]]); node = open(y[2]); list = null; }
    else { const m = node.m.find(x => x[0] === to[i]); if (!m || !node.n?.[to[i]]) break; pre.push([m[0], m[1], node.c]); list = node.n[to[i]]; node = null; }
  }
  const first = !G?.co || G.co !== c, all = [...c.root, ...pre];
  G = { p: { id: 'c-' + key, cat: 'coach', title: c.title, fam: c.title, side: c.side, pre: all, op: ['', ''], n: 9, kind: 'main', plan: '', next: '' }, co: c, how, node, hist: [{ map: fromFen(START), san: '' }], done: false, wait: true, step: 0, marks: [], miss: 0, stepMiss: false, hint: 0, tries: 0, pre: all.length, view: 0, n: 0, main: true, bad, lesson, script: script?.moves };
  all.forEach(([u, s, why], i) => push1(u, s, why ? { why, side: i % 2 ? 'b' : 'w' } : {})); flip = c.side === 'b'; coords(); coachPanel(); G.view = G.hist.length - 1;
  const from = G.pre; G.replay = () => ({ bad: bad?.[0].join(), moves: G.hist.slice(from + 1).filter(h => h.side && h.side !== c.side && !h.free).map(h => h.uci) });
  $('where').textContent = `${c.title} · you are ${called(c.side)}`; const ch = document.createElement('button'); ch.id = 'swap'; ch.textContent = 'Change'; ch.onclick = () => $('coach').scrollIntoView({ behavior: 'smooth', block: 'center' }); $('where').append(' ', ch); $('task').textContent = how === 'learn' ? 'Learn the lines' : how === 'drill' ? 'Play your repertoire' : bad ? 'Punish it' : 'Nothing to punish here'; G.n = 0; steps(); show(); acts([]);
  if (how === 'learn') return learn(list, node);
  if (how === 'punish' && !bad) { G.done = true; say(c.punish.length ? '<p class="talk">None of the replies in this chapter is a clear mistake. Choose another chapter or all of them.</p>' : '<p class="talk">Your opponents have not made a mistake here yet that is worth training. The ones left out simply hang a piece. Use Learn or Drill for this opening.</p>'); return; }
  const intro = first || !node ? coachBrief() : ''; say(how === 'punish' ? '' : intro || coachBrief()); if (chapter()) G.chap = chapter();
  if (node) { G.n = depth(node); steps(); return ready(); }
  G.tm = setTimeout(() => {
    const y = bad ? replyNode(list, bad[0].at(-1)) : pickReply(list), who = called(foeOf(G.p)), no = Math.ceil(G.hist.length / 2) + (c.side === 'b' ? '.' : '…');
    G.node = open(y[2]); push1(y[0], y[1], { why: y[3], side: foeOf(G.p), cp: white(bestOf(G.node)) }); G.view = G.hist.length - 1; show(); sound(y[1]); G.n = depth(G.node); steps();
    if (bad) { G.p.title = `Punish ${no}${y[1]}`; say(`<p class="talk"><b>${who} just played ${esc(y[1])}.</b> It is a mistake.${bad[2] > 1 ? ` You have met it ${bad[2]} times.` : ''}</p><p>What they had in mind: ${esc(y[3])}</p><p>What is wrong with it, and how do you use that?</p>`); }
    else say((G.chap = null, row(foeOf(G.p), y[1], y[3]) + (chapterNews() || intro)) + plansHtml());
    ready();
  }, 500);
}
/* Learn: walk through the tree with the reason for every move, and choose which reply to look at. */
function learn(list, node) {
  G.wait = false; G.node = node; $('task').textContent = chapter()?.t || 'Learn the lines'; unmark('arrows'); const h = cur(), last = h.why ? recall(h) : '', news = (G.hist.length - 1 <= G.pre ? coachBrief() : chapterNews()).replace(/^<h3>.*?<\/h3>/, ''); G.chap = chapter() || G.chap;
  const again = ['From the start', () => coachStart('learn', null, G.lesson)], other = G.turns?.length ? [['Other replies', () => { const t = G.turns.pop(); G.hist.length = t[0]; G.view = t[0] - 1; show(); learn(t[1], null); }]] : [];
  if (node) {
    const m = mainOf(node); arrow(m[0], '#ffaa00'); G.cue = m[0]; say(`${last}<p class="talk">You play <b>${esc(m[1])}</b>. ${esc(node.c)}</p>${lesson(m[0])}${news}`); acts([['Play it', () => learnTry(m[0]), 'go'], ...other, ...(G.hist.length - 1 > G.pre ? [again] : [])]); return;
  }
  G.node = { m: [] }; if (!list) {
    const c = near(); G.done = true; G.end = G.hist.length - 1; $('task').textContent = c.t; G.last = `<h3>What comes next</h3><p>${esc(c.next)}</p>`; say(last + G.last);
    acts([['Drill it', () => { S.co.how = 'drill'; save(); coachStart('drill'); }], ...other, ['Play on', playOn], again]); return;
  }
  G.turns ||= []; const at = G.hist.length, who = called(foeOf(G.p));
  const go = y => { G.turns.push([at, list]); push1(y[0], y[1], { why: y[3], side: foeOf(G.p), cp: white(bestOf(open(y[2]))) }); G.view = G.hist.length - 1; show(); sound(y[1]); learn(null, y[2]); };
  const real = [...list].sort((a, b) => b[4] - a[4]);
  say(last + `<h3>${real.length > 1 ? `Choose ${who}'s reply` : `${who} replies`}</h3><div class="opts">${real.map((y, i) => `<button data-i="${i}"><b>${esc(y[1])}</b><span>${esc(y[3])}</span><em>${y[5] ? 'mistake' : real.length > 1 ? Math.round(y[4] * 100) + '%' : ''}</em></button>`).join('')}</div>` + news);
  $('say').onclick = e => { const b = e.target.closest('.opts button'); if (b && G.how === 'learn' && !G.done && G.hist.length === at) { top0(); go(real[b.dataset.i]); } }; acts([[real.length > 1 ? 'Most common' : 'Go on', () => go(real[0]), 'go'], ...other.slice(0, 1), ...(at - 1 > G.pre ? [again] : [])]);
}
function learnTry(uci) {
  const m = G.node && mainOf(G.node); if (!m || G.wait) return;
  if (uci !== m[0]) { const x = G.node.m.find(x => x[0] === uci); say(`<p class="talk"><b>${esc(x[1])}</b> ${x[3] === 'g' ? 'is good too, but' : x[3] === 'k' ? 'is playable, but' : 'is a mistake.'}${x[4] && x[3] !== 'g' && x[3] !== 'k' ? ` ${called(foeOf(G.p))} would answer <b>${esc(x[4])}</b>. Y` : ' y'}our repertoire move here is <b>${esc(m[1])}</b>. ${esc(G.node.c)}</p>`); show(); arrow(m[0], '#ffaa00'); return; }
  const n = G.node; push1(uci, m[1], { why: n.c, side: G.p.side, cp: white(m[2]), kind: 'best' }); G.view = G.hist.length - 1; show(); sound(m[1]); learn(n.n?.[uci], null);
}

/* ---------- moving pieces ---------- */
let sel = null, drag = null, frame = 0;
const at = (e, r = board.getBoundingClientRect()) => { let f = Math.floor((e.clientX - r.left) / r.width * 8), k = Math.floor((e.clientY - r.top) / r.height * 8); if (f < 0 || k < 0 || f > 7 || k > 7) return null; if (flip) { f = 7 - f; k = 7 - k; } return 'abcdefgh'[f] + (8 - k); };
function pick(sq) {
  unmark('sel'); unmark('dot'); sel = null;
  const to = G.node.m.filter(x => x[0].startsWith(sq)); if (!to.length) return;
  sel = sq; mark(sq, 'sel', true); const map = cur().map;
  for (const t of new Set(to.map(x => x[0].slice(2, 4)))) mark(t, 'dot' + (map[t] ? ' cap' : ''));
}
function drop(to) {
  const c = G.node.m.filter(x => x[0].startsWith(sel + to)); unmark('sel'); unmark('dot'); sel = null;
  if (!c.length) return false;
  if (c.length === 1) { tryMove(c[0][0]); return true; }
  const box = document.createElement('div'); box.id = 'promo';
  box.append(...['q', 'r', 'b', 'n'].map(k => { const b = document.createElement('button'); b.setAttribute('aria-label', { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[k]); b.innerHTML = `<svg viewBox="0 0 45 45">${PIECES[(G.ask || G.foe ? foeOf(G.p) : G.p.side) + k]}</svg>`; b.onclick = () => { box.remove(); tryMove(c[0][0].slice(0, 4) + k); }; return b; }));
  board.append(box); return true;
}
const notes = []; let from = null;                                   // your own arrows and red squares, drawn with the right button
function redraw() { board.querySelectorAll('.own').forEach(e => e.remove()); for (const [a, b] of notes) { if (a === b) { mark(a, 'own red', true); } else { arrow(a + b, '#ffaa00'); marks.at(-1).classList.add('own'); } } }
board.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('pointerup', e => {
  if (e.button !== 2 || !from) return; const to = at(e), a = from; from = null; if (!to) return;
  const i = notes.findIndex(n => n[0] === a && n[1] === to); i < 0 ? notes.push([a, to]) : notes.splice(i, 1); redraw();
});
board.addEventListener('pointerdown', e => {
  if (e.button === 2) { from = at(e); return; }
  if (notes.length) { notes.length = 0; redraw(); }
  if (film) { stopReplay(); live(); return; }
  if (G?.retry && !e.target.closest('#promo')) G.retry();           // the wrong move goes back and you can pick up a piece in the same press
  if (!G || e.target.closest('#promo') || G.wait || e.button) return;
  if (G.view !== G.hist.length - 1) {                                // looking back: picking up one of your pieces plays on from there
    const v = G.view, i = turnAt(v), c = G.hist[v].map[at(e)]?.p[0], turn = game(v).turn(); if (G.ask) { live(); return; } if (!c) return;
    if (c !== turn) { if (c === G.p.side && i >= 0) rewind(i); return; }                         // your piece while the opponent is to move: back to your turn
    if (G.hist[v].at) rewind(v); else if (!branch(v)) return;
  }
  if (G.done && !G.free) return;
  const sq = at(e); if (!sq) return; e.preventDefault();
  const pc = cur().map[sq], mine = pc && pc.p[0] === (G.ask || G.foe ? foeOf(G.p) : G.p.side);
  if (sel && sel !== sq && !mine) { drop(sq); return; }
  if (!mine) { unmark('sel'); unmark('dot'); sel = null; return; }
  const again = sel === sq; pick(sq); if (!sel) return;
  drag = { sq, el: els.get(pc.id), again, moved: false, x: e.clientX, y: e.clientY, r: board.getBoundingClientRect(), touch: e.pointerType === 'touch' }; board.setPointerCapture(e.pointerId);
});
/* Dragging does one small update per frame, from the board's place at the start of the drag, and never touches the layout. */
const over8 = document.createElement('div'); over8.className = 'sq over'; over8.hidden = true; board.append(over8);
function follow() {
  frame = 0; const d = drag; if (!d) return; const s = d.r.width / 8, o = at(d.e, d.r);
  put(d.el, (d.e.clientX - d.r.left) / s - .5, (d.e.clientY - d.r.top) / s - (d.touch ? .8 : .5));      // on a phone the piece stays visible above the finger
  if (o !== d.over) { d.over = o; over8.hidden = !o; if (o) put(over8, ...xy(o)); }
}
board.addEventListener('pointermove', e => {
  if (!drag) return; drag.e = e;
  if (!drag.moved) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < (drag.touch ? 6 : 3)) return; drag.moved = true; drag.el.classList.add('drag'); }
  frame ||= requestAnimationFrame(follow);
});
const up = e => {
  if (!drag) return; const d = drag; drag = null; cancelAnimationFrame(frame); frame = 0; over8.hidden = true;
  if (d.moved) {
    const to = e.type === 'pointerup' && at(e, d.r); d.el.classList.add('still'); d.el.classList.remove('drag');      // a dropped piece lands at once
    if (!(to && to !== d.sq && drop(to))) { d.el.classList.remove('still'); put(d.el, ...xy(d.sq)); unmark('sel'); unmark('dot'); sel = null; }
    requestAnimationFrame(() => requestAnimationFrame(() => d.el.classList.remove('still')));
  } else if (d.again) { unmark('sel'); unmark('dot'); sel = null; }
};
board.addEventListener('pointerup', up); board.addEventListener('pointercancel', up);

/* ---------- controls ---------- */
const go = v => { stopReplay(); if (!G || G.wait && !G.done) return; if (G.kept && v >= G.hist.length && G.view === G.hist.length - 1) return unwind(); G.view = Math.max(0, Math.min(G.hist.length - 1, v)); show(); };
$('first').onclick = () => go(0); $('prev').onclick = () => go(G.view - 1); $('fwd').onclick = () => go(G.view + 1); $('last').onclick = () => go(1e9);
$('flip').onclick = () => { if (!G) return; flip = !flip; coords(); if (!G.wait || G.done) show(); else { const h = G.hist[G.view]; draw(h.map, h.uci && [h.uci.slice(0, 2), h.uci.slice(2, 4)]); strips(h.map); } bar(known(G.view)); };
const snd = () => { $('sound').title = S.sound ? 'Sound is on' : 'Sound is off'; $('sound').setAttribute('aria-pressed', S.sound); };
$('sound').onclick = () => { S.sound = !S.sound; snd(); save(); };
addEventListener('keydown', e => {
  if (!G || /SELECT|INPUT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'ArrowLeft') go(G.view - 1); else if (e.key === 'ArrowRight') go(G.view + 1);
  else if (e.key === 'h' && !G.wait) hint(); else if (e.key === 'n' && (G.done || G.free && !G.win)) $('next').click(); else if (e.key === 't') takeBack(); else if (e.key === 'f') $('flip').click(); else if (e.key === 'r') $('replay').click(); else if (e.key === 'z') $('full').click(); else if (e.key === 'p') $('pause').click(); else if (e.key === 'Escape') setFull(false);
});
const phone = matchMedia('(max-width:760px)'), place = () => { const small = phone.matches; small ? $('stage').prepend($('talk')) : $('panel').prepend($('talk')); small && !full ? $('stats').after($('full')) : $('toprow').append($('full')); full ? $('nav').append($('clock')) : $('stats').after($('clock')); if (small) { $('side').after($('nav')); $('panel').prepend($('go')); $('text').after($('coach')); } else { $('text').before($('coach')); $('stage').append($('nav')); $('text').after($('go')); } fit(); };   // on a phone the buttons and then the text come right under the board
phone.onchange = place; place(); $('coachman').innerHTML = `<svg viewBox="0 0 45 45">${PIECES.wn}</svg>`;
function modes() {
  $('modes').replaceChildren(...[['all', 'Cycle all'], ['coach', 'Openings coach'], ...CYCLE.map(c => [c, CATS[c][0]])].map(([k, t]) => {
    const b = document.createElement('button'); b.textContent = t; b.dataset.mode = k; b.setAttribute('aria-pressed', S.mode === k); b.onclick = () => { tick(); S.mode = k; S.turn = 0; save(); modes(); clock(); syncTime(); next(); }; return b;
  }));
  document.body.classList.toggle('coach', S.mode === 'coach'); $('coach').hidden = S.mode !== 'coach'; $('filters').hidden = S.mode === 'coach';
  const on = $('modes').querySelector('[aria-pressed=true]'); $('modes').scrollLeft = on.offsetLeft - $('modes').offsetLeft - 60;
}
/* ---------- timer: every tab has its own clock for the day. It stops by itself while the page is hidden or untouched for five minutes. ---------- */
const AIM = { win: 35, threat: 25, endgame: 15, coach: 15, transform: 5, defense: 5 }, IDLE = 3e5, today = () => { const d = new Date(Date.now() - 4 * 36e5); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-'); };       // a day ends at four in the morning
/* The day's time is kept in the viewer's own record, because some apps empty localStorage when the page is closed. Every opening of the page is a
   sitting with its own entry in T.p, [when it last changed, { tab: ms }], and only that page changes it. So saving twice or from two devices never counts
   time double. A reset writes a negative share that cancels the other sittings. T.oa is when the timer was last paused or started. */
const ME = Date.now().toString(36) + Math.random().toString(36).slice(2, 6), fresh = () => ({ d: today(), p: { [ME]: [0, {}] }, off: false, oa: 0 });
let T = fresh(), ticked = Date.now(), touched = Date.now(), before = null, undoing = 0, syncing = false, synced = false, sent = 0; const born = Date.now();
try { const x = JSON.parse(localStorage.getItem(KEY + '-time') || 'null'); if (x && x.d === T.d) { if (x.p) { Object.assign(T.p, x.p); T.off = !!x.off; T.oa = x.oa || 0; } else if (x.t) T.p.first = [1, x.t]; } } catch {}
const own = () => T.p[ME][1], others = k => Object.entries(T.p).reduce((a, [id, e]) => id === ME ? a : a + (e[1][k] || 0), 0), spent = k => Math.max(0, others(k) + (own()[k] || 0)), changed = () => { T.p[ME][0] = Date.now(); };
const keepTime = () => { try { localStorage.setItem(KEY + '-time', JSON.stringify(T)); } catch {} }, spell = ms => { const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
const within = (p, ms = 8000) => Promise.race([p, new Promise((_, no) => setTimeout(no, ms, new Error('slow')))]);
async function syncTime() {
  if (!timeDoc || syncing) return; syncing = true; const d = T.d;
  try {
    const snap = await within(timeDoc.get()); if (T.d !== d || snap.metadata?.fromCache) return; const c = snap.exists ? snap.data() : null;
    if (c && c.d === d) {
      for (const [id, e] of Object.entries(c.p || {})) if (id !== ME && (!T.p[id] || T.p[id][0] < e[0])) T.p[id] = [e[0], { ...e[1] }];
      if ((c.oa || 0) > T.oa) { T.oa = c.oa; T.off = !!c.off; if (!synced && T.off) T.p[ME] = [0, {}]; }       // it was paused when the page was closed
    }
    synced = true; clock(); keepTime(); const at = Math.max(T.oa, ...Object.values(T.p).map(e => e[0])); if (at > sent) { await within(timeDoc.set(JSON.parse(JSON.stringify(T)))); sent = at; }
  } catch {} finally { syncing = false; }
}
function add(gone) { if (!T.off && Date.now() - touched < IDLE && gone > 0) { own()[S.mode] = (own()[S.mode] || 0) + Math.min(gone, 3000); changed(); } }       // a long gap means the device slept
function tick() {
  const now = Date.now(), gone = now - ticked; ticked = now; if (T.d !== today()) { T = fresh(); before = null; sent = 0; }
  if (!document.hidden) add(gone);
}
function clock() {
  const wait = !!window.claude?.use && !synced && Date.now() - born < 6000, ms = spent(S.mode), name = S.mode === 'all' ? 'Cycle all' : S.mode === 'coach' ? 'Openings coach' : CATS[S.mode][0], p = $('pause'), z = $('zero'), t = wait ? '…' : spell(ms); if (p.lastElementChild.textContent !== t) p.lastElementChild.textContent = t;
  p.classList.toggle('off', T.off); p.title = `${T.off ? 'Start' : 'Pause'} the timer for ${name}`; p.setAttribute('aria-label', `${p.title}, ${t} today`); z.textContent = before ? 'Undo' : 'Reset'; z.title = before ? 'Undo the reset' : `Reset the timer for ${name}`; z.setAttribute('aria-label', z.title); z.disabled = wait || !before && !ms; if (!wait) times();
}
function times() {                                                   // the day's split beside the one worth aiming for
  const rows = [...Object.keys(AIM), 'opening', 'all'].filter(k => AIM[k] || spent(k) >= 1000), sum = rows.reduce((a, k) => a + spent(k), 0), name = k => k === 'all' ? 'Cycle all' : k === 'coach' ? 'Openings coach' : CATS[k][0];
  const html = `<h3>Time today: ${spell(sum)}</h3><dl>${rows.map(k => { const pc = sum ? Math.round(spent(k) / sum * 100) : 0; return `<dt>${name(k)}</dt><dd><span class="bar"><i style="width:${pc}%"></i>${AIM[k] ? `<u style="left:${AIM[k]}%"></u>` : ''}</span><b>${spell(spent(k))}</b><em>${pc}%${AIM[k] ? `, aim ${AIM[k]}%` : ''}</em></dd>`; }).join('')}</dl>`, note = synced ? 'kept with your record, so closing the page does not clear them' : 'kept on this device';
  const box = $('times'); if (box.dataset.h === html + note) return; box.dataset.h = html + note; box.innerHTML = html + `<button${sum ? '' : ' disabled'}>Reset all timers</button><p class="fine">The line in each bar marks the share to aim for. The timers start again every day at four in the morning and are ${note}.</p>`; box.querySelector('button').onclick = () => wipe(null);
}
function settled() { keepTime(); clock(); syncTime(); }
function wipe(k) { tick(); before = { ...own() }; for (const x of k ? [k] : [...Object.keys(CATS), 'coach', 'all']) { const o = others(x); if (o) own()[x] = -o; else delete own()[x]; } changed(); clearTimeout(undoing); undoing = setTimeout(() => { before = null; clock(); }, 8000); settled(); }
$('pause').onclick = () => { tick(); T.off = !T.off; T.oa = Date.now(); settled(); };
$('zero').onclick = () => { if (before) { tick(); T.p[ME][1] = before; changed(); before = null; clearTimeout(undoing); settled(); } else wipe(S.mode); };
for (const e of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(e, () => { touched = Date.now(); }, { passive: true, capture: true });
document.addEventListener('visibilitychange', () => { if (document.hidden) { const now = Date.now(), gone = now - ticked; ticked = now; add(gone); keepTime(); } else { ticked = touched = Date.now(); tick(); clock(); } syncTime(); });
addEventListener('pagehide', () => { keepTime(); syncTime(); }); let beats = 0; setInterval(() => { tick(); clock(); if (++beats % 5 === 0) keepTime(); if (beats % 10 === 0 && (T.p[ME][0] > sent || !synced)) syncTime(); }, 1000); clock();
function ideas() {
  const l = Object.entries(S.con || {}).filter(([k, c]) => c.n >= 3 && Insight.keys.includes(k)).sort((a, b) => a[1].ok / a[1].n - b[1].ok / b[1].n).slice(0, 5).filter(([, c]) => c.ok < c.n);
  $('ideas').innerHTML = l.length ? `<h3>Concepts you miss most</h3><dl>${l.map(([k, c]) => `<dt>${esc(Insight.name(k))} <span>${c.ok} of ${c.n} found</span></dt><dd>${esc(Insight.rule(k))}</dd>`).join('')}</dl>` : '';
}
function stats() {
  ideas();
  const rs = Object.entries(S.rec).filter(([k]) => k[1] !== ':'), n = rs.reduce((a, [, r]) => a + r.n, 0);
  $('stats').innerHTML = `<span>${n ? `${n} played · streak ${S.streak}<s> · best ${S.best}</s>` : `${all.length} positions`}</span>`; if (loaded) { const i = document.createElement('i'); i.textContent = ' · Ready offline'; $('stats').append(i); }
  $('bars').innerHTML = CYCLE.map(c => {
    const ps = all.filter(p => p.cat === c), seen = ps.filter(p => S.rec[p.id]), t = seen.reduce((a, p) => a + S.rec[p.id].n, 0), ok = seen.reduce((a, p) => a + S.rec[p.id].ok, 0), pc = t ? Math.round(ok / t * 100) : 0;
    return `<div><strong>${t ? pc + '%' : '–'}</strong><b>${CATS[c][0]}</b><div class="bar"><i style="width:${pc}%"></i></div><p>${t ? 'solved without a mistake, ' : ''}${seen.length} of ${ps.length} positions seen</p></div>`;
  }).join('');
  const weak = all.filter(p => S.rec[p.id] && !S.rec[p.id].run).sort((a, b) => S.rec[b.id].t - S.rec[a.id].t).slice(0, 6), box = $('weak');
  box.replaceChildren(); if (weak.length) {
    const h = document.createElement('h3'); h.textContent = 'Missed last time'; box.append(h, ...weak.map(p => { const b = document.createElement('button'); b.textContent = p.title; b.onclick = () => { start(p); scrollTo({ top: 0, behavior: 'smooth' }); }; return b; }));
  }
}
async function trend() {                                             // the numbers from the player's real games, week by week
  const t = await fetch('data/trend.json').then(r => r.json()).catch(() => null), ws = Object.entries(t?.weeks || {}).slice(-10).reverse(); if (!ws.length) return;
  const pc = (a, b) => b ? Math.round(a / b * 100) + '%' : '–', day = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  $('trend').innerHTML = `<h3>Your real games, week by week</h3><div class="scroll"><table><thead><tr><th>Week of</th><th>Games</th><th>Winning positions won</th><th>Their blunders punished</th><th>Your blunders per 40 moves</th><th>Rating</th></tr></thead><tbody>${ws.map(([k, w]) => `<tr><th>${day(k)}</th><td>${w.n}</td><td>${pc(w.upwon || 0, w.up)}</td><td>${pc(w.taken || 0, w.gift)}</td><td>${(w.slip / w.moves * 40).toFixed(1)}</td><td>${w.rat}</td></tr>`).join('')}</tbody></table></div><p class="fine">Rapid games up to ${day(new Date(t.last * 1000).toISOString().slice(0, 10))}, first 35 moves of each. A winning position means two points up for three of your turns in a row. A blunder costs 20% winning chances or more. Weeks with few games jump around, so look at the direction over a month.</p>`;
}
async function boot() {
  modes(); snd();
  try { const r = await fetch('data/index.json'); if (!r.ok) throw 0; all = await r.json(); for (const x of await Promise.all(['win', 'threats'].map(f => fetch(`data/${f}.json`).then(r => r.json()).catch(() => [])))) all.push(...x); }
  catch { $('task').textContent = 'The positions did not load'; say('<p class="talk">Check your connection and reload the page.</p>'); return; }
  const fams = [...new Set(all.filter(p => p.cat !== 'endgame').map(p => p.fam))].sort((a, b) => (MINE.includes(b) - MINE.includes(a)) || a.localeCompare(b));
  courses = await fetch('data/coach.json').then(r => r.json()).catch(() => []); coachMenu();
  $('fam').innerHTML = '<option value="">All openings</option><option value="mine">My usual openings</option><option value="you">From my own games</option>' + fams.map(f => `<option>${esc(f)}</option>`).join('');
  $('fam').value = S.fam; if ($('fam').selectedIndex < 0) $('fam').value = S.fam = ''; $('colour').value = S.side; $('ends').checked = S.ends;
  $('fam').onchange = e => { S.fam = e.target.value; next(); }; $('colour').onchange = e => { S.side = e.target.value; next(); }; $('ends').onchange = e => { S.ends = e.target.checked; save(); };
  stats();
  let now = null; try { now = all.find(p => p.id === localStorage.getItem(KEY + '-now')); } catch {}
  now && S.mode !== 'coach' && (S.mode === 'all' || S.mode === now.cat) ? start(now) : next();
  connect(); trend(); setTimeout(stock, 4000);
}
/* Fetch the rest in the background, so that the page goes on without a connection for as long as it stays open. */
let loaded = false; const ready4 = () => { loaded = true; stats(); };
async function stock() {
  if (window.OFFLINE) { ready4(); $('offline').textContent = 'This copy works without a connection. Its record is kept on this device only.'; return; }
  if ('serviceWorker' in navigator && !window.claude && /^http/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
  try {
    for (const k of new Set(all.map(p => p.part).filter(k => k !== undefined))) await part(k).catch(e => { delete parts[k]; throw e; });
    for (const c of courses) await book(c.key);
    await Engine.boot(); ready4();
  } catch { setTimeout(stock, 60000); }
}
boot();
}
