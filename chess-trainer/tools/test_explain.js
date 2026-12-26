// python3 tools/test_explain.py | node tools/test_explain.js     compares the page's explanations with the ones in the data
const fs = require('fs'), path = require('path'), w = {}; new Function('window', fs.readFileSync(path.join(__dirname, '../public/vendor/chess.js'), 'utf8'))(w);
const { Chess } = w.ChessLib, Explain = require('../public/explain.js');
const map = c => Object.fromEntries(c.board().flat().filter(Boolean).map(x => [x.square, { p: x.color + x.type }]));
let n = 0, bad = 0;
for (const l of fs.readFileSync(0, 'utf8').trim().split('\n')) {
  const [fen, u, prev, want, tips] = JSON.parse(l), c = new Chess(fen), had = c.isCheck(), b = map(c), rights = /[KQ]/.test(fen.split(' ')[2]) && c.turn() === 'w' || /[kq]/.test(fen.split(' ')[2]) && c.turn() === 'b';
  const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }), got = Explain.move(b, map(c), m, prev && { to: prev[0].slice(2, 4), captured: prev[1] }, rights); n++;
  const h = Explain.hints(b, map(c), m, had, c.isCheck()).join(' | '); if (h !== tips.join(' | ') && ++bad <= 12) console.log(fen, m.san, '\n  python:', tips, '\n  page:  ', h);
  if (got !== want && ++bad <= 12) console.log(fen, m.san, '\n  python:', want, '\n  page:  ', got);
}
console.log(n, 'moves compared,', bad, 'different'); process.exit(bad ? 1 : 0);
