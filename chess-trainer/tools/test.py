"""Replay every branch of public/data with python-chess and check what the page relies on.   usage: test.py [data dir]"""
import json, sys, glob, collections
from common import *
D = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'public', 'data')
P = json.load(open(os.path.join(D, 'index.json'), encoding='utf8')); T = {}
for f in glob.glob(os.path.join(D, 'trees-*.json')):
    n = int(f.split('-')[-1][:-5])
    for k, v in json.load(open(f, encoding='utf8')).items(): T[k] = (n, v)
bad, st, nodes, lengths = [], collections.Counter(), 0, collections.Counter()
def moves(n): return [[a[0], a[1], int(a[2]), a[3]] for a in (m.split(',') for m in n['m'].split(';'))]
def walk(p, b, n, path):
    global nodes; nodes += 1
    where, ms = f"{p['title']} {path}", moves(n)
    if {m[0]: m[1] for m in ms} != {m.uci(): b.san(m) for m in b.legal_moves}: bad.append(where + ': move list differs from the legal moves')
    if sum(m[3] == 'm' for m in ms) != 1: bad.append(where + ': needs exactly one main move'); return
    if b.turn != (p['side'] == 'w'): bad.append(where + ': wrong side to move')
    if not n.get('c') or len(n.get('h', [])) != 2: bad.append(where + ': main move lacks a reason or two hints')
    main = next(m for m in ms if m[3] == 'm')
    if any(main[1].rstrip('+#') in h for h in n['h']): bad.append(where + ': a hint names the move')
    if n.get('n') and main[0] not in n['n']: st['main line stops, alternative goes on'] += 1
    for m in ms:
        st[m[3]] += 1
        nx = n.get('n', {}).get(m[0])
        if m[3] == 'a' and not nx: b.push_uci(m[0]); over = b.is_game_over(); b.pop(); over or bad.append(where + f': {m[1]} is offered but has no line')
        if nx:
            if m[3] not in 'ma' or len(nx) != 4 or not nx[3]: bad.append(where + f': bad branch {m[1]}')
            b.push_uci(m[0])
            if b.san(chess.Move.from_uci(nx[0])) != nx[1]: bad.append(where + ': reply mislabelled')
            b.push_uci(nx[0]); walk(p, b, nx[2], path + ' ' + m[1] + ' ' + nx[1]); b.pop(); b.pop()
for p in P:
    b = chess.Board(p.get('fen') or chess.STARTING_FEN)
    for u, s in p['pre']:
        if b.san(chess.Move.from_uci(u)) != s: bad.append(p['title'] + ': lead-in mislabelled')
        b.push_uci(u)
    if not p.get('intro') or len(p.get('aims', [])) != 2: bad.append(p['title'] + ': no briefing')
    if not p.get('big') or not p.get('next') or (p['cat'] != 'endgame' and not all(p['op'])): bad.append(p['title'] + ': content/plans.txt lacks the openings, the bigger picture or what comes next')
    if p['id'] not in T or T[p['id']][0] != p['part']: bad.append(p['title'] + ': tree missing'); continue
    n = T[p['id']][1]; walk(p, b, n, ''); k = 0
    while n:
        k += 1; ms = moves(n); m = next(m for m in ms if m[3] == 'm'); top = max(x[2] for x in ms)
        if win(top) - win(m[2]) > 6 and not m[2] >= 400: bad.append(f"{p['title']}: main move {k} {m[1]} {m[2]} is well below the best {top}")
        n = (n.get('n') or {}).get(m[0], [0, 0, None])[2]
    if k != p['n'] or k < 3: bad.append(f"{p['title']}: {k} moves, index says {p['n']}")
    lengths[k] += 1
for t in load_plans().keys() - {p['title'] for p in P}: bad.append(t + ': in content/plans.txt but not a position')
if len({p['id'] for p in P}) != len(P): bad.append('duplicate ids')
opt = lambda f: json.load(open(os.path.join(D, f), encoding='utf8')) if os.path.exists(os.path.join(D, f)) else []
for p in opt('threats.json'):                        # Spot threats: the opponent's idea on a free move, then a normal tree
    b = chess.Board()
    for u, s in p['pre']:
        if b.san(chess.Move.from_uci(u)) != s: bad.append(p['title'] + ': lead-in mislabelled')
        b.push_uci(u)
    walk(p, b, p['tree'], ''); n = b.copy(stack=False); n.push(chess.Move.null())
    for u, s, t in p['th']:
        if chess.Move.from_uci(u) not in n.legal_moves or n.san(chess.Move.from_uci(u)) != s or not t: bad.append(f"{p['title']}: threat {s} is wrong")
        if any(s.rstrip('+#') in h for h in p['h']): bad.append(p['title'] + ': a hint names the threat')
    if not p['intro'] or not p['note'] or p['side'] != 'bw'[b.turn]: bad.append(p['title'] + ': incomplete')
co = collections.Counter()
for c in opt('coach.json'):                          # the openings coach: replies branch, your move does not
    d = opt(f"coach-{c['key']}.json"); b = chess.Board(); paths = set()
    for u, s in d['root']:
        if b.san(chess.Move.from_uci(u)) != s: bad.append(d['title'] + ': root mislabelled')
        b.push_uci(u)
    def replies(rs, path):
        if not rs: bad.append(f"{d['title']} {path}: no replies")
        for r in rs:
            u, s, n, why, w, flag = r[:6]; where = f"{d['title']} {b.fen()} {s}"
            if b.san(chess.Move.from_uci(u)) != s or not why or not 0 < w <= 1: bad.append(where + ': reply is wrong')
            b.push_uci(u); q = path + [u]; paths.add(tuple(q)); co[d['key']] += 1; ms = moves(n)
            if b.turn != (d['side'] == 'w') or {m[0]: m[1] for m in ms} != {m.uci(): b.san(m) for m in b.legal_moves}: bad.append(where + ': move list differs from the legal moves')
            mm = [m for m in ms if m[3] == 'm']; top = max(m[2] for m in ms)
            if len(mm) != 1 or any(m[3] == 'a' for m in ms): bad.append(where + ': needs exactly one main move and no other lines'); b.pop(); continue
            m = mm[0]
            if win(top) - win(m[2]) > 6: bad.append(f"{where}: your move {m[1]} {m[2]} is well below the best {top}")
            if not n.get('c') or len(n.get('h', [])) != 2 or any(m[1].rstrip('+#') in h for h in n['h']): bad.append(where + ': reason or hints')
            if flag and win(top) < 50: bad.append(where + ': called a mistake, but you are not better')
            if set(n.get('n') or {}) - {m[0]}: bad.append(where + ': branch on another move')
            if n.get('n'): b.push_uci(m[0]); replies(n['n'][m[0]], q + [m[0]]); b.pop()
            b.pop()
    replies(d['r'], [u for u, _ in d['root']])
    for x in d['punish']:
        if tuple(x[0]) not in paths: bad.append(d['title'] + ': punish position is not in the tree')
    for x in d['ch']:
        if not x['big'] or not x['next'] or not any(q[:len(x['path'])] == tuple(x['path']) for q in paths): bad.append(f"{d['title']}: chapter {x['t']} is empty")
print('coach', dict(co), 'threats', len(opt('threats.json')))
print(len(P), 'positions,', nodes, 'decisions,', dict(st), dict(collections.Counter(p['cat'] for p in P)), 'line lengths', dict(sorted(lengths.items())))
print('\n'.join(bad) or 'all good'); sys.exit(bool(bad))
