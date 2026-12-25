"""Fast check of authored lines: legality, side to move, length, and engine opinion of each trained move.
usage: check.py file.txt [nodes]"""
import sys
from common import *
pool = Pool(); N = int(sys.argv[2]) if len(sys.argv) > 2 else 150000
def one(e):
    out = []; b = chess.Board(e['fen']) if e['fen'] else chess.Board()
    me = e['side'] == 'w'; n = 0
    for i, (san, c) in enumerate(e['moves']):
        try: mv = b.parse_san(san)
        except Exception as x: out.append(f'  ILLEGAL {san}: {x}'); break
        if i >= e['start'] and b.turn == me:
            n += 1
            if not c: out.append(f'  no comment on {san}')
            inf = pool.engine().analyse(b, chess.engine.Limit(nodes=N), multipv=3)
            sc = lambda x: x['score'].pov(me).score(mate_score=10000)
            cand = [(x['pv'][0], sc(x)) for x in inf if x.get('pv')]
            s = next((s for m, s in cand if m == mv), None)
            if s is None: s = sc(pool.engine().analyse(b, chess.engine.Limit(nodes=N//2), root_moves=[mv]))
            loss = win(cand[0][1]) - win(s)
            if loss > 3 or s < -110:
                out.append(f"  {b.fullmove_number}.{b.san(mv)} {s:+d} loss {loss:.1f}% | " + ', '.join(f'{b.san(m)} {v:+d}' for m, v in cand) + f' | {b.variation_san(inf[0]["pv"][:8])}')
        elif i == e['start'] and b.turn != me: out.append('  START ON WRONG SIDE')
        b.push(mv)
    if not 3 <= n <= 6: out.append(f'  {n} user moves')
    return e['title'] + ' / ' + e['family'], out
es = list(parse_file(sys.argv[1]))
for t, o in pool.map(one, es):
    if o: print(t); print('\n'.join(o), flush=True)
print(len(es), 'lines checked')
