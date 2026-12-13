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

export default function CommandBoard() {
  const clinic = useClinic();
  const { patients, nowMs } = clinic;
  const [drawerCohort, setDrawerCohort] = useState<CohortId | null>(null);

  const waiting = patients.filter((p) => p.status === 'waiting');
  const redFlags = useMemo(
    () => patients.filter((p) => p.decision.lane === 'red_flag' && (p.status === 'waiting' || p.status === 'batch_called')),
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

  // bench hours returned to patients: batch-called/completed cohort patients
  // release bench time while waiting for their batch (same model as sim).
  const benchSavedMin = patients.reduce((acc, p) => {
    if (p.status === 'completed' || p.status === 'batch_called' || p.status === 'in_session') {
      const calledAt = p.calledAtIso ? new Date(p.calledAtIso).getTime() : nowMs;
      const waitedMin = (calledAt - new Date(p.checkedInAtIso).getTime()) / 60000;
      if (COHORT_CONFIGS[p.decision.lane].isBatchable) acc += Math.max(0, waitedMin - 8);
    }
    return acc;
  }, 0);

  const openPass = (token: string) => {
    window.location.hash = 'pass';
    window.dispatchEvent(new CustomEvent('clearline:open-pass', { detail: token }));
  };

  const drawerPatients = drawerCohort
    ? patients
        .filter((p) => p.decision.lane === drawerCohort && (p.status === 'batch_called' || p.status === 'in_session'))
        .sort((a, b) => a.token.localeCompare(b.token))
    : [];

  return (
    <div>
      <div className="metrics">
        <div className={`metric ${redFlags.length ? 'metric--rf' : ''}`}>
          <div className="metric__label">Red Flags Waiting</div>
          <div className="metric__value">{redFlags.length}</div>
          <div className="metric__sub">immediate escalation</div>
        </div>
        <div className={`metric ${readyCohorts.length ? 'metric--live' : ''}`}>
          <div className="metric__label">Ready Cohorts</div>
          <div className="metric__value">{readyCohorts.length}</div>
          <div className="metric__sub">target met or ceiling hit</div>
        </div>
        <div className="metric">
          <div className="metric__label">Active / Completed</div>
          <div className="metric__value">{active.length} / {completed.length}</div>
          <div className="metric__sub">{waiting.length} still waiting</div>
        </div>
        <div className="metric">
          <div className="metric__label">Bench Hours Returned</div>
          <div className="metric__value">{(benchSavedMin / 60).toFixed(1)}h</div>
          <div className="metric__sub">patients free while awaiting batch</div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        <button className="btn btn--primary" onClick={clinic.loadFullRush}>Load Full 40-Patient Rush</button>
        <button className="btn" onClick={clinic.resetMorning}>Reset Morning</button>
        <span className="hint" style={{ alignSelf: 'center' }}>
          {patients.length} patients · {clinic.nurseCount} nurse{clinic.nurseCount > 1 ? 's' : ''} on duty
        </span>
      </div>

      {redFlags.length > 0 && (
        <div className="rf-strip">
          <div className="rf-strip__head">
            <span className="rf-strip__title">Red-Flag Priority Escalations</span>
            <span className="hint">Decision support — Nurse confirms</span>
          </div>
          {redFlags.map((p) => (
            <div className="rf-item" key={p.id}>
              <div className="rf-item__main">
                <div>
                  <span className="rf-item__name">{p.name}</span>{' '}
                  <span className="badge">{p.token}</span>{' '}
                  <span className="waittag">waiting {waitMin(p, nowMs)}m</span>
                </div>
                <div className="rf-item__complaint">“{p.rawComplaint}”</div>
                <div className="rf-item__summary">{p.englishSummary}</div>
                <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {p.decision.firedRules.map((r) => (
                    <span key={r.ruleId} className="badge badge--rf" title={r.reason}>
                      {r.ruleId} · {r.label}
                    </span>
                  ))}
                </div>
              </div>
              <div className="rf-item__actions">
                <button className="btn btn--danger btn--sm" onClick={() => clinic.callToEmergencyBay(p.id)}>
                  Call to Emergency Bay
                </button>
                <button className="btn btn--sm" onClick={() => clinic.markSeen(p.id)}>Mark Seen</button>
                <LaneSelect value={p.decision.lane} onChange={(l) => clinic.reassignLane(p.id, l)} />
              </div>
            </div>
          ))}
        </div>
      )}

      <h2 className="section-title">Cohort Lanes</h2>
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
                    oldest {oldestWait}m / {cfg.maxWaitCeilingMin}m ceiling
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
                  onClick={() => { clinic.startBatchSession(lane); setDrawerCohort(lane); }}
                >
                  {cfg.isBatchable ? 'Start Batch Session' : 'Call Next'}
                </button>
                {laneActive.length > 0 && (
                  <button className="btn btn--sm" onClick={() => setDrawerCohort(lane)}>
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
              <div className="hint">{COHORT_CONFIGS[drawerCohort].stationName} — check off patients as they arrive</div>
            </div>
            <button className="btn btn--sm btn--ghost" onClick={() => setDrawerCohort(null)}>✕</button>
          </div>
          <div className="drawer__list">
            {drawerPatients.length === 0 && <span className="hint">No patients called in this cohort.</span>}
            {drawerPatients.map((p) => (
              <label className={`checkrow ${p.status === 'completed' ? 'checkrow--done' : ''}`} key={p.id}>
                <input
                  type="checkbox"
                  checked={p.status === 'in_session' || p.status === 'completed'}
                  onChange={(e) => clinic.setPatientStatus(p.id, e.target.checked ? 'in_session' : 'batch_called')}
                />
                <span className="mono" style={{ fontWeight: 500 }}>{p.token}</span>
                <span style={{ flex: 1 }}>{p.name}</span>
                <button className="btn btn--sm" onClick={(e) => { e.preventDefault(); clinic.markSeen(p.id); }}>Done</button>
              </label>
            ))}
          </div>
          <button
            className="btn btn--primary"
            style={{ marginTop: 12, justifyContent: 'center' }}
            disabled={drawerPatients.length === 0}
            onClick={() => { clinic.completeBatch(drawerCohort); setDrawerCohort(null); }}
          >
            Complete Batch
          </button>
        </div>
      )}
    </div>
  );
}
