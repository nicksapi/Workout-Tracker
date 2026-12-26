"""Positions from the player's own games where the opponent threatened something and it was overlooked, for "What's the threat?".
usage: threats.py scan.pkl [count]     writes public/data/threats.json. First find the opponent's idea, then play three moves."""
import sys, pickle, datetime
import build
from build import *
from describe import brief
from describe import N
from mygames import FAM
LIM = chess.engine.Limit(nodes=400000)

num = lambda cp: f'{cp / 100:+.1f}'.replace('-', '\u2212')

def shortlist(src):
    out = []
    for g in pickle.load(open(src, 'rb')):
        if 'ev' not in g: continue
        s, b = (1 if g['me'] == 'w' else -1), chess.Board()
        for i, u in enumerate(g['mv'][:len(g['ev']) - 1]):
            if b.turn == (g['me'] == 'w') and i >= 10 and not b.is_check():
                a, z = s * g['ev'][i][0], s * g['ev'][i + 1][0]
                if win(a) - win(z) >= 14 and -180 <= a <= 420 and g['ev'][i + 1][1]: out.append(dict(i=i, me=g['me'], mv=g['mv'][:i], was=u, a=a, z=z, rep=g['ev'][i + 1][1], eco=g['eco'], t=g['t'], loss=win(a) - win(z)))
            b.push_uci(u)
    return sorted(out, key=lambda c: -c['t'])

def verify(c):
    b = chess.Board(); [b.push_uci(u) for u in c['mv']]; me = b.turn; e = pool.engine(); sc = lambda x, s: x['score'].pov(s).score(mate_score=10000)
    n = b.copy(stack=False); n.push(chess.Move.null()); n = n.copy(stack=False)
    if not n.is_valid() or n.is_game_over(): return None
    now = sc(e.analyse(b, LIM), not me); xs = e.analyse(n, LIM, multipv=min(6, n.legal_moves.count())); base = win(now); gain = [(x['pv'], win(sc(x, not me)) - base, sc(x, not me)) for x in xs]
    if gain[0][1] < 22: return None
    top = [g for g in gain if g[1] >= max(18, gain[0][1] * .7)]
    if len(top) > 2 or c['rep'] not in [g[0][0].uci() for g in top]: return None            # one clear idea, and the one that was missed
    m = top[0][0][0]; pv = n.copy(); line = []
    for x in top[0][0][:5]: line.append(pv.san(x)); pv.push(x)
    tg = [x[0][0].uci() for x in gain if x[1] >= 8 and x not in top]
    g = grade(b, True); best = max(v[0] for v in g.values()); good = sum(win(best) - win(v[0]) <= 6 for v in g.values())
    if best < -220 or good > 12 or best > 600: return None
    return dict(c, top=[(t[0][0].uci(), round(t[1], 1), t[2]) for t in top], line=line, tg=tg, a=best, good=good, z=g[c['was']][0])

def make(c):
    b = chess.Board(); pre, prev, took = [], None, False
    for u in c['mv']: m = chess.Move.from_uci(u); pre.append([u, b.san(m)]); prev, took = m, b.is_capture(m); b.push(m)
    n = b.copy(stack=False); n.push(chess.Move.null()); n = n.copy(stack=False); th = []
    for u, gain, cp in c['top']:
        m = chess.Move.from_uci(u); a = n.copy(stack=False); a.push(m); t = describe(n, m, None, False)
        if a.is_checkmate(): t = 'That is checkmate.'
        elif cp > 9000: t += ' It leads to a forced mate.'
        th.append([u, n.san(m), t])
    m = chess.Move.from_uci(c['top'][0][0]); p, v = n.piece_type_at(m.from_square), n.piece_type_at(m.to_square)
    h = ['Look at checks, captures and attacks on your loose pieces, in that order.', f"It is a {'capture' if v else 'check' if n.gives_check(m) else 'move'} with the {N[p]}." + (f' Your {N[v]} is the target.' if v and v != 1 else '')]
    tree = node(b, [], 3, True, prev, took); d = datetime.datetime.fromtimestamp(c['t'], datetime.UTC); mv = chess.Move.from_uci(c['was']); fam = next((f for k, f in FAM if k in c['eco']), 'Other openings')
    k, x = 0, tree
    while x: k += 1; u = next(q.split(',')[0] for q in x['m'].split(';') if q.split(',')[3] == 'm'); x = x['n'][u][2] if 'n' in x and u in x['n'] else None
    end = b.copy(stack=False); x = tree
    while x:
        u = next(q.split(',')[0] for q in x['m'].split(';') if q.split(',')[3] == 'm'); end.push_uci(u); y = x.get('n', {}).get(u); x = y and y[2]
        if y: end.push_uci(y[0])
    pl = None if end.is_game_over() else brief(end, c['me'])
    after = b.copy(stack=False); after.push(mv); rs = after.san(chess.Move.from_uci(c['rep']))
    return dict(id='t' + hashlib.sha1(f"{c['t']}-{c['i']}".encode()).hexdigest()[:7], cat='threat', title=f"Your game, {d.day} {d:%B}: the threat at move {c['i'] // 2 + 1}", fam=fam, side=c['me'], kind='you', t=c['t'], pre=pre, n=k, th=th, tg=c['tg'], line=c['line'], h=h, intro=brief(b, c['me'])[0], next=f'White {pl[1]} Black {pl[2]}' if pl else '', was=c['was'],
                note=f"In your game you played {b.san(mv)} and {rs} came. You went from {num(c['a'])} to " + ('a lost position.' if c['z'] < -600 else num(c['z']) + '.'), tree=tree)

if __name__ == '__main__':
    want = int(sys.argv[2]) if len(sys.argv) > 2 else 60; xs = shortlist(sys.argv[1]); print(len(xs), 'candidates', flush=True); keep = sys.argv[1] + '.threats.json'
    if os.path.exists(keep): got = json.load(open(keep))
    else: got = [r for r in pool.map(verify, xs) if r]; json.dump(got, open(keep, 'w'))
    print(len(got), 'where the missed idea was a threat already on the board', flush=True); pool.__init__(); build.pool = pool
    out, seen = [], set()
    for c in got:
        if c['t'] not in seen and len(out) < want: seen.add(c['t']); out.append(c)
    ds = list(pool.map(make, out)); json.dump(ds, open(os.path.join(OUT, 'threats.json'), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':')); print(len(ds), 'written')
