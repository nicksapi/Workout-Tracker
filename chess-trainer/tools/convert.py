"""Pick positions from a player's own games that were winning and were not won, for the "Win it" mode.
usage: convert.py scan.pkl    Each one is the last solid moment before the advantage was let go."""
import sys, pickle, json, datetime, hashlib
from common import *
pool = Pool(); DEEP = chess.engine.Limit(nodes=1500000)
VAL = {1: 1, 2: 3, 3: 3, 4: 5, 5: 9, 6: 0}

def shortlist(src):
    out = []
    for gi, g in enumerate(pickle.load(open(src, 'rb'))):
        if 'ev' not in g or g['res'] == 'W': continue
        s = 1 if g['me'] == 'w' else -1; E = [s * e[0] for e in g['ev']]; own = [i for i in range(len(E) - 1) if (i % 2 == 0) == (g['me'] == 'w')]
        held = [i for a, i in zip(own, own[1:]) if i >= 16 and 200 <= E[a] and 200 <= E[i] <= 650]     # ahead on this turn and the one before
        if not held: continue
        # the turn where most was lost among those, so the critical moment is close
        i = max(held, key=lambda i: min(win(E[i]) - win(E[i + 1]), 40) + min(win(E[i]) - min(win(E[j]) for j in own if i <= j <= i + 8), 40))
        out.append(dict(g=gi, i=i, me=g['me'], mv=g['mv'][:i], played=g['mv'][i], a=E[i], z=E[i + 1], res=g['res'], how=g['how'], eco=g['eco'], t=g['t']))
    return out

def verify(c):
    b = chess.Board(); [b.push_uci(u) for u in c['mv']]; me = b.turn; e = pool.engine(); sc = lambda x: x['score'].pov(me).score(mate_score=10000)
    top = e.analyse(b, DEEP, multipv=3); a = sc(top[0])
    if not 190 <= a <= 620: return None
    pl = e.analyse(b, DEEP, root_moves=[chess.Move.from_uci(c['played'])]); z = sc(pl); ps = b.san(chess.Move.from_uci(c['played']))
    def sans(pv, n):
        t = b.copy(); out = []
        for m in pv[:n]: out.append(t.san(m)); t.push(m)
        return out
    cnt = lambda col: {chess.piece_symbol(k): len(b.pieces(k, col)) for k in range(1, 6)}
    return dict(c, a=a, z=z, ps=ps, fen=b.fen(), lines=[(sc(x), ' '.join(sans(x['pv'], 9))) for x in top], reply=' '.join(sans(pl['pv'], 5)), mat=[cnt(me), cnt(not me)])

def build(rows):
    """public/data/win.json: the positions with their briefing from content/win.txt."""
    from mygames import FAM
    text = dict((k, (a, b)) for k, a, b in (l.strip().split(' | ') for l in open(os.path.join(CONTENT, 'win.txt'), encoding='utf8') if l.strip() and l[0] != '#')); out = []
    for r in rows:
        key = f"{r['t']}-{r['i']}"; d = datetime.datetime.fromtimestamp(r['t'], datetime.UTC); b = chess.Board(); pre = []
        if key not in text: continue
        for u in r['mv']: m = chess.Move.from_uci(u); pre.append([u, b.san(m)]); b.push(m)
        out.append(dict(id='w' + hashlib.sha1(key.encode()).hexdigest()[:7], title=f"Your game, {d.day} {d:%B}: a win at move {r['i'] // 2 + 1}", cat='win', fam=next((f for k, f in FAM if k in r['eco']), 'Other openings'), side=r['me'], kind='you', t=r['t'],
                        pre=pre, a=r['a'], z=r['z'], was=r['played'], ps=r['ps'], reply=(r['reply'].split() + ['', ''])[1], best=r['lines'][0][1].split()[:6], res=r['res'], have=text[key][0], how=text[key][1]))
    json.dump(out, open(os.path.join(HERE, '..', 'public', 'data', 'win.json'), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':')); return out

if __name__ == '__main__':
    keep = sys.argv[1] + '.wins.json'                  # the checked positions, so a rebuild needs no engine
    if os.path.exists(keep): got = json.load(open(keep))
    else: got = [r for r in pool.map(verify, shortlist(sys.argv[1])) if r]; json.dump(got, open(keep, 'w'))
    print(len(got), 'positions,', len(build(got)), 'with a briefing in content/win.txt')
