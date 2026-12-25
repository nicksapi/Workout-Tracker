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
