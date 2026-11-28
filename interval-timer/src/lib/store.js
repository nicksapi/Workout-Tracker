// Timers are saved in this browser's localStorage — no account, no server.
import { PRESETS, normalizeTimer } from './intervals.js';

const KEY = 'interval-timer:timers';

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return null;
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function write(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage full/blocked — nothing more we can do */
  }
}

function newId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function listTimers() {
  let list = read();
  if (list === null) {
    // First launch: seed the presets once (they can be edited or deleted).
    const base = Date.now();
    list = PRESETS.map((p, i) => ({ ...p, id: newId(), created_at: new Date(base - i * 1000).toISOString() }));
    write(list);
  }
  return [...list].sort((a, b) => (b.last_used_at || b.created_at).localeCompare(a.last_used_at || a.created_at));
}

export function saveTimer(timer) {
  const clean = normalizeTimer(timer);
  const list = read() || [];
  const now = new Date().toISOString();
  const i = timer.id ? list.findIndex((t) => t.id === timer.id) : -1;
  const record = i >= 0 ? { ...list[i], ...clean, updated_at: now } : { ...clean, id: newId(), created_at: now, updated_at: now };
  if (i >= 0) list[i] = record;
  else list.push(record);
  write(list);
  return record;
}

export function markTimerUsed(id) {
  const list = read() || [];
  const t = list.find((x) => x.id === id);
  if (t) {
    t.last_used_at = new Date().toISOString();
    write(list);
  }
}

export function deleteTimer(id) {
  write((read() || []).filter((t) => t.id !== id));
}
