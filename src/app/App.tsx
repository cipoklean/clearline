import React, { useCallback, useEffect, useState } from 'react';
import { useClinic } from '../state/clinicStore';
import CommandBoard from './CommandBoard';
import IntakeKiosk from './IntakeKiosk';
import ProofSimulator from './ProofSimulator';
import PatientPass from './PatientPass';
import WaitingRoomDisplay from './WaitingRoomDisplay';

type View = 'board' | 'intake' | 'simulator' | 'pass' | 'display';

const TABS: Array<{ id: View; label: string }> = [
  { id: 'board', label: 'Command Board' },
  { id: 'intake', label: 'Voice Intake' },
  { id: 'simulator', label: 'FIFO vs Cohort' },
  { id: 'pass', label: 'Patient Pass' },
];

function passTokenFromUrl(): string {
  const q = new URLSearchParams(window.location.search).get('pass');
  if (q) return q;
  const m = /^#pass\/(.+)$/.exec(window.location.hash);
  return m ? decodeURIComponent(m[1]) : '';
}

function isPatientLink(): boolean {
  return Boolean(new URLSearchParams(window.location.search).get('pass'));
}

function viewFromHash(): View {
  const h = window.location.hash.replace('#', '');
  if (h.startsWith('pass/')) return 'pass';
  return (['board', 'intake', 'simulator', 'pass', 'display'] as View[]).includes(h as View)
    ? (h as View)
    : 'board';
}

function ArcMark() {
  return (
    <span className="topbar__mark" aria-hidden="true">
      <svg viewBox="0 0 24 24"><path fill="#333231" d="M2.5 21.5V12a9.5 9.5 0 0 1 19 0v9.5h-6V12a3.5 3.5 0 0 0-7 0v9.5z" /></svg>
    </span>
  );
}

function SettingsModal({ onClose }: { onClose: () => void }) {
  const { geminiApiKey, setGeminiApiKey, nurseCount, setNurseCount, soundEnabled, setSoundEnabled } = useClinic();
  const [key, setKey] = useState(geminiApiKey);
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3 style={{ margin: '0 0 14px' }}>Clinic Settings</h3>
        <div className="field">
          <label>Gemini 2.5 Flash API key (optional — Layer-1 LLM extraction booster, session only)</label>
          <input className="input" type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="AIza…" />
          <span className="hint">Stored in sessionStorage only, never persisted or synced.</span>
        </div>
        <div className="field">
          <label>Nurse stations on duty</label>
          <select className="input" value={nurseCount} onChange={(e) => setNurseCount(Number(e.target.value))}>
            {[1, 2, 3].map((n) => <option key={n} value={n}>{n} nurse{n > 1 ? 's' : ''}</option>)}
          </select>
        </div>
        <div className="checkbox-row" style={{ margin: '10px 0 18px' }}>
          <input id="snd" type="checkbox" checked={soundEnabled} onChange={(e) => setSoundEnabled(e.target.checked)} />
          <label htmlFor="snd">Return-now chime when a batch is called</label>
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn" onClick={onClose}>Close</button>
          <button className="btn btn--primary" onClick={() => { setGeminiApiKey(key); onClose(); }}>Save</button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [view, setView] = useState<View>(() => (passTokenFromUrl() ? 'pass' : viewFromHash()));
  const [selectedPassToken, setSelectedPassToken] = useState<string>(() => passTokenFromUrl());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const patientLinkMode = isPatientLink();

  useEffect(() => {
    const onHash = () => {
      setView(viewFromHash());
      const tok = passTokenFromUrl();
      if (tok) setSelectedPassToken(tok);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const nav = (v: View) => {
    window.location.hash = v;
    setView(v);
  };

  const openPass = useCallback((token: string) => {
    setSelectedPassToken(token);
    window.location.hash = `pass/${encodeURIComponent(token)}`;
    setView('pass');
  }, []);

  const backToBoard = useCallback(() => {
    nav('board');
  }, []);

  if (view === 'display') {
    return <WaitingRoomDisplay />;
  }

  return (
    <>
      <header className="topbar">
        <a href="./" className="topbar__brand" style={{ textDecoration: 'none', color: 'inherit' }}>
          <ArcMark />
          Clearline
        </a>
        {!patientLinkMode && (
          <nav className="topbar__tabs">
            {TABS.map((t) => (
              <button
                key={t.id}
                className={`tab ${view === t.id ? 'tab--active' : ''}`}
                onClick={() => nav(t.id)}
              >
                {t.label}
              </button>
            ))}
          </nav>
        )}
        <div className="topbar__right">
          {patientLinkMode ? (
            <a className="tab" href="app.html">Staff Board</a>
          ) : (
            <>
              <a className="tab" href="app.html#display" target="_blank" rel="noreferrer">Waiting Room TV</a>
              <a className="tab" href="./">← Overview</a>
              <button className="btn btn--sm" onClick={() => setSettingsOpen(true)}>Settings</button>
            </>
          )}
        </div>
      </header>

      <main className={`page ${view === 'simulator' ? 'page--wide' : ''}`}>
        {view === 'board' && <CommandBoard onOpenPass={openPass} />}
        {view === 'intake' && <IntakeKiosk onOpenPass={openPass} />}
        {view === 'simulator' && <ProofSimulator />}
        {view === 'pass' && (
          <PatientPass
            token={selectedPassToken}
            isPatientLinkMode={patientLinkMode}
            onSelectToken={openPass}
            onBackToBoard={backToBoard}
          />
        )}
      </main>

      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
    </>
  );
}
