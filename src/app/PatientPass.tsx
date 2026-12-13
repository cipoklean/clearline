import React, { useEffect, useMemo, useRef } from 'react';
import qrcode from 'qrcode-generator';
import { useClinic, playBatchChime, playRedFlagChime } from '../state/clinicStore';
import { COHORT_CONFIGS } from '../engine/triageRules';
import { ClinicPatient } from '../engine/types';

const LANG_NAME: Record<string, string> = { en: 'English', pcm: 'Nigerian Pidgin', yo: 'Yoruba', ha: 'Hausa', ig: 'Igbo' };

function fmtClock(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function passUrl(token: string): string {
  return `${window.location.origin}${window.location.pathname}?pass=${encodeURIComponent(token)}`;
}

function qrSvg(data: string): string {
  try {
    const qr = qrcode(0, 'M');
    qr.addData(data);
    qr.make();
    return qr.createSvgTag({ cellSize: 3, margin: 2, scalable: true });
  } catch {
    return '';
  }
}

interface Props {
  token: string;
  isPatientLinkMode: boolean;
  onSelectToken: (t: string) => void;
  onBackToBoard?: () => void;
}

export default function PatientPass({ token, isPatientLinkMode, onSelectToken, onBackToBoard }: Props) {
  const clinic = useClinic();
  const { patients, nowMs } = clinic;
  const prevStatus = useRef<string | null>(null);

  const patient: ClinicPatient | undefined = useMemo(
    () => patients.find((p) => p.token === token),
    [patients, token]
  );

  // chime on transition to batch_called / red-flag escalation
  useEffect(() => {
    if (!patient) return;
    const s = patient.status;
    if (prevStatus.current && prevStatus.current !== s && clinic.soundEnabled) {
      if (s === 'batch_called') playBatchChime();
      if (patient.decision.lane === 'red_flag' && s === 'in_session') playRedFlagChime();
    }
    prevStatus.current = s;
  }, [patient, clinic.soundEnabled]);

  const laneWaiting = patient
    ? patients
        .filter((p) => p.decision.lane === patient.decision.lane && p.status === 'waiting')
        .sort((a, b) => a.checkedInAtIso.localeCompare(b.checkedInAtIso))
    : [];
  const posIdx = patient ? laneWaiting.findIndex((p) => p.id === patient.id) : -1;
  const cfg = patient ? COHORT_CONFIGS[patient.decision.lane] : null;

  const isRf = patient?.decision.lane === 'red_flag';
  const isReview = patient?.decision.lane === 'nurse_review';
  const isConsult = patient?.decision.lane === 'general_consult';
  const isCalled = patient?.status === 'batch_called';
  const inSession = patient?.status === 'in_session';
  const isDone = patient?.status === 'completed';
  const isBatchable = Boolean(cfg?.isBatchable);

  // a return window in the past (or about to pass) must never read as "step out"
  const returnAtMs = patient?.returnWindowIso ? new Date(patient.returnWindowIso).getTime() : null;
  const windowDue = !returnAtMs || returnAtMs <= nowMs + 60_000;
  const dueSoon = isBatchable && patient?.status === 'waiting' && windowDue;

  const statusText = (() => {
    if (!patient || !cfg) return '';
    if (isDone) return 'Seen — thank you. You may go home.';
    if (isRf) {
      return inSession
        ? 'Proceed to Emergency Bay 1 — a nurse is waiting for you now.'
        : 'Priority case — stay at the Triage Desk, a nurse will call you immediately.';
    }
    if (isReview) {
      if (isCalled || inSession) return 'Triage Desk Ready — step forward to see the nurse now.';
      return 'Stay at Triage Desk — a nurse is verifying your intake. Do not step out.';
    }
    if (isConsult && patient.status === 'waiting') return 'Waiting for Consult Room 2 — stay nearby; you will be called individually.';
    if (isCalled || inSession) return `Batch Open — Return to ${cfg.stationName} now.`;
    if (isBatchable) {
      if (dueSoon) return 'Stay nearby — your group is due to be called soon.';
      return `Step out — return around ~${fmtClock(patient.returnWindowIso)}. No need to sit on the bench.`;
    }
    return 'Please wait nearby — you will be called.';
  })();

  const sessionName = cfg && /batch|cohort/i.test(cfg.label) ? cfg.label : `${cfg?.label ?? ''} batch`;
  const smsText = patient && cfg
    ? `CLEARLINE ${patient.token}: Your ${sessionName} is OPEN. Return to ${cfg.stationName} NOW. Show this token. - Clearline PHC`
    : '';

  const SLIP_W = 38;
  const row = (t: string) => `│${t.slice(0, SLIP_W).padEnd(SLIP_W)}│`;
  const slipText = patient && cfg
    ? [
        `┌${'─'.repeat(SLIP_W)}┐`,
        row('  CLEARLINE RETURN TICKET'),
        `├${'─'.repeat(SLIP_W)}┤`,
        row(`  TOKEN:  ${patient.token}`),
        row(`  NAME:   ${patient.name}`),
        row(`  GROUP:  ${cfg.shortCode} — ${cfg.label}`),
        row(`  DESK:   ${cfg.stationName}`),
        row(`  IN:     ${fmtClock(patient.checkedInAtIso)}`),
        ...(dueSoon
          ? [row('  STATUS: Due soon — stay nearby')]
          : patient.returnWindowIso
            ? [row(`  RETURN: ~${fmtClock(patient.returnWindowIso)}`)]
            : []),
        row(''),
        row('  Keep this slip. When your'),
        row('  group opens you will be'),
        row('  called back to the desk.'),
        `└${'─'.repeat(SLIP_W)}┘`,
      ].join('\n')
    : '';

  const qrMarkup = useMemo(() => (patient ? qrSvg(passUrl(patient.token)) : ''), [patient]);

  const openNewTab = () => {
    if (!patient) return;
    window.open(passUrl(patient.token), '_blank', 'noopener');
  };

  return (
    <div>
      {!isPatientLinkMode && (
        <>
          <h2 className="section-title">Patient Return Ticket — Updates Live Across Tabs</h2>
          <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <select className="input" style={{ maxWidth: 280 }} value={token} onChange={(e) => onSelectToken(e.target.value)}>
              <option value="">— choose a patient ticket —</option>
              {patients.map((p) => (
                <option key={p.id} value={p.token}>
                  {p.token} · {p.name} · {COHORT_CONFIGS[p.decision.lane].shortCode}
                </option>
              ))}
            </select>
            <button className="btn" disabled={!patient} onClick={openNewTab}>Open in New Tab (Test Live Update)</button>
            <span className="hint">Open this ticket in a second tab, then call the group on the Nurse Board — the ticket flips green and chimes.</span>
          </div>
        </>
      )}

      {!patient && token && (
        <div className="card" style={{ maxWidth: 480 }}>
          <div className="section-title" style={{ color: 'var(--rf-ink)' }}>Token not found</div>
          <p style={{ fontSize: 14 }}>
            No patient is registered under token <strong className="mono">{token}</strong>.
            Please confirm your token at the Triage Desk — a nurse can reprint your ticket.
          </p>
          {!isPatientLinkMode && onBackToBoard && (
            <button className="btn" onClick={onBackToBoard}>Back to Staff Board</button>
          )}
        </div>
      )}
      {!patient && !token && !isPatientLinkMode && (
        <div className="card hint">Select a patient to preview their live return ticket.</div>
      )}

      {patient && cfg && (
        <div className="pass-wrap">
          <div>
            <div className="passcard">
              <div className="hint">CLEARLINE RETURN TICKET</div>
              <div className="passcard__token" style={{ fontSize: 44 }}>{patient.token}</div>
              <div style={{ fontWeight: 600, fontSize: 17 }}>{patient.name}</div>
              <div className="hint" style={{ marginTop: 2 }}>
                {cfg.label} · {cfg.stationName}
              </div>
              <div
                className={`passcard__status ${(isCalled || inSession) && !isRf ? 'passcard__status--live' : ''} ${isRf ? 'passcard__status--rf' : ''} ${isReview && !isDone ? 'passcard__status--review' : ''}`}
              >
                {statusText}
              </div>
              {isCalled && !patient.patientAcknowledgedAtIso && (
                <button
                  className="btn btn--live"
                  style={{ marginTop: 12, justifyContent: 'center', width: '100%' }}
                  onClick={() => clinic.acknowledgeCall(patient.id)}
                >
                  I'm on my way to {cfg.stationName}
                </button>
              )}
              {patient.patientAcknowledgedAtIso && !isDone && (
                <div className="banner" style={{ marginTop: 12 }}>On your way — nurse notified ✓</div>
              )}
              <div className="hint" style={{ marginTop: 12 }}>
                {patient.status === 'waiting' && posIdx >= 0 &&
                  `${posIdx} patient${posIdx === 1 ? '' : 's'} ahead of you in ${cfg.label}${cfg.isBatchable ? ` · group of up to ${cfg.batchTarget}` : ''}`}
                {(isCalled || inSession) && 'Your group has been called — show this ticket at the desk.'}
                {isDone && patient.completedAtIso && `Completed at ${fmtClock(patient.completedAtIso)}`}
              </div>
            </div>
          </div>

          <div>
            <div className="card">
              <div className="section-title">Paper Ticket (No Smartphone Needed)</div>
              <div className="slip-wrap printable">
                <div className="slip">{slipText}</div>
                {qrMarkup && (
                  <div className="slip-qr" title={`Scan to open live pass — ${patient.token}`}>
                    <span dangerouslySetInnerHTML={{ __html: qrMarkup }} />
                    <div className="hint" style={{ fontSize: 11, marginTop: 4 }}>Same-browser live link · printed slip works standalone</div>
                  </div>
                )}
              </div>
              <button className="btn btn--sm" style={{ marginTop: 10 }} onClick={() => window.print()}>
                Print slip
              </button>
            </div>
            <div className="card">
              <div className="section-title">Text Message Alert (Simulated Preview)</div>
              <div className="sms">{smsText}</div>
              <div className="hint" style={{ marginTop: 6 }}>{smsText.length} chars — preview only (no real SMS is sent in this browser prototype).</div>
            </div>
            {!isPatientLinkMode && (
            <div className="card">
              <div className="section-title">Check-In Summary</div>
              <div style={{ fontSize: 13.5 }}>“{patient.rawComplaint}”</div>
              <div className="hint" style={{ marginTop: 4 }}>{patient.englishSummary}</div>
              <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span className="badge">{LANG_NAME[patient.language] ?? patient.language}</span>
                <span className="badge">Clarity {(patient.confidence * 100).toFixed(0)}%</span>
                {patient.decision.firedRules.map((r) => (
                  <span key={r.ruleId} className={`badge ${r.category === 'safety-fallback' ? '' : 'badge--rf'}`}>{r.ruleId}</span>
                ))}
                {patient.overriddenFrom && <span className="badge">desk changed from {patient.overriddenFrom}</span>}
              </div>
            </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
