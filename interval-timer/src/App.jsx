import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import * as store from './lib/store.js';
import {
  EDITABLE_KINDS,
  KINDS,
  claudeInstructions,
  formatDuration,
  parseTimerText,
  serializeTimer,
  shareLink,
  summarize,
  totalSeconds,
} from './lib/intervals.js';
import { loadPrefs, unlockAudio } from './lib/timerCues.js';
import TimerRunner from './components/TimerRunner.jsx';

const CARD_GRADIENTS = [
  'from-rose-500 to-orange-500',
  'from-violet-500 to-fuchsia-500',
  'from-sky-500 to-cyan-400',
  'from-emerald-500 to-lime-500',
  'from-amber-500 to-pink-500',
  'from-indigo-500 to-sky-500',
];

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    window.prompt('Copy this:', text);
    return false;
  }
}

/** Thin bar showing the timer's shape, each segment colored by interval type. */
function Timeline({ timer, className = '' }) {
  const total = totalSeconds(timer) || 1;
  const segments = [];
  timer.blocks.forEach((b, bi) => {
    for (let r = 0; r < b.repeat; r++) {
      b.intervals.forEach((iv, ii) => segments.push({ key: `${bi}-${r}-${ii}`, ...iv }));
    }
  });
  return (
    <div className={`flex h-2.5 w-full overflow-hidden rounded-full bg-black/25 ${className}`}>
      {segments.map((s) => (
        <div
          key={s.key}
          className="h-full border-r border-black/20 last:border-r-0"
          style={{ width: `${(s.seconds / total) * 100}%`, background: KINDS[s.kind].from }}
        />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Import

function ImportSheet({ initialText = '', onClose, onSave }) {
  const [text, setText] = useState(initialText);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const { timer, errors } = useMemo(() => parseTimerText(text), [text]);

  async function paste() {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) setText(clip);
    } catch {
      alert('Your browser blocked clipboard access — long-press the box and choose Paste instead.');
    }
  }

  async function copyInstructions() {
    await copyText(claudeInstructions());
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  async function save(start) {
    if (start) unlockAudio(loadPrefs()); // must run inside the tap for iOS audio
    setSaving(true);
    try {
      await onSave(timer, start);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 sm:items-center sm:p-4" onClick={onClose}>
      <div
        className="max-h-[92vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-t-3xl border border-neutral-800 bg-neutral-900 p-4 pb-8 sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-neutral-50">Import a workout</h3>
          <button className="btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-violet-600/25 to-fuchsia-600/20 p-3 text-sm text-neutral-200">
          <p className="font-semibold text-neutral-50">✨ Have Claude plan it</p>
          <p className="mt-1 text-neutral-300">
            Copy the instructions, paste them into a chat with Claude (or save them in a Claude Project), and ask
            for a workout. Paste Claude's reply below, or tap the link it gives you.
          </p>
          <button className="btn mt-2 w-full bg-violet-600 text-white hover:bg-violet-500" onClick={copyInstructions}>
            {copied ? '✓ Copied — paste into Claude' : 'Copy instructions for Claude'}
          </button>
        </div>

        <div className="flex items-center justify-between">
          <span className="label mb-0">Workout text</span>
          <button className="btn-ghost px-2 py-1 text-xs" onClick={paste}>
            📋 Paste
          </button>
        </div>
        <textarea
          className="input h-44 font-mono text-[13px] leading-relaxed"
          placeholder={'# Tabata Sprints\nWarm-up 5:00\n8x\n  Sprint 20s\n  Rest 10s\nCool-down 3:00'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
        />

        {text.trim() && errors.length > 0 && (
          <ul className="space-y-1 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
            {errors.slice(0, 5).map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}

        {timer && (
          <div className="space-y-2 rounded-2xl border border-neutral-800 bg-neutral-950 p-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate font-bold text-neutral-50">{timer.name}</span>
              <span className="shrink-0 text-sm font-semibold tabular-nums text-neutral-300">{formatDuration(totalSeconds(timer))}</span>
            </div>
            <Timeline timer={timer} />
            <p className="text-xs text-neutral-400">{summarize(timer)}</p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button className="btn-secondary py-3" disabled={!timer || saving} onClick={() => save(false)}>
            Save
          </button>
          <button className="btn-primary py-3" disabled={!timer || saving} onClick={() => save(true)}>
            ▶ Save &amp; start
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Editor

function DurationInput({ seconds, onChange }) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  const set = (mm, ss) => onChange(Math.max(1, Math.min(359999, (mm || 0) * 60 + (ss || 0))));
  return (
    <div className="flex items-center gap-1">
      <input
        className="input w-12 px-1.5 text-center tabular-nums"
        inputMode="numeric"
        value={m}
        aria-label="Minutes"
        onFocus={(e) => e.target.select()}
        onChange={(e) => set(parseInt(e.target.value.replace(/\D/g, ''), 10), s)}
      />
      <span className="text-neutral-500">:</span>
      <input
        className="input w-12 px-1.5 text-center tabular-nums"
        inputMode="numeric"
        value={String(s).padStart(2, '0')}
        aria-label="Seconds"
        onFocus={(e) => e.target.select()}
        onChange={(e) => set(m, Math.min(59, parseInt(e.target.value.replace(/\D/g, '').slice(-2), 10)))}
      />
    </div>
  );
}

function TimerEditor({ initial, onCancel, onSave, onDelete }) {
  const [draft, setDraft] = useState(() => structuredClone(initial));
  const update = (fn) =>
    setDraft((d) => {
      const copy = structuredClone(d);
      fn(copy);
      return copy;
    });

  const addInterval = (bi) =>
    update((d) => {
      const list = d.blocks[bi].intervals;
      const last = list[list.length - 1];
      list.push(last && last.kind === 'work' ? { label: 'Rest', seconds: 15, kind: 'rest' } : { label: 'Work', seconds: 30, kind: 'work' });
    });

  const cycleKind = (bi, ii) =>
    update((d) => {
      const iv = d.blocks[bi].intervals[ii];
      const next = EDITABLE_KINDS[(EDITABLE_KINDS.indexOf(iv.kind) + 1) % EDITABLE_KINDS.length];
      if (iv.label === KINDS[iv.kind].label) iv.label = KINDS[next].label;
      iv.kind = next;
    });

  const moveBlock = (bi, dir) =>
    update((d) => {
      const j = bi + dir;
      if (j < 0 || j >= d.blocks.length) return;
      [d.blocks[bi], d.blocks[j]] = [d.blocks[j], d.blocks[bi]];
    });

  const valid = draft.blocks.some((b) => b.intervals.length > 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <button className="btn-ghost -ml-2" onClick={onCancel}>
          ← Back
        </button>
        <span className="text-sm font-semibold tabular-nums text-neutral-400">Total {formatDuration(totalSeconds(draft))}</span>
      </div>

      <input
        className="input py-3 text-lg font-bold"
        placeholder="Timer name"
        value={draft.name}
        onChange={(e) => update((d) => (d.name = e.target.value))}
      />

      {valid && <Timeline timer={draft} />}

      {draft.blocks.map((block, bi) => (
        <div key={bi} className="card space-y-3 p-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Repeat</span>
            <div className="flex items-center rounded-lg bg-neutral-800">
              <button
                className="h-9 w-9 text-lg text-neutral-300"
                aria-label="Fewer rounds"
                onClick={() => update((d) => (d.blocks[bi].repeat = Math.max(1, d.blocks[bi].repeat - 1)))}
              >
                −
              </button>
              <input
                className="w-10 bg-transparent text-center text-lg font-bold tabular-nums text-neutral-50 focus:outline-none"
                inputMode="numeric"
                value={block.repeat}
                aria-label="Rounds"
                onFocus={(e) => e.target.select()}
                onChange={(e) =>
                  update((d) => (d.blocks[bi].repeat = Math.max(1, Math.min(999, parseInt(e.target.value.replace(/\D/g, ''), 10) || 1))))
                }
              />
              <button
                className="h-9 w-9 text-lg text-neutral-300"
                aria-label="More rounds"
                onClick={() => update((d) => (d.blocks[bi].repeat = Math.min(999, d.blocks[bi].repeat + 1)))}
              >
                +
              </button>
            </div>
            <span className="text-xs text-neutral-500">{block.repeat === 1 ? 'once' : 'times'}</span>
            <div className="ml-auto flex">
              <button className="btn-ghost px-2" aria-label="Move block up" disabled={bi === 0} onClick={() => moveBlock(bi, -1)}>
                ↑
              </button>
              <button className="btn-ghost px-2" aria-label="Move block down" disabled={bi === draft.blocks.length - 1} onClick={() => moveBlock(bi, 1)}>
                ↓
              </button>
              <button className="btn-ghost px-2 text-red-400" aria-label="Delete block" onClick={() => update((d) => d.blocks.splice(bi, 1))}>
                🗑
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {block.intervals.map((iv, ii) => (
              <div key={ii} className="flex items-center gap-2">
                <button
                  className={`h-9 shrink-0 rounded-lg px-2 text-[11px] font-bold uppercase tracking-wide ${KINDS[iv.kind].chip} ${iv.kind === 'warmup' ? 'text-neutral-900' : 'text-white'}`}
                  style={{ width: 60 }}
                  onClick={() => cycleKind(bi, ii)}
                  aria-label={`Type: ${KINDS[iv.kind].label}. Tap to change.`}
                >
                  {KINDS[iv.kind].short}
                </button>
                <input
                  className="input min-w-0 flex-1"
                  value={iv.label}
                  placeholder="Label"
                  onChange={(e) => update((d) => (d.blocks[bi].intervals[ii].label = e.target.value))}
                />
                <DurationInput seconds={iv.seconds} onChange={(v) => update((d) => (d.blocks[bi].intervals[ii].seconds = v))} />
                <button
                  className="px-1 text-lg text-neutral-500 hover:text-red-400"
                  aria-label="Remove interval"
                  onClick={() => update((d) => d.blocks[bi].intervals.splice(ii, 1))}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
          <button className="btn-secondary w-full" onClick={() => addInterval(bi)}>
            + Interval
          </button>
        </div>
      ))}

      <button
        className="btn w-full border-2 border-dashed border-neutral-700 py-3 text-neutral-300 hover:border-rose-500"
        onClick={() => update((d) => d.blocks.push({ repeat: 1, intervals: [{ label: 'Work', seconds: 30, kind: 'work' }] }))}
      >
        + Add block
      </button>

      <div className="grid grid-cols-2 gap-2">
        {onDelete ? (
          <button className="btn-danger py-3" onClick={onDelete}>
            Delete
          </button>
        ) : (
          <button className="btn-secondary py-3" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button className="btn-primary py-3" disabled={!valid} onClick={() => onSave({ ...draft, name: draft.name.trim() || 'My timer' })}>
          Save
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Page

function Shell({ children }) {
  return (
    <div
      className="mx-auto min-h-screen max-w-xl px-4 pb-10"
      style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))', paddingBottom: 'max(2.5rem, env(safe-area-inset-bottom))' }}
    >
      {children}
    </div>
  );
}

export default function App() {
  const [timers, setTimers] = useState(null);
  const [running, setRunning] = useState(null);
  const [editing, setEditing] = useState(null);
  const [importText, setImportText] = useState(null); // null = closed
  const [toast, setToast] = useState('');

  const refresh = () => setTimers(store.listTimers());

  useEffect(() => {
    refresh();
  }, []);

  // Links like /?import=<text> (e.g. from Claude) open the import sheet prefilled.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const incoming = params.get('import');
    if (incoming !== null) {
      setImportText(incoming);
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

  function flash(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 2200);
  }

  function start(timer) {
    unlockAudio(loadPrefs()); // needs to happen inside the tap for iOS
    if (timer.id) store.markTimerUsed(timer.id);
    setRunning(timer);
  }

  function handleImportSave(timer, startNow) {
    const saved = store.saveTimer(timer);
    setImportText(null);
    refresh();
    if (startNow) start(saved);
    else flash(`Saved “${saved.name}”`);
  }

  async function share(timer) {
    await copyText(`${serializeTimer(timer)}\n\n${shareLink(timer)}`);
    flash('Copied workout text + link');
  }

  if (editing) {
    return (
      <Shell>
      <TimerEditor
        initial={editing}
        onCancel={() => setEditing(null)}
        onDelete={
          editing.id
            ? async () => {
                if (!confirm(`Delete “${editing.name}”?`)) return;
                store.deleteTimer(editing.id);
                setEditing(null);
                refresh();
              }
            : null
        }
        onSave={async (t) => {
          store.saveTimer(t);
          setEditing(null);
          refresh();
        }}
      />
      </Shell>
    );
  }

  return (
    <Shell>
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="flex items-center gap-2.5 text-2xl font-black tracking-tight text-neutral-50">
          <img src="/icon.svg" alt="" className="h-9 w-9 rounded-xl" />
          Intervals
        </h1>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => setImportText('')}>
            ⤓ Import
          </button>
          <button
            className="btn-primary"
            onClick={() => setEditing({ name: '', blocks: [{ repeat: 8, intervals: [{ label: 'Work', seconds: 30, kind: 'work' }, { label: 'Rest', seconds: 15, kind: 'rest' }] }] })}
          >
            + New
          </button>
        </div>
      </div>

      {timers && timers.length === 0 && (
        <div className="card text-center text-sm text-neutral-400">
          No timers yet. Tap <b className="text-neutral-200">+ New</b> to build one, or <b className="text-neutral-200">Import</b> one from Claude.
        </div>
      )}

      <div className="space-y-3">
        {timers?.map((t, i) => (
          <div key={t.id} className={`overflow-hidden rounded-3xl bg-gradient-to-br ${CARD_GRADIENTS[i % CARD_GRADIENTS.length]} p-4 text-white shadow-lg shadow-black/30`}>
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-xl font-black tracking-tight">{t.name}</div>
                <div className="text-3xl font-black tabular-nums leading-tight">{formatDuration(totalSeconds(t))}</div>
                <div className="mt-0.5 line-clamp-2 text-xs font-medium text-white/85">{summarize(t)}</div>
              </div>
              <button
                onClick={() => start(t)}
                aria-label={`Start ${t.name}`}
                className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-white text-neutral-900 shadow-xl shadow-black/25 transition active:scale-95"
              >
                <svg viewBox="0 0 24 24" className="ml-1 h-10 w-10" fill="currentColor" aria-hidden>
                  <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" />
                </svg>
              </button>
            </div>
            <div className="mt-3 rounded-full bg-white/20 p-0.5">
              <Timeline timer={t} className="bg-white/30" />
            </div>
            <div className="mt-3 flex gap-2 text-sm font-semibold">
              <button className="rounded-full bg-black/20 px-3.5 py-1.5 active:scale-95" onClick={() => setEditing(t)}>
                ✏️ Edit
              </button>
              <button className="rounded-full bg-black/20 px-3.5 py-1.5 active:scale-95" onClick={() => share(t)}>
                🔗 Share
              </button>
            </div>
          </div>
        ))}
      </div>

      <p className="px-2 text-center text-xs text-neutral-500">
        Beeps play over your music (iPhone: ringer must be on). Voice cues 🗣️ are off by default because on
        iPhone they pause Spotify. The screen stays awake while a timer runs.
      </p>

      {createPortal(
        <>
      {toast && (
        <div className="fixed bottom-8 left-1/2 z-40 -translate-x-1/2 rounded-full bg-neutral-100 px-4 py-2 text-sm font-semibold text-neutral-900 shadow-lg">
          {toast}
        </div>
      )}

      {importText !== null && <ImportSheet initialText={importText} onClose={() => setImportText(null)} onSave={handleImportSave} />}

      {running && <TimerRunner timer={running} onClose={() => setRunning(null)} />}
        </>,
        document.body
      )}
    </div>
    </Shell>
  );
}
