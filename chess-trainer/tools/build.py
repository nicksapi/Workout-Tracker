"""Turn content/*.txt into public/puzzles.json.

For every position where the player has to move we store an evaluation of EVERY legal move, so the page can
judge anything without an engine. Strong alternatives get their own engine-made continuation.
Results are cached in .cache/ so a rebuild only analyses what changed.   usage: build.py [file ...]"""
import sys, json, hashlib, time
from common import *
CATS = {'openings-white': 'opening', 'openings-black': 'opening', 'transform': 'transform', 'defense': 'defense', 'endgame': 'endgame'}
CDIR = os.path.join(HERE, '..', '.cache'); os.makedirs(CDIR, exist_ok=True)
OUT = os.path.join(HERE, '..', 'public', 'puzzles.json'); os.makedirs(os.path.dirname(OUT), exist_ok=True)
pool = Pool()
ALT, OK = 2.5, 6.0      # win% lost: up to ALT is "also great", up to OK is "playable", beyond is a mistake

def cached(key, f):
    p = os.path.join(CDIR, hashlib.sha1(key.encode()).hexdigest()[:20] + '.json')
    if os.path.exists(p): return json.load(open(p))
    r = f(); json.dump(r, open(p + '.tmp%d' % threading.get_ident(), 'w')); os.replace(p + '.tmp%d' % threading.get_ident(), p); return r

def grade(b, deep):
    """uci -> [cp from mover's view, engine reply uci or None] for every legal move, best lines searched deeper."""
    wide, top = (150000, 400000) if deep else (80000, 200000)
    def run():
        me, res = b.turn, {}
        n = b.legal_moves.count()
        for nodes, mpv in ((wide, n), (top, min(5, n))):
            for x in pool.engine().analyse(b, chess.engine.Limit(nodes=nodes), multipv=mpv):
                if x.get('pv'):
                    pv = x['pv']; res[pv[0].uci()] = [x['score'].pov(me).score(mate_score=10000), pv[1].uci() if len(pv) > 1 else None, mpv < n or n <= 5]
        # A move only the shallow pass saw may not outrank the deeply searched ones.
        floor = min(v[0] for v in res.values() if v[2])
        return {u: [v[0] if v[2] else min(v[0], floor), v[1]] for u, v in res.items()}
    return cached(f'grade2 {b.fen()} {wide} {top}', run)

def reply(b):
    return cached(f'reply {b.fen()}', lambda: pool.engine().analyse(b, chess.engine.Limit(nodes=150000))['pv'][0].uci())

def node(b, line, left, depth):
    """line: authored remaining [(san, comment)] or None. left: user moves still to play. depth 0 = main line, 1 = branch."""
    g = grade(b, depth == 0)
    main = b.parse_san(line[0][0]).uci() if line else max(g, key=lambda u: g[u][0])
    best = max(v[0] for v in g.values()); wb = win(best)
    ranked = sorted(g, key=lambda u: -g[u][0]); moves, alts = [], []
    for u in ranked:
        cp, rep = g[u]; loss = wb - win(cp); mv = chess.Move.from_uci(u)
        if u == main: st = 'm'
        elif loss <= ALT: st = 'a'; alts.append(u)
        elif loss <= OK or (cp >= 400 and best >= 400): st = 'k'
        else: st = 'x'
        san = b.san(mv); r = ''
        if st == 'x' and rep: b.push(mv); r = b.san(chess.Move.from_uci(rep)); b.pop()
        moves.append([u, san, cp, st] + ([r] if r else []))
    alts = alts[:2] if depth == 0 else []
    for m in moves:          # good moves we did not map out: praised, but not playable any further
        if m[3] == 'a' and m[0] not in alts: m[3] = 'g'
    o = {'m': moves}
    if line and line[0][1]: o['c'] = line[0][1]
    if left > 1:
        o['n'] = {}
        for u in [main] + alts:
            b.push_uci(u)
            if not b.is_game_over():
                cont = line[1:] if (line and u == main) else None
                rm = b.parse_san(cont[0][0]) if cont else chess.Move.from_uci(reply(b))
                rs = b.san(rm); b.push(rm)
                if not b.is_game_over():
                    o['n'][u] = [rm.uci(), rs, node(b, cont[1:] if cont else None, left - 1, depth if (line and u == main) else 1)]
                b.pop()
            b.pop()
    return o

def puzzle(a):
    cat, e = a
    b = chess.Board(e['fen']) if e['fen'] else chess.Board()
    pre = []
    for san, _ in e['moves'][:e['start']]:
        mv = b.parse_san(san); pre.append([mv.uci(), b.san(mv)]); b.push(mv)
    rest = e['moves'][e['start']:]
    n = (len(rest) + 1) // 2
    d = dict(id=hashlib.sha1((cat + e['title'] + e['family']).encode()).hexdigest()[:8], cat=cat, title=e['title'], fam=e['family'],
             side=e['side'], kind=e['kind'], plan=e['plan'], n=n, pre=pre, tree=node(b, rest, n, 0))
    if e['fen']: d['fen'] = e['fen']
    return d

if __name__ == '__main__':
    todo = [(c, e) for f, c in CATS.items() for e in parse_file(os.path.join(CONTENT, f + '.txt')) if len(sys.argv) < 2 or f in sys.argv[1:]]
    t, out = time.time(), []
    for i, d in enumerate(pool.map(puzzle, todo)):
        out.append(d)
        if i % 10 == 9: print(i + 1, '/', len(todo), round(time.time() - t), 's', flush=True)
    assert len({d['id'] for d in out}) == len(out), 'duplicate title'
    if len(sys.argv) < 2: json.dump(out, open(OUT, 'w'), separators=(',', ':'), ensure_ascii=False)
    print('done', len(out), os.path.getsize(OUT) if os.path.exists(OUT) else 0)
