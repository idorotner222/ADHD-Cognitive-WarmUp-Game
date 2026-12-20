import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, START_LEVEL, STATIC_LEVEL } from '../src/config.js';
import {
  DDA_WINDOW_SIZE,
  ERROR_STREAK_LIMIT,
  MIN_LEVEL,
  MAX_LEVEL,
  createDdaState,
  recordDdaTrial,
  createSessionTimer,
} from '../src/dda.js';
import {
  SCHEMA_VERSION,
  buildSessionPayload,
  getOfflineQueue,
  clearOfflineQueue,
  exportSessionJson,
} from '../src/export.js';

test('config.js defines difficulty levels L in [1..5]', () => {
  const validLevels = LEVELS.slice(1);
  assert.equal(validLevels.length, 5);
  assert.ok(START_LEVEL >= MIN_LEVEL && START_LEVEL <= MAX_LEVEL);
  assert.ok(STATIC_LEVEL >= MIN_LEVEL && STATIC_LEVEL <= MAX_LEVEL);
});

test('DDA level boundaries stay within [1..5]', () => {
  let high = { ...createDdaState('DDA'), level: MAX_LEVEL };
  for (let i = 0; i < DDA_WINDOW_SIZE; i++) {
    high = recordDdaTrial(high, { success: true, rtMs: 500, stimDurationMs: 2000, inWindDown: false }).state;
  }
  assert.equal(high.level, MAX_LEVEL);

  let low = { ...createDdaState('DDA'), level: MIN_LEVEL };
  for (let i = 0; i < ERROR_STREAK_LIMIT; i++) {
    low = recordDdaTrial(low, { success: false, rtMs: null, stimDurationMs: 2000, inWindDown: false }).state;
  }
  assert.equal(low.level, MIN_LEVEL);
});

test('DDA evaluates only when rolling window W=6 is full (unless error streak >= 3)', () => {
  let state = createDdaState('DDA'); // starts at START_LEVEL (2)
  for (let i = 0; i < 5; i++) {
    const res = recordDdaTrial(state, { success: true, rtMs: 700, stimDurationMs: 2000, inWindDown: false });
    state = res.state;
    assert.equal(res.reason, 'window_incomplete');
    assert.equal(state.level, START_LEVEL);
  }
  const sixth = recordDdaTrial(state, { success: true, rtMs: 700, stimDurationMs: 2000, inWindDown: false });
  assert.equal(sixth.reason, 'level_up');
  assert.equal(sixth.state.level, START_LEVEL + 1);
  assert.equal(sixth.state.window.length, 0);
});

test('DDA holds L when accuracy >= 0.85 but meanRT > 0.75 * stimDuration', () => {
  let state = { ...createDdaState('DDA'), level: 2 };
  let lastRes;
  for (let i = 0; i < DDA_WINDOW_SIZE; i++) {
    // 1600ms > 0.75 * 2000ms (1500ms)
    lastRes = recordDdaTrial(state, { success: true, rtMs: 1600, stimDurationMs: 2000, inWindDown: false });
    state = lastRes.state;
  }
  assert.equal(lastRes.reason, 'hold');
  assert.equal(state.level, 2);
});

test('DDA steps down when accuracy < 0.70 (4/6 = 66.7%)', () => {
  let state = { ...createDdaState('DDA'), level: 3 };
  const outcomes = [true, true, false, true, true, false];
  let lastRes;
  for (const success of outcomes) {
    lastRes = recordDdaTrial(state, { success, rtMs: success ? 800 : null, stimDurationMs: 2000, inWindDown: false });
    state = lastRes.state;
  }
  assert.equal(lastRes.reason, 'level_down');
  assert.equal(state.level, 2);
});

test('DDA steps down immediately when errorStreak >= 3 and resets streak', () => {
  let state = { ...createDdaState('DDA'), level: 4 };
  state = recordDdaTrial(state, { success: true, rtMs: 700, stimDurationMs: 2000, inWindDown: false }).state;
  state = recordDdaTrial(state, { success: false, rtMs: null, stimDurationMs: 2000, inWindDown: false }).state;
  state = recordDdaTrial(state, { success: false, rtMs: null, stimDurationMs: 2000, inWindDown: false }).state;
  assert.equal(state.level, 4);
  assert.equal(state.errorStreak, 2);

  const thirdErr = recordDdaTrial(state, { success: false, rtMs: null, stimDurationMs: 2000, inWindDown: false });
  assert.equal(thirdErr.reason, 'error_streak');
  assert.equal(thirdErr.state.level, 3);
  assert.equal(thirdErr.state.errorStreak, 0);
  assert.equal(thirdErr.state.window.length, 0);
});

test('Wind-Down lock blocks upward DDA steps while allowing downward steps', () => {
  let upState = { ...createDdaState('DDA'), level: 3 };
  let lastRes;
  for (let i = 0; i < DDA_WINDOW_SIZE; i++) {
    lastRes = recordDdaTrial(upState, { success: true, rtMs: 600, stimDurationMs: 2000, inWindDown: true });
    upState = lastRes.state;
  }
  assert.equal(lastRes.reason, 'wind_down_lock');
  assert.equal(upState.level, 3);
  assert.equal(upState.lockedUps, 1);

  let downState = { ...createDdaState('DDA'), level: 3 };
  for (let i = 0; i < ERROR_STREAK_LIMIT; i++) {
    lastRes = recordDdaTrial(downState, { success: false, rtMs: null, stimDurationMs: 2000, inWindDown: true });
    downState = lastRes.state;
  }
  assert.equal(lastRes.reason, 'error_streak');
  assert.equal(downState.level, 2);
});

test('Static baseline mode keeps level fixed at STATIC_LEVEL', () => {
  let state = createDdaState('Static');
  assert.equal(state.level, STATIC_LEVEL);
  for (let i = 0; i < DDA_WINDOW_SIZE; i++) {
    const res = recordDdaTrial(state, { success: true, rtMs: 500, stimDurationMs: 2000, inWindDown: false });
    state = res.state;
    assert.equal(res.reason, 'static');
    assert.equal(state.level, STATIC_LEVEL);
  }
  for (let i = 0; i < ERROR_STREAK_LIMIT; i++) {
    const res = recordDdaTrial(state, { success: false, rtMs: null, stimDurationMs: 2000, inWindDown: false });
    state = res.state;
    assert.equal(state.level, STATIC_LEVEL);
  }
});

test('Session timer supports pause, resume, and Wind-Down detection', () => {
  const timer = createSessionTimer(60_000, 30_000);
  let snap = timer.tick(10_000);
  assert.equal(snap.remainingMs, 50_000);
  assert.equal(snap.inWindDown, false);

  snap = timer.pause();
  assert.equal(snap.paused, true);
  snap = timer.tick(25_000);
  assert.equal(snap.remainingMs, 50_000);

  snap = timer.resume();
  assert.equal(snap.paused, false);
  snap = timer.tick(20_000);
  assert.equal(snap.remainingMs, 30_000);
  assert.equal(snap.inWindDown, true);
  assert.equal(snap.done, false);

  snap = timer.tick(30_000);
  assert.equal(snap.remainingMs, 0);
  assert.equal(snap.done, true);
});

test('Exporter builds anonymous payload (no PII) and falls back to offline queue', () => {
  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  };

  const payload = buildSessionPayload({
    sessionId: 'fp-test1234',
    setup: { audience: 'Adult', context: 'Homework/Work', mode: 'DDA', muted: false },
    duration: { label: '30s Demo', windDownMs: 10_000 },
    preFocus: 3,
    postFocus: 4,
    exitFrustration: 1,
    metrics: { elapsedSec: 30, hits: 5, trials: [] },
  });

  assert.equal(payload.schema, SCHEMA_VERSION);
  assert.equal(payload.sessionId, 'fp-test1234');
  assert.equal('email' in payload, false);
  assert.equal('name' in payload, false);

  const offlineRes = exportSessionJson(payload, {
    navigatorObj: { onLine: false },
    storage: mockStorage,
  });
  assert.equal(offlineRes.ok, true);
  assert.equal(offlineRes.mode, 'queued');
  assert.equal(offlineRes.queueLength, 1);
  assert.equal(getOfflineQueue(mockStorage).length, 1);

  clearOfflineQueue(mockStorage);
  assert.equal(getOfflineQueue(mockStorage).length, 0);
});
