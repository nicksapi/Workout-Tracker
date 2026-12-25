"""Replay every branch of public/puzzles.json with python-chess and check what the page relies on."""
import json, sys, collections
from common import *
P = json.load(open(os.path.join(HERE, '..', 'public', 'puzzles.json'), encoding='utf8'))
bad, st, nodes = [], collections.Counter(), 0
def walk(p, b, n, left, path):
    global nodes; nodes += 1
    where = f"{p['title']} {path}"
    legal = {m.uci(): b.san(m) for m in b.legal_moves}
    if {m[0]: m[1] for m in n['m']} != legal: bad.append(where + ': move list differs from the legal moves')
    if sum(m[3] == 'm' for m in n['m']) != 1: bad.append(where + ': needs exactly one main move')
    if b.turn != (p['side'] == 'w'): bad.append(where + ': wrong side to move')
    for m in n['m']:
        st[m[3]] += 1
        if m[3] in 'ma' and left > 1:
            b.push_uci(m[0])
            if m[0] in n['n']:
                u, s, c = n['n'][m[0]]
                if b.san(chess.Move.from_uci(u)) != s: bad.append(where + ': reply mislabelled')
                b.push_uci(u); walk(p, b, c, left - 1, path + ' ' + m[1] + ' ' + s); b.pop()
            elif not b.is_game_over(): st["short"] += 1
            b.pop()
for p in P:
    b = chess.Board(p.get('fen') or chess.STARTING_FEN)
    for u, s in p['pre']:
        if b.san(chess.Move.from_uci(u)) != s: bad.append(p['title'] + ': lead-in mislabelled')
        b.push_uci(u)
    if not 3 <= p['n'] <= 6: bad.append(f"{p['title']}: {p['n']} moves")
    walk(p, b, p['tree'], p['n'], '')
    n = p['tree']
    while n:
        if not n.get('c'): bad.append(p['title'] + ': a main move has no explanation')
        m = next(m for m in n['m'] if m[3] == 'm'); top = max(x[2] for x in n['m'])
        if win(top) - win(m[2]) > 6 and not (m[2] >= 400): bad.append(f"{p['title']}: main move {m[1]} {m[2]} is well below the best {top}")
        n = (n.get('n') or {}).get(m[0], [0, 0, None])[2]
print(len(P), 'positions,', nodes, 'decisions,', dict(st), dict(collections.Counter(p['cat'] for p in P)))
print('\n'.join(bad) or 'all good'); sys.exit(bool(bad))
