# Opening to endgame trainer

Puzzles for the parts of a game that tactics trainers skip. Each one starts from a position you
reach in normal openings, names the openings both sides played, explains the bigger picture, and then runs for about
eight moves with a reason for every move by either side. The end says what comes next.

- **Openings coach**: eleven openings that match your own repertoire. *Learn* walks through the lines with both plans and lets you
  choose the reply. *Drill* makes you play them against the replies you meet most. *Punish* starts right after a bad reply.
- **Spot threats**: positions where you overlooked something. First show what your opponent wants, then answer it.
- **Win it**: positions you were winning in your own games but did not win. Play them out until the win is safe.
- **Openings**: play the main line, with the reason for each move.
- **Transform**: the opening is over and you are equal or slightly better. Find the plan.
- **Defend**: your opponent attacks. Find the moves that hold.
- **Endgames**: the endings worth knowing, some of them straight from these openings.
- **From my own games** (in the opening filter): positions from recent chess.com games where a move cost a lot, plus
  lines against the openings that score worst.
- **Cycle all** rotates through everything except the coach. You can leave endgames out.

Every legal move at every step has a stored engine score, so the page can judge anything you play:

| You play | What happens |
| --- | --- |
| The main move | The reason is shown and the game goes on |
| Another great move (within 2.5% winning chances) | It says so. Keep playing that line, or go back |
| A playable move (within 6%) | What your move does and what the better one achieves, no penalty |
| A mistake | The score drop, the reply that punishes it and what that reply does. Right piece on the wrong square: what the right square would do. A second miss gives a clearer hint |

Missed positions return after ten minutes, solved ones after 2, 4, 8... days. Progress is kept in the browser.

**Plans and concepts** (`public/insight.js`). Before every move the page says who is better and why, what the opponent wants and which plans to
weigh, without naming the move. After it comes the concept (for example "Reinforce the centre") with its rule, and why the move you tried or a
tempting one is worse. The texts are worked out from the board and the stored engine scores. *Your record* lists the concepts you miss most.

**Play on** at the end of a puzzle continues the game with the same rules, hints and reasons as the puzzle, judged live by
Stockfish in the browser. It does not count towards your record. The opponent there and in Win it (`public/rival.js`)
picks among the engine's moves like a strong club player, aimed at 1800 to 2000. That is an estimate, not a measured rating. About one move
in five is an inaccuracy or a mistake. It does not leave pieces to be taken for free, and a bigger error is rare and only of a kind whose
punishment takes finding, weighted by the blunders the player's real opponents made. Punish leaves out replies that simply hang something. **Full screen** puts the text on top, the buttons at the
bottom and the engine at the side. Engine lines stay hidden while you solve. You can go back to any of your turns with the arrows and play something else, or press *Take back*; a second try does not change your record.
Go back to one of the opponent's turns and you can move their pieces too. That becomes a line of your own, judged live, which counts for nothing;
*Main line* returns to the puzzle. The bar beside the board shows the engine's score of the position you are looking at.
The opponent answers every move on the board, wrong ones too. Keys: arrows, `t` take back, `z` full screen, `h` hint, `n` next, `f` flip,
`r` replay, `Esc` leaves full screen.

## Run or deploy

`npm start`, then open http://localhost:4175. It is a static site with no build step: on Vercel set the root
directory to `chess-trainer`.

`python3 tools/offline.py` writes `dist/chess-trainer-offline.html`, one file that runs without a connection, and `public/sw.js`, with which a
hosted copy opens offline after the first visit. Run it again after the page or its data changed.

The coach's bubble (`tell()` in `app.js`) shows what just happened: every part of a message with the class `talk` goes there, the rest into the text.
*Next* has its own place beside the other buttons; in Learn it opens the next chapter.

Every tab has its own timer for the day (`tick()` in `app.js`), kept in the viewer's own record (`data/users/<id>/time`) and in localStorage; `AIM` holds the shares to aim for.

## Add or change positions

The lines are plain text in `content/`:

    ## Title | Opening | w or b | main or side
    intro: The position in a sentence or two, shown before the first move.
    white: what White wants (a phrase that follows "White wants to")
    black: what Black wants
    plan: The idea to remember, shown at the end.
    1. e4 c6 2. d4 d5 * 3. f3 {Why this move.} dxe4 4. fxe4 {Why this one.} ...

`*` marks where you start to play. The engine carries the line on after your last move, moves without a comment get a
reason from `tools/describe.py`, and a missing briefing is worked out from the board. Text after a colon in an opening
title stays hidden until the end. Use `fen: ...` to start from a set-up position.

Every position also needs a line in `content/plans.txt` (which openings, and what comes next). The openings and their
bigger picture are in `content/openings.txt`. Then:

    pip install chess        # and have Stockfish at /usr/games/stockfish
    python3 tools/check.py content/transform.txt    # quick: legality and engine opinion
    python3 tools/build.py                          # writes public/data, reuses .cache
    python3 tools/test.py                           # replays every branch
    node tools/test_rival.js 4 0                                  # the opponent slips but hangs nothing (run offsets 0 to 3)
    node tools/test_insight.js 4 0 0                              # plans and hints over all positions (run offsets 0 to 3)
    python3 tools/test_explain.py | node tools/test_explain.js    # page and python give the same reasons

`tools/mygames.py` turns a set of analysed games into `content/your-games.txt`.
`tools/convert.py` picks the Win it positions from the same file. Briefings are in `content/win.txt`.

`tools/threats.py` picks the Spot threats positions.

The coach's repertoire is `content/coach.txt`: courses, chapters with both plans, and lines with reasons. The opponent's
replies come from the lines plus what was met in the player's own games. `python3 tools/coach.py games.pkl [course]` builds
it and warns when a repertoire move is clearly weaker than the best one. A reply written as `Nf6%27` is met in
27% of games; use it where the player has too few games of their own (the Scotch and the 3.Bd3 French use estimates).

### New games

    python3 tools/refresh.py <chess.com username>

downloads only the games since the last run, analyses them, and adds new Spot threats and Win it positions and the weekly
numbers under "Your record". It needs no cache. New Win it positions get an automatic briefing in `content/win.txt`, which
can be rewritten by hand. Run the tests afterwards.

## Credits

- Pieces: Chessiro set (MIT), based on react-chessboard and the work of Colin M.L. Burnett.
- Engine: Stockfish 19 lite, GPLv3 (`public/vendor/stockfish-LICENSE.txt`).
- Move rules: chess.js, BSD-2-Clause.
