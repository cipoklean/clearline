import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useClinic, playBatchChime, playRedFlagChime } from '../state/clinicStore';
import { COHORT_CONFIGS } from '../engine/triageRules';
import { ClinicPatient } from '../engine/types';

function fmtClock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
function fmtFuture(nowMs: number, inMin: number): string {
  return new Date(nowMs + inMin * 60000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export default function PatientPass({ initialToken }: { initialToken: string | null }) {
  const clinic = useClinic();
  const { patients, nowMs, soundEnabled } = clinic;
  const [token, setToken] = useState<string>(initialToken ?? '');
  const prevStatus = useRef<string | null>(null);

  useEffect(() => {
    const onOpen = (e: Event) => setToken((e as CustomEvent<string>).detail);
    window.addEventListener('clearline:open-pass', onOpen);
    return () => window.removeEventListener('clearline:open-pass', onOpen);
  }, []);

  useEffect(() => {
    if (initialToken) setToken(initialToken);
  }, [initialToken]);

  const patient: ClinicPatient | undefined = useMemo(
    () => patients.find((p) => p.token === token),
    [patients, token]
  );

  // chime on transition to batch_called / red-flag escalation
  useEffect(() => {
    if (!patient) return;
    const s = patient.status;
    if (prevStatus.current && prevStatus.current !== s && soundEnabled) {
      if (s === 'batch_called') playBatchChime();
      if (patient.decision.lane === 'red_flag' && s === 'in_session') playRedFlagChime();
    }
    prevStatus.current = s;
  }, [patient, soundEnabled]);

  const laneWaiting = patient
    ? patients
        .filter((p) => p.decision.lane === patient.decision.lane && p.status === 'waiting')
        .sort((a, b) => a.checkedInAtIso.localeCompare(b.checkedInAtIso))
    : [];
  const posIdx = patient ? laneWaiting.findIndex((p) => p.id === patient.id) : -1;
  const cfg = patient ? COHORT_CONFIGS[patient.decision.lane] : null;

  const estReturnMin = patient && cfg ? (() => {
    if (!cfg.isBatchable) return (posIdx + 1) * cfg.soloStationMin;
    const deficit = Math.max(0, cfg.batchTarget - laneWaiting.length);
    return deficit * 4 + cfg.batchSetupMin + Math.max(0, posIdx) * cfg.batchPerPatientMin + 6;
  })() : 0;

  const isRf = patient?.decision.lane === 'red_flag';
  const isCalled = patient?.status === 'batch_called' || patient?.status === 'in_session';
  const isDone = patient?.status === 'completed';

  const smsText = patient && cfg
    ? `CLEARLINE ${patient.token}: Your ${cfg.label} batch is OPEN. Return to ${cfg.stationName} NOW. Show this token. - Clearline PHC`
    : '';

  const SLIP_W = 38;
  const row = (text: string) => `│${text.slice(0, SLIP_W).padEnd(SLIP_W)}│`;
  const slipText = patient && cfg
    ? [
        `┌${'─'.repeat(SLIP_W)}┐`,
        row('   CLEARLINE RETURN PASS'),
        `├${'─'.repeat(SLIP_W)}┤`,
        row(`  TOKEN:  ${patient.token}`),
        row(`  NAME:   ${patient.name}`),
        row(`  COHORT: ${cfg.shortCode} — ${cfg.label}`),
        row(`  DESK:   ${cfg.stationName}`),
        row(`  IN:     ${fmtClock(patient.checkedInAtIso)}`),
        row(''),
        row('  Keep this slip. When your'),
        row('  batch opens you will be'),
        row('  called back to the desk.'),
        `└${'─'.repeat(SLIP_W)}┘`,
      ].join('\n')
    : '';

  const openNewTab = () => {
    if (!patient) return;
    window.open(`app.html?pass=${encodeURIComponent(patient.token)}`, '_blank', 'noopener');
  };

  return (
    <div>
      <h2 className="section-title">Patient Return Pass — live status, synced across tabs</h2>
      <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <select className="input" style={{ maxWidth: 280 }} value={token} onChange={(e) => setToken(e.target.value)}>
          <option value="">— pick a patient token —</option>
          {patients.map((p) => (
            <option key={p.id} value={p.token}>
              {p.token} · {p.name} · {COHORT_CONFIGS[p.decision.lane].shortCode}
            </option>
          ))}
        </select>
        <button className="btn" disabled={!patient} onClick={openNewTab}>Open in New Tab (Test Live Sync)</button>
        <span className="hint">Open the pass in a second tab, then call a batch on the Command Board — the pass flips and chimes.</span>
      </div>

      {!patient && <div className="card hint">Select a patient to preview their live return pass.</div>}

      {patient && cfg && (
        <div className="pass-wrap">
          <div>
            <div className="passcard">
              <div className="hint">CLEARLINE RETURN PASS</div>
              <div className="passcard__token">{patient.token}</div>
              <div style={{ fontWeight: 600, fontSize: 17 }}>{patient.name}</div>
              <div className="hint" style={{ marginTop: 2 }}>
                {cfg.label} · {cfg.stationName}
              </div>
              <div
                className={`passcard__status ${isCalled ? 'passcard__status--live' : ''} ${isRf && patient.status === 'waiting' ? 'passcard__status--rf' : ''} ${isRf && isCalled ? 'passcard__status--rf' : ''}`}
              >
                {isDone && 'Seen — thank you. You may go home.'}
                {!isDone && isRf && (patient.status === 'in_session'
                  ? 'Go to Emergency Bay 1 — a nurse is waiting for you now.'
                  : 'Priority case — stay at the Triage Desk, a nurse will call you immediately.')}
                {!isDone && !isRf && isCalled && `Batch Open — Return to ${cfg.stationName} now.`}
                {!isDone && !isRf && patient.status === 'waiting' &&
                  `Step out — return window ~${fmtFuture(nowMs, estReturnMin)}. No need to sit on the bench.`}
              </div>
              <div className="hint" style={{ marginTop: 12 }}>
                {patient.status === 'waiting' && posIdx >= 0 &&
                  `${posIdx} patient${posIdx === 1 ? '' : 's'} ahead of you in ${cfg.label}${cfg.isBatchable ? ` · batch of up to ${cfg.batchTarget}` : ''}`}
                {isCalled && 'Your cohort has been called — show this pass at the station.'}
                {isDone && patient.completedAtIso && `Completed at ${fmtClock(patient.completedAtIso)}`}
              </div>
            </div>
          </div>

          <div>
            <div className="card">
              <div className="section-title">No-Smartphone Inclusion — Paper Token Slip</div>
              <div className="slip printable">{slipText}</div>
              <button className="btn btn--sm" style={{ marginTop: 10 }} onClick={() => window.print()}>
                Print slip
              </button>
            </div>
            <div className="card">
              <div className="section-title">SMS Return Alert Preview (140 chars)</div>
              <div className="sms">{smsText}</div>
              <div className="hint" style={{ marginTop: 6 }}>{smsText.length} chars — sent when the nurse starts the batch.</div>
            </div>
            <div className="card">
              <div className="section-title">Intake record</div>
              <div style={{ fontSize: 13.5 }}>“{patient.rawComplaint}”</div>
              <div className="hint" style={{ marginTop: 4 }}>{patient.englishSummary}</div>
              <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span className="badge">{patient.language}</span>
                <span className="badge">confidence {(patient.confidence * 100).toFixed(0)}%</span>
                {patient.decision.firedRules.map((r) => (
                  <span key={r.ruleId} className={`badge ${r.category === 'safety-fallback' ? '' : 'badge--rf'}`}>{r.ruleId}</span>
                ))}
                {patient.overriddenFrom && <span className="badge">nurse override from {patient.overriddenFrom}</span>}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
