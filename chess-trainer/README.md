# Opening to endgame trainer

Puzzles for the parts of a game that tactics trainers skip. Each one starts from a position you
reach in normal openings, sums up what both sides want, and then runs for about eight moves with a reason for every
move by either side.

- **Openings**: play the main line, with the reason for each move.
- **Transform**: the opening is over and you are equal or slightly better. Find the plan.
- **Defend**: your opponent attacks. Find the moves that hold.
- **Endgames**: the endings worth knowing, some of them straight from these openings.
- **From my own games** (in the opening filter): positions from recent chess.com games where a move cost a lot, plus
  lines against the openings that score worst.
- **Cycle all** rotates through the four. You can leave endgames out.

Every legal move at every step has a stored engine score, so the page can judge anything you play:

| You play | What happens |
| --- | --- |
| The main move | The reason is shown and the game goes on |
| Another great move (within 2.5% winning chances) | It says so. Keep playing that line, or go back |
| A playable move (within 6%) | A subtle hint, no penalty |
| A mistake | The score drop, the reply that punishes it and a subtle hint. A second miss gives a clearer one |

Missed positions return after ten minutes, solved ones after 2, 4, 8... days. Progress is kept in the browser.

## Run or deploy

`npm start`, then open http://localhost:4175. It is a static site with no build step: on Vercel set the root
directory to `chess-trainer`.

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
title stays hidden until the end. Use `fen: ...` to start from a set-up position. Then:

    pip install chess        # and have Stockfish at /usr/games/stockfish
    python3 tools/check.py content/transform.txt    # quick: legality and engine opinion
    python3 tools/build.py                          # writes public/data, reuses .cache
    python3 tools/test.py                           # replays every branch

`tools/mygames.py` turns a set of analysed games into `content/your-games.txt`.

Staunty pieces by sadsnake1 (from Lichess, adapted by shaack), CC BY-NC-SA 4.0: free for non-commercial use with credit.
