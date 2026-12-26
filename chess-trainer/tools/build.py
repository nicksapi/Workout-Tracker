"""Turn content/*.txt into public/data/*.json.

For every position where the player has to move we store an evaluation of EVERY legal move, so the page can judge
anything without an engine. The authored moves come first, then the engine carries the main line on so the plan has
time to unfold. Strong alternatives get a short continuation of their own. Each move by either side gets a reason
(tools/describe.py, unless content has one) and each decision two hints.
Results are cached in .cache/, so a rebuild only analyses what changed.   usage: build.py [file ...]"""
import sys, json, hashlib, time
from common import *
from describe import describe, hints, brief
CATS = {'openings-white': 'opening', 'openings-black': 'opening', 'openings-yours': 'opening', 'your-games': '', 'transform': 'transform', 'defense': 'defense', 'endgame': 'endgame'}
CDIR = os.path.join(HERE, '..', '.cache'); os.makedirs(CDIR, exist_ok=True)
OUT = os.path.join(HERE, '..', 'public', 'data'); os.makedirs(OUT, exist_ok=True)
pool = Pool()
PLANS = load_plans()
ALT, OK = 2.5, 6.0      # win% lost: up to ALT is "also great", up to OK is "playable", beyond is a mistake
LENGTH = dict(opening=9, transform=9, defense=8, endgame=8)   # how many moves the main line is carried to
BRANCH = 4              # how many moves a line lasts once the player picks a strong alternative
CHUNKS = 16

def path(key): return os.path.join(CDIR, hashlib.sha1(key.encode()).hexdigest()[:20] + '.json')
def cached(key, f):
    p = path(key)
    if os.path.exists(p): return json.load(open(p))
    r = f(); t = p + '.tmp%d' % threading.get_ident(); json.dump(r, open(t, 'w')); os.replace(t, p); return r

def grade(b, deep):
    """uci -> [cp from mover's view, engine reply uci or None] for every legal move, best lines searched deeper."""
    key = lambda w, t: f'grade2 {b.fen()} {w} {t}'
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
    return cached(key(wide, top), run)

def reply(b, deep=False):
    if deep: return cached(f'reply2 {b.fen()}', lambda: pool.engine().analyse(b, chess.engine.Limit(nodes=350000))['pv'][0].uci())
    return cached(f'reply {b.fen()}', lambda: pool.engine().analyse(b, chess.engine.Limit(nodes=150000))['pv'][0].uci())

def threat(b):
    """What the side that just moved would do with a free move, if that wins something. SAN or None."""
    if b.is_check() or b.is_game_over(): return None
    def run():
        side = not b.turn; e, lim = pool.engine(), chess.engine.Limit(nodes=60000)
        n = b.copy(stack=False); n.push(chess.Move.null()); n = n.copy(stack=False)
        if not n.is_valid() or n.is_game_over(): return None
        now = e.analyse(b, lim)['score'].pov(side).score(mate_score=10000); x = e.analyse(n, lim)
        then = x['score'].pov(side).score(mate_score=10000); m = x['pv'][0]
        if win(then) - win(now) < 16 or not (n.is_capture(m) or n.gives_check(m) or m.promotion or then > 9000): return None
        return n.san(m)
    return cached(f'threat {b.epd()}', run)

def why(b, mv, prev, took, text='', threats=True):
    """Reason for a move: the written one if there is one, plus the threat behind it."""
    t = text or describe(b, mv, prev, took)
    if threats:
        a = b.copy(stack=False); a.push(mv); x = threat(a)
        if x and x.rstrip('+#') not in t: t += f' The threat is {x}.'
    return t

def node(b, line, left, main_line, prev, took):
    """line: authored remaining [(san, comment)]. left: player moves still to play."""
    g = grade(b, main_line); me = b.turn
    main = b.parse_san(line[0][0]).uci() if line else max(g, key=lambda u: g[u][0])
    best = max(v[0] for v in g.values()); wb = win(best); moves, alts = [], []
    for u in sorted(g, key=lambda u: -g[u][0]):
        cp, rep = g[u]; loss = wb - win(cp); mv = chess.Move.from_uci(u)
        if u == main: st = 'm'
        elif loss <= ALT: st = 'a'; alts.append(u)
        elif loss <= OK or (cp >= 400 and best >= 400): st = 'k'
        else: st = 'x' if loss < 20 else 'b'
        san = b.san(mv); r = ''
        b.push(mv)
        if not b.is_game_over(): r = b.san(chess.Move.from_uci(rep or reply(b)))      # what the opponent answers, for every move
        b.pop()
        moves.append([u, san, cp, st, r])
    lost = not line and (best < -700 or (best > 700 and best < 9000))
    go_on = left > 1 and not (lost and main_line and left <= 5)      # a decided game needs no more moves
    alts = alts[:2] if main_line and go_on else []
    for m in moves:          # good moves without a line of their own
        if m[3] == 'a' and m[0] not in alts: m[3] = 'g'
    mm = chess.Move.from_uci(main)
    o = {'c': why(b, mm, prev, took, line[0][1] if line else '', main_line), 'h': hints(b, mm, main_line and prev and threat(b))}
    if alts: o['w'] = {u: describe(b, chess.Move.from_uci(u), prev, took) for u in alts}
    if go_on:
        o['n'] = {}
        for u in [main] + alts:
            on = main_line and u == main; mv = chess.Move.from_uci(u); t1 = b.is_capture(mv); b.push(mv)
            if not b.is_game_over():
                cont = line[1:] if (line and on) else []
                rm = b.parse_san(cont[0][0]) if cont else chess.Move.from_uci(reply(b, on))
                rs, rw, t2 = b.san(rm), why(b, rm, mv, t1, cont[0][1] if cont else '', main_line), b.is_capture(rm); b.push(rm)
                if not b.is_game_over():
                    o['n'][u] = [rm.uci(), rs, node(b, cont[1:], left - 1 if on else min(left - 1, BRANCH - 1), on, rm, t2), rw]
                b.pop()
            b.pop()
        if not o['n']: del o['n']
    if not main_line and 'n' not in o:                               # the plans once a side line is over
        a = b.copy(stack=False); a.push(mm)
        if not a.is_game_over(): x = brief(a, 'w' if me else 'b'); o['e'] = ['White ' + x[1], 'Black ' + x[2]]
    o['m'] = ';'.join(','.join(map(str, m)).rstrip(',') for m in moves)
    return o

def puzzle(a):
    cat, e = a; cat = cat or e['cat']
    b = chess.Board(e['fen']) if e['fen'] else chess.Board()
    pre, prev, took = [], None, False
    for san, _ in e['moves'][:e['start']]:
        mv = b.parse_san(san); pre.append([mv.uci(), b.san(mv)]); prev, took = mv, b.is_capture(mv); b.push(mv)
    rest = e['moves'][e['start']:]
    d = dict(id=hashlib.sha1((cat + e['title'] + e['family']).encode()).hexdigest()[:8], cat=cat, title=e['title'], fam=e['family'], side=e['side'], kind=e['kind'], pre=pre)
    auto = brief(b, e['side'])
    d['intro'] = e['intro'] or auto[0]
    d['aims'] = [('White wants to ' + e['white'] + '.') if e['white'] else 'White ' + auto[1], ('Black wants to ' + e['black'] + '.') if e['black'] else 'Black ' + auto[2]]
    d['op'], d['big'], d['next'] = (lambda x: (x[:2], x[2], x[3]))(PLANS.get(e['title'], ['', '', '', '']))
    d['tree'] = node(b, rest, max(LENGTH[cat], (len(rest) + 1) // 2), True, prev, took)
    n, x = 0, d['tree']
    while x:
        n += 1; u = next(m.split(',')[0] for m in x['m'].split(';') if m.split(',')[3] == 'm'); x = x['n'][u][2] if 'n' in x and u in x['n'] else None
    d['n'] = n
    for k in ('plan', 'fen', 'note', 'was'):
        if e[k]: d[k] = e[k]
    return d

if __name__ == '__main__':
    todo = [(c, e) for f, c in CATS.items() for p in [os.path.join(CONTENT, f + '.txt')] if os.path.exists(p) for e in parse_file(p) if len(sys.argv) < 2 or f in sys.argv[1:]]
    t, out = time.time(), []
    for i, d in enumerate(pool.map(puzzle, todo)):
        out.append(d)
        if i % 10 == 9: print(i + 1, '/', len(todo), round(time.time() - t), 's', flush=True)
    assert len({d['id'] for d in out}) == len(out), 'duplicate title'
    if len(sys.argv) < 2:
        J = lambda n, x: json.dump(x, open(os.path.join(OUT, n), 'w', encoding='utf8'), separators=(',', ':'), ensure_ascii=False)
        parts = [{} for _ in range(CHUNKS)]
        for d in out: d['part'] = int(d['id'], 16) % CHUNKS; parts[d['part']][d['id']] = d.pop('tree')
        J('index.json', out)
        for i, x in enumerate(parts): J(f'trees-{i}.json', x)
    print('done', len(out))
