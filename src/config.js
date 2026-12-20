export const AUDIENCES = ['Child', 'Adult'];
export const CONTEXTS = ['Exam', 'Homework/Work', 'Social'];
export const MODES = ['DDA', 'Static'];
export const DURATIONS = [
  { id: '5m', label: '5 min', ms: 5 * 60_000, windDownMs: 30_000 },
  { id: '10m', label: '10 min', ms: 10 * 60_000, windDownMs: 30_000 },
  // Testing only: wind-down shortened to 10s so the demo shows normal play first.
  { id: '30s', label: '30s Demo', ms: 30_000, windDownMs: 10_000 },
];

// Difficulty levels 1..5: target radius (px), spawn interval (ms), lifetime (ms)
export const LEVELS = [
  null,
  { radius: 46, spawn: 1700, life: 3200 },
  { radius: 40, spawn: 1400, life: 2700 },
  { radius: 34, spawn: 1150, life: 2300 },
  { radius: 28, spawn: 950, life: 1900 },
  { radius: 22, spawn: 780, life: 1600 },
];
export const START_LEVEL = 2;
export const STATIC_LEVEL = 3;
export const DDA_WINDOW_MS = 8000; // evaluation cadence
export const UP_ACC = 0.85;
export const DOWN_ACC = 0.70;
export const UP_RT_RATIO = 0.75;
