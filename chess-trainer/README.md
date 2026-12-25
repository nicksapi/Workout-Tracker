# Opening to endgame trainer

Puzzles for the parts of a game that tactics trainers skip. Each one is 3 to 6 moves long and starts from a
position you reach in normal openings.

- **Openings**: play the main line, with the reason for each move.
- **Transform**: the opening is over and you are equal or slightly better. Find the plan.
- **Defend**: your opponent attacks. Find the moves that hold.
- **Endgames**: the endings worth knowing, some of them straight from these openings.
- **Cycle all** rotates through the four. You can leave endgames out.

Every legal move at every step has a stored engine score, so the page can judge anything you play:

| You play | What happens |
| --- | --- |
| The main move | The reason is shown and the game goes on |
| Another great move (within 2.5% winning chances) | It says so. Keep playing that line, or go back |
| A playable move (within 6%) | Try again, no penalty |
| A mistake | You see the score drop and the reply that punishes it |

Missed positions return after ten minutes, solved ones after 2, 4, 8... days. Progress is kept in the browser.

## Run or deploy

`npm start`, then open http://localhost:4175. It is a static site with no build step: on Vercel set the root
directory to `chess-trainer`.

## Add or change positions

The lines are plain text in `content/`:

    ## Title | Opening | w or b | main or side
    plan: The idea to remember, shown at the end.
    1. e4 c6 2. d4 d5 * 3. f3 {Why this move.} dxe4 4. fxe4 {Why this one.} ...

`*` marks where you start to play. Use `fen: ...` to start from a set-up position. Then:

    pip install chess        # and have Stockfish at /usr/games/stockfish
    python3 tools/check.py content/transform.txt    # quick: legality and engine opinion
    python3 tools/build.py                          # writes public/puzzles.json, reuses .cache
    python3 tools/test.py                           # replays every branch

Pieces by Colin M.L. Burnett, BSD licence.
