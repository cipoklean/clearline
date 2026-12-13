import React, { useMemo, useState } from 'react';
import { useClinic } from '../state/clinicStore';
import { COHORT_CONFIGS } from '../engine/triageRules';
import { ClinicPatient, CohortId } from '../engine/types';

const LANE_ORDER: CohortId[] = [
  'malaria_rdt', 'antenatal', 'chronic_refill', 'immunization',
  'wound_dressing', 'nurse_review', 'general_consult',
];

function waitMin(p: ClinicPatient, nowMs: number): number {
  return Math.max(0, Math.floor((nowMs - new Date(p.checkedInAtIso).getTime()) / 60000));
}

function elapsedMin(iso: string | undefined, nowMs: number): number {
  if (!iso) return 0;
  return Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 60000));
}

function LaneSelect({ value, onChange }: { value: CohortId; onChange: (l: CohortId) => void }) {
  return (
    <select
      className="input"
      style={{ width: 'auto', padding: '5px 8px', fontSize: 12.5 }}
      value={value}
      onChange={(e) => onChange(e.target.value as CohortId)}
      title="Nurse override — reassign lane"
    >
      {Object.values(COHORT_CONFIGS).map((c) => (
        <option key={c.id} value={c.id}>{c.label}</option>
      ))}
    </select>
  );
}

export default function CommandBoard({ onOpenPass }: { onOpenPass?: (token: string) => void }) {
  const clinic = useClinic();
  const { patients, nowMs } = clinic;
  const [drawerCohort, setDrawerCohort] = useState<CohortId | null>(null);
  const [drawerSession, setDrawerSession] = useState<string | null>(null);

  const waiting = patients.filter((p) => p.status === 'waiting');
  const redFlags = useMemo(
    () =>
      patients.filter(
        (p) =>
          p.decision.lane === 'red_flag' &&
          (p.status === 'waiting' || p.status === 'batch_called' || p.status === 'in_session')
      ),
    [patients]
  );
  const active = patients.filter((p) => p.status === 'batch_called' || p.status === 'in_session');
  const completed = patients.filter((p) => p.status === 'completed');

  const readyCohorts = LANE_ORDER.filter((lane) => {
    const cfg = COHORT_CONFIGS[lane];
    const laneWaiting = waiting.filter((p) => p.decision.lane === lane);
    if (laneWaiting.length === 0) return false;
    if (!cfg.isBatchable) return laneWaiting.length > 0;
    const oldest = Math.min(...laneWaiting.map((p) => new Date(p.checkedInAtIso).getTime()));
    return laneWaiting.length >= cfg.batchTarget || (nowMs - oldest) / 60000 >= cfg.maxWaitCeilingMin;
  });

  const benchSavedMin = patients.reduce((acc, p) => {
    if (p.status === 'completed' || p.status === 'batch_called' || p.status === 'in_session') {
      const calledAt = p.calledAtIso ? new Date(p.calledAtIso).getTime() : nowMs;
      const waitedMin = (calledAt - new Date(p.checkedInAtIso).getTime()) / 60000;
      if (COHORT_CONFIGS[p.decision.lane].isBatchable) acc += Math.max(0, waitedMin - 8);
    }
    return acc;
  }, 0);

  const openPass = (token: string) => {
    if (onOpenPass) {
      onOpenPass(token);
    } else {
      window.location.hash = `pass/${encodeURIComponent(token)}`;
    }
  };

  const openDrawerFor = (lane: CohortId, sessionId?: string | null) => {
    setDrawerCohort(lane);
    setDrawerSession(sessionId ?? null);
  };

  // a lane can hold several concurrent called groups; the drawer always shows
  // exactly one session so counts and finish buttons act on the same set
  const laneSessions = drawerCohort
    ? [
        ...new Set(
          patients
            .filter(
              (p) =>
                p.decision.lane === drawerCohort &&
                (p.status === 'batch_called' || p.status === 'in_session') &&
                p.batchSessionId
            )
            .map((p) => p.batchSessionId as string)
        ),
      ]
    : [];
  const activeSessionId = drawerCohort
    ? drawerSession && laneSessions.includes(drawerSession)
      ? drawerSession
      : laneSessions[0] ?? null
    : null;
  const drawerPatients = drawerCohort
    ? patients
        .filter(
          (p) =>
            p.decision.lane === drawerCohort &&
            (p.status === 'batch_called' || p.status === 'in_session') &&
            (activeSessionId ? p.batchSessionId === activeSessionId : !p.batchSessionId)
        )
        .sort((a, b) => a.token.localeCompare(b.token))
    : [];
  const drawerCheckedIn = drawerPatients.filter((p) => p.status === 'in_session');

  return (
    <div>
      {redFlags.length > 0 && (
        <div className="rf-strip">
          <div className="rf-strip__head">
            <span className="rf-strip__title">Urgent — See First</span>
            <span className="hint">Nurse confirms every patient</span>
          </div>
          {redFlags.map((p) => {
            const inBay = p.status === 'in_session';
            return (
              <div className="rf-item" key={p.id}>
                <div className="rf-item__main">
                  <div>
                    <span className="rf-item__name">{p.name}</span>{' '}
                    <button className="badge badge--tok" onClick={() => openPass(p.token)} title="Open patient pass">{p.token}</button>{' '}
                    {inBay ? (
                      <span className="badge badge--rf" style={{ fontWeight: 700 }}>In Emergency Bay 1 · Active · {elapsedMin(p.calledAtIso, nowMs)}m</span>
                    ) : (
                      <span className="waittag">waiting {waitMin(p, nowMs)}m</span>
                    )}
                  </div>
                  <div className="rf-item__complaint">“{p.rawComplaint}”</div>
                  <div className="rf-item__summary">{p.englishSummary}</div>
                  <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {p.decision.firedRules.map((r) => (
                      <span key={r.ruleId} className="badge badge--rf" title={r.reason}>
                        {r.label} <span style={{ opacity: 0.7 }}>({r.ruleId})</span>
                      </span>
                    ))}
                  </div>
                </div>
                <div className="rf-item__actions">
                  {inBay ? (
                    <button className="btn btn--danger btn--sm" onClick={() => clinic.markSeen(p.id)}>
                      Complete Handover
                    </button>
                  ) : (
                    <>
                      <button className="btn btn--danger btn--sm" onClick={() => clinic.callToEmergencyBay(p.id)}>
                        Call to Emergency Bay
                      </button>
                      <button className="btn btn--sm" onClick={() => clinic.markSeen(p.id)}>Mark Done</button>
                    </>
                  )}
                  <LaneSelect value={p.decision.lane} onChange={(l) => clinic.reassignLane(p.id, l)} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="metrics">
        <div className={`metric ${redFlags.length ? 'metric--rf' : ''}`}>
          <div className="metric__label">Urgent Cases</div>
          <div className="metric__value">{redFlags.length}</div>
          <div className="metric__sub">see immediately</div>
        </div>
        <div className={`metric ${readyCohorts.length ? 'metric--live' : ''}`}>
          <div className="metric__label">Groups Ready</div>
          <div className="metric__value">{readyCohorts.length}</div>
          <div className="metric__sub">full group or 20m reached</div>
        </div>
        <div className="metric">
          <div className="metric__label">Being Seen / Done</div>
          <div className="metric__value">{active.length} / {completed.length}</div>
          <div className="metric__sub">{waiting.length} waiting</div>
        </div>
        <div className="metric">
          <div className="metric__label">Hours Saved Off Bench</div>
          <div className="metric__value">{(benchSavedMin / 60).toFixed(1)}h</div>
          <div className="metric__sub">time patients didn't sit waiting</div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        <button className="btn btn--primary" onClick={clinic.loadFullRush}>Load Busy Morning (40 patients)</button>
        <button className="btn" onClick={clinic.resetMorning}>Reset Morning</button>
        <a className="btn" href="app.html#display" target="_blank" rel="noreferrer">Waiting Room Screen</a>
        <span className="hint" style={{ alignSelf: 'center' }}>
          {patients.length} patients · {clinic.nurseCount} nurse{clinic.nurseCount > 1 ? 's' : ''} on duty
        </span>
      </div>

      <h2 className="section-title">Waiting Groups</h2>
      <div className="lanes">
        {LANE_ORDER.map((lane) => {
          const cfg = COHORT_CONFIGS[lane];
          const laneWaiting = waiting
            .filter((p) => p.decision.lane === lane)
            .sort((a, b) => a.checkedInAtIso.localeCompare(b.checkedInAtIso));
          const laneActive = active.filter((p) => p.decision.lane === lane);
          const oldestWait = laneWaiting.length ? Math.max(...laneWaiting.map((p) => waitMin(p, nowMs))) : 0;
          const ready = cfg.isBatchable
            ? laneWaiting.length >= cfg.batchTarget || oldestWait >= cfg.maxWaitCeilingMin
            : laneWaiting.length > 0;
          const pct = cfg.isBatchable
            ? Math.min(100, (laneWaiting.length / cfg.batchTarget) * 100)
            : Math.min(100, laneWaiting.length * 25);
          return (
            <div className="card lane" key={lane}>
              <div className="lane__head">
                <span className="lane__title">{cfg.label}</span>
                <span className="badge">{cfg.shortCode}</span>
              </div>
              <div className="lane__station">{cfg.stationName}</div>
              <div className="progress">
                <div className={`progress__fill ${ready ? 'progress__fill--ready' : ''}`} style={{ width: `${pct}%` }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                <span className="hint">
                  {cfg.isBatchable ? `${laneWaiting.length} / ${cfg.batchTarget} waiting` : `${laneWaiting.length} waiting`}
                </span>
                {laneWaiting.length > 0 && (
                  <span className={`waittag ${oldestWait >= cfg.maxWaitCeilingMin ? 'waittag--over' : ''}`}>
                    longest wait {oldestWait}m{oldestWait >= cfg.maxWaitCeilingMin ? ' · ready to call' : ''}
                  </span>
                )}
              </div>
              <div className="chips">
                {laneWaiting.map((p) => (
                  <button
                    key={p.id}
                    className="chip"
                    title={`${p.name} — ${p.englishSummary}`}
                    onClick={() => openPass(p.token)}
                  >
                    {p.token}
                  </button>
                ))}
                {laneActive.map((p) => (
                  <button key={p.id} className="chip chip--called" title={`${p.name} — called`} onClick={() => openPass(p.token)}>
                    {p.token} ▸
                  </button>
                ))}
                {laneWaiting.length + laneActive.length === 0 && <span className="hint">—</span>}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  className="btn btn--sm btn--live"
                  disabled={laneWaiting.length === 0}
                  onClick={() => openDrawerFor(lane, clinic.startBatchSession(lane))}
                >
                  {cfg.isBatchable ? 'Call Group' : 'Call Next'}
                </button>
                {laneActive.length > 0 && (
                  <button className="btn btn--sm" onClick={() => openDrawerFor(lane)}>
                    Checklist ({laneActive.length})
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {drawerCohort && (
        <div className="drawer">
          <div className="drawer__head">
            <div>
              <strong>{COHORT_CONFIGS[drawerCohort].label}</strong>
              {activeSessionId && <span className="badge mono" style={{ marginLeft: 8 }}>Group {activeSessionId}</span>}
              <div className="hint">{COHORT_CONFIGS[drawerCohort].stationName} — {drawerCheckedIn.length} of {drawerPatients.length} arrived</div>
            </div>
            <button className="btn btn--sm btn--ghost" onClick={() => { setDrawerCohort(null); setDrawerSession(null); }}>✕</button>
          </div>
          {laneSessions.length > 1 && (
            <div className="seg" style={{ marginBottom: 10 }}>
              {laneSessions.map((sid) => (
                <button
                  key={sid}
                  type="button"
                  className={`seg__btn ${sid === activeSessionId ? 'seg__btn--on' : ''}`}
                  onClick={() => setDrawerSession(sid)}
                >
                  Group {sid}
                </button>
              ))}
            </div>
          )}
          <div className="drawer__list">
            {drawerPatients.length === 0 && <span className="hint">No patients called in this group.</span>}
            {drawerPatients.map((p) => (
              <label className={`checkrow ${p.status === 'completed' ? 'checkrow--done' : ''}`} key={p.id}>
                <input
                  type="checkbox"
                  checked={p.status === 'in_session' || p.status === 'completed'}
                  onChange={(e) => clinic.setPatientStatus(p.id, e.target.checked ? 'in_session' : 'batch_called')}
                />
                <button
                  className="mono"
                  style={{ fontWeight: 700, fontSize: 20, border: 'none', background: 'none', cursor: 'pointer', padding: 0, color: 'inherit' }}
                  onClick={(e) => { e.preventDefault(); openPass(p.token); }}
                  title="Open patient pass"
                >
                  {p.token}
                </button>
                <span style={{ flex: 1 }}>
                  {p.name}
                  {p.patientAcknowledgedAtIso && <span className="ackpill">On their way ✓</span>}
                </span>
                <button className="btn btn--sm" onClick={(e) => { e.preventDefault(); clinic.markSeen(p.id); }}>Done</button>
              </label>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            <button
              className="btn btn--primary"
              disabled={drawerPatients.length === 0}
              onClick={() => { clinic.completeBatch(drawerCohort, { sessionId: activeSessionId ?? undefined, onlyCheckedIn: true }); setDrawerCohort(null); setDrawerSession(null); }}
            >
              Finish Arrived ({drawerCheckedIn.length})
            </button>
            <button
              className="btn"
              disabled={drawerPatients.length === 0}
              onClick={() => { clinic.completeBatch(drawerCohort, { sessionId: activeSessionId ?? undefined, onlyCheckedIn: false }); setDrawerCohort(null); setDrawerSession(null); }}
            >
              Finish Whole Group ({drawerPatients.length})
            </button>
            <a className="btn btn--sm" href="app.html#display" target="_blank" rel="noreferrer" style={{ alignSelf: 'center' }}>
              Waiting Room Screen
            </a>
          </div>
          <div className="hint" style={{ marginTop: 8 }}>
            "Finish Arrived" completes checked-in patients and puts no-shows back in the waiting group.
          </div>
        </div>
      )}
    </div>
  );
}
