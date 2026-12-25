"""Explain a move, hint at a move and sum up a position, using only facts read off the board."""
import chess
V = {1: 1, 2: 3, 3: 3, 4: 5, 5: 9, 6: 99}; N = {1: 'pawn', 2: 'knight', 3: 'bishop', 4: 'rook', 5: 'queen', 6: 'king'}
sq, F, R = chess.square_name, chess.square_file, chess.square_rank
CENTRE = [chess.D4, chess.E4, chess.D5, chess.E5]

def points(b): return sum(len(b.pieces(t, c)) * V[t] for t in (2, 3, 4, 5) for c in (0, 1))
def join(x): return x[0] if len(x) == 1 else ', '.join(x[:-1]) + ' and ' + x[-1]

def at_home(b, s, c):
    """A knight or bishop on one of its own starting squares."""
    return R(s) == (0 if c else 7) and F(s) in ({2: (1, 6), 3: (2, 5)}.get(b.piece_type_at(s)) or ())

def hanging(b, s):
    """The piece on s can be taken at a profit by the other side (simple exchange test)."""
    p = b.piece_at(s); att = [a for a in b.attackers(not p.color, s) if not b.is_pinned(not p.color, a)]
    if not att: return False
    low = min(V[b.piece_type_at(a)] for a in att)
    return low < V[p.piece_type] or not b.attackers(p.color, s)

def passed(b, s, c):
    return not any(abs(F(q) - F(s)) <= 1 and ((R(q) > R(s)) if c else (R(q) < R(s))) for q in b.pieces(1, not c))

def pins(b, me):
    out = set()
    k = b.king(not me)
    for s in chess.SquareSet(b.occupied_co[not me]):
        if s != k and b.piece_type_at(s) != 1 and b.is_pinned(not me, s): out.add(s)
    return out

def open_file(b, f, me):
    if any(F(q) == f for q in b.pieces(1, me)): return None
    return 'half-open' if any(F(q) == f for q in b.pieces(1, not me)) else 'open'

def describe(b, mv, prev=None, took=True):
    """prev: the move just played. took: whether that move was a capture."""
    me, p, cap = b.turn, b.piece_type_at(mv.from_square), b.piece_type_at(mv.to_square)
    a = b.copy(stack=False); a.push(mv); fr, to = mv.from_square, mv.to_square; out = []
    foe = 'Black' if me else 'White'; light = points(b) <= 26
    if a.is_checkmate(): return 'Checkmate.'
    if b.is_castling(mv): return 'Brings the king to safety and the rook into the game.'
    if mv.promotion: out.append(f'Makes a new {N[mv.promotion]}.')
    was, safe = p not in (1, 6) and hanging(b, fr), not hanging(a, to)
    if b.is_en_passant(mv): out.append('Takes en passant.')
    elif cap:
        if prev and took and prev.to_square == to: out.append(f'Takes back on {sq(to)}.')
        elif V[cap] > V[p] or not a.attackers(not me, to): out.append(f'Wins the {N[cap]} on {sq(to)}.' if cap > 1 else f'Takes the pawn on {sq(to)}.')
        elif V[cap] == V[p] or {cap, p} == {2, 3}: out.append(f'Trades {N[p]} for {N[cap]} on {sq(to)}.' if p > 1 else f'Trades pawns on {sq(to)}.')
        else: out.append(f'Takes on {sq(to)}.')
    if a.is_check(): out.append('It comes with check.' if out else 'A check that gains time.')
    newpins = pins(a, me) - pins(b, me)
    if newpins and p in (3, 4, 5): s = min(newpins); out.append(f'Pins the {N[a.piece_type_at(s)]} on {sq(s)} to the king.')
    old = b.attacks(fr)
    hits = [s for s in a.attacks(to) if a.color_at(s) == (not me) and a.piece_type_at(s) != 6 and s not in old and s not in newpins and (V[a.piece_type_at(s)] > V[p] or not a.attackers(not me, s))]
    if hits and safe:
        hits.sort(key=lambda s: -V[a.piece_type_at(s)]); names = [f'the {N[a.piece_type_at(s)]} on {sq(s)}' for s in hits[:2]]
        out.append(('Attacks ' if not out else 'It also hits ') + join(names) + '.')
    if was and not cap and safe and len(out) < 2: out.append(f'The {N[p]} was under attack and finds a safe square.' if not out else f'It also gets the {N[p]} out of danger.')
    if not a.is_check() and len(out) < 2:
        saved = [s for s in chess.SquareSet(b.occupied_co[me]) if s != fr and b.piece_type_at(s) != 6 and hanging(b, s) and a.piece_at(s) and not hanging(a, s)]
        if saved: s = max(saved, key=lambda s: V[b.piece_type_at(s)]); out.append(('Protects ' if not out else 'It also protects ') + f'the {N[b.piece_type_at(s)]} on {sq(s)}.')
    if len(out) >= 2 or (out and cap): return ' '.join(out[:2])
    home = R(fr) == (0 if me else 7); f = F(to)
    if at_home(b, fr, me):
        c = [sq(s) for s in CENTRE if s in a.attacks(to)]
        king = b.king(me); cleared = bool(b.castling_rights & chess.BB_RANKS[0 if me else 7]) and king is not None and F(king) == 4 and F(fr) in (5, 6) and not any(a.piece_at(chess.square(x, R(fr))) for x in (5, 6))
        out.append(f'Develops the {N[p]}' + (f' and controls {join(c[:2])}' if c else '') + '.' if not out else 'It develops a piece.')
        if cleared and len(out) < 2: out.append('Castling is now possible.')
    elif p == 2 and not out:
        weak = not any(abs(F(q) - f) == 1 and ((R(q) > R(to)) if me else (R(q) < R(to))) for q in a.pieces(1, not me))
        held = any(a.piece_type_at(q) == 1 for q in a.attackers(me, to))
        if weak and (R(to) in ((3, 4, 5) if me else (2, 3, 4))): out.append(f'An outpost on {sq(to)}. No enemy pawn can chase it away' + (', and a pawn supports it.' if held else '.'))
    elif p == 4 and not out:
        t = open_file(a, f, me)
        if t and f != F(fr): out.append(f'Takes the {t} {"abcdefgh"[f]}-file.')
        elif any(F(q) == f and q != to for q in a.pieces(4, me)) and f != F(fr): out.append('Doubles the rooks.')
        elif f != F(fr) and home and R(to) == R(fr): out.append(f'Puts the rook behind the {"abcdefgh"[f]}-pawn, where it can support an advance.')
    elif p == 1 and not out:
        t = [s for s in a.attacks(to) if a.piece_type_at(s) == 1 and a.color_at(s) != me]
        sup = [s for s in a.attacks(to) if a.piece_type_at(s) == 1 and a.color_at(s) == me and s in CENTRE]
        if t: out.append(f'A pawn break. It challenges the pawn on {sq(t[0])}.')
        elif passed(b, fr, me) and light: out.append('Pushes the passed pawn.')
        elif sup: out.append(f'Backs up the pawn on {sq(sup[0])}.')
        opened = [s for s in b.pieces(3, me) if R(s) == (0 if me else 7) and not b.attacks(s) - chess.SquareSet(b.occupied_co[me]) and a.attacks(s) - chess.SquareSet(a.occupied_co[me])]
        if opened: out.append(f'{"It also opens" if out else "Opens"} a diagonal for the {sq(opened[0])} bishop.')
        if not out:
            adv = R(to) >= 4 if me else R(to) <= 3
            taken = [sq(s) for s in a.attacks(to)]
            out.append(f'Gains space on the {"queenside" if f < 3 else "kingside" if f > 4 else "centre"[:0] + "centre"}.'.replace('on the centre', 'in the centre') if adv or to in CENTRE else f'Takes {join(taken)} away from {foe}\'s pieces.')
    elif p == 6 and not out:
        k = a.king(not me); near = [q for c in (0, 1) for q in a.pieces(1, c) if chess.square_distance(q, to) < chess.square_distance(q, fr)]
        if light and k is not None and ((F(k) == F(to) and abs(R(k) - R(to)) == 2) or (R(k) == R(to) and abs(F(k) - F(to)) == 2)): out.append('Takes the opposition, so the other king has to give way.' if not b.is_check() else 'Steps out of check and faces the other king.')
        elif b.is_check(): out.append('Steps out of check.' + (f' It heads towards the pawn on {sq(near[0])}.' if light and near else ''))
        elif light: out.append(f'Brings the king closer to the pawn on {sq(near[0])}.' if near else 'Activates the king. In an ending it is a strong piece.')
        else: out.append(f'Moves the king to {sq(to)}.')
    if not out:
        d = lambda s: max(abs(F(s) - 3.5), abs(R(s) - 3.5)); gain = len(a.attacks(to)) - len(old)
        out.append(f'Brings the {N[p]} to a more central square.' if d(to) < d(fr) else f'Gives the {N[p]} more room.' if gain >= 2 else f'Regroups the {N[p]} to {sq(to)}.')
    return ' '.join(out[:2])

def hints(b, mv, threat=None):
    """[subtle, clearer]: the kind of idea, then a bit more, never the move itself."""
    me, p, cap = b.turn, b.piece_type_at(mv.from_square), b.piece_type_at(mv.to_square); n = N[p]
    a = b.copy(stack=False); a.push(mv); out = []; home = R(mv.from_square) == (0 if me else 7); light = points(b) <= 26
    if b.is_check(): return ['You are in check, so first ask which answer keeps your pieces working.', f'The {n} has the best answer to the check.']
    if threat: first = 'Your opponent threatens something. Find out what before you choose your move.'
    else: first = None
    if b.is_castling(mv): return [first or 'Something more basic comes first. How safe is your king?', 'Look at your king and rook.']
    if a.is_check(): return [first or 'You can make this forcing. Which moves leave your opponent little choice?', f'Look for a check with the {n}.']
    if cap or b.is_en_passant(mv): return [first or 'Before you make a quiet move, look at what can be taken.', f'There is a capture with the {n} that works well.' if p != 1 else 'A pawn capture works well here.']
    if p != 6 and hanging(b, mv.from_square): return ['One of your pieces is under attack. Take care of it first.', f'It is the {n}. Find it a better square.']
    hit = [s for s in a.attacks(mv.to_square) if a.color_at(s) == (not me) and a.piece_type_at(s) not in (1, 6) and V[a.piece_type_at(s)] > V[p]]
    if hit: return [first or 'You can gain time by attacking something.', f'The {N[a.piece_type_at(hit[0])]} on {sq(hit[0])} can be harassed.']
    if at_home(b, mv.from_square, me): return [first or 'It makes sense to develop another piece first.', f'One of your undeveloped {n}s wants to come out.' if len([q for q in b.pieces(p, me) if at_home(b, q, me)]) > 1 else f'Your {n} on {sq(mv.from_square)} is still at home.']
    if p == 1:
        t = [s for s in a.attacks(mv.to_square) if a.piece_type_at(s) == 1 and a.color_at(s) != me]
        if t: return [first or 'Think about pawn breaks. Where can you challenge your opponent\'s pawns?', f'Their pawn on {sq(t[0])} can be challenged.']
        w = 'queenside' if F(mv.to_square) < 3 else 'kingside' if F(mv.to_square) > 4 else 'centre'
        return [first or 'A pawn move helps your pieces here.', f'Look at your pawns {"in" if w == "centre" else "on"} the {w}.']
    if p == 6: return [first or ('Your king can do more in this ending.' if light else 'A small safety move comes first.'), 'It is a king move.']
    if p == 4: return [first or 'One of your heavy pieces is not doing much yet.', f'Look at the rook on {sq(mv.from_square)} and the files it could use.']
    return [first or f'Which of your pieces is doing the least right now?', f'Your {n} on {sq(mv.from_square)} can find a better square.']

def brief(b, side):
    """(summary, White's aim, Black's aim) for a position without a written introduction."""
    val = {c: sum(len(b.pieces(t, c)) * V[t] for t in (1, 2, 3, 4, 5)) for c in (1, 0)}; d = val[1] - val[0]; light = points(b) <= 26
    nm = {1: 'White', 0: 'Black'}; me = 1 if side == 'w' else 0; s = []
    s.append('Material is level.' if d == 0 else f'{nm[1] if d > 0 else nm[0]} is {"a pawn" if abs(d) == 1 else f"{abs(d)} points of material"} up right now.')
    def king(c):
        k = b.king(c); f, home = F(k), R(k) == (0 if c else 7)
        return 'short' if home and f >= 6 else 'long' if home and f <= 2 else 'centre'
    kg = {c: king(c) for c in (1, 0)}
    if not light:
        if kg[1] == kg[0] != 'centre': s.append(f'Both sides have castled {kg[1]}.')
        elif kg[1] == kg[0]: s.append('Neither king has castled yet.')
        elif 'centre' in (kg[1], kg[0]): x = [nm[c] for c in (1, 0) if kg[c] == 'centre']; s.append(f'{" and ".join(x)} still {"has" if len(x) == 1 else "have"} the king in the centre.')
        else: s.append('The kings are on opposite sides, so speed matters.')
    of = ['abcdefgh'[f] for f in range(8) if not any(F(q) == f for c in (0, 1) for q in b.pieces(1, c))]
    if of: s.append(f'The {join([x + "-" for x in of[:3]])[:-1]}-file{"s are" if len(of) > 1 else " is"} open.')
    def aim(c):
        o = []; P, Q = list(b.pieces(1, c)), list(b.pieces(1, not c)); up = d if c else -d; foe = b.king(not c)
        mine = [q for q in P if passed(b, q, c)]; far = lambda q: R(q) if c else 7 - R(q)
        weak = [q for q in Q if not any(abs(F(x) - F(q)) == 1 for x in Q)]
        hot = [q for q in weak if b.attackers(c, q)] or weak
        und = [q for t in (2, 3) for q in b.pieces(t, c) if at_home(b, q, c)]
        if light:
            if mine: o.append(f'push the passed pawn on {sq(max(mine, key=far))}')
            theirs = [q for q in Q if passed(b, q, not c) and (7 - far(q)) >= 3]
            if theirs: o.append(f'stop the passed pawn on {sq(max(theirs, key=lambda q: -far(q)))}')
            if up >= 2: o.append('trade pieces, because the extra material will count')
            elif up <= -2: o.append('keep pieces on and make threats')
            if not b.pieces(5, 0) and not b.pieces(5, 1): o.append('bring the king into play')
            if hot: o.append(f'attack the weak pawn on {sq(hot[0])}')
            return 'wants to ' + join(o[:3] or ['improve the pieces before pushing pawns']) + '.'
        ring = chess.SquareSet(chess.BB_KING_ATTACKS[foe])
        near = [q for t in (2, 3, 4, 5) for q in b.pieces(t, c) if b.attacks(q) & ring]
        if len(near) >= 3 and kg[not c] != 'centre': o.append(f"attack the king on {sq(foe)}, with {len(near)} pieces already aimed at it")
        if kg[c] == 'centre' and len(b.pieces(5, not c)): o.append('get the king safe')
        if len(und) >= 2: o.append('finish development')
        elif und: o.append(f'develop the {N[b.piece_type_at(und[0])]} on {sq(und[0])}')
        if kg[not c] == 'centre' and kg[c] != 'centre': o.append('open lines while the enemy king is in the centre')
        elif {kg[1], kg[0]} == {'short', 'long'} and len(near) < 3: o.append(f'push pawns at the enemy king on the {"kingside" if kg[not c] == "short" else "queenside"}')
        if mine and far(max(mine, key=far)) >= 3: o.append(f'make the passed pawn on {sq(max(mine, key=far))} count')
        if up >= 3: o.append('trade pieces, because the extra material will count')
        elif up <= -3: o.append('win the material back or keep the initiative')
        if len(b.pieces(3, c)) == 2 and len(b.pieces(3, not c)) < 2: o.append('open the position for the two bishops')
        if hot and b.attackers(c, hot[0]): o.append(f'put pressure on the pawn on {sq(hot[0])}, which no other pawn can protect')
        wedge = [q for q in P if q in ((chess.D5, chess.E5) if c else (chess.D4, chess.E4)) and any(b.piece_type_at(x) == 1 for x in b.attackers(c, q))]
        if wedge: o.append(f'use the space that the pawn on {sq(wedge[0])} gives')
        rim = [q for q in b.pieces(2, c) if F(q) in (0, 7)]
        if rim: o.append(f'bring the knight on {sq(rim[0])} back towards the centre')
        if of and b.pieces(4, c): o.append(f'take control of the {of[0]}-file')
        lazy = [q for t in (3, 4, 2) for q in b.pieces(t, c) if q not in und and not (t == 4 and (und or kg[c] == 'centre')) and len(b.attacks(q) - chess.SquareSet(b.occupied_co[c])) <= 2]
        if lazy: o.append(f'find a better job for the {N[b.piece_type_at(lazy[0])]} on {sq(lazy[0])}')
        return 'wants to ' + join(o[:3] or ['keep the pieces active and wait for a good moment to open the centre']) + '.'
    return ' '.join(s), aim(1), aim(0)
