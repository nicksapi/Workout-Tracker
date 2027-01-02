"""The openings coach: content/coach.txt plus the replies met in the player's own games -> public/data/coach*.json.
usage: coach.py games.pkl [course ...]      (games.pkl: list of {me, mv:[uci...]}; it only sets how often each reply comes up)
Every position where the player moves stores a grade for every legal move, as in build.py. Your move has one main choice, the
opponent's replies branch: n[uci] = [[replyUci, replySan, node, why, weight, flag], ...], flag 1 = a reply that can be punished, 2 = one that simply hangs something."""
import sys, pickle, collections, build
from build import *
DB = collections.defaultdict(collections.Counter)

def load(src):
    for g in pickle.load(open(src, 'rb')):
        b = chess.Board()
        for u in g['mv'][:22]:
            if b.turn != (g['me'] == 'w'): DB[(g['me'], b.epd())][u] += 1        # the opponent to move
            else: DB[(g['me'], b.epd())][u] += 1
            b.push_uci(u)

def deep(b, us):
    lim = chess.engine.Limit(nodes=6000000)
    return cached(f'deep {b.fen()} {us}', lambda: [pool.engine().analyse(b, lim, root_moves=[chess.Move.from_uci(u)])['score'].pov(b.turn).score(mate_score=10000) for u in us])

def parse():
    out, c, ch = [], None, None
    for l in open(os.path.join(CONTENT, 'coach.txt'), encoding='utf8'):
        l = l.strip()
        if not l or l[0] == '#' and l[1] != '#': continue
        if l[0] == '=': k, t, s, r = [x.strip() for x in l[1:].split('|')]; c = dict(key=k, title=t, side=s, root=r.split(), intro='', skip=[], ch=[], lines=[]); out.append(c); ch = None
        elif l.startswith('##'): t, m = [x.strip() for x in l[2:].split('|')]; ch = dict(t=t, moves=m.split(), big='', next=''); c['ch'].append(ch)
        elif l[0] == '>':
            mv = []
            for t in re.findall(r'\{[^}]*\}|[^\s{]+', l[1:]):
                if t[0] == '{': mv[-1][1] = t[1:-1].strip()
                else: mv.append([t, ''])
            c['lines'].append(mv)
        else: k, v = l.split(':', 1); (ch if ch and k in ch else c)[k] = v.split() if k == 'skip' else v.strip()
    return out

class Course:
    def __init__(s, c):
        s.c, s.me, s.rep, s.their, s.note, s.warn = c, c['side'] == 'w', {}, collections.defaultdict(dict), {}, []
        s.nodes = 0; s.seen = {}
        for ln in c['lines']:
            b = chess.Board()
            for tok, why_ in ln:
                san, _, pct = tok.partition('%')
                try: m = b.parse_san(san)
                except ValueError: raise SystemExit(f"{c['key']}: {' '.join(x for x, _ in ln)}: {san} is not legal")
                k = b.epd()
                if b.turn == s.me:
                    if s.rep.setdefault(k, m.uci()) != m.uci(): s.warn.append(f"two moves for one position: {b.fen()} {s.rep[k]} {m.uci()}")
                elif pct or m.uci() not in s.their[k]: s.their[k][m.uci()] = int(pct) / 100 if pct else .12
                if why_: s.note[(k, m.uci())] = why_
                b.push(m)

    def replies(s, b, best, slips, prob):
        """(uci, share) of the opponent's moves worth knowing here: met in games, in the written lines, or the engine's choice."""
        k = b.epd(); f = DB[(s.c['side'], k)]; tot = sum(f.values()); w = {}
        for u, n in f.items():
            if n >= 2 and n / tot >= .04 or n >= 6: w[u] = n / tot
        for u, n in s.their[k].items(): w[u] = max(w.get(u, 0), n)
        if not s.their[k] and best: w[best] = max(w.get(best, 0), .2)
        no = {b.parse_san(x).uci() for x in s.c['skip']} if len(b.move_stack) == len(s.c['root']) else set(); w = {u: n for u, n in w.items() if u not in no}
        top = sorted(w.items(), key=lambda x: -x[1])[:max(8 if len(b.move_stack) <= len(s.c['root']) + 1 else 5, len(s.their[k]))]
        top += [(u, n / tot) for u, n in f.most_common() if u in slips and u not in dict(top) and u not in no and (n >= 2 or prob >= .04)][:4]      # rarer, but wrong
        z = sum(x for _, x in top); return [(u, x / z) for u, x in top]

    def after(s, b, prob, mine, due, prev, took):
        """the opponent to move: [[uci, san, node, why, weight, flag]...]"""
        if b.is_game_over(): return []
        g = grade(b, False); best = max(g, key=lambda u: g[u][0]); wb = win(g[best][0]); out = []
        slips = {u for u in g if wb - win(g[u][0]) >= 7 and win(g[u][0]) <= 45}
        for u, p in s.replies(b, best, slips, prob):
            m = chess.Move.from_uci(u); loss = wb - win(g[u][0]); bad = u in slips
            need = max(due - 1, 4 if bad else 2); t2 = b.is_capture(m); san = b.san(m); text = s.note.get((b.epd(), u)) or why(b, m, prev, took, '', True)
            n0 = DB[(s.c['side'], b.epd())][u]; b.push(m)
            line = b.epd() in s.rep
            if not b.is_game_over() and (line or bad or mine < 9 and (need > 0 and prob * p > .003 or prob * p >= .015)):
                nd = s.node(b, prob * p, mine + 1, need, m, t2); out.append([u, san, nd, text, round(p, 3), int(bad)] + ([[round(loss, 1), n0]] if bad else []))
            b.pop()
        return out

    def node(s, b, prob, mine, due, prev, took):
        s.nodes += 1; g = grade(b, prob >= .04 or b.epd() in s.rep); best = max(v[0] for v in g.values()); wb = win(best); k = b.epd(); f = DB[(s.c['side'], k)]
        main = s.rep.get(k)
        if not main:                          # keep the player's own move when it is about as good as the best one
            main = max(g, key=lambda u: g[u][0]); mine_ = [u for u, n in f.most_common(2) if n >= 3 and wb - win(g[u][0]) <= 1.5]
            if mine_: main = mine_[0]
        elif wb - win(g[main][0]) > 3:        # a repertoire move that looks weak gets a deep second opinion next to the best move
            top = max(g, key=lambda u: g[u][0]); d = deep(b, [main, top]); g[main][0], g[top][0] = d; best = max(v[0] for v in g.values()) if d[1] > best else max(d); wb = win(best)
            g = {u: [min(v[0], best), v[1]] for u, v in g.items()}
        if k in s.rep and wb - win(g[main][0]) > 3: s.warn.append(f"{b.fen()} {b.san(chess.Move.from_uci(main))} {g[main][0]} best {b.san(chess.Move.from_uci(max(g, key=lambda u: g[u][0])))} {best}")
        mm = chess.Move.from_uci(main); ms = []
        for u in sorted(g, key=lambda u: -g[u][0]):
            cp, rep = g[u]; loss = wb - win(cp); mv = chess.Move.from_uci(u); st = 'm' if u == main else 'g' if loss <= ALT else 'k' if loss <= OK or cp >= 400 and best >= 400 else 'x' if loss < 20 else 'b'; san = b.san(mv); r = ''
            b.push(mv)
            if not b.is_game_over(): r = b.san(chess.Move.from_uci(rep or reply(b)))      # what the opponent answers, for every move
            b.pop()
            ms.append(','.join(map(str, [u, san, cp, st, r])).rstrip(','))
        o = dict(m=';'.join(ms), c=why(b, mm, prev, took, s.note.get((k, main), ''), True), h=hints(b, mm, threat(b)))
        t1 = b.is_capture(mm); b.push(mm); x = s.after(b, prob, mine, due, mm, t1); b.pop()
        if x: o['n'] = {main: x}
        return o

VAL = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 0}
def hangs(path):
    """the last move of the path loses material to a simple capture: at least two pawns down after it. Not worth a Punish exercise."""
    b = chess.Board()
    for u in path: b.push_uci(u)
    me, bal = b.turn, sum(VAL[p.piece_type] * (1 if p.color == b.turn else -1) for p in b.piece_map().values())
    def gain(sq):                             # what capturing on sq wins when both sides take back only while it pays
        l = [m for m in b.legal_moves if m.to_square == sq and b.is_capture(m)]
        if not l: return 0
        m = min(l, key=lambda m: VAL[b.piece_type_at(m.from_square)] or 50); v = VAL[b.piece_type_at(sq) or chess.PAWN]; b.push(m); g = v - gain(sq); b.pop(); return max(0, g)
    g = max([gain(m.to_square) for m in b.legal_moves if b.is_capture(m)] or [0])
    return g >= 2 and bal + g >= 2

def course(c):
    s = Course(c); b = chess.Board(); root = []; prev, took = None, False
    for x in c['root']: m = b.parse_san(x); root.append([m.uci(), x]); prev, took = m, b.is_capture(m); b.push(m)
    r = s.after(b, 1, 0, 9, prev, took); ch = []
    for x in c['ch']:
        t = chess.Board(); p = []
        for san in x['moves']: m = t.parse_san(san); p.append(m.uci()); t.push(m)
        ch.append(dict(t=x['t'], path=p, big=x['big'], next=x['next']))
    pun = []
    def walk(rs, path):
        for y in rs:
            q = path + [y[0]]
            if y[5] and hangs(q): y[5] = 2     # shown in Learn, not played in Drill or Punish
            elif y[5]: pun.append([q, y[6][0], y[6][1]])
            for u, z in (y[2].get('n') or {}).items(): walk(z, q + [u])
    walk(r, [u for u, _ in root]); games = sum(1 for g in GAMES if g['me'] == c['side'] and g['mv'][:len(root)] == [u for u, _ in root])
    return dict(key=c['key'], title=c['title'], side=c['side'], intro=c['intro'], root=root, ch=ch, r=r, punish=pun, games=games), s

if __name__ == '__main__':
    load(sys.argv[1]); GAMES = pickle.load(open(sys.argv[1], 'rb')); todo = [c for c in parse() if len(sys.argv) < 3 or c['key'] in sys.argv[2:]]; t = time.time()
    for d, s in pool.map(course, todo):
        json.dump(d, open(os.path.join(OUT, f"coach-{d['key']}.json"), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
        print(d['key'], s.nodes, 'positions', len(d['punish']), 'punish', d['games'], 'games', round(time.time() - t), 's', flush=True)
        for w in s.warn: print('   !', w, flush=True)
    ds = [json.load(open(os.path.join(OUT, f"coach-{c['key']}.json"), encoding='utf8')) for c in parse() if os.path.exists(os.path.join(OUT, f"coach-{c['key']}.json"))]
    json.dump([{k: d[k] for k in ('key', 'title', 'side', 'games')} for d in ds], open(os.path.join(OUT, 'coach.json'), 'w', encoding='utf8'), ensure_ascii=False)
