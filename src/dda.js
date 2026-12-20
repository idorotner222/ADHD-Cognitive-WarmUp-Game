import { START_LEVEL, STATIC_LEVEL, UP_ACC, DOWN_ACC, UP_RT_RATIO } from './config.js';

export const DDA_WINDOW_SIZE = 6;
export const ERROR_STREAK_LIMIT = 3;
export const MIN_LEVEL = 1;
export const MAX_LEVEL = 5;

/**
 * Create initial DDA (or Static baseline) state.
 */
export function createDdaState(mode = 'DDA') {
  const startLevel = mode === 'DDA' ? START_LEVEL : STATIC_LEVEL;
  return {
    mode,
    level: startLevel,
    startLevel,
    peakLevel: startLevel,
    window: [],
    errorStreak: 0,
    ups: 0,
    downs: 0,
    lockedUps: 0,
  };
}

/**
 * Record a single trial outcome and return the next DDA state + transition metadata.
 * @param {object} state
 * @param {object|boolean} trialOrSuccess - { success, rtMs, stimDurationMs, inWindDown } or boolean
 * @param {boolean} [inWindDownArg=false]
 */
export function recordDdaTrial(state, trialOrSuccess, inWindDownArg = false) {
  const opts = typeof trialOrSuccess === 'object' && trialOrSuccess !== null
    ? trialOrSuccess
    : { success: trialOrSuccess, rtMs: null, stimDurationMs: Infinity, inWindDown: inWindDownArg };

  const ok = Boolean(opts.success);
  const rtMs = typeof opts.rtMs === 'number' ? opts.rtMs : null;
  const stimDurationMs = typeof opts.stimDurationMs === 'number' ? opts.stimDurationMs : Infinity;
  const inWindDown = Boolean(opts.inWindDown);

  const next = {
    ...state,
    window: [...state.window, { ok, rtMs }],
    errorStreak: ok ? 0 : state.errorStreak + 1,
  };

  if (state.mode !== 'DDA') {
    if (next.window.length >= DDA_WINDOW_SIZE) {
      next.window = next.window.slice(-DDA_WINDOW_SIZE);
    }
    return { state: next, changed: false, reason: 'static' };
  }

  if (next.errorStreak >= ERROR_STREAK_LIMIT) {
    next.window = [];
    next.errorStreak = 0;
    if (next.level > MIN_LEVEL) {
      next.level -= 1;
      next.downs += 1;
      return { state: next, changed: true, reason: 'error_streak' };
    }
    return { state: next, changed: false, reason: 'at_min' };
  }

  if (next.window.length < DDA_WINDOW_SIZE) {
    return { state: next, changed: false, reason: 'window_incomplete' };
  }

  const hits = next.window.filter((t) => t.ok).length;
  const acc = hits / DDA_WINDOW_SIZE;
  const rts = next.window.map((t) => t.rtMs).filter((v) => v !== null);
  const meanRt = rts.length > 0 ? rts.reduce((a, b) => a + b, 0) / rts.length : 0;
  const fastEnough = meanRt <= UP_RT_RATIO * stimDurationMs;
  next.window = [];

  if (acc < DOWN_ACC) {
    if (next.level <= MIN_LEVEL) {
      return { state: next, changed: false, reason: 'at_min' };
    }
    next.level -= 1;
    next.downs += 1;
    return { state: next, changed: true, reason: 'level_down' };
  }

  if (acc >= UP_ACC && fastEnough) {
    if (next.level >= MAX_LEVEL) {
      return { state: next, changed: false, reason: 'at_max' };
    }
    if (inWindDown) {
      next.lockedUps += 1;
      return { state: next, changed: false, reason: 'wind_down_lock' };
    }
    next.level += 1;
    next.ups += 1;
    next.peakLevel = Math.max(next.peakLevel, next.level);
    return { state: next, changed: true, reason: 'level_up' };
  }

  return { state: next, changed: false, reason: 'hold' };
}

/**
 * Create a pauseable session timer that tracks elapsed time and Wind-Down state.
 */
export function createSessionTimer(durationMs, windDownMs = 30_000) {
  let elapsedMs = 0;
  let paused = false;

  const snapshot = () => {
    const remainingMs = Math.max(0, durationMs - elapsedMs);
    return {
      elapsedMs,
      remainingMs,
      inWindDown: elapsedMs >= durationMs - windDownMs,
      done: elapsedMs >= durationMs,
      paused,
    };
  };

  return {
    tick(dtMs) {
      if (!paused && dtMs > 0) {
        elapsedMs = Math.min(durationMs, elapsedMs + dtMs);
      }
      return snapshot();
    },
    pause() {
      paused = true;
      return snapshot();
    },
    resume() {
      paused = false;
      return snapshot();
    },
    toggle() {
      paused = !paused;
      return snapshot();
    },
    snapshot,
  };
}
