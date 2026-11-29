import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { KINDS, buildSteps, formatClock, formatDuration } from '../lib/intervals.js';
import { cues, keepScreenOn, loadPrefs, releaseAudio, savePrefs, speak, unlockAudio, vibrate } from '../lib/timerCues.js';

function IconButton({ onClick, label, children, className = '' }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`flex items-center justify-center rounded-full bg-black/20 text-current backdrop-blur transition active:scale-95 ${className}`}
    >
      {children}
    </button>
  );
}

const PlayIcon = () => (
  <svg viewBox="0 0 24 24" className="h-12 w-12" fill="currentColor" aria-hidden>
    <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" />
  </svg>
);
const PauseIcon = () => (
  <svg viewBox="0 0 24 24" className="h-12 w-12" fill="currentColor" aria-hidden>
    <rect x="6" y="5" width="4.5" height="14" rx="1.2" />
    <rect x="13.5" y="5" width="4.5" height="14" rx="1.2" />
  </svg>
);
const PrevIcon = () => (
  <svg viewBox="0 0 24 24" className="h-8 w-8" fill="currentColor" aria-hidden>
    <path d="M6 5h2v14H6zM20 5.6v12.8a.8.8 0 0 1-1.24.67L9.5 12.67a.8.8 0 0 1 0-1.34l9.26-6.4A.8.8 0 0 1 20 5.6z" />
  </svg>
);
const NextIcon = () => (
  <svg viewBox="0 0 24 24" className="h-8 w-8" fill="currentColor" aria-hidden>
    <path d="M16 5h2v14h-2zM4 5.6v12.8a.8.8 0 0 0 1.24.67l9.26-6.4a.8.8 0 0 0 0-1.34L5.24 4.93A.8.8 0 0 0 4 5.6z" />
  </svg>
);

export default function TimerRunner({ timer, onClose }) {
  const steps = useMemo(() => buildSteps(timer), [timer]);
  const totalMs = useMemo(() => steps.reduce((s, st) => s + st.seconds * 1000, 0), [steps]);

  const [prefs, setPrefs] = useState(loadPrefs);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  const [index, setIndex] = useState(0);
  const [remainingMs, setRemainingMs] = useState(steps[0].seconds * 1000);
  const [running, setRunning] = useState(true);
  const [done, setDone] = useState(false);

  const indexRef = useRef(0);
  const remainingRef = useRef(steps[0].seconds * 1000);
  const endAtRef = useRef(Date.now() + steps[0].seconds * 1000);
  const lastSecondRef = useRef(null);
  const halfwayRef = useRef(false);
  const finishedRef = useRef(false);

  const announce = useCallback(
    (step) => {
      const p = prefsRef.current;
      if (p.sound) cues.go();
      if (p.vibrate) vibrate(step.kind === 'rest' ? [150] : [250, 80, 250]);
      if (p.voice) {
        const round = step.rounds > 1 && step.firstOfRound ? `Round ${step.round}. ` : '';
        speak(`${round}${step.label}. ${formatDuration(step.seconds).replace(/s$/, ' seconds')}`);
      }
    },
    []
  );

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setRunning(false);
    setDone(true);
    setRemainingMs(0);
    const p = prefsRef.current;
    if (p.sound) cues.finish();
    if (p.vibrate) vibrate([300, 100, 300, 100, 600]);
    if (p.voice) speak('Workout complete. Great job!');
  }, []);

  const goTo = useCallback(
    (i, { silent = false } = {}) => {
      const step = steps[i];
      indexRef.current = i;
      remainingRef.current = step.seconds * 1000;
      endAtRef.current = Date.now() + step.seconds * 1000;
      lastSecondRef.current = null;
      halfwayRef.current = false;
      setIndex(i);
      setRemainingMs(step.seconds * 1000);
      if (!silent) announce(step);
    },
    [steps, announce]
  );

  // Release the audio channel when the timer screen closes so music apps can play.
  useEffect(() => releaseAudio, []);

  // Speak "Get ready" on open.
  useEffect(() => {
    if (prefsRef.current.voice) speak(`${timer.name}. Get ready.`);
  }, [timer.name]);

  // Keep the screen awake while running.
  useEffect(() => {
    if (!running) return undefined;
    return keepScreenOn();
  }, [running]);

  // Main clock. Timing is based on wall-clock end times, so it stays
  // accurate even if the browser throttles timers.
  useEffect(() => {
    if (!running || finishedRef.current) return undefined;
    endAtRef.current = Date.now() + remainingRef.current;

    const tick = () => {
      const now = Date.now();
      let i = indexRef.current;
      let rem = endAtRef.current - now;
      let advanced = false;
      while (rem <= 0) {
        i += 1;
        if (i >= steps.length) {
          remainingRef.current = 0;
          finish();
          return;
        }
        endAtRef.current += steps[i].seconds * 1000;
        rem = endAtRef.current - now;
        advanced = true;
      }
      remainingRef.current = rem;

      if (advanced) {
        indexRef.current = i;
        lastSecondRef.current = Math.ceil(rem / 1000);
        halfwayRef.current = false;
        setIndex(i);
        announce(steps[i]);
      } else {
        const sec = Math.ceil(rem / 1000);
        if (sec !== lastSecondRef.current) {
          lastSecondRef.current = sec;
          const step = steps[i];
          if (sec <= 3 && sec >= 1 && step.seconds > 3) {
            if (prefsRef.current.sound) cues.tick();
            if (prefsRef.current.vibrate) vibrate(60);
          }
          if (!halfwayRef.current && step.seconds >= 60 && step.kind !== 'ready' && rem <= (step.seconds * 1000) / 2) {
            halfwayRef.current = true;
            if (prefsRef.current.voice) speak('Halfway');
          }
        }
      }
      setRemainingMs(rem);
    };

    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [running, steps, finish, announce]);

  function togglePause() {
    if (done) return;
    if (running) {
      remainingRef.current = Math.max(0, endAtRef.current - Date.now());
      setRemainingMs(remainingRef.current);
    }
    setRunning((r) => !r);
  }

  function next() {
    if (done) return;
    if (indexRef.current + 1 >= steps.length) finish();
    else goTo(indexRef.current + 1);
  }

  function prev() {
    const step = steps[indexRef.current];
    const elapsed = step.seconds * 1000 - remainingRef.current;
    if (done) {
      finishedRef.current = false;
      setDone(false);
      goTo(steps.length - 1, { silent: true });
      setRunning(false);
      return;
    }
    if (elapsed > 2000 || indexRef.current === 0) goTo(indexRef.current, { silent: true });
    else goTo(indexRef.current - 1);
  }

  function restart() {
    finishedRef.current = false;
    setDone(false);
    goTo(0, { silent: true });
    setRunning(true);
    if (prefsRef.current.voice) speak('Get ready');
  }

  function close() {
    const midWorkout = !done && (index > 0 || remainingMs < steps[0].seconds * 1000 - 1000);
    if (midWorkout && !confirm('End this workout?')) return;
    onClose();
  }

  function togglePref(key) {
    const updated = { ...prefs, [key]: !prefs[key] };
    setPrefs(updated);
    savePrefs(updated);
    if (key === 'voice' && !updated.voice) window.speechSynthesis?.cancel();
    if (key === 'sound' && !updated.sound) releaseAudio();
    if (updated[key]) unlockAudio({ [key]: true, ...(key === 'voice' ? { sound: false } : {}) });
  }

  const step = steps[index];
  const kind = done ? KINDS.ready : KINDS[step.kind];
  const seconds = Math.ceil(remainingMs / 1000);
  const clock = formatClock(seconds);
  const stepFraction = done ? 1 : 1 - remainingMs / (step.seconds * 1000);
  const elapsedBefore = steps.slice(0, index).reduce((s, st) => s + st.seconds * 1000, 0);
  const totalFraction = done ? 1 : (elapsedBefore + step.seconds * 1000 - remainingMs) / totalMs;
  const totalLeft = Math.ceil((totalMs - elapsedBefore - (step.seconds * 1000 - remainingMs)) / 1000);
  const upcoming = steps[index + 1];
  const workSteps = steps.filter((s) => s.kind !== 'ready');
  const workPosition = workSteps.indexOf(step) + 1;
  const flash = running && !done && seconds <= 3 && step.seconds > 3;

  const digitSize = clock.length <= 2 ? 'min(52vw, 40vh)' : clock.length <= 4 ? 'min(34vw, 32vh)' : 'min(24vw, 26vh)';

  return (
    <div
      className="fixed inset-0 z-50 flex select-none flex-col overflow-hidden"
      style={{
        color: kind.ink,
        background: `linear-gradient(160deg, ${kind.from}, ${kind.to})`,
        transition: 'background 400ms ease',
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      {/* Elapsed-time "drain" overlay */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 bg-black/15"
        style={{ height: `${stepFraction * 100}%`, transition: running ? 'height 120ms linear' : 'none' }}
      />
      {flash && <div aria-hidden key={seconds} className="timer-flash pointer-events-none absolute inset-0 bg-white" />}

      {/* Top bar */}
      <div className="relative flex items-center gap-2 px-4 pt-3">
        <IconButton onClick={close} label="Close timer" className="h-11 w-11 text-xl font-bold">
          ✕
        </IconButton>
        <div className="min-w-0 flex-1 text-center">
          <div className="truncate text-sm font-semibold opacity-90">{timer.name}</div>
          <div className="text-xs font-medium tabular-nums opacity-75">{formatClock(Math.max(0, totalLeft))} left</div>
        </div>
        <IconButton onClick={() => togglePref('sound')} label={prefs.sound ? 'Mute beeps' : 'Unmute beeps'} className="h-11 w-11 text-lg">
          {prefs.sound ? '🔔' : '🔕'}
        </IconButton>
        <IconButton onClick={() => togglePref('voice')} label={prefs.voice ? 'Turn voice off' : 'Turn voice on'} className={`h-11 w-11 text-lg ${prefs.voice ? '' : 'opacity-50'}`}>
          🗣️
        </IconButton>
      </div>

      {/* Overall progress */}
      <div className="relative mx-4 mt-3 h-2 overflow-hidden rounded-full bg-black/20">
        <div className="h-full rounded-full bg-current" style={{ width: `${totalFraction * 100}%`, opacity: 0.85 }} />
      </div>

      {/* Main display */}
      <div className="relative flex flex-1 flex-col items-center justify-center px-4 text-center">
        {done ? (
          <>
            <div className="text-7xl">🎉</div>
            <div className="mt-4 text-6xl font-black uppercase tracking-tight">Done!</div>
            <div className="mt-3 text-xl font-semibold opacity-90">{formatClock(Math.round(totalMs / 1000))} total</div>
            <div className="mt-10 flex gap-3">
              <button onClick={restart} className="rounded-full bg-white/25 px-7 py-4 text-lg font-bold backdrop-blur active:scale-95">
                ↻ Again
              </button>
              <button onClick={onClose} className="rounded-full bg-white px-7 py-4 text-lg font-bold text-neutral-900 active:scale-95">
                Finish
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="max-w-full truncate text-4xl font-black uppercase tracking-tight sm:text-5xl">{step.label}</div>
            {step.rounds > 1 && (
              <div className="mt-2 rounded-full bg-black/20 px-4 py-1 text-lg font-bold tabular-nums">
                Round {step.round} / {step.rounds}
              </div>
            )}
            <button
              type="button"
              onClick={togglePause}
              aria-label={running ? 'Pause' : 'Resume'}
              className="font-black leading-none tabular-nums tracking-tighter"
              style={{ fontSize: digitSize, textShadow: '0 6px 30px rgba(0,0,0,0.18)' }}
            >
              {clock}
            </button>
            {!running && <div className="-mt-2 text-xl font-bold uppercase tracking-widest opacity-80">Paused</div>}
            {step.kind !== 'ready' && (
              <div className="mt-2 text-sm font-semibold opacity-75 tabular-nums">
                Interval {workPosition} of {workSteps.length}
              </div>
            )}
          </>
        )}
      </div>

      {/* Next up */}
      {!done && (
        <div className="relative mx-4 mb-4 flex items-center justify-center gap-3 rounded-2xl bg-black/20 px-4 py-3 text-lg font-semibold backdrop-blur">
          {upcoming ? (
            <>
              <span className="text-sm uppercase tracking-wider opacity-75">Next</span>
              <span className="h-3 w-3 shrink-0 rounded-full ring-2 ring-white/70" style={{ background: KINDS[upcoming.kind].from }} />
              <span className="truncate">{upcoming.label}</span>
              <span className="tabular-nums opacity-90">{formatDuration(upcoming.seconds)}</span>
            </>
          ) : (
            <span>Last one — finish strong! 💪</span>
          )}
        </div>
      )}

      {/* Controls */}
      {!done && (
        <div className="relative flex items-center justify-center gap-8 px-4 pb-6">
          <IconButton onClick={prev} label="Previous interval" className="h-16 w-16">
            <PrevIcon />
          </IconButton>
          <button
            type="button"
            onClick={togglePause}
            aria-label={running ? 'Pause' : 'Resume'}
            className="flex h-24 w-24 items-center justify-center rounded-full bg-white text-neutral-900 shadow-xl shadow-black/25 transition active:scale-95"
          >
            {running ? <PauseIcon /> : <PlayIcon />}
          </button>
          <IconButton onClick={next} label="Next interval" className="h-16 w-16">
            <NextIcon />
          </IconButton>
        </div>
      )}
    </div>
  );
}
