"""Find positions in a player's own games where they went wrong and write them to content/your-games.txt.
Input: a pickle of games with engine scores for every position (see README). usage: mygames.py scan.pkl [per category]"""
import sys, pickle, collections, datetime
from common import *
SRC = sys.argv[1]; PER = dict(transform=24, defense=20, endgame=14) if len(sys.argv) < 3 else dict.fromkeys(('transform', 'defense', 'endgame'), int(sys.argv[2]))
FAM = [('Caro-Kann', 'Caro-Kann'), ('Scandinavian', 'Scandinavian'), ('French', 'French Defense'), ('Four-Knights', 'Four Knights'), ('Three-Knights', 'Four Knights'), ('Sicilian', 'Sicilian Defense'), ('Alapin', 'Sicilian Defense'),
       ('Ruy', 'Ruy Lopez'), ('Italian', 'Italian Game'), ('Giuoco', 'Italian Game'), ('Two-Knights', 'Italian Game'), ('Philidor', 'Philidor Defense'), ('Petrov', 'Petrov Defense'), ('Pirc', 'Pirc Defense'), ('Modern', 'Modern Defense'), ('Owens', "Owen's Defense"),
       ('Kings-Indian-Attack', "King's Indian Attack"), ('Kings-Indian', "King's Indian Defense"), ('Gambit-Declined', "Queen's Gambit Declined"), ('Gambit-Accepted', "Queen's Gambit Accepted"), ('Slav', 'Slav Defense'), ('London', 'London System'), ('2.Bf4', 'London System'), ('Scotch', 'Scotch Game'), ('Vienna', 'Vienna Game'), ('Alekhine', 'Alekhine Defense')]
pool = Pool(); DEEP = chess.engine.Limit(nodes=500000)

def shortlist():
    out = []
    for gi, g in enumerate(pickle.load(open(SRC, 'rb'))):
        if 'ev' not in g: continue
        s, b, got = (1 if g['me'] == 'w' else -1), chess.Board(), set()
        for i, u in enumerate(g['mv'][:len(g['ev']) - 1]):
            if b.turn == (g['me'] == 'w') and i >= 14:
                a, z = s * g['ev'][i][0], s * g['ev'][i + 1][0]; loss = win(a) - win(z)
                q = sum(len(b.pieces(t, c)) * v for t, v in ((2, 3), (3, 3), (4, 5), (5, 9)) for c in (0, 1))
                phase = 'endgame' if q <= 26 else 'middle'
                if loss >= 9 and -260 <= a <= 420 and phase not in got and g['ev'][i][1]:
                    out.append(dict(g=gi, i=i, me=g['me'], mv=g['mv'][:i], played=u, best=g['ev'][i][1], a=a, z=z, loss=loss, phase=phase, eco=g['eco'], t=g['t'])); got.add(phase)
            b.push_uci(u)
    return out

def verify(c):
    """Confirm with a deeper search, sort into a category and lay out the line."""
    b = chess.Board(); [b.push_uci(u) for u in c['mv']]; me = b.turn; e = pool.engine()
    sc = lambda x: x['score'].pov(me).score(mate_score=10000)
    top = e.analyse(b, DEEP, multipv=4); best = top[0]['pv'][0]
    if best.uci() == c['played'] or len(top) < 3 or b.legal_moves.count() < 6: return None
    pl = e.analyse(b, DEEP, root_moves=[chess.Move.from_uci(c['played'])]); a, z = sc(top[0]), sc(pl)
    if win(a) - win(z) < 9 or a > 600 or a < -280: return None
    cap = b.is_capture(best); lost = win(a) - win(sc(top[-1]))
    if c['phase'] == 'endgame': cat = 'endgame'
    else:
        threat = 0
        if not b.is_check():
            n = b.copy(stack=False); n.push(chess.Move.null()); n = n.copy(stack=False); threat = win(a) - win(sc(e.analyse(n, chess.engine.Limit(nodes=120000))))
        else: threat = 99
        cat = 'defense' if threat > 28 and a < 130 else 'transform' if -60 <= a <= 330 and not b.is_check() and sc(top[0]) - sc(top[1]) < 350 else None
    if not cat: return None
    b3 = b.copy(); ps = b.san(chess.Move.from_uci(c['played'])); b3.push_uci(c['played']); r = b3.san(pl['pv'][1]) if len(pl['pv']) > 1 else ''
    return dict(c, cat=cat, a=a, z=z, ps=ps, r=r, epd=b.epd(), bs=b.san(best), quiet=not cap and not b.gives_check(best))

if __name__ == '__main__':
    sl = sorted(shortlist(), key=lambda c: -c['t']); print(len(sl), 'candidates', collections.Counter(c['phase'] for c in sl), flush=True)
    end = [c for c in sl if c['phase'] == 'endgame'][:PER['endgame'] * 3]; mid = [c for c in sl if c['phase'] == 'middle' and c['i'] <= 60][:(PER['transform'] + PER['defense']) * 4]
    if os.path.exists(SRC + '.verified'): got = pickle.load(open(SRC + '.verified', 'rb'))
    else: got = [r for r in pool.map(verify, end + mid) if r]; pickle.dump(got, open(SRC + '.verified', 'wb'))
    print(collections.Counter(r['cat'] for r in got), flush=True)
    # hand-written briefings survive a rerun
    p = os.path.join(CONTENT, 'your-games.txt'); kept = {e['title']: e for e in parse_file(p)} if os.path.exists(p) else {}
    out, seen, used = [], set(), collections.Counter()
    for cat, k in PER.items():
        xs = [r for r in got if r['cat'] == cat]
        # biggest slips first, but prefer quiet solutions in the plan category, and never the same position twice
        xs.sort(key=lambda r: -(min(r['loss'], 35) + (12 if cat == 'transform' and r['quiet'] else 0)))
        for r in xs:
            if r['epd'] in seen or k <= 0 or (cat == 'transform' and not -80 <= r['a'] <= 220): continue
            seen.add(r['epd']); k -= 1
            fam = next((f for key, f in FAM if key in r['eco']), 'Other openings'); d = datetime.datetime.fromtimestamp(r['t'], datetime.UTC)
            b = chess.Board(); sans = []
            for u in r['mv']: m = chess.Move.from_uci(u); sans.append((f'{b.fullmove_number}. ' if b.turn else '') + b.san(m)); b.push(m)
            f = lambda c: 'a lost position' if c < -600 else 'a won position' if c > 600 else f'{c/100:+.1f}'.replace('-', '\u2212')
            day = f'{d.day} {d:%B}'
            t = f"move {len(r['mv'])//2+1} ({fam})"; used[day + t] += 1; t += f", game {used[day + t]}" if used[day + t] > 1 else ''
            k0 = kept.get(f'Your game, {day}: {t}'); old = f"intro: {k0['intro']}\nwhite: {k0['white']}\nblack: {k0['black']}\n" if k0 and k0['intro'] else ''
            out.append(f"## Your game, {day}: {t} | {fam} | {r['me']} | you\n{old}cat: {cat}\nwas: {r['played']}\nnote: In your game on {day} you played {r['ps']} here and went from {f(r['a'])} to {f(r['z'])}." + (f" The problem was {r['r']}." if r['r'] else '') + f"\n{' '.join(sans)} * {r['bs']}\n")
    open(os.path.join(CONTENT, 'your-games.txt'), 'w', encoding='utf8').write('\n'.join(out)); print(len(out), 'written')
