// Interval-timer model + a forgiving plain-text format that's easy for a
// person (or Claude) to write:
//
//   # Tabata Sprints
//   Warm up 5:00
//   8x
//     Sprint 20s
//     Rest 10s
//   Cool down 3:00
//
// A timer is { name, blocks: [{ repeat, intervals: [{ label, seconds, kind }] }] }.

export const KINDS = {
  work: { label: 'Work', short: 'Work', from: '#f43f5e', to: '#f97316', ink: '#ffffff', chip: 'bg-rose-500' },
  rest: { label: 'Rest', short: 'Rest', from: '#10b981', to: '#14b8a6', ink: '#ffffff', chip: 'bg-emerald-500' },
  warmup: { label: 'Warm-up', short: 'Warm', from: '#fbbf24', to: '#f59e0b', ink: '#1c1917', chip: 'bg-amber-400' },
  cooldown: { label: 'Cool-down', short: 'Cool', from: '#3b82f6', to: '#6366f1', ink: '#ffffff', chip: 'bg-blue-500' },
  ready: { label: 'Get ready', short: 'Ready', from: '#8b5cf6', to: '#d946ef', ink: '#ffffff', chip: 'bg-violet-500' },
};

export const EDITABLE_KINDS = ['work', 'rest', 'warmup', 'cooldown'];

export const READY_SECONDS = 5;

export function inferKind(label) {
  const l = (label || '').toLowerCase();
  if (/warm/.test(l)) return 'warmup';
  if (/cool/.test(l)) return 'cooldown';
  if (/\b(rest|recover|recovery|walk|walking|break|easy|breathe|relax|off)\b/.test(l)) return 'rest';
  return 'work';
}

// ---------------------------------------------------------------- Durations

export function parseDuration(input) {
  const s = String(input ?? '').trim().toLowerCase();
  if (!s) return null;

  const clock = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (clock) {
    const [, a, b, c] = clock;
    return c !== undefined ? +a * 3600 + +b * 60 + +c : +a * 60 + +b;
  }

  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(+s); // bare number = seconds

  const unitRe = /(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)(?![a-z])/g;
  let total = 0;
  let consumed = '';
  let m;
  while ((m = unitRe.exec(s))) {
    const n = parseFloat(m[1]);
    const u = m[2][0];
    total += u === 'h' ? n * 3600 : u === 'm' ? n * 60 : n;
    consumed += m[0];
  }
  // Every non-space, non-"and" character must have been part of a duration.
  const leftover = s.replace(unitRe, '').replace(/\band\b/g, '').replace(/[\s,]+/g, '');
  if (!consumed || leftover) return null;
  return Math.round(total);
}

export function formatDuration(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  if (s < 60) return `${s}s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** Clock display for the big countdown: "45", "1:30", "1:02:00". */
export function formatClock(totalSeconds) {
  const s = Math.max(0, totalSeconds);
  if (s < 60) return String(s);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

// ---------------------------------------------------------------- Parsing

const KIND_TAG_RE = /[[(]\s*(work|rest|warm-?up|cool-?down)\s*[\])]/i;

function normalizeKind(raw) {
  const k = String(raw || '').toLowerCase().replace('-', '');
  return EDITABLE_KINDS.includes(k) ? k : null;
}

function cleanLabel(label) {
  return label.replace(/^[\s:\-–—=,.]+|[\s:\-–—=,@]+$/g, '').replace(/\s+for$/i, '').trim();
}

/** "Sprint 20s", "Rest: 0:10", "90s run", "Walk 1m30s [rest]" -> interval */
export function parseIntervalLine(line, fallbackLabel) {
  let text = line.trim();
  let kind = null;
  const tag = text.match(KIND_TAG_RE);
  if (tag) {
    kind = normalizeKind(tag[1]);
    text = text.replace(KIND_TAG_RE, ' ').trim();
  }

  const tokens = text.split(/\s+/).filter(Boolean);
  let seconds = null;
  let label = '';
  // Duration at the end (longest match first), then at the start.
  for (let n = Math.min(4, tokens.length); n >= 1 && seconds === null; n--) {
    const d = parseDuration(tokens.slice(-n).join(' ').replace(/^[:\-–—=]+/, ''));
    if (d !== null) {
      seconds = d;
      label = tokens.slice(0, -n).join(' ');
    }
  }
  for (let n = Math.min(4, tokens.length); n >= 1 && seconds === null; n--) {
    const d = parseDuration(tokens.slice(0, n).join(' ').replace(/[:\-–—=]+$/, ''));
    if (d !== null) {
      seconds = d;
      label = tokens.slice(n).join(' ');
    }
  }
  if (seconds === null || seconds <= 0) return null;

  label = cleanLabel(label) || fallbackLabel || (kind ? KINDS[kind].label : 'Work');
  return { label, seconds, kind: kind || inferKind(label) };
}

function parseRepeatHeader(text) {
  const patterns = [
    /^(\d+)\s*(?:x|×|times|rounds?|sets?)(?![a-z])\s*(?:of\s+)?[:\-–—]?\s*(.*)$/i,
    /^(?:repeat|rounds?|sets?)\s*[x×]?\s*(\d+)\s*(?:x|×|times)?(?![a-z])\s*[:\-–—]?\s*(.*)$/i,
    /^[x×]\s*(\d+)\s*[:\-–—]?\s*(.*)$/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) return { repeat: Math.max(1, parseInt(m[1], 10)), rest: m[2].trim() };
  }
  return null;
}

function splitInline(rest) {
  return rest
    .replace(/^[([{]|[)\]}]$/g, '')
    .split(/\s*(?:,|\/|\||;|\+|\bthen\b)\s*/i)
    .filter(Boolean);
}

/**
 * Parse the text format (or JSON) into a timer.
 * Returns { timer, errors } — timer is null if nothing usable was found.
 */
export function parseTimerText(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return { timer: null, errors: ['Nothing to import yet.'] };

  const jsonish = raw.replace(/^```\w*\s*|```$/g, '').trim();
  if (jsonish.startsWith('{')) {
    try {
      return { timer: normalizeTimer(JSON.parse(jsonish)), errors: [] };
    } catch (err) {
      return { timer: null, errors: [`Couldn't read that JSON: ${err.message}`] };
    }
  }

  let name = '';
  const blocks = [];
  const errors = [];
  let open = null; // { indent, block } for a repeat block that collects indented lines

  const pushSingle = (interval) => {
    const last = blocks[blocks.length - 1];
    if (last && last.repeat === 1 && !last._closed) last.intervals.push(interval);
    else blocks.push({ repeat: 1, intervals: [interval] });
  };

  raw.split(/\r?\n/).forEach((rawLine, i) => {
    if (/^\s*```/.test(rawLine) || /^\s*(\/\/|<!--)/.test(rawLine)) return;
    const indent = rawLine.match(/^\s*/)[0].replace(/\t/g, '    ').length;
    let text = rawLine
      .trim()
      .replace(/^(?:[-*•]|\d+[.)])\s+/, '')
      .replace(/\*\*/g, '')
      .trim();
    if (!text) return;

    const nameMatch = text.match(/^#+\s*(.+)$/) || text.match(/^(?:name|title|workout)\s*:\s*(.+)$/i);
    if (nameMatch) {
      if (!name) name = nameMatch[1].trim();
      return;
    }

    if (/^(end|done)$/i.test(text)) {
      open = null;
      return;
    }

    if (open && indent <= open.indent) open = null;

    const header = parseRepeatHeader(text);
    if (header) {
      const block = { repeat: header.repeat, intervals: [], _closed: true };
      blocks.push(block);
      if (header.rest) {
        splitInline(header.rest).forEach((piece, j) => {
          const iv = parseIntervalLine(piece, j % 2 === 0 ? 'Work' : 'Rest');
          if (iv) block.intervals.push(iv);
          else errors.push(`Line ${i + 1}: couldn't read "${piece}"`);
        });
        open = null;
      } else {
        open = { indent, block };
      }
      return;
    }

    const iv = parseIntervalLine(text);
    if (iv) {
      if (open) open.block.intervals.push(iv);
      else pushSingle(iv);
      return;
    }

    if (!name && blocks.length === 0) {
      name = text.replace(/:$/, '');
      return;
    }
    errors.push(`Line ${i + 1}: couldn't read "${text}"`);
  });

  const cleaned = blocks.filter((b) => b.intervals.length).map(({ repeat, intervals }) => ({ repeat, intervals }));
  if (!cleaned.length) {
    return { timer: null, errors: errors.length ? errors : ['No intervals found. Each interval needs a time, e.g. "Sprint 30s".'] };
  }
  return { timer: { name: name || 'Imported workout', blocks: cleaned }, errors };
}

/** Validate/clean a timer object (from JSON, a backup, or the editor). */
export function normalizeTimer(t) {
  if (!t || typeof t !== 'object') throw new Error('Not a timer');
  let blocks = t.blocks;
  // Also accept a flat { intervals: [...] } shape.
  if (!Array.isArray(blocks) && Array.isArray(t.intervals)) blocks = [{ repeat: t.repeat || t.rounds || 1, intervals: t.intervals }];
  if (!Array.isArray(blocks)) throw new Error('Missing "blocks"');
  const out = blocks
    .map((b) => ({
      repeat: Math.max(1, Math.min(999, parseInt(b.repeat ?? b.rounds ?? 1, 10) || 1)),
      intervals: (b.intervals || [])
        .map((iv) => {
          const seconds = typeof iv.seconds === 'number' ? Math.round(iv.seconds) : parseDuration(iv.seconds ?? iv.duration);
          if (!seconds || seconds <= 0) return null;
          const label = String(iv.label || iv.name || '').trim() || 'Work';
          return { label, seconds, kind: normalizeKind(iv.kind || iv.type) || inferKind(label) };
        })
        .filter(Boolean),
    }))
    .filter((b) => b.intervals.length);
  if (!out.length) throw new Error('No intervals with a time');
  return { name: String(t.name || 'Imported workout').trim(), blocks: out };
}

// ---------------------------------------------------------------- Output

export function serializeTimer(timer) {
  const lines = [`# ${timer.name}`];
  const line = (iv) => {
    const tag = inferKind(iv.label) === iv.kind ? '' : ` [${iv.kind}]`;
    return `${iv.label} ${formatDuration(iv.seconds)}${tag}`;
  };
  for (const b of timer.blocks) {
    if (b.repeat > 1) {
      lines.push(`${b.repeat}x`);
      b.intervals.forEach((iv) => lines.push(`  ${line(iv)}`));
    } else {
      b.intervals.forEach((iv) => lines.push(line(iv)));
    }
  }
  return lines.join('\n');
}

export function shareLink(timer) {
  return `${window.location.origin}/timer?import=${encodeURIComponent(serializeTimer(timer))}`;
}

export function totalSeconds(timer) {
  return timer.blocks.reduce((sum, b) => sum + b.repeat * b.intervals.reduce((s, iv) => s + iv.seconds, 0), 0);
}

export function summarize(timer) {
  return timer.blocks
    .map((b) => {
      const inner = b.intervals.map((iv) => `${iv.label} ${formatDuration(iv.seconds)}`).join(' · ');
      return b.repeat > 1 ? `${b.repeat}× (${inner})` : inner;
    })
    .join('  →  ');
}

/** Expand a timer into the linear list of steps the runner plays. */
export function buildSteps(timer, readySeconds = READY_SECONDS) {
  const steps = [];
  if (readySeconds > 0) steps.push({ label: 'Get ready', seconds: readySeconds, kind: 'ready', round: 0, rounds: 0 });
  for (const b of timer.blocks) {
    for (let r = 1; r <= b.repeat; r++) {
      b.intervals.forEach((iv, j) => steps.push({ ...iv, round: r, rounds: b.repeat, firstOfRound: j === 0 }));
    }
  }
  return steps;
}

// ---------------------------------------------------------------- Presets

export const PRESETS = [
  `# Tabata
8x
  Work 20s
  Rest 10s`,
  `# HIIT 40/20
10x
  Work 40s
  Rest 20s`,
  `# Run / Walk
Warm-up walk 5:00
8x
  Run 1:00
  Walk 1:30
Cool-down walk 5:00`,
  `# Sprint Intervals
Warm-up jog 10:00
6x
  Sprint 30s
  Recover 1:30
Cool-down 5:00`,
  `# EMOM 12
12x
  Every minute 1:00`,
].map((text) => parseTimerText(text).timer);

// ---------------------------------------------------------------- Claude

export function claudeInstructions() {
  return `I use an interval timer app that imports workouts written in this plain-text format. When I ask for an interval workout, reply with ONE code block in exactly this format (no extra commentary inside the block):

# Workout name
Warm-up 5:00
8x
  Sprint 30s
  Rest 1:00
Cool-down 3:00

Rules:
- First line "# Name" is the workout name.
- Each interval is one line: a label then a duration ("45s", "1:30", "2m", "1m30s").
- "8x" on its own line repeats the indented lines under it 8 times.
- Intervals are colored by label: words like rest/recover/walk/easy = rest, warm = warm-up, cool = cool-down, anything else = work. Force a type by adding [work], [rest], [warmup] or [cooldown] at the end of a line.

After the code block, also give me this link with the block's text URL-encoded after "import=" so I can tap to load it:
${window.location.origin}/timer?import=`;
}
