'use strict';
/* Stockfish 19 lite in a Web Worker. Engine.run(fen, opts) resolves with [{ cp, pv:[uci...], depth }] from the mover's side, best line first.
   A new call stops the one before it, which then resolves with what it had, marked cut. Rejects when the engine cannot start. */
const Engine = (() => {
  let worker, ready, job = null, waiting = null;
  function boot() {
    return ready ||= new Promise((ok, fail) => {
      const timer = setTimeout(() => fail(new Error('timeout')), 30000);
      try { worker = new Worker('vendor/stockfish-19-lite-single.js'); } catch (e) { clearTimeout(timer); fail(e); return; }
      worker.onerror = e => { clearTimeout(timer); fail(e); };
      worker.onmessage = e => {
        const s = String(e.data);
        if (s === 'uciok') worker.postMessage('isready');
        else if (s === 'readyok') { clearTimeout(timer); worker.onmessage = e => line(String(e.data)); ok(); }
      };
      worker.postMessage('uci');
    });
  }
  function line(s) {
    if (!job) return;
    if (s.startsWith('bestmove')) { const j = job, out = j.lines.filter(Boolean); job = null; out.cut = j.cut; j.ok(out); if (waiting) { const w = waiting; waiting = null; begin(w); } return; }
    const m = s.match(/^info depth (\d+) .*?multipv (\d+) .*?score (cp|mate) (-?\d+)(?! (?:upper|lower)bound).*? pv (.+)$/);
    if (!m || / (upper|lower)bound/.test(s)) return;
    const n = +m[4], cp = m[3] === 'cp' ? n : n > 0 ? 10000 - n : -10000 - n;
    job.lines[m[2] - 1] = { cp, depth: +m[1], pv: m[5].trim().split(' ') };
    job.info?.(job.lines.filter(Boolean));
  }
  function begin(j) {
    job = j;
    worker.postMessage('setoption name MultiPV value ' + (j.multipv || 1));
    worker.postMessage('position fen ' + j.fen);
    worker.postMessage('go ' + (j.nodes ? 'nodes ' + j.nodes : 'movetime ' + (j.ms || 700)));
  }
  async function run(fen, opts = {}) {
    await boot();
    return new Promise(ok => {
      const j = { fen, ok, lines: [], ...opts };
      if (!job) return begin(j);
      waiting?.ok([]); waiting = j; job.cut = true; worker.postMessage('stop');
    });
  }
  return { run, boot, stop() { waiting?.ok([]); waiting = null; if (job) worker.postMessage('stop'); } };
})();
