import React, { useMemo } from 'react';
import { useClinic } from '../state/clinicStore';
import { COHORT_CONFIGS } from '../engine/triageRules';
import { CohortId } from '../engine/types';

// Privacy-safe wallboard: tokens + stations only — no names, no complaints.
export default function WaitingRoomDisplay() {
  const { patients, nowMs } = useClinic();

  const clock = new Date(nowMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  const rfActive = patients.filter(
    (p) => p.decision.lane === 'red_flag' && (p.status === 'batch_called' || p.status === 'in_session')
  );

  const sessions = useMemo(() => {
    const m = new Map<string, { cohort: CohortId; tokens: string[]; acked: number }>();
    for (const p of patients) {
      if (!p.batchSessionId) continue;
      if (p.status !== 'batch_called' && p.status !== 'in_session') continue;
      const e = m.get(p.batchSessionId) ?? { cohort: p.decision.lane, tokens: [], acked: 0 };
      e.tokens.push(p.token);
      if (p.patientAcknowledgedAtIso) e.acked += 1;
      m.set(p.batchSessionId, e);
    }
    for (const e of m.values()) e.tokens.sort();
    return [...m.entries()];
  }, [patients]);

  const nurseReviewWaiting = patients.filter(
    (p) => p.decision.lane === 'nurse_review' && p.status === 'waiting'
  );

  return (
    <div className="wrd">
      <header className="wrd__head">
        <div className="wrd__brand">
          <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true">
            <path fill="#eeecea" d="M2.5 21.5V12a9.5 9.5 0 0 1 19 0v9.5h-6V12a3.5 3.5 0 0 0-7 0v9.5z" />
          </svg>
          Clearline · Surulere PHC
        </div>
        <div className="wrd__clock">{clock}</div>
      </header>

      {rfActive.length > 0 && (
        <div className="wrd__rf">
          <div className="wrd__strip-label">Proceed to Emergency Bay 1</div>
          <div className="wrd__tokens">
            {rfActive.map((p) => (
              <span key={p.id} className="wrd__token wrd__token--rf">{p.token}</span>
            ))}
          </div>
        </div>
      )}

      {sessions.length > 0 && (
        <div className="wrd__section">
          <div className="wrd__strip-label wrd__strip-label--live">Return to Desk Now</div>
          {sessions.map(([sid, s]) => (
            <div className="wrd__batch" key={sid}>
              <div className="wrd__batch-head">
                <span className="wrd__batch-id">Batch {sid}</span>
                <span className="wrd__batch-desk">
                  {COHORT_CONFIGS[s.cohort].label} → {COHORT_CONFIGS[s.cohort].stationName}
                </span>
              </div>
              <div className="wrd__tokens">
                {s.tokens.map((t) => (
                  <span key={t} className="wrd__token wrd__token--live">{t}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {nurseReviewWaiting.length > 0 && (
        <div className="wrd__section">
          <div className="wrd__strip-label">Stay at Triage Desk — verification in progress</div>
          <div className="wrd__tokens">
            {nurseReviewWaiting.map((p) => (
              <span key={p.id} className="wrd__token">{p.token}</span>
            ))}
          </div>
        </div>
      )}

      {rfActive.length + sessions.length === 0 && (
        <div className="wrd__empty">
          <p>No patients are being called right now.</p>
          <p className="wrd__empty-sub">When your batch opens, your token will appear here and an SMS alert goes out.</p>
        </div>
      )}

      <footer className="wrd__foot">
        Keep your token slip. Show it at the desk when called. Tokens only — your details stay private.
      </footer>
    </div>
  );
}
