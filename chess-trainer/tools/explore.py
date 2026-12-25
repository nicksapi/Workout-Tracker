"""From each scene, follow the engine's best line and print the alternatives at every user move.
usage: explore.py scenes.txt prefix [nodes] [usermoves]"""
import sys
from common import *
pool = Pool(); N = int(sys.argv[3]) if len(sys.argv) > 3 else 300000; K = int(sys.argv[4]) if len(sys.argv) > 4 else 5
def one(l):
    id, side, rest = l.split(' ', 2)
    if rest.startswith('fen '): b = chess.Board(rest[4:])
    else:
        b = chess.Board()
        for t in rest.split():
            if t[0].isdigit(): continue
            try: b.push_san(t)
            except Exception as x: return f'{id} BAD {t} {x}'
    me = side == 'w'
    if b.turn != me: return f'{id} WRONG SIDE'
    r, n = [], 0
    while n < K and not b.is_game_over():
        mine = b.turn == me
        inf = pool.engine().analyse(b, chess.engine.Limit(nodes=N), multipv=3 if mine else 1)
        c = [(b.san(x['pv'][0]), x['score'].pov(me).score(mate_score=10000)) for x in inf if x.get('pv')]
        if mine: r.append(f'{b.fullmove_number}.{c[0][0]}({c[0][1]}' + ''.join(f' {a}{v}' for a, v in c[1:]) + ')'); n += 1
        else: r.append(c[0][0])
        b.push(inf[0]['pv'][0])
    return id + ' ' + ' '.join(r)
for o in pool.map(one, [l.strip() for l in open(sys.argv[1]) if l.startswith(sys.argv[2])]): print(o, flush=True)
