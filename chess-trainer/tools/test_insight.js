// node tools/test_insight.js [every] [samples] [offset]     runs the concept texts over the stored positions: no crash, no leak of the move, no empty talk
const fs = require('fs'), path = require('path'), w = {}; new Function('window', fs.readFileSync(path.join(__dirname, '../public/vendor/chess.js'), 'utf8'))(w);
global.Explain = require('../public/explain.js'); const { Chess } = w.ChessLib, I = require('../public/insight.js'), D = path.join(__dirname, '../public/data/'), J = f => JSON.parse(fs.readFileSync(D + f));
const every = +process.argv[2] || 1, show = +process.argv[3] || 0, off = +process.argv[4] || 0, map = c => Object.fromEntries(c.board().flat().filter(Boolean).map(x => [x.square, { p: x.color + x.type }])), mv = (c, u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
let n = 0, bad = []; const keys = {}, seen = new Set(), planKeys = {}, samples = []; let flawless = 0, wrong = 0, same = 0, t0 = Date.now();
function node(fen, x, prev, took) {
  if (!x || seen.has(fen)) return; seen.add(fen); const c = new Chess(fen), me = c.turn(), ms = x.m.split(';').map(q => q.split(',')), m = ms.find(q => q[3] === 'm'), b = map(c);
  if (n++ % every === off) {
    const nx = x.n?.[m[0]], y = nx && (Array.isArray(nx[0]) ? nx[0] : nx), next = y && (y[2].m.split(';').map(q => q.split(',')).find(q => q[3] === 'm') || [])[0], r = fen.split(' ')[2], castle = me === 'w' ? /[KQ]/.test(r) : /[kq]/.test(r), foeCastle = me === 'w' ? /[kq]/.test(r) : /[KQ]/.test(r);
    const o = { prev, took, next, castle, mate: m[1].endsWith('#') }, fs1 = I.feats(b, m[0], o), k = fs1[0].key, best = Math.max(...ms.map(q => +q[2])), win = z => 100 / (1 + Math.exp(-.00368208 * Math.max(-1500, Math.min(1500, z))));
    keys[k] = (keys[k] || 0) + 1; const good = ms.filter(q => win(best) - win(+q[2]) <= 6).length, gaps = ms.map(q => win(best) - win(+q[2])).sort((a, z) => a - z);
    const pos = I.position(b, me, { cp: best, good, gap: gaps[1] ?? 99, castle, foeCastle, best: { u: m[0], san: m[1], key: k } }); for (const p of pos.plans) planKeys[p.key] = (planKeys[p.key] || 0) + 1;
    const all = [pos.state, ...pos.plans.map(p => p.text), pos.foe, pos.kind, I.hint(k), fs1[0].vague].join(' | '), to = m[0].slice(2, 4), san = m[1].replace(/[+#]/, '');
    if (/undefined|NaN|null|\[object/.test(all + JSON.stringify(fs1))) bad.push(fen + ' ' + all); if (pos.plans.some(p => new RegExp('(^|[^a-z])' + to).test(p.text)) || san.length > 2 && all.includes(san)) bad.push('LEAK ' + fen + ' ' + san + ' ' + all); if (pos.plans.length < 2) bad.push('FEW ' + fen + JSON.stringify(pos.plans));
    const wr = ms.filter(q => 'xbk'.includes(q[3])).slice(0, 6); for (const q of wr) { wrong++; const fl = I.flaws(b, q[0], m[0]); if (/undefined/.test(fl.join())) bad.push('FLAW ' + fen); if (!fl.length) flawless++; }
    if (show && Math.random() < show / 900) samples.push(`\n${fen}  BEST ${m[1]} [${fs1.map(z => z.key + ': ' + z.does).join(' / ')}] was: ${x.h[0]}\n   ${pos.state}\n   - ${pos.plans.map(p => p.text).join('\n   - ')}\n   ${pos.foe} ${pos.kind}\n   ${wr.slice(0, 3).map(q => q[1] + ' ' + q[3] + ': ' + I.flaws(b, q[0], m[0]).join(', ')).join(' | ')}`);
  }
  for (const [u, l] of Object.entries(x.n || {})) for (const y of Array.isArray(l[0]) ? l : [l]) { const d = new Chess(fen); mv(d, u); const q = mv(d, y[0]); node(d.fen(), y[2], y[0], !!q.captured); }
}
const from = (pre, fen) => { const c = fen ? new Chess(fen) : new Chess(); let q; for (const [u] of pre) q = mv(c, u); return [c.fen(), pre.at(-1)?.[0], !!q?.captured]; };
const T = {}; for (const f of fs.readdirSync(D)) if (f.startsWith('trees-')) Object.assign(T, J(f));
for (const p of J('index.json')) { const [f, u, t] = from(p.pre, p.fen); node(f, T[p.id], u, t); } for (const p of J('threats.json')) { const [f, u, t] = from(p.pre); node(f, p.tree, u, t); }
for (const c of J('coach.json')) { const d = J(`coach-${c.key}.json`), [f] = from(d.root); for (const y of d.r) { const g = new Chess(f), q = mv(g, y[0]); node(g.fen(), y[2], y[0], !!q.captured); } }
const pc = o => Object.entries(o).sort((a, z) => z[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ');
console.log(samples.join('\n')); console.log(`${n} positions in ${Date.now() - t0} ms\nconcepts: ${pc(keys)}\nplans: ${pc(planKeys)}\nweaker moves without a visible flaw ${flawless} of ${wrong}\n${bad.length} problems\n${bad.slice(0, 8).join('\n')}`); process.exit(bad.length ? 1 : 0);
