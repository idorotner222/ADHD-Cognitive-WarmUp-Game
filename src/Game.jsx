import React, { useEffect, useRef, useState } from 'react';
import { LEVELS } from './config.js';
import { createDdaState, recordDdaTrial, createSessionTimer } from './dda.js';
import { blip } from './audio.js';

const W = 800, H = 480;
const NOGO_PROBABILITY = 0.25;
const fmt = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export default function Game({ setup, onFinish }) {
  const { sessionId = 'fp-anon', mode, duration, muted } = setup;
  const canvasRef = useRef(null);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const [remaining, setRemaining] = useState(duration.ms);
  const [winding, setWinding] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const c = canvas.getContext('2d');
    const timer = createSessionTimer(duration.ms, duration.windDownMs);
    const S = {
      dda: createDdaState(mode),
      targets: [],
      nextSpawn: 600,
      hits: 0,
      inhibited: 0,
      omissionErrors: 0,
      commissionErrors: 0,
      stray: 0,
      rts: [],
      levelTime: {},
      windDownEntered: false,
      feedbacks: [],
      trials: [],
      paused: false,
    };
    let last = performance.now(), raf, done = false;

    const finish = (completed) => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      const snap = timer.snapshot();
      const rts = S.rts;
      const misses = S.omissionErrors + S.commissionErrors;
      const total = S.hits + S.inhibited + misses;
      const correct = S.hits + S.inhibited;
      onFinish({
        completed,
        elapsedSec: Math.round(snap.elapsedMs / 1000),
        targetsShown: S.hits + S.omissionErrors,
        nogoTargetsShown: S.inhibited + S.commissionErrors,
        hits: S.hits,
        inhibited: S.inhibited,
        misses,
        omissionErrors: S.omissionErrors,
        commissionErrors: S.commissionErrors,
        strayClicks: S.stray,
        accuracyPct: total ? Math.round((correct / total) * 100) : 0,
        meanReactionMs: rts.length ? Math.round(rts.reduce((a, b) => a + b, 0) / rts.length) : null,
        startLevel: S.dda.startLevel,
        peakLevel: S.dda.peakLevel,
        finalLevel: S.dda.level,
        levelUps: S.dda.ups,
        levelDowns: S.dda.downs,
        upwardStepsBlockedByWindDown: S.dda.lockedUps,
        secondsPerLevel: Object.fromEntries(Object.entries(S.levelTime).map(([k, v]) => [k, Math.round(v / 1000)])),
        trials: S.trials,
      });
    };

    const resolve = (trial, correct, rtMs, inWindDown) => {
      S.trials.push({
        sessionId,
        trialIndex: S.trials.length + 1,
        type: trial.kind,
        correct,
        rtMs,
        level: S.dda.level,
        inWindDown,
      });
      const res = recordDdaTrial(S.dda, {
        success: correct,
        rtMs,
        stimDurationMs: trial.life,
        inWindDown,
      });
      S.dda = res.state;
    };

    const onDown = (e) => {
      if (S.paused) return;
      const r = canvas.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * W;
      const y = ((e.clientY - r.top) / r.height) * H;
      const snap = timer.snapshot();
      const now = snap.elapsedMs;
      const t = S.targets.find((item) => Math.hypot(item.x - x, item.y - y) <= item.r + 6);
      if (t) {
        S.targets.splice(S.targets.indexOf(t), 1);
        const rtMs = Math.round(now - t.born);
        if (t.kind === 'go') {
          S.hits++;
          S.rts.push(rtMs);
          resolve(t, true, rtMs, snap.inWindDown);
          S.feedbacks.push({ kind: 'ripple', x: t.x, y: t.y, r: t.r, age: 0, color: '143,201,192' });
          if (!mutedRef.current) blip(480 + S.dda.level * 60);
        } else {
          // Commission error: tapped a No-Go triangle (gentle feedback, no harsh flash/buzzer)
          S.commissionErrors++;
          resolve(t, false, rtMs, snap.inWindDown);
          S.feedbacks.push({ kind: 'softFade', x: t.x, y: t.y, r: t.r, age: 0, color: '229,169,92' });
        }
      } else {
        S.stray++;
      }
    };
    canvas.addEventListener('pointerdown', onDown);

    const tick = (nowAbs) => {
      const dt = nowAbs - last;
      last = nowAbs;
      const snap = timer.tick(dt);
      const now = snap.elapsedMs;
      const inWind = snap.inWindDown;

      if (!snap.paused) {
        if (inWind && !S.windDownEntered) {
          S.windDownEntered = true;
          setWinding(true);
          if (!mutedRef.current) blip(330, 0.5, 0.04);
        }
        S.levelTime[S.dda.level] = (S.levelTime[S.dda.level] || 0) + dt;
        setRemaining((p) => (Math.abs(p - snap.remainingMs) > 250 ? snap.remainingMs : p));

        // spawn Go or No-Go
        const L = LEVELS[S.dda.level];
        if (now >= S.nextSpawn && S.targets.length < 3) {
          const kind = Math.random() < NOGO_PROBABILITY ? 'nogo' : 'go';
          S.targets.push({
            kind,
            x: 60 + Math.random() * (W - 120),
            y: 60 + Math.random() * (H - 120),
            r: L.radius,
            born: now,
            life: L.life,
          });
          S.nextSpawn = now + L.spawn;
        }
        // expire
        S.targets = S.targets.filter((t) => {
          if (now - t.born > t.life) {
            if (t.kind === 'go') {
              S.omissionErrors++;
              resolve(t, false, null, inWind);
              S.feedbacks.push({ kind: 'softFade', x: t.x, y: t.y, r: t.r, age: 0, color: '143,201,192' });
            } else {
              S.inhibited++;
              resolve(t, true, null, inWind);
              S.feedbacks.push({ kind: 'shield', x: t.x, y: t.y, r: t.r, age: 0, color: '143,201,192' });
            }
            return false;
          }
          return true;
        });
      }

      // draw
      c.clearRect(0, 0, W, H);
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, inWind ? '#1d2b3a' : '#16222e');
      g.addColorStop(1, inWind ? '#2a3b4a' : '#1c2d3d');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      const pulse = (Math.sin(now / (inWind ? 900 : 450)) + 1) / 2;
      for (const t of S.targets) {
        const age = (now - t.born) / t.life;
        c.globalAlpha = 1 - age * 0.5;
        if (t.kind === 'go') {
          c.beginPath();
          c.arc(t.x, t.y, t.r + pulse * 4, 0, Math.PI * 2);
          c.fillStyle = inWind ? '#8fc9c0' : '#5ec2b7';
          c.fill();
        } else {
          // No-Go: warm amber triangle (distinct shape + color)
          const tr = t.r * 0.95 + pulse * 2;
          c.beginPath();
          for (let i = 0; i < 3; i++) {
            const ang = -Math.PI / 2 + (i * Math.PI * 2) / 3;
            const px = t.x + Math.cos(ang) * tr;
            const py = t.y + Math.sin(ang) * tr;
            if (i === 0) c.moveTo(px, py);
            else c.lineTo(px, py);
          }
          c.closePath();
          c.fillStyle = '#e5a95c';
          c.fill();
          c.lineJoin = 'round';
          c.lineWidth = 3;
          c.strokeStyle = 'rgba(255,245,225,0.65)';
          c.stroke();
        }
        c.lineWidth = 3;
        c.strokeStyle = 'rgba(255,255,255,.6)';
        c.beginPath();
        c.arc(t.x, t.y, t.r + 8, -Math.PI / 2, -Math.PI / 2 + (1 - age) * Math.PI * 2);
        c.stroke();
      }
      c.globalAlpha = 1;
      if (!snap.paused) {
        S.feedbacks = S.feedbacks.filter((f) => (f.age += dt) < 480);
      }
      for (const f of S.feedbacks) {
        const p = f.age / 480;
        const alpha = (1 - p) * 0.75;
        c.strokeStyle = `rgba(${f.color},${alpha})`;
        c.lineWidth = f.kind === 'shield' ? 3 : 2;
        if (f.kind === 'shield') {
          c.beginPath();
          c.arc(f.x, f.y, f.r + 4 + p * 8, -Math.PI * 0.85, -Math.PI * 0.15);
          c.stroke();
          c.beginPath();
          c.arc(f.x, f.y, f.r + 4 + p * 8, Math.PI * 0.15, Math.PI * 0.85);
          c.stroke();
        } else {
          c.beginPath();
          c.arc(f.x, f.y, 18 + f.age / 10, 0, Math.PI * 2);
          c.stroke();
        }
      }
      if (snap.paused) {
        c.fillStyle = 'rgba(15, 24, 33, 0.55)';
        c.fillRect(0, 0, W, H);
        c.fillStyle = '#e6eef5';
        c.font = '500 24px system-ui, sans-serif';
        c.textAlign = 'center';
        c.fillText('Paused', W / 2, H / 2);
      }

      if (snap.done) return finish(true);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    S.finishEarly = () => finish(false);
    S.togglePause = () => {
      const snap = timer.toggle();
      S.paused = snap.paused;
      setPaused(snap.paused);
    };
    canvasRef.current.__finishEarly = S.finishEarly;
    canvasRef.current.__togglePause = S.togglePause;

    return () => { done = true; cancelAnimationFrame(raf); canvas.removeEventListener('pointerdown', onDown); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="game">
      <div className="hud">
        <span className="timer" aria-live="off">{fmt(remaining)}</span>
        <div>
          <button className="link" onClick={() => canvasRef.current.__togglePause?.()} style={{ marginRight: 16 }}>
            {paused ? 'Resume' : 'Pause'}
          </button>
          <button className="link" onClick={() => canvasRef.current.__finishEarly?.()}>End session</button>
        </div>
      </div>
      {winding && <div className="banner" role="status">Winding down — gentle pace until the end. Nothing new to prove.</div>}
      <canvas ref={canvasRef} width={W} height={H} className="canvas" />
      <p className="hint">Tap teal circles before their ring closes. Hold back on amber triangles.</p>
    </div>
  );
}
