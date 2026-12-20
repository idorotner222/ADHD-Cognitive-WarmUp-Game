import React, { useState } from 'react';
import { AUDIENCES, CONTEXTS, MODES, DURATIONS } from './config.js';
import { buildSessionPayload, exportSessionJson, getOfflineQueue } from './export.js';
import Game from './Game.jsx';

function Choice({ label, options, value, onChange }) {
  return (
    <fieldset className="field">
      <legend>{label}</legend>
      <div className="choices">
        {options.map((o) => {
          const id = o.id ?? o;
          return (
            <button key={id} type="button" aria-pressed={value === id}
              className={value === id ? 'chip on' : 'chip'} onClick={() => onChange(id)}>
              {o.label ?? o}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function Scale({ label, value, onChange, low, high }) {
  return (
    <div className="field">
      <p className="q">{label}</p>
      <div className="choices">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" aria-pressed={value === n}
            className={value === n ? 'chip round on' : 'chip round'} onClick={() => onChange(n)}>{n}</button>
        ))}
      </div>
      <div className="ends"><span>{low}</span><span>{high}</span></div>
    </div>
  );
}

const anonId = () => 'fp-' + Math.random().toString(36).slice(2, 10);

export default function App() {
  const [step, setStep] = useState('setup');
  const [sessionId, setSessionId] = useState(() => anonId());
  const [cfg, setCfg] = useState({ audience: 'Adult', context: 'Homework/Work', mode: 'DDA', durationId: '30s', muted: false });
  const [pre, setPre] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [post, setPost] = useState(null);
  const [frustration, setFrustration] = useState(null);
  const [exportNote, setExportNote] = useState('');
  const set = (k) => (v) => setCfg((c) => ({ ...c, [k]: v }));
  const duration = DURATIONS.find((d) => d.id === cfg.durationId);

  const exportJson = () => {
    const data = buildSessionPayload({
      sessionId,
      setup: cfg,
      duration,
      preFocus: pre,
      postFocus: post,
      exitFrustration: frustration,
      metrics,
    });
    const res = exportSessionJson(data);
    if (res.mode === 'queued') {
      setExportNote(`Offline — saved anonymously to local queue (${res.queueLength} pending).`);
    } else {
      const pending = getOfflineQueue().length;
      setExportNote(pending ? `Downloaded. (${pending} earlier offline item(s) still queued.)` : 'Downloaded anonymous JSON.');
    }
  };

  const reset = () => { setSessionId(anonId()); setPre(null); setPost(null); setFrustration(null); setMetrics(null); setExportNote(''); setStep('setup'); };

  return (
    <main className="app">
      <h1>FocusPulse</h1>
      {step === 'setup' && (
        <section className="card">
          <h2>Session setup</h2>
          <Choice label="Audience" options={AUDIENCES} value={cfg.audience} onChange={set('audience')} />
          <Choice label="Context" options={CONTEXTS} value={cfg.context} onChange={set('context')} />
          <Choice label="Mode" options={MODES} value={cfg.mode} onChange={set('mode')} />
          <Choice label="Duration" options={DURATIONS} value={cfg.durationId} onChange={set('durationId')} />
          <label className="check"><input type="checkbox" checked={cfg.muted} onChange={(e) => set('muted')(e.target.checked)} /> Mute sound</label>
          <button className="primary" onClick={() => setStep('pre')}>Continue</button>
          <p className="note">No names, emails, or accounts. Nothing leaves this device.</p>
        </section>
      )}
      {step === 'pre' && (
        <section className="card">
          <h2>Quick check-in</h2>
          <Scale label="How focused do you feel right now?" low="Scattered" high="Very focused" value={pre} onChange={setPre} />
          <button className="primary" disabled={!pre} onClick={() => setStep('play')}>Begin</button>
        </section>
      )}
      {step === 'play' && (
        <Game setup={{ sessionId, mode: cfg.mode, duration, muted: cfg.muted }}
          onFinish={(m) => { setMetrics(m); setStep('done'); }} />
      )}
      {step === 'done' && (
        <section className="card calm">
          <h2>Session complete. Well done.</h2>
          <ul className="summary">
            <li><b>{metrics.elapsedSec}s</b> of focus time</li>
            <li><b>{metrics.accuracyPct}%</b> of circles caught ({metrics.hits}/{metrics.targetsShown})</li>
            <li><b>{metrics.meanReactionMs ?? '–'}</b> ms average reaction</li>
            <li>Peak level <b>{metrics.peakLevel}</b> of 5</li>
          </ul>
          <Scale label="How focused do you feel now?" low="Scattered" high="Very focused" value={post} onChange={setPost} />
          <Scale label="How frustrated were you when the session ended?" low="Not at all" high="Very" value={frustration} onChange={setFrustration} />
          <div className="actions">
            <button className="primary" disabled={!post || !frustration} onClick={exportJson}>Download anonymous JSON</button>
            {exportNote && <p className="note" role="status">{exportNote}</p>}
            <button className="link" onClick={reset}>Finish &amp; return to setup</button>
          </div>
          <p className="note">Take a breath. You can stop here.</p>
        </section>
      )}
    </main>
  );
}
