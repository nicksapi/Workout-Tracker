'use strict';
/* Data: puzzles.json, made by tools/build.py. A tree node is
   { m:[[uci, san, score, status, enemyReply?]...], c:comment, n:{ uci:[replyUci, replySan, nextNode] } }
   status: m = trained move, a = also great (playable on), g = also good (not mapped), k = playable, x = mistake */
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const CATS = {
  opening: ['Openings', 'Play the opening', 'Find the right developing moves. Your opponent answers with common replies.'],
  transform: ['Transform', 'Make something of this position', 'The opening is over and you are equal or slightly better. Find the plan.'],
  defense: ['Defend', 'Handle the attack', 'Your opponent is coming at you. Find the moves that hold and hit back.'],
  endgame: ['Endgames', 'Play the ending', 'Find the moves that keep the win or save the draw.'],
};
const MINE = ["King's Indian Defense", "Queen's Gambit Declined", 'Sicilian Defense', 'Four Knights', 'Caro-Kann', 'Scandinavian', 'French Defense', "King's Indian Attack"];
const CYCLE = ['opening', 'transform', 'defense', 'endgame'];

/* ---------- saved progress: this browser, plus the viewer's own private record when the page offers one ---------- */
const KEY = 'chess-trainer-v1';
let S = { mode: 'all', fam: '', side: '', ends: true, sound: true, turn: 0, streak: 0, best: 0, rec: {}, streakT: 0 };   // streakT: when a position was last finished
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch {}
let cloud = null, timer = 0;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {}
  if (cloud) { clearTimeout(timer); timer = setTimeout(push, 1500); }
}
let pushing = false;
async function push() {
  if (pushing) { timer = setTimeout(push, 1500); return; }
  pushing = true;
  try { await cloud.set({ rec: S.rec, streak: S.streak, best: S.best, streakT: S.streakT || 0 }); } catch {}
  pushing = false;
}
async function connect() {
  try {
    if (!window.claude?.use) return;
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
    if (!db || !user) return;
    const doc = db.doc('data/users/' + await user.id() + '/progress'), snap = await doc.get();
    if (snap.metadata?.fromCache) return;
    if (snap.exists) {
      const d = snap.data();
      for (const [id, r] of Object.entries(d.rec || {})) if (!S.rec[id] || S.rec[id].t < r.t) S.rec[id] = { ...r };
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
function unmark(cls) { marks = marks.filter(d => { if (!cls || d.classList.contains(cls)) { d.remove(); return false; } return true; }); }
function arrow(uci, color) {
  const [a, b] = [xy(uci.slice(0, 2)), xy(uci.slice(2, 4))].map(p => p.map(v => v + .5)), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
  const e = [b[0] - ux * .42, b[1] - uy * .42], w = .24;
  const d = document.createElement('div'); d.innerHTML = `<svg class="arrows" viewBox="0 0 8 8" opacity=".85"><path d="M${a}L${e}" stroke="${color}" stroke-width=".17" stroke-linecap="round"/><path d="M${b[0] - ux * .05},${b[1] - uy * .05}L${e[0] - uy * w},${e[1] + ux * w}L${e[0] + uy * w},${e[1] - ux * w}Z" fill="${color}"/></svg>`;
  const s = d.firstChild; board.append(s); marks.push(s);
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
let audio;
function click(kind) {
  if (!S.sound) return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    const t = audio.currentTime, tone = (f, d, v, at = 0) => { const o = audio.createOscillator(), g = audio.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(v, t + at); g.gain.exponentialRampToValueAtTime(.001, t + at + d); o.connect(g).connect(audio.destination); o.start(t + at); o.stop(t + at + d); };
    if (kind === 'bad') tone(150, .22, .22); else if (kind === 'done') { tone(523, .18, .14); tone(784, .28, .14, .12); } else tone(230, .07, .25);
  } catch {}
}

/* ---------- a round ---------- */
const score = cp => Math.abs(cp) > 9000 ? (cp > 0 ? 'mate for you' : 'mate against you') : (cp > 0 ? '+' : cp < 0 ? '−' : '') + (Math.abs(cp) / 100).toFixed(1);
const say = html => { $('say').innerHTML = html; };
const acts = list => { const box = $('acts'); box.replaceChildren(...list.map(([t, f, cls]) => { const b = document.createElement('button'); b.textContent = t; b.onclick = f; if (cls) b.className = cls; return b; })); };
const cur = () => G.hist[G.hist.length - 1];
const mainOf = n => n.m.find(x => x[3] === 'm');

function start(p) {
  clearTimeout(G?.tm);
  els.forEach(e => e.remove()); els.clear(); unmark();
  G = { p, node: p.tree, hist: [{ map: fromFen(p.fen || START), san: '' }], done: false, wait: true, step: 0, marks: [], miss: 0, stepMiss: false, hint: 0, pre: p.pre.length, view: 0 };
  for (const [u, s] of p.pre) push1(u, s);
  flip = p.side === 'b'; coords();
  const c = CATS[p.cat];
  $('where').textContent = `${p.fam} · you are ${p.side === 'w' ? 'White' : 'Black'} · ${p.n} moves`;
  $('task').textContent = p.cat === 'opening' ? p.title : c[1];
  steps();
  const h = G.hist, back = h.length > 1 ? h.length - 2 : 0;       // show their last move arriving
  G.view = back; show();
  say(`<p>${esc(c[2])}</p>`);
  G.tm = setTimeout(() => { G.view = h.length - 1; show(); if (back) click(); ready(); }, back ? 550 : 0);
  try { localStorage.setItem(KEY + '-now', p.id); } catch {}
}
function push1(uci, san, extra) { G.hist.push({ map: play(cur().map, uci), uci, san, ...extra }); }
function ready() { G.wait = false; G.hint = 0; G.stepMiss = false; idle(); }
function idle() { acts([['Hint', hint], ['Show move', reveal], ['Skip', next]]); }
function show() {
  const h = G.hist[G.view]; draw(h.map, h.uci && [h.uci.slice(0, 2), h.uci.slice(2, 4)]); sel = null; list();
  $('first').disabled = $('prev').disabled = G.view === 0; $('last').disabled = $('fwd').disabled = G.view === G.hist.length - 1;
}
function list() {
  const box = $('moves'); let no = +(G.p.fen || START).split(' ')[5], w = (G.p.fen || START).split(' ')[1] === 'w'; const out = [];
  G.hist.forEach((h, i) => {
    if (!i) return;
    let s = null; if (w || i === 1) { s = document.createElement('span'); s.textContent = no + (w ? '.' : '…'); }
    const b = document.createElement('button'); b.textContent = h.san; if (i <= G.pre) b.className = 'pre';
    if (i === G.view) b.setAttribute('aria-current', 'true');
    b.onclick = () => { G.view = i; show(); }; if (s) { s.append(b); out.push(s, ' '); } else out.push(b, ' ');
    if (!w) no++; w = !w;
  });
  box.replaceChildren(...out);
  const c = box.querySelector('[aria-current]'); if (c) box.scrollTop = c.offsetTop - box.offsetTop - 50;
}
function steps() { $('steps').innerHTML = Array.from({ length: G.p.n }, (_, i) => `<i class="${G.marks[i] || ''}"></i>`).join(''); }

function tryMove(uci) {
  const mv = G.node.m.find(x => x[0] === uci); if (!mv) return;
  const [, san, cp, st, rep] = mv, main = mainOf(G.node), left = G.p.n - G.step - 1;
  unmark('hint');
  if (st === 'm') return accept(mv, false);
  if (st === 'a' || (st === 'g' && !left)) {
    G.wait = true; push1(uci, san); G.view = G.hist.length - 1; show(); click();
    const pref = cp > main[2] + 5, rank = G.node.m.filter(x => x[2] > cp).length + 1;
    say(`<p><b class="good">${esc(san)} is a great move too.</b> ${pref ? `The engine likes it even a touch more than the trained move (${score(cp)} against ${score(main[2])}).` : `It is ${rank <= 2 ? 'the second-best move' : 'one of the best moves'} here: ${score(cp)}, against ${score(main[2])} for the main move.`}</p><p>Play this line on, or go back and look for the main move.</p>`);
    acts([['Keep playing this line', () => { G.hist.pop(); accept(mv, true); }, 'go'], ['Go back', back1]]);
    return;
  }
  if (st === 'g' || st === 'k') {
    say(st === 'g' ? `<p><b class="good">${esc(san)} is also good</b> (${score(cp)}), but another move fits the plan better. No penalty, try again.</p>`
      : `<p><b>${esc(san)} is playable</b> (${score(cp)} against ${score(main[2])}), but there is something better. No penalty, try again.</p>`);
    show(); return;
  }
  G.miss++; G.stepMiss = true; G.wait = true; click('bad');
  push1(uci, san); let map = cur().map; draw(map, null); mark(uci.slice(2, 4), 'no', true); mark(uci.slice(0, 2), 'no', true);
  const vs = G.p.side === 'w' ? 'Black' : 'White';
  say(`<p><b class="bad">${esc(san)} is a mistake.</b> You go from ${score(Math.max(...G.node.m.map(x => x[2])))} to ${score(cp)}.${rep ? ` ${vs} answers <b>${esc(rep)}</b>.` : ''}</p>`);
  G.hist.pop();
  G.retry = () => { G.retry = null; G.wait = false; show(); idle(); say('<p>Look again. What does the position need most?</p>'); };
  acts([['Try again', () => G.retry(), 'go'], ['Show move', () => { G.retry = null; G.wait = false; show(); reveal(); }]]);
}
function back1() { G.hist.pop(); G.view = G.hist.length - 1; G.wait = false; show(); idle(); say('<p>Back to the choice. Find the main move.</p>'); }

function accept(mv, alt) {
  const [uci, san, cp, st] = mv, node = G.node;
  G.wait = true; push1(uci, san); G.view = G.hist.length - 1; show(); click();
  G.marks[G.step] = G.stepMiss ? 'miss' : alt ? 'alt' : 'ok'; G.step++; steps();
  const note = st === 'm' && node.c ? node.c : alt ? 'Your own path from here. The replies are the engine\'s best.' : 'The strongest move here.';
  const html = `<p><b class="good">${esc(san)}</b> ${esc(note)}</p>`;
  say(html); acts([]);
  const nx = node.n?.[uci];
  if (!nx) return finish(html, cp);
  G.tm = setTimeout(() => {
    push1(nx[0], nx[1]); G.view = G.hist.length - 1; show(); click(); G.node = nx[2];
    say(html + `<p>${G.p.side === 'w' ? 'Black' : 'White'} plays <b>${esc(nx[1])}</b>. Your move.</p>`); ready();
  }, 700);
}
function finish(html, cp) {
  G.done = true; const p = G.p, clean = !G.miss, r = S.rec[p.id] || { n: 0, ok: 0, run: 0 };
  r.n++; if (clean) { r.ok++; r.run++; S.streak++; } else { r.run = 0; S.streak = 0; }
  r.t = S.streakT = Date.now(); r.first ??= clean ? 1 : 0; S.rec[p.id] = r; S.best = Math.max(S.best, S.streak); save(); stats(); click('done');
  $('task').textContent = p.title;
  say(html + `<p><b>${clean ? 'Solved without a mistake.' : `Finished with ${G.miss} ${G.miss === 1 ? 'miss' : 'misses'}. This one will come back soon.`}</b> You end at ${score(cp)}.</p><p>${G.marks.includes('alt') ? '<b>The idea of the main line:</b> ' : ''}${esc(p.plan)}</p>`);
  acts([['Next position', next, 'go'], ['Play it again', () => start(p)]]);
  const a = document.createElement('a'), side = (G.p.fen || START).split(' ')[1] === 'w' === ((G.hist.length - 1) % 2 === 0) ? 'w' : 'b';
  a.href = 'https://lichess.org/analysis/' + toFen(cur().map) + '_' + side; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Analyse on Lichess'; $('acts').append(a);
}
function toFen(m) {
  return [8, 7, 6, 5, 4, 3, 2, 1].map(r => { let s = '', e = 0; for (const f of 'abcdefgh') { const q = m[f + r]; if (!q) { e++; continue; } if (e) s += e; e = 0; s += q.p[0] === 'w' ? q.p[1].toUpperCase() : q.p[1]; } return s + (e || ''); }).join('/');
}
function hint() {
  if (G.wait) return; live(); const u = mainOf(G.node)[0]; G.hint++;
  unmark('hint'); mark(u.slice(0, 2), 'hint');
  if (G.hint > 1) { mark(u.slice(2, 4), 'hint'); say('<p>That piece goes to the marked square.</p>'); } else say('<p>Look at the marked piece. Press Hint again to see where it goes.</p>');
}
function reveal() {
  if (G.wait) return; live(); const m = mainOf(G.node); G.miss++; G.stepMiss = true;
  unmark('hint'); arrow(m[0], '#e07b00'); say(`<p>The move is <b>${esc(m[1])}</b>. Play it on the board to go on.</p>`);
}
function live() { if (G.view !== G.hist.length - 1) { G.view = G.hist.length - 1; show(); } }

/* ---------- picking the next position ---------- */
function pool(cat) {
  return all.filter(p => p.cat === cat && (!S.side || p.side === S.side) &&
    (!S.fam || (S.fam === 'mine' ? MINE.includes(p.fam) || cat === 'endgame' : p.fam === S.fam)));
}
function next() {
  let cats = S.mode === 'all' ? CYCLE.filter(c => c !== 'endgame' || S.ends) : [S.mode];
  cats = cats.filter(c => pool(c).length);
  if (!cats.length) { say('<p>No positions match those filters. Choose another opening or colour.</p>'); acts([['Show all openings', () => { S.fam = S.side = ''; $('fam').value = $('side').value = ''; save(); next(); }, 'go']]); return; }
  const cat = cats[S.turn++ % cats.length], now = Date.now(), DAY = 864e5;
  let ps = pool(cat); if (ps.length > 1) ps = ps.filter(p => p !== G?.p);
  const w = ps.map(p => {
    const r = S.rec[p.id]; let v = (p.kind === 'main' ? 3 : 1) * (MINE.includes(p.fam) ? 2 : 1);
    if (!r) return v * 4;
    const age = now - r.t, due = r.run ? DAY * 2 ** r.run : 6e5;    // missed: ten minutes. solved: 2, 4, 8... days
    return age > due ? v * (r.run ? 3 : 9) : v * .05 * (age / due + .01);
  });
  let x = Math.random() * w.reduce((a, b) => a + b, 0), i = 0; while (i < ps.length - 1 && (x -= w[i]) > 0) i++;
  save(); start(ps[i]);
}

/* ---------- moving pieces ---------- */
let sel = null, drag = null;
const at = e => { const r = board.getBoundingClientRect(); let f = Math.floor((e.clientX - r.left) / r.width * 8), k = Math.floor((e.clientY - r.top) / r.height * 8); if (f < 0 || k < 0 || f > 7 || k > 7) return null; if (flip) { f = 7 - f; k = 7 - k; } return 'abcdefgh'[f] + (8 - k); };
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
  box.append(...['q', 'r', 'b', 'n'].map(k => { const b = document.createElement('button'); b.setAttribute('aria-label', { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[k]); b.innerHTML = `<svg viewBox="0 0 45 45">${PIECES[G.p.side + k]}</svg>`; b.onclick = () => { box.remove(); tryMove(c[0][0].slice(0, 4) + k); }; return b; }));
  board.append(box); return true;
}
board.addEventListener('pointerdown', e => {
  if (G?.retry) { G.retry(); return; }
  if (!G || e.target.closest('#promo') || G.wait || G.done || e.button) return;
  if (G.view !== G.hist.length - 1) { live(); return; }
  const sq = at(e); if (!sq) return; e.preventDefault();
  const pc = cur().map[sq], mine = pc && pc.p[0] === G.p.side;
  if (sel && sel !== sq && !mine) { drop(sq); return; }
  if (!mine) { unmark('sel'); unmark('dot'); sel = null; return; }
  const again = sel === sq; pick(sq); if (!sel) return;
  drag = { sq, el: els.get(pc.id), again, moved: false, x: e.clientX, y: e.clientY }; board.setPointerCapture(e.pointerId);
});
board.addEventListener('pointermove', e => {
  if (!drag) return; if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
  drag.moved = true; drag.el.classList.add('drag'); const r = board.getBoundingClientRect(), s = r.width / 8; put(drag.el, (e.clientX - r.left) / s - .5, (e.clientY - r.top) / s - .5);
});
const up = e => {
  if (!drag) return; const d = drag; drag = null; d.el.classList.remove('drag');
  if (d.moved) { const to = e.type === 'pointerup' && at(e); if (!(to && to !== d.sq && drop(to))) { put(d.el, ...xy(d.sq)); unmark('sel'); unmark('dot'); sel = null; } }
  else if (d.again) { unmark('sel'); unmark('dot'); sel = null; }
};
board.addEventListener('pointerup', up); board.addEventListener('pointercancel', up);

/* ---------- controls ---------- */
const go = v => { if (!G) return; if (G.wait && !G.done) return; G.view = Math.max(0, Math.min(G.hist.length - 1, v)); show(); };
$('first').onclick = () => go(0); $('prev').onclick = () => go(G.view - 1); $('fwd').onclick = () => go(G.view + 1); $('last').onclick = () => go(1e9);
$('flip').onclick = () => { if (!G) return; flip = !flip; coords(); if (!G.wait || G.done) show(); else { const h = G.hist[G.view]; draw(h.map, h.uci && [h.uci.slice(0, 2), h.uci.slice(2, 4)]); } };
const snd = () => { $('sound').textContent = S.sound ? 'Sound on' : 'Sound off'; $('sound').setAttribute('aria-pressed', S.sound); };
$('sound').onclick = () => { S.sound = !S.sound; snd(); save(); };
addEventListener('keydown', e => {
  if (!G || /SELECT|INPUT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'ArrowLeft') go(G.view - 1); else if (e.key === 'ArrowRight') go(G.view + 1);
  else if (e.key === 'h' && !G.wait) hint(); else if (e.key === 'n' && G.done) next(); else if (e.key === 'f') $('flip').click();
});
function modes() {
  $('modes').replaceChildren(...[['all', 'Cycle all'], ...CYCLE.map(c => [c, CATS[c][0]])].map(([k, t]) => {
    const b = document.createElement('button'); b.textContent = t; b.dataset.mode = k; b.setAttribute('aria-pressed', S.mode === k); b.onclick = () => { S.mode = k; S.turn = 0; modes(); next(); }; return b;
  }));
}
function stats() {
  const rs = Object.entries(S.rec), n = rs.reduce((a, [, r]) => a + r.n, 0);
  $('stats').textContent = n ? `${n} played · streak ${S.streak} · best ${S.best}` : `${all.length} positions`;
  $('bars').innerHTML = CYCLE.map(c => {
    const ps = all.filter(p => p.cat === c), seen = ps.filter(p => S.rec[p.id]), t = seen.reduce((a, p) => a + S.rec[p.id].n, 0), ok = seen.reduce((a, p) => a + S.rec[p.id].ok, 0), pc = t ? Math.round(ok / t * 100) : 0;
    return `<div><strong>${t ? pc + '%' : '–'}</strong><b>${CATS[c][0]}</b><div class="bar"><i style="width:${pc}%"></i></div><p>${t ? 'solved without a mistake. ' : ''}${seen.length} of ${ps.length} positions seen</p></div>`;
  }).join('');
  const weak = all.filter(p => S.rec[p.id] && !S.rec[p.id].run).sort((a, b) => S.rec[b.id].t - S.rec[a.id].t).slice(0, 6), box = $('weak');
  box.replaceChildren(); if (weak.length) {
    const h = document.createElement('h3'); h.textContent = 'Missed last time'; box.append(h, ...weak.map(p => { const b = document.createElement('button'); b.textContent = p.title; b.onclick = () => { start(p); scrollTo({ top: 0, behavior: 'smooth' }); }; return b; }));
  }
}
async function boot() {
  modes(); snd();
  try { const r = await fetch('puzzles.json'); if (!r.ok) throw 0; all = await r.json(); }
  catch { $('task').textContent = 'The positions did not load'; say('<p>Check your connection and reload the page.</p>'); return; }
  const fams = [...new Set(all.filter(p => p.cat !== 'endgame').map(p => p.fam))].sort((a, b) => (MINE.includes(b) - MINE.includes(a)) || a.localeCompare(b));
  $('fam').innerHTML = '<option value="">All openings</option><option value="mine">My usual openings</option>' + fams.map(f => `<option>${esc(f)}</option>`).join('');
  $('fam').value = S.fam; if ($('fam').selectedIndex < 0) $('fam').value = S.fam = ''; $('side').value = S.side; $('ends').checked = S.ends;
  $('fam').onchange = e => { S.fam = e.target.value; next(); }; $('side').onchange = e => { S.side = e.target.value; next(); }; $('ends').onchange = e => { S.ends = e.target.checked; save(); };
  stats();
  let now = null; try { now = all.find(p => p.id === localStorage.getItem(KEY + '-now')); } catch {}
  now && (S.mode === 'all' || S.mode === now.cat) ? start(now) : next();
  connect();
}
boot();
}
