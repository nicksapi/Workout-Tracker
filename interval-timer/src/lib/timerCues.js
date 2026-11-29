// Beeps (Web Audio), spoken cues (speech synthesis), vibration and screen
// wake lock for the interval runner. All best-effort: every call is a no-op
// where the browser doesn't support it.

const PREFS_KEY = 'workout-tracker:timer-prefs';
const DEFAULT_PREFS = { sound: true, voice: true, vibrate: true };

export function loadPrefs() {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* storage unavailable — prefs just won't persist */
  }
}

let ctx = null;

/**
 * Ask the browser to mix our beeps with whatever else is playing (Spotify,
 * podcasts) instead of taking over the audio and pausing it. Uses the Audio
 * Session API (Safari/iOS 16.4+). Elsewhere this is a no-op, and on Android
 * Web Audio beeps already don't pause other apps' audio.
 */
function mixWithOtherAudio() {
  try {
    if (navigator.audioSession && navigator.audioSession.type !== 'ambient') {
      navigator.audioSession.type = 'ambient';
    }
  } catch {
    /* ignore */
  }
}

mixWithOtherAudio();

/** Must be called from a tap/click handler so iOS lets audio + speech play. */
export function unlockAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    mixWithOtherAudio(); // must be set before audio starts
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') ctx.resume();
    // A silent blip fully unlocks output on iOS.
    const buf = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    /* ignore */
  }
  try {
    if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      window.speechSynthesis.speak(u);
    }
  } catch {
    /* ignore */
  }
}

function tone(freq, duration, when = 0, volume = 0.6) {
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume();
  const t = ctx.currentTime + when;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'square';
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(volume * 0.25, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + duration + 0.05);
}

export const cues = {
  tick() {
    tone(880, 0.12);
  },
  go() {
    tone(1320, 0.45);
  },
  finish() {
    tone(1047, 0.18, 0);
    tone(1319, 0.18, 0.2);
    tone(1568, 0.5, 0.4);
  },
};

export function speak(text) {
  try {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.05;
    window.speechSynthesis.speak(u);
  } catch {
    /* ignore */
  }
}

export function vibrate(pattern) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* ignore */
  }
}

/** Keep the screen on while a timer runs. Returns a release function. */
export function keepScreenOn() {
  let lock = null;
  let released = false;
  const request = async () => {
    try {
      if (!released && 'wakeLock' in navigator && document.visibilityState === 'visible') {
        lock = await navigator.wakeLock.request('screen');
      }
    } catch {
      /* ignore */
    }
  };
  const onVisible = () => document.visibilityState === 'visible' && request();
  request();
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    released = true;
    document.removeEventListener('visibilitychange', onVisible);
    lock?.release?.().catch(() => {});
  };
}
