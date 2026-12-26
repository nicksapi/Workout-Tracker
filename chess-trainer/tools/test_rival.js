// node tools/test_rival.js [every] [offset]   The opponent in Play on and Win it must not hang anything. Needs no engine: tools/rival_lines.json holds
// Stockfish's first eight moves for positions from real games and from Win it. HIDDEN in rival.js comes from 420 of the player's games:
// 686 opponent moves cost 15% or more, 128 left something to take for free, 558 did not; those are counted by what punished them.
const fs = require('fs'), path = require('path'), P = path.join(__dirname, '../public/'), w = {}; new Function('window', fs.readFileSync(P + 'vendor/chess.js', 'utf8'))(w);
global.Explain = require(P + 'explain.js'); global.Insight = require(P + 'insight.js'); const R = require(P + 'rival.js'), C = w.ChessLib.Chess, L = JSON.parse(fs.readFileSync(path.join(__dirname, 'rival_lines.json')));
const win = c => 100 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, c)))); let bad = 0, every = +process.argv[2] || 1, off = +process.argv[3] || 0;
for (const t of ['game', 'win']) {
  let n = 0, sum = 0, slip = 0, big = 0, hang = 0;
  for (const [k, fen, l] of L.filter((_, i) => i % every === off)) if (k === t && l.length > 1) { const xs = l.map(([cp, pv]) => ({ cp, pv: pv.split(' ') })); for (let i = 0; i < 40; i++) {
    const x = R.pick(xs, fen, Math.random, C), d = win(xs[0].cp) - win(x.cp); n++; sum += d; if (d > 2.5) slip++; if (d > 10) big++;
    if (xs[0].cp - x.cp >= 70 && (R.gift(fen, x.pv[0], C) >= 2 || R.drop(fen, x.pv, C) >= Math.max(2, R.drop(fen, xs[0].pv, C) + 2))) { hang++; if (hang < 5) console.log('hangs', fen, x.pv.join(' ')); }
  } }
  console.log(`${t}: ${n} moves, ${(sum / n).toFixed(2)}% lost per move, ${(slip / n * 100).toFixed(1)}% slips, ${(big / n * 100).toFixed(1)}% large but hidden, ${hang} hang something`); bad += hang + (slip === 0);
}
process.exit(bad ? 1 : 0);
