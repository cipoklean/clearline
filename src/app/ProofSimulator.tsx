import React, { useEffect, useMemo, useRef, useState } from 'react';
import { runClinicSimulation, computeBatchDuration, formatShiftTime } from '../engine/cohortScheduler';
import { COHORT_CONFIGS } from '../engine/triageRules';
import { LAGOS_PHC_MORNING_40 } from '../engine/presets';
import { SimPatientInput, SimScheduledPatient, CohortId } from '../engine/types';

const SPEEDS = [1, 10, 30];

let injectSeq = 100;
function makeInjection(kind: 'malaria' | 'antenatal' | 'redflag', atMinute: number): SimPatientInput {
  injectSeq += 1;
  const base = {
    id: `inj-${injectSeq}`,
    token: `X-${String(injectSeq).slice(-2)}`,
    isPregnant: kind === 'antenatal',
    language: 'en' as const,
    arrivalMinute: Math.round(atMinute),
  };
  if (kind === 'redflag') {
    return { ...base, name: 'Walk-in (chest pain)', ageYears: 55, rawComplaint: 'Severe chest pain and cannot breathe', englishSummary: 'Acute chest pain, dyspnoea', symptoms: ['chest_pain', 'shortness_of_breath'] };
  }
  if (kind === 'antenatal') {
    return { ...base, name: 'Walk-in (ANC)', ageYears: 27, rawComplaint: 'Routine antenatal vitals', englishSummary: 'Routine ANC vitals', symptoms: ['antenatal_visit'] };
  }
  return { ...base, name: 'Walk-in (fever)', ageYears: 33, rawComplaint: 'Fever and chills, malaria test', englishSummary: 'Fever, malaria RDT', symptoms: ['fever', 'chills', 'malaria_check'] };
}

type Phase = 'future' | 'waiting' | 'service' | 'done';
function phaseOf(s: SimScheduledPatient, t: number): Phase {
  if (t < s.arrivalMinute) return 'future';
  if (t >= s.endMinute) return 'done';
  if (t >= s.startMinute) return 'service';
  return 'waiting';
}

export default function ProofSimulator() {
  const [nurses, setNurses] = useState(2);
  const [extras, setExtras] = useState<SimPatientInput[]>([]);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(10);
  const [showAssump, setShowAssump] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const inputs = useMemo(() => [...LAGOS_PHC_MORNING_40, ...extras], [extras]);
  const result = useMemo(() => runClinicSimulation(inputs, nurses, 8), [inputs, nurses]);
  const tEnd = useMemo(
    () => Math.max(...result.fifo.schedule.map((s) => s.endMinute), ...result.clearline.schedule.map((s) => s.endMinute)),
    [result]
  );

  useEffect(() => {
    if (!playing) return;
    timer.current = setInterval(() => {
      setT((prev) => {
        const next = prev + speed / 10;
        if (next >= tEnd) {
          setPlaying(false);
          return tEnd;
        }
        return next;
      });
    }, 100);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [playing, speed, tEnd]);

  const fifoWaiting = result.fifo.schedule.filter((s) => phaseOf(s, t) === 'waiting');
  const fifoService = result.fifo.schedule.filter((s) => phaseOf(s, t) === 'service');
  const fifoDone = result.fifo.schedule.filter((s) => phaseOf(s, t) === 'done').length;
  const clWaiting = result.clearline.schedule.filter((s) => phaseOf(s, t) === 'waiting');
  const clService = result.clearline.schedule.filter((s) => phaseOf(s, t) === 'service');
  const clDone = result.clearline.schedule.filter((s) => phaseOf(s, t) === 'done').length;

  // group active batches in clearline arm
  const activeBatches = useMemo(() => {
    const m = new Map<string, SimScheduledPatient[]>();
    for (const s of clService) {
      if (!s.batchId) continue;
      const list = m.get(s.batchId) ?? [];
      list.push(s);
      m.set(s.batchId, list);
    }
    return m;
  }, [clService]);

  const clWaitingByCohort = useMemo(() => {
    const m = new Map<CohortId, SimScheduledPatient[]>();
    for (const s of clWaiting) {
      const list = m.get(s.cohortId) ?? [];
      list.push(s);
      m.set(s.cohortId, list);
    }
    return m;
  }, [clWaiting]);

  const inject = (kind: 'malaria' | 'antenatal' | 'redflag') => {
    setExtras((xs) => [...xs, makeInjection(kind, t)]);
  };

  const delta = result.delta;
  const fm = result.fifo.metrics;
  const cm = result.clearline.metrics;

  return (
    <div>
      <h2 className="section-title">FIFO vs Clearline Cohort Batching — Lagos PHC morning rush ({inputs.length} patients)</h2>

      <div className="card" style={{ marginBottom: 14 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
          <button className="btn btn--primary btn--sm" onClick={() => setPlaying((p) => !p)}>
            {playing ? 'Pause' : 'Play'}
          </button>
          {SPEEDS.map((s) => (
            <button key={s} className={`btn btn--sm ${speed === s ? 'btn--primary' : ''}`} onClick={() => setSpeed(s)}>{s}x</button>
          ))}
          <button className="btn btn--sm" onClick={() => { setT(tEnd); setPlaying(false); }}>Jump to End</button>
          <button className="btn btn--sm" onClick={() => { setT(0); setPlaying(false); }}>Rewind</button>
          <span className="mono" style={{ fontWeight: 500, marginLeft: 'auto' }}>
            {formatShiftTime(t, 8)} — {formatShiftTime(tEnd, 8)}
          </span>
        </div>
        <input
          className="scrubber" type="range" min={0} max={tEnd} step={1}
          value={Math.min(t, tEnd)}
          onChange={(e) => { setT(Number(e.target.value)); setPlaying(false); }}
        />
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="hint">Inject walk-ins at {formatShiftTime(t, 8)}:</span>
          <button className="btn btn--sm" onClick={() => inject('malaria')}>+ Malaria RDT</button>
          <button className="btn btn--sm" onClick={() => inject('antenatal')}>+ Antenatal</button>
          <button className="btn btn--sm" onClick={() => inject('redflag')}>+ Mid-Rush Red Flag</button>
          <span className="hint" style={{ marginLeft: 'auto' }}>Nurse stations:</span>
          {[1, 2, 3].map((n) => (
            <button key={n} className={`btn btn--sm ${nurses === n ? 'btn--primary' : ''}`} onClick={() => setNurses(n)}>{n}</button>
          ))}
          {extras.length > 0 && <button className="btn btn--sm" onClick={() => setExtras([])}>Clear injections</button>}
        </div>
      </div>

      <div className="sim-split" style={{ marginBottom: 14 }}>
        <div className="card sim-col">
          <div className="sim-col__title">
            <span>Standard FIFO Queue</span>
            <span className="hint">{fifoDone} seen</span>
          </div>
          <div className="queue-line">
            {Array.from({ length: nurses }, (_, i) => {
              const busy = fifoService.filter((s) => s.nurseId === i + 1);
              return (
                <div key={i} className="nurse-row">
                  Nurse {i + 1}: {busy.length ? busy.map((b) => `${b.token} ${b.name}`).join(', ') : 'idle'}
                </div>
              );
            })}
            {fifoWaiting.map((s) => (
              <div key={s.id} className={`q-item ${s.isRedFlag ? 'q-item--rf' : ''}`}>
                <span><span className="tok">{s.token}</span> {s.name}</span>
                <span className="hint">{s.isRedFlag ? 'RED FLAG — trapped in line' : COHORT_CONFIGS[s.cohortId].shortCode} · {Math.max(0, Math.round(t - s.arrivalMinute))}m</span>
              </div>
            ))}
            {fifoWaiting.length === 0 && <span className="hint">Queue empty.</span>}
          </div>
        </div>

        <div className="card sim-col">
          <div className="sim-col__title">
            <span>Clearline Cohort Queue</span>
            <span className="hint">{clDone} seen</span>
          </div>
          <div className="queue-line">
            {clService.filter((s) => s.isRedFlag).map((s) => (
              <div key={s.id} className="q-item q-item--service" style={{ borderColor: 'var(--rf-border)', background: 'var(--rf-surface)' }}>
                <span><span className="tok">{s.token}</span> {s.name}</span>
                <span className="badge badge--rf">Emergency Bay</span>
              </div>
            ))}
            {Array.from(activeBatches.entries()).map(([bid, members]) => (
              <div key={bid} className="q-item q-item--service" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong className="mono" style={{ fontSize: 12 }}>{bid} — {COHORT_CONFIGS[members[0].cohortId].label}</strong>
                  <span className="badge badge--live">batch open · {members.length}/{members[0].batchSize} in session</span>
                </div>
                <div className="hint">{COHORT_CONFIGS[members[0].cohortId].stationName}</div>
              </div>
            ))}
            {clService.filter((s) => !s.isRedFlag && !s.batchId).map((s) => (
              <div key={s.id} className="q-item q-item--service">
                <span><span className="tok">{s.token}</span> {s.name}</span>
                <span className="hint">{COHORT_CONFIGS[s.cohortId].stationName}</span>
              </div>
            ))}
            {Array.from(clWaitingByCohort.entries()).map(([cid, members]) => (
              <div key={cid} className="q-item">
                <span>{COHORT_CONFIGS[cid].label}</span>
                <span className="hint">{members.map((m) => m.token).join(' ')}</span>
              </div>
            ))}
            {clWaiting.length + clService.length === 0 && <span className="hint">Waiting room clear.</span>}
          </div>
        </div>
      </div>

      <div className="metrics">
        <div className="metric">
          <div className="metric__label">Median Wait</div>
          <div className="metric__value">{fm.medianWaitMin} → {cm.medianWaitMin}m</div>
          <div className="metric__sub">−{delta.medianWaitReductionPct}% ({delta.medianWaitSavedMin} min saved)</div>
        </div>
        <div className="metric metric--rf">
          <div className="metric__label">Red-Flag Median Wait</div>
          <div className="metric__value">{fm.redFlagMedianWaitMin} → {cm.redFlagMedianWaitMin}m</div>
          <div className="metric__sub">{delta.redFlagWaitSavedMin} min saved ({fm.redFlagCount} red flags)</div>
        </div>
        <div className="metric metric--live">
          <div className="metric__label">Patient-Hours Returned</div>
          <div className="metric__value">{delta.patientHoursReturned}h</div>
          <div className="metric__sub">{fm.totalPatientWaitHours}h → {cm.totalPatientWaitHours}h total bench wait</div>
        </div>
        <div className="metric">
          <div className="metric__label">Completed by Noon</div>
          <div className="metric__value">{fm.completedByNoon} → {cm.completedByNoon}</div>
          <div className="metric__sub">of {inputs.length} patients · {cm.batchesDispatched} batches</div>
        </div>
      </div>

      <div className="card">
        <button className="btn btn--sm" onClick={() => setShowAssump((v) => !v)}>
          {showAssump ? '▾ Hide' : '▸ Inspect'} Model Assumptions (exact COHORT_CONFIGS parameters)
        </button>
        {showAssump && (
          <div style={{ overflowX: 'auto', marginTop: 12 }}>
            <table className="assump-table">
              <thead>
                <tr>
                  <th>Cohort</th><th>Station</th><th>soloStationMin</th><th>batchSetupMin</th>
                  <th>batchPerPatientMin</th><th>sharedIncubationTailMin</th><th>batchTarget</th><th>maxWaitCeilingMin</th>
                </tr>
              </thead>
              <tbody>
                {Object.values(COHORT_CONFIGS).map((c) => (
                  <tr key={c.id}>
                    <td>{c.label}</td>
                    <td>{c.stationName}</td>
                    <td>{c.soloStationMin}</td>
                    <td>{c.batchSetupMin}</td>
                    <td>{c.batchPerPatientMin}</td>
                    <td>{c.sharedIncubationTailMin}</td>
                    <td>{c.batchTarget}</td>
                    <td>{c.maxWaitCeilingMin}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="hint" style={{ marginTop: 8 }}>
              Batch duration = batchSetupMin + batchPerPatientMin × batchSize + sharedIncubationTailMin.
              e.g. full Malaria RDT batch of 8 → {computeBatchDuration('malaria_rdt', 8)} min vs {8 * COHORT_CONFIGS.malaria_rdt.soloStationMin} min solo.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
