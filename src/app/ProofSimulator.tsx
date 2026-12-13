import React, { useEffect, useMemo, useRef, useState } from 'react';
import { runClinicSimulation, computeBatchDuration, formatShiftTime } from '../engine/cohortScheduler';
import { COHORT_CONFIGS } from '../engine/triageRules';
import { LAGOS_PHC_MORNING_40 } from '../engine/presets';
import { SimPatientInput, SimScheduledPatient, CohortId, SimSummaryMetrics } from '../engine/types';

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
  if (t >= s.dispatchMinute) return 'service';
  return 'waiting';
}

// One segment of a patient's paired-timeline track (percent of the full shift).
function Seg({ from, to, tEnd, cls, label }: { from: number; to: number; tEnd: number; cls: string; label?: string }) {
  const w = Math.max(0, ((to - from) / tEnd) * 100);
  if (w <= 0) return null;
  return (
    <div
      className={`tl-seg ${cls}`}
      style={{ left: `${(from / tEnd) * 100}%`, width: `${w}%` }}
      title={label ?? `${formatShiftTime(from, 8)} → ${formatShiftTime(to, 8)}`}
    >
      {label && w > 8 && <span className="tl-seg__label">{label}</span>}
    </div>
  );
}

function TimelineTrack({
  label,
  sched,
  t,
  tEnd,
  isFifo,
}: {
  label: string;
  sched: SimScheduledPatient | null;
  t: number;
  tEnd: number;
  isFifo?: boolean;
}) {
  return (
    <div className="tl-row">
      <div className="tl-row__label">{label}</div>
      <div className="tl-track">
        <div className="tl-playhead" style={{ left: `${(Math.min(t, tEnd) / tEnd) * 100}%` }} />
        {!sched && <span className="hint" style={{ fontSize: 11 }}>not in this scenario</span>}
        {sched && (
          <>
            <div className="tl-dot" style={{ left: `${(sched.arrivalMinute / tEnd) * 100}%` }} title={`Arrived ${formatShiftTime(sched.arrivalMinute, 8)}`} />
            {/* waiting: arrival → dispatch (trapped red flags hatch crimson) */}
            <Seg
              from={sched.arrivalMinute} to={sched.dispatchMinute} tEnd={tEnd}
              cls={sched.isRedFlag && isFifo ? 'tl-seg--rfhatch' : 'tl-seg--wait'}
              label={sched.isRedFlag && isFifo ? 'stuck in line' : undefined}
            />
            {/* batch setup only spans the tray prep; later group members keep
                waiting while earlier ones are seen — render that as wait, not prep */}
            {sched.batchId && (() => {
              const setupEnd = Math.min(
                sched.startMinute,
                sched.dispatchMinute + COHORT_CONFIGS[sched.cohortId].batchSetupMin
              );
              return (
                <>
                  <Seg from={sched.dispatchMinute} to={setupEnd} tEnd={tEnd} cls="tl-seg--setup" label="prep" />
                  {sched.startMinute > setupEnd && (
                    <Seg from={setupEnd} to={sched.startMinute} tEnd={tEnd} cls="tl-seg--wait" />
                  )}
                </>
              );
            })()}
            {/* nurse contact */}
            <Seg
              from={sched.startMinute} to={sched.contactEndMinute} tEnd={tEnd}
              cls={sched.isRedFlag ? 'tl-seg--rf' : 'tl-seg--contact'}
              label={sched.isRedFlag ? 'emergency' : 'nurse'}
            />
            {/* cassette incubation read (parallel tail) */}
            {sched.endMinute > sched.contactEndMinute + 0.01 && (
              <Seg from={sched.contactEndMinute} to={sched.endMinute} tEnd={tEnd} cls="tl-seg--incub" label="15m test read" />
            )}
          </>
        )}
      </div>
      <div className="tl-row__meta mono">
        {sched ? `Wait ${Math.round(sched.waitMinutes)}m · Done ${formatShiftTime(sched.endMinute, 8)}` : '—'}
      </div>
    </div>
  );
}

function baselineCell(title: string, sub: string, m: SimSummaryMetrics, note: string, cls = '') {
  return (
    <div className={`baseline__cell ${cls}`}>
      <div className="baseline__title">{title}</div>
      <div className="baseline__sub">{sub}</div>
      <div className="baseline__nums mono">
        {m.medianWaitMin}m typical · {m.redFlagMedianWaitMin}m urgent · {m.completedByNoon}/{m.totalPatients} by noon
      </div>
      <div className="baseline__note">{note}</div>
    </div>
  );
}

export default function ProofSimulator() {
  const [nurses, setNurses] = useState(2);
  const [extras, setExtras] = useState<SimPatientInput[]>([]);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(10);
  const [showAssump, setShowAssump] = useState(false);
  const [pinnedToken, setPinnedToken] = useState('Q-14');
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const inputs = useMemo(() => [...LAGOS_PHC_MORNING_40, ...extras], [extras]);
  const result = useMemo(() => runClinicSimulation(inputs, nurses, 8), [inputs, nurses]);
  const tEnd = useMemo(
    () => Math.max(
      ...result.fifo.schedule.map((s) => s.endMinute),
      ...result.emergencyFirstFifo.schedule.map((s) => s.endMinute),
      ...result.clearline.schedule.map((s) => s.endMinute)
    ),
    [result]
  );

  // keep the playhead inside the scenario (e.g. after Jump to End → 3 nurses)
  useEffect(() => {
    setT((prev) => Math.min(prev, tEnd));
  }, [tEnd]);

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
      if (s.isRedFlag) continue;
      const list = m.get(s.cohortId) ?? [];
      list.push(s);
      m.set(s.cohortId, list);
    }
    return m;
  }, [clWaiting]);

  // earliest free-nurse time while a red flag is still waiting (clearline arm)
  const rfWaitingInCl = clWaiting.filter((s) => s.isRedFlag);
  const nextNurseFreeAt = rfWaitingInCl.length
    ? Math.min(...rfWaitingInCl.map((s) => s.startMinute))
    : null;

  const inject = (kind: 'malaria' | 'antenatal' | 'redflag') => {
    const p = makeInjection(kind, t);
    setExtras((xs) => [...xs, p]);
    setPinnedToken(p.token); // spotlight the fresh walk-in across both queues
  };

  const delta = result.delta;
  const fm = result.fifo.metrics;
  const em = result.emergencyFirstFifo.metrics;
  const cm = result.clearline.metrics;

  const pinned = {
    fifo: result.fifo.schedule.find((s) => s.token === pinnedToken) ?? null,
    ef: result.emergencyFirstFifo.schedule.find((s) => s.token === pinnedToken) ?? null,
    cl: result.clearline.schedule.find((s) => s.token === pinnedToken) ?? null,
  };
  const pinPills = ['Q-14', 'Q-01', 'Q-25', 'Q-11', ...extras.map((e) => e.token)]
    .filter((tk, i, arr) => arr.indexOf(tk) === i && inputs.some((p) => p.token === tk));

  // phase label for an active clearline batch at clock t
  const batchPhase = (s: SimScheduledPatient): { text: string; cls: string } | null => {
    const cfg = COHORT_CONFIGS[s.cohortId];
    if (s.dispatchMinute <= t && t < s.startMinute) return { text: `Preparing tray (${cfg.batchSetupMin}m)`, cls: 'badge' };
    if (s.startMinute <= t && t < s.contactEndMinute) {
      return { text: s.cohortId === 'malaria_rdt' ? 'Collecting samples' : 'Seeing group', cls: 'badge badge--live' };
    }
    if (s.contactEndMinute <= t && t < s.endMinute) return { text: `${cfg.incubationMin ?? cfg.sharedIncubationTailMin}m test read (parallel)`, cls: 'badge badge--accent' };
    return null;
  };

  return (
    <div>
      <h2 className="section-title">One Single Line vs. Clearline Groups — {inputs.length}-Patient Morning</h2>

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
        <div className="livebar mono">
          Time: {formatShiftTime(t, 8)} · One line finished {fifoDone}/{inputs.length} · Clearline finished {clDone}/{inputs.length}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="hint">Add a patient at {formatShiftTime(t, 8)}:</span>
          <button className="btn btn--sm" onClick={() => inject('malaria')}>+ Malaria test</button>
          <button className="btn btn--sm" onClick={() => inject('antenatal')}>+ Antenatal visit</button>
          <button className="btn btn--sm" onClick={() => inject('redflag')}>+ Urgent case</button>
          <span className="hint" style={{ marginLeft: 'auto' }}>Nurse stations:</span>
          {[1, 2, 3].map((n) => (
            <button key={n} className={`btn btn--sm ${nurses === n ? 'btn--primary' : ''}`} onClick={() => setNurses(n)}>{n}</button>
          ))}
          {extras.length > 0 && (
            <button
              className="btn btn--sm"
              onClick={() => {
                setExtras([]);
                if (pinnedToken.startsWith('X-') || !LAGOS_PHC_MORNING_40.some((p) => p.token === pinnedToken)) {
                  setPinnedToken('Q-14');
                }
              }}
            >
              Clear added
            </button>
          )}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="section-title">Follow One Patient Across All Three Queues</div>
        <div className="chips" style={{ marginBottom: 10 }}>
          {pinPills.map((tk) => (
            <button
              key={tk}
              className={`chip ${pinnedToken === tk ? 'chip--called' : ''}`}
              onClick={() => setPinnedToken(tk)}
            >
              {tk}
            </button>
          ))}
          <span className="hint" style={{ alignSelf: 'center' }}>
            {inputs.find((p) => p.token === pinnedToken)?.name ?? ''}
          </span>
        </div>
        <TimelineTrack label="One Single Line" sched={pinned.fifo} t={t} tEnd={tEnd} isFifo />
        <TimelineTrack label="Urgent First (No Groups)" sched={pinned.ef} t={t} tEnd={tEnd} />
        <TimelineTrack label="Clearline Groups" sched={pinned.cl} t={t} tEnd={tEnd} />
        <div className="tl-legend">
          <span><i className="tl-key tl-seg--wait" /> waiting</span>
          <span><i className="tl-key tl-seg--rfhatch" /> urgent stuck in line</span>
          <span><i className="tl-key tl-seg--setup" /> tray prep</span>
          <span><i className="tl-key tl-seg--contact" /> with nurse</span>
          <span><i className="tl-key tl-seg--incub" /> 15m test read</span>
        </div>
      </div>

      <div className="sim-split" style={{ marginBottom: 14 }}>
        <div className="card sim-col">
          <div className="sim-col__title">
            <span>One Single Line (Usual Clinic)</span>
            <span className="hint">{fifoDone} finished</span>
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
                <span className="hint">{s.isRedFlag ? 'URGENT — stuck in line' : COHORT_CONFIGS[s.cohortId].shortCode} · {Math.max(0, Math.round(t - s.arrivalMinute))}m</span>
              </div>
            ))}
            {fifoWaiting.length === 0 && <span className="hint">Queue empty.</span>}
          </div>
        </div>

        <div className="card sim-col">
          <div className="sim-col__title">
            <span>Clearline (Urgent + Groups)</span>
            <span className="hint">{clDone} finished</span>
          </div>
          <div className="queue-line">
            {clService.filter((s) => s.isRedFlag).map((s) => (
              <div key={s.id} className="q-item q-item--service" style={{ borderColor: 'var(--rf-border)', background: 'var(--rf-surface)' }}>
                <span><span className="tok">{s.token}</span> {s.name}</span>
                <span className="badge badge--rf">Emergency Bay</span>
              </div>
            ))}
            {rfWaitingInCl.length > 0 && nextNurseFreeAt !== null && (
              <div className="q-item q-item--rf">
                <span>{rfWaitingInCl.map((s) => s.token).join(' ')} — urgent case waiting</span>
                <span className="hint">Next nurse free at {formatShiftTime(nextNurseFreeAt, 8)}</span>
              </div>
            )}
            {Array.from(activeBatches.entries()).map(([bid, members]) => {
              const phase = batchPhase(members[0]);
              return (
                <div key={bid} className="q-item q-item--service" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <strong className="mono" style={{ fontSize: 12 }}>{bid} — {COHORT_CONFIGS[members[0].cohortId].label}</strong>
                    {phase && <span className={phase.cls}>{phase.text}</span>}
                  </div>
                  <div className="hint">{COHORT_CONFIGS[members[0].cohortId].stationName} · {members.length}/{members[0].batchSize} in group</div>
                </div>
              );
            })}
            {clService.filter((s) => !s.isRedFlag && !s.batchId).map((s) => (
              <div key={s.id} className="q-item q-item--service">
                <span><span className="tok">{s.token}</span> {s.name}</span>
                <span className="hint">{COHORT_CONFIGS[s.cohortId].stationName}</span>
              </div>
            ))}
            {Array.from(clWaitingByCohort.entries()).map(([cid, members]) => {
              const cfg = COHORT_CONFIGS[cid];
              const maxOverdueNow =
                cfg.maxWaitCeilingMin > 0
                  ? Math.max(0, ...members.map((m) => Math.round(t - m.arrivalMinute - cfg.maxWaitCeilingMin)))
                  : 0;
              return (
                <div key={cid} className="q-item">
                  <span>{cfg.label}</span>
                  <span className="hint">
                    {members.map((m) => m.token).join(' ')}
                    {maxOverdueNow > 0 && (
                      <span className="waittag waittag--over" style={{ marginLeft: 6 }}>
                        +{maxOverdueNow}m past {cfg.maxWaitCeilingMin}m cap
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
            {clWaiting.length + clService.length === 0 && <span className="hint">Waiting room clear.</span>}
          </div>
        </div>
      </div>

      <div className="section-title" style={{ marginBottom: 8 }}>Whole-Morning Results (8:00 AM – Finish)</div>
      <div className="metrics">
        <div className="metric">
          <div className="metric__label">Typical Wait</div>
          <div className="metric__value">{fm.medianWaitMin} → {cm.medianWaitMin}m</div>
          <div className="metric__sub">{delta.medianWaitReductionPct}% shorter · {delta.medianWaitSavedMin} min saved</div>
        </div>
        <div className="metric metric--rf">
          <div className="metric__label">Urgent Case Wait</div>
          <div className="metric__value">{fm.redFlagMedianWaitMin} → {cm.redFlagMedianWaitMin}m</div>
          <div className="metric__sub">{delta.redFlagWaitSavedMin} min faster across {fm.redFlagCount} urgent cases</div>
        </div>
        <div className="metric metric--live">
          <div className="metric__label">Total Waiting Saved</div>
          <div className="metric__value">{delta.patientHoursReturned} hrs</div>
          <div className="metric__sub">{fm.totalPatientWaitHours}h → {cm.totalPatientWaitHours}h total wait</div>
        </div>
        <div className="metric metric--live">
          <div className="metric__label">Time Free to Step Out</div>
          <div className="metric__value">{delta.offBenchHours} hrs</div>
          <div className="metric__sub">patients didn't have to sit on the bench</div>
        </div>
        <div className="metric">
          <div className="metric__label">Finished Before Noon</div>
          <div className="metric__value">{fm.completedByNoon} → {cm.completedByNoon}</div>
          <div className="metric__sub">of {inputs.length} patients · {cm.batchesDispatched} groups</div>
        </div>
      </div>

      <div className="baseline" style={{ marginBottom: 14 }}>
        {baselineCell('One Single Line', 'first come, first served', fm, 'Urgent patients wait behind routine visits.', '')}
        {baselineCell('Urgent First (No Groups)', 'one-by-one care, urgent jumps ahead', em, 'Protects urgent cases, but normal waits get longer.', '')}
        {baselineCell('Clearline Groups', 'urgent first + grouped routine visits', cm, `Cuts typical wait by ${delta.medianWaitReductionPct}% (${delta.medianWaitSavedMin}m saved); urgent median ${cm.redFlagMedianWaitMin}m vs ${em.redFlagMedianWaitMin}m priority-only.`, 'baseline__cell--win')}
      </div>

      <div className="card">
        <button className="btn btn--sm" onClick={() => setShowAssump((v) => !v)}>
          {showAssump ? '▾ Hide' : '▸ See'} how these times are calculated
        </button>
        {showAssump && (
          <div style={{ overflowX: 'auto', marginTop: 12 }}>
            <table className="assump-table">
              <thead>
                <tr>
                  <th>Visit Type</th><th>Desk</th><th>One-by-one (min)</th><th>Tray setup</th>
                  <th>Per patient</th><th>Test read</th><th>Group size</th><th>Ready after (min)</th>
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
                    <td>{c.incubationMin ?? c.sharedIncubationTailMin}</td>
                    <td>{c.batchTarget}</td>
                    <td>{c.maxWaitCeilingMin}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="hint" style={{ marginTop: 8 }}>
              Modeled 40-patient morning · ready-after time marks when a waiting group becomes eligible for the next free nurse.
            </div>
            <div className="hint" style={{ marginTop: 8 }}>
              Group time = tray setup + (per patient × group size) + test read. For 8 malaria tests:
              4 + 3×8 + 15 = {computeBatchDuration('malaria_rdt', 8)} min vs {8 * COHORT_CONFIGS.malaria_rdt.soloStationMin} min one-by-one, keeping the full 15-min read on every test.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
