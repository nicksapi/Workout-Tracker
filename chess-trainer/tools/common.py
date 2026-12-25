"""Shared helpers: parse the authored content files, score model, engine pool."""
import re, math, os, threading, chess, chess.engine
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__))
CONTENT = os.path.join(HERE, '..', 'content')

def parse_file(path):
    """Yield dicts: title, family, side, kind, plan, fen, moves=[[san, comment]], start (ply index)."""
    for block in re.split(r'^## ', open(path, encoding='utf8').read(), flags=re.M)[1:]:
        lines = [l for l in block.strip().splitlines() if l.strip()]
        title, family, side, kind = [x.strip() for x in lines[0].split('|')]
        e = dict(title=title, family=family, side=side, kind=kind, plan='', fen=None, cat='', note='', was='', intro='', white='', black='')
        text = []
        for l in lines[1:]:
            m = re.match(r'(plan|fen|cat|note|was|intro|white|black):\s*(.*)', l)
            if m: e[m[1]] = m[2]
            else: text.append(l)
        moves, start = [], None
        for t in re.findall(r'\{[^}]*\}|\*|[^\s{]+', ' '.join(text)):
            if t == '*': start = len(moves)
            elif t[0] == '{': moves[-1][1] = t[1:-1].strip()
            elif re.match(r'^\d+\.+$', t): pass
            else: moves.append([re.sub(r'^\d+\.+', '', t), ''])
        e['moves'] = moves; e['start'] = start or 0
        yield e

def load_plans():
    """title -> (White's opening, Black's opening, bigger picture, what comes next), from openings.txt and plans.txt."""
    read = lambda n: open(os.path.join(CONTENT, n), encoding='utf8').read()
    ops = {}
    for block in re.split(r'\n\s*\n', read('openings.txt').strip()):
        head, big = block.strip().split('\n', 1); k, w, b = [x.strip() for x in head.split('|')]
        assert k not in ops, k; ops[k] = (w, b, big.strip())
    out, cur = {}, None
    for l in read('plans.txt').splitlines():
        l = l.strip()
        if not l or l.startswith('# '): cur = None
        elif l.startswith('## '): cur = l[3:]; assert cur not in out, cur; out[cur] = ['', '', '', '']
        elif cur:
            k, v = l.split(':', 1); v = v.strip()
            if k == 'open': out[cur][:2] = [x.strip() for x in v.split('|')]
            else: out[cur][dict(big=2, next=3)[k]] = v
        else:                       # one line: title | profile[;w=other name][;b=other name] | what comes next
            t, code, nx = [x.strip() for x in l.split('|')]; code, *names = code.split(';'); w, b, big = ops[code]
            for n in names: w, b = (n[2:], b) if n[0] == 'w' else (w, n[2:])
            assert t not in out, t; out[t] = [w, b, big, nx]
    return out

def win(cp):
    """Lichess win% model, from the mover's point of view."""
    return 100 / (1 + math.exp(-0.00368208 * max(-1500, min(1500, cp))))

class Pool:
    """Four single-threaded engines, one per worker thread."""
    def __init__(self, n=4):
        self.loc, self.all, self.n = threading.local(), [], n
    def engine(self):
        if not hasattr(self.loc, 'e'):
            self.loc.e = chess.engine.SimpleEngine.popen_uci('/usr/games/stockfish', timeout=60)
            self.loc.e.configure({'Hash': 64}); self.all.append(self.loc.e)
        return self.loc.e
    def map(self, f, xs):
        with ThreadPoolExecutor(self.n) as p: yield from p.map(f, xs)
        for e in self.all: e.quit()
