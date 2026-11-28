# Interval Timer

A big, colorful interval timer for HIIT and running that you install on your
phone like a native app. No account, no server: your timers are saved in the
browser on your phone, and it works offline after the first load.

- **Huge countdown digits** on a full-screen background colored by interval
  type: red/orange = work, green = rest, yellow = warm-up, blue = cool-down,
  purple = get ready.
- **Beeps** for the last 3 seconds, **spoken cues** ("Round 3. Sprint",
  "Halfway"), and **vibration** on Android. The screen stays awake while a
  timer runs.
- Big previous / pause / next buttons, the current round, what's next, and
  the total time left.
- **Editor** with repeat blocks. Comes with Tabata, HIIT 40/20, Run/Walk,
  Sprint Intervals and EMOM presets.
- **Import from Claude** (or any text). See below.

## Getting workouts from Claude

The app imports a simple text format:

```
# Hill Repeats
Warm-up jog 10:00
6x
  Hill sprint 45s
  Walk down 1:30
Cool-down 5:00
```

- `# Name` sets the name. Each interval is a label and a time: `45s`, `1:30`,
  `2m`, `1m30s`, `10 min`.
- `6x` repeats the indented lines under it. Inline works too:
  `8x Sprint 20s, Rest 10s`.
- The type (and color) comes from the label: rest/recover/walk/easy → rest,
  warm → warm-up, cool → cool-down, anything else → work. To set it
  explicitly, add `[work]`, `[rest]`, `[warmup]` or `[cooldown]` to the line.
- JSON also works: `{"name": "...", "blocks": [{"repeat": 8, "intervals":
  [{"label": "Sprint", "seconds": 20, "kind": "work"}]}]}`.

**Workflow:** tap **Import → Copy instructions for Claude** and paste them
into a Claude chat. If you save them in a Claude Project or Claude's memory,
you only need to do this once. Ask for a workout ("25-minute hill session"),
copy Claude's reply, then tap **Import → 📋 Paste → Save & start**.

Links in the form `https://<your-site>/?import=<url-encoded text>` open the
import screen prefilled. On iPhone, a home-screen app keeps its data
separately from Safari, so use copy/paste to get timers into the installed
app. Each timer's **Share** button copies its text and a link.

## Install on your phone

Deploy it (below), open the URL on your phone, then:

- **iPhone (Safari):** Share → **Add to Home Screen**.
- **Android (Chrome):** ⋮ menu → **Install app**.

On iPhone, turn off silent mode so you hear the beeps.

## Deploy

It's a static site. On **Vercel**: New Project → import this repo → set
**Root Directory** to `interval-timer`. The defaults (build `npm run build`,
output `dist`) are correct. Netlify, Cloudflare Pages and GitHub Pages work
the same way.

Locally: `npm install && npm start`, then open http://localhost:4174.

## Code

```
src/
  App.jsx                  timer list, editor, import sheet
  components/TimerRunner.jsx   the full-screen countdown
  lib/intervals.js         timer model, text parser, presets, Claude instructions
  lib/timerCues.js         beeps, speech, vibration, screen wake lock
  lib/store.js             localStorage persistence
```
