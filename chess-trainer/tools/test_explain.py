"""Write python's reasons for many moves as JSON lines for tools/test_explain.js, which compares them with the page's copy."""
import json, sys, glob
from common import *; from describe import describe, hints
D = os.path.join(HERE, '..', 'public', 'data'); T = {}
for f in glob.glob(D + '/trees-*.json'): T.update(json.load(open(f, encoding='utf8')))
seen = set()
def walk(b, n, prev, took):
    for u in (n.get('n') or {}):
        pass
    for m in n['m'].split(';')[:6]:
        mv = chess.Move.from_uci(m.split(',')[0]); k = (b.epd(), mv.uci())
        if k in seen: continue
        seen.add(k); print(json.dumps([b.fen(), mv.uci(), [prev.uci(), took] if prev else None, describe(b, mv, prev, took), hints(b, mv)]))
    for u, x in (n.get('n') or {}).items():
        b.push_uci(u); r = chess.Move.from_uci(x[0]); t = b.is_capture(r); b.push(r); walk(b, x[2], r, t); b.pop(); b.pop()
for p in json.load(open(D + '/index.json', encoding='utf8'))[::int(sys.argv[1]) if len(sys.argv) > 1 else 6]:
    b = chess.Board(p.get('fen') or chess.STARTING_FEN); prev, took = None, False
    for u, _ in p['pre']: prev = chess.Move.from_uci(u); took = b.is_capture(prev); b.push(prev)
    walk(b, T[p['id']], prev, took)
