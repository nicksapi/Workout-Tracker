"""Bring in the newest games: fresh "Spot threats" and "Win it" positions, and the weekly numbers under "Your record".
usage: refresh.py <chess.com username>          new games since the last run (needs api.chess.com)
       refresh.py --scan scan.pkl               start the weekly numbers from games already analysed
Only new games are analysed. The finished files in public/data are the memory, so no cache or old download is needed."""
import sys, json, io, time, pickle, urllib.request, datetime, collections, tempfile, chess.pgn
from common import *
OUT = os.path.join(HERE, '..', 'public', 'data'); TREND = os.path.join(OUT, 'trend.json')
KEEP = dict(threats=120, win=120); PLIES, NODES = 70, 25000          # fixed, so the weekly numbers stay comparable. Positions are picked from whole games
DRAW = {'agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'}

def read(n, empty):
    p = os.path.join(OUT, n); return json.load(open(p, encoding='utf8')) if os.path.exists(p) else empty
def write(n, x): json.dump(x, open(os.path.join(OUT, n), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))

def download(user, since):
    get = lambda u: json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'chess-trainer/1.0'}), timeout=60)); out = []
    first = datetime.datetime.fromtimestamp(since, datetime.UTC).strftime('%Y/%m')
    for u in get(f'https://api.chess.com/pub/player/{user.lower()}/games/archives')['archives']:
        if u[-7:] < first: continue
        for g in get(u)['games']:
            if g['end_time'] <= since or g['rules'] != 'chess' or g['time_class'] != 'rapid' or not g.get('pgn') or 'initial_setup' in g and g['initial_setup'] not in ('', chess.STARTING_FEN): continue
            me = 'w' if g['white']['username'].lower() == user.lower() else 'b'; mine, foe = (g['white'], g['black']) if me == 'w' else (g['black'], g['white'])
            mv = [m.uci() for m in chess.pgn.read_game(io.StringIO(g['pgn'])).mainline_moves()]
            if len(mv) >= 20: out.append(dict(t=g['end_time'], me=me, rat=mine['rating'], res='W' if mine['result'] == 'win' else 'D' if mine['result'] in DRAW else 'L', how=foe['result'] if mine['result'] == 'win' else mine['result'], eco=g.get('eco', '').split('/')[-1], mv=mv))
    return sorted(out, key=lambda g: g['t'])

def scan(games):
    pool = Pool(); lim = chess.engine.Limit(nodes=NODES)
    def one(g):
        b = chess.Board(); out = []
        for u in [None] + g['mv']:
            if u: b.push_uci(u)
            if b.is_game_over(): break
            x = pool.engine().analyse(b, lim); out.append((x['score'].white().score(mate_score=10000), x['pv'][0].uci() if x.get('pv') else None))
        return dict(g, ev=out)
    return list(pool.map(one, games))

def week(t): d = datetime.datetime.fromtimestamp(t, datetime.UTC).date(); return (d - datetime.timedelta(days=d.weekday())).isoformat()
def count(games):
    """Raw counts per week. won: games two points up for three own turns in a row, and how many were won. gift: opponent
    blunders, and how many were punished in full. slip: own blunders (20% winning chances or more) in `moves` own moves."""
    W = collections.defaultdict(collections.Counter)
    for g in games:
        if 'ev' not in g: continue
        c, s, me = W[week(g['t'])], 1 if g['me'] == 'w' else -1, g['me'] == 'w'; E = [s * e[0] for e in g['ev'][:PLIES + 1]]; own = [i for i in range(len(E)) if (i % 2 == 0) == me]
        c['n'] += 1; c['pts2'] += {'W': 2, 'L': 0}.get(g['res'], 1); c['rat'] = g['rat']
        if any(E[i] >= 200 and E[j] >= 200 and E[k] >= 200 for i, j, k in zip(own, own[1:], own[2:])): c['up'] += 1; c['upwon'] += g['res'] == 'W'
        for i in own:
            if i + 1 >= len(E): continue
            loss = win(E[i]) - win(E[i + 1]); c['moves'] += 1; c['slip'] += loss >= 20
            if i and win(E[i]) - win(E[i - 1]) >= 20: c['gift'] += 1; c['taken'] += loss < 6
    return W

def briefing(r):
    """Text for a won position without a hand-written one in content/win.txt."""
    a, z = r['mat']; V = dict(p=1, n=3, b=3, r=5, q=9); d = sum((a[k] - z[k]) * V[k] for k in V); nm = dict(q='queen', r='rook', b='bishop', n='knight', p='pawn')
    more = [f"{'an extra' if a[k] - z[k] == 1 else str(a[k] - z[k]) + ' extra'} {nm[k]}{'s' if a[k] - z[k] > 1 else ''}" for k in 'qrbnp' if a[k] > z[k]]; less = [f"{'a' if z[k] - a[k] == 1 else z[k] - a[k]} {nm[k]}{'s' if z[k] - a[k] > 1 else ''} fewer" for k in 'qrbnp' if a[k] < z[k]]
    have = f"You have {' and '.join(more)}{', but ' + ' and '.join(less) if less else ''}." if d > 0 and more else 'Material does not show it, but your pieces are far more active.'
    how = ('Trade pieces, not pawns, and keep your king safe. The fewer pieces are left, the more your extra material counts.' if d >= 2 else 'Your advantage is activity, so do not let the position calm down. Look for checks, captures and threats before any quiet move.')
    return have, how

def wins(new):
    import convert; from mygames import FAM
    old = read('win.json', []); rows = [r for r in convert.pool.map(convert.verify, new) if r]; have = {}
    p = os.path.join(CONTENT, 'win.txt'); keys = {l.split(' | ')[0] for l in open(p, encoding='utf8')}
    with open(p, 'a', encoding='utf8') as f:
        for r in rows:
            k = f"{r['t']}-{r['i']}"
            if k not in keys: f.write(f"{k} | {' | '.join(briefing(r))}\n")
    fresh = convert.build(rows); ids = {x['id'] for x in fresh}; out = fresh + [x for x in old if x['id'] not in ids]
    write('win.json', sorted(out, key=lambda x: -x['t'])[:KEEP['win']]); return len(fresh)

def threats(src):
    import threats as T
    old = read('threats.json', []); got = [r for r in T.pool.map(T.verify, T.shortlist(src)) if r]
    T.pool.__init__(); fresh = list(T.pool.map(T.make, got)); ids = {x['id'] for x in fresh}
    write('threats.json', sorted(fresh + [x for x in old if x['id'] not in ids], key=lambda x: -x['t'])[:KEEP['threats']]); return len(fresh)

if __name__ == '__main__':
    tr = read('trend.json', dict(last=0, weeks={}))
    if sys.argv[1] == '--scan':
        g = [x for x in pickle.load(open(sys.argv[2], 'rb')) if 'ev' in x]; tr = dict(last=max(x['t'] for x in g), weeks={k: dict(v) for k, v in sorted(count(g).items())}); write('trend.json', tr); print(len(g), 'games', tr['weeks']); sys.exit()
    if not tr['last']: sys.exit('Start the weekly numbers first: refresh.py --scan scan.pkl')
    t = time.time(); new = download(sys.argv[1], tr['last']); print(len(new), 'new rapid games', flush=True)
    if not new: sys.exit()
    new = scan(new); print('analysed', round(time.time() - t), 's', flush=True)
    with tempfile.TemporaryDirectory() as d:
        src = os.path.join(d, 'scan.pkl'); pickle.dump(new, open(src, 'wb')); import convert
        a, b = threats(src), wins(convert.shortlist(src))
    for k, c in count(new).items():
        w = tr['weeks'].setdefault(k, {})
        for x, n in c.items(): w[x] = n if x == 'rat' else w.get(x, 0) + n
    tr['last'] = max(g['t'] for g in new); tr['weeks'] = dict(sorted(tr['weeks'].items())); write('trend.json', tr); print(a, 'new threats,', b, 'new won positions', round(time.time() - t), 's')
