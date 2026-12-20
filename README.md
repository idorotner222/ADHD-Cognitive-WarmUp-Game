# FocusPulse (Phase A Research Testbed)

> **Disclaimer:** FocusPulse is a **Phase A research testbed** for exploring calm, adaptive cognitive warm-up mechanics. It is **not** a clinical, diagnostic, therapeutic, or commercial product.

## Overview

- **Setup & Context:** Audience (`Child` / `Adult`), context (`Exam` / `Homework/Work` / `Social`), mode (`DDA` / `Static`), planned duration (`5 min`, `10 min`, or `30s Demo`), and audio mute toggle.
- **Pre & Post Check-In:** Brief 1–5 self-report scales for focus and exit frustration.
- **Go / No-Go Canvas Loop (`src/Game.jsx`):**
  - **Go stimulus:** Calm teal circle — tap before the progress ring closes.
  - **No-Go stimulus:** Warm amber triangle — withhold response until it expires.
  - **Gentle feedback:** Soft ripple on hit, soft shield arcs on inhibition, and muted fade on errors (no harsh red flashes or buzzers).
  - **Pause / Resume:** Freezes timer progression, stimulus spawning, and expiration.
- **Dynamic Difficulty Adjustment (`src/dda.js`):**
  - Difficulty levels `L ∈ [1..5]` with rolling window `W = 6` and `errorStreak >= 3` step-down.
  - `Static` mode holds `L` fixed at level 3.
  - `errorStreak >= 3` or `accuracy < 0.70` → `L - 1` (min `1`).
  - `accuracy >= 0.85` and `meanRT <= 0.75 * stimDuration` and not in Wind-Down → `L + 1` (max `5`).
  - **30s Wind-Down:** Calms visual pacing and locks upward difficulty steps.
- **Anonymous JSON Export (`src/export.js`):**
  - Exports `focuspulse-phaseA-v1` session and per-trial telemetry (`sessionId`, `trialIndex`, `type`, `correct`, `rtMs`, `level`, `inWindDown`) with **zero PII**.
  - Falls back to an on-device `localStorage` offline queue when offline or when browser download APIs are unavailable.

## Development & Verification

```sh
npm install
npm run dev
npm run build
node --test tests/focuspulse.test.mjs
```
