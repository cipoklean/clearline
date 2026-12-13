import { COHORT_CONFIGS, evaluateTriageRules } from './triageRules';
import {
  CohortId,
  SimComparisonResult,
  SimPatientInput,
  SimScheduledPatient,
  SimSummaryMetrics,
} from './types';

interface PreparedPatient {
  input: SimPatientInput;
  cohortId: CohortId;
  isRedFlag: boolean;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function summarize(schedule: SimScheduledPatient[], shiftStartHour = 8): SimSummaryMetrics {
  const shiftNoonMinute = Math.max(60, (12 - shiftStartHour) * 60);
  const waits = schedule.map((s) => s.waitMinutes);
  const redFlags = schedule.filter((s) => s.isRedFlag);
  const rfWaits = redFlags.map((s) => s.waitMinutes);
  const rawTotalWaitMin = round1(waits.reduce((acc, w) => acc + w, 0));
  const rawOffBenchMin = round1(schedule.reduce((acc, s) => acc + s.benchSavedMinutes, 0));
  const makespanMin = schedule.reduce((acc, s) => Math.max(acc, s.endMinute), 0);
  const batchIds = new Set(schedule.map((s) => s.batchId).filter(Boolean));
  const maxWaitMin = waits.length ? Math.max(...waits) : 0;
  const maxOverdueMin = schedule.length ? Math.max(...schedule.map((s) => s.overdueMinutes)) : 0;

  return {
    totalPatients: schedule.length,
    medianWaitMin: round1(median(waits)),
    averageWaitMin: round1(waits.length ? rawTotalWaitMin / waits.length : 0),
    p90WaitMin: round1(percentile(waits, 90)),
    maxWaitMin: round1(maxWaitMin),
    maxOverdueMin: round1(maxOverdueMin),
    redFlagCount: redFlags.length,
    redFlagMedianWaitMin: round1(median(rfWaits)),
    redFlagMaxWaitMin: round1(rfWaits.length ? Math.max(...rfWaits) : 0),
    rawTotalWaitMin,
    totalPatientWaitHours: round1(rawTotalWaitMin / 60),
    offBenchHours: round1(rawOffBenchMin / 60),
    makespanMin: round1(makespanMin),
    completedByNoon: schedule.filter((s) => s.endMinute <= shiftNoonMinute).length,
    batchesDispatched: batchIds.size,
  };
}

export function computeBatchDuration(cohortId: CohortId, batchSize: number): number {
  const cfg = COHORT_CONFIGS[cohortId];
  if (!cfg.isBatchable || batchSize <= 1) {
    return cfg.soloStationMin;
  }
  return round1(cfg.batchSetupMin + cfg.batchPerPatientMin * batchSize + cfg.sharedIncubationTailMin);
}

function makeSoloRecord(
  p: PreparedPatient,
  startMinute: number,
  nurseIdx: number
): SimScheduledPatient {
  const cfg = COHORT_CONFIGS[p.cohortId];
  const safeStart = Math.max(p.input.arrivalMinute, startMinute);
  const incubation = cfg.incubationMin ?? 0;
  const contactDur = incubation > 0 ? Math.max(1, cfg.soloStationMin - incubation) : cfg.soloStationMin;
  const contactEnd = round1(safeStart + contactDur);
  const endMinute = round1(safeStart + cfg.soloStationMin);
  const waitMinutes = round1(safeStart - p.input.arrivalMinute);
  const overdueMinutes =
    cfg.maxWaitCeilingMin > 0 ? Math.max(0, round1(waitMinutes - cfg.maxWaitCeilingMin)) : 0;

  return {
    id: p.input.id,
    token: p.input.token,
    name: p.input.name,
    cohortId: p.cohortId,
    isRedFlag: p.isRedFlag,
    arrivalMinute: p.input.arrivalMinute,
    dispatchMinute: round1(safeStart),
    startMinute: round1(safeStart),
    contactEndMinute: contactEnd,
    endMinute,
    waitMinutes,
    overdueMinutes,
    nurseId: nurseIdx + 1,
    batchId: null,
    batchSize: 1,
    benchSavedMinutes: 0,
  };
}

function simulateFifo(patients: PreparedPatient[], numNurses: number): SimScheduledPatient[] {
  const sorted = [...patients].sort((a, b) => a.input.arrivalMinute - b.input.arrivalMinute);
  const nurseFreeAt = new Array<number>(numNurses).fill(0);
  const schedule: SimScheduledPatient[] = [];

  for (const p of sorted) {
    let bestNurse = 0;
    for (let i = 1; i < numNurses; i++) {
      if (nurseFreeAt[i] < nurseFreeAt[bestNurse]) bestNurse = i;
    }
    const startMinute = Math.max(p.input.arrivalMinute, nurseFreeAt[bestNurse]);
    const rec = makeSoloRecord(p, startMinute, bestNurse);
    nurseFreeAt[bestNurse] = rec.endMinute;
    schedule.push(rec);
  }

  return schedule;
}

// Honest counterfactual: identical solo station durations to FIFO,
// but the next free nurse always takes a waiting red-flag patient first.
function simulateEmergencyFirstFifo(patients: PreparedPatient[], numNurses: number): SimScheduledPatient[] {
  const remaining = [...patients].sort((a, b) => a.input.arrivalMinute - b.input.arrivalMinute);
  const waiting: PreparedPatient[] = [];
  const nurseFreeAt = new Array<number>(numNurses).fill(0);
  const schedule: SimScheduledPatient[] = [];
  let clock = 0;

  while (remaining.length > 0 || waiting.length > 0) {
    let nurseIdx = 0;
    for (let i = 1; i < numNurses; i++) {
      if (nurseFreeAt[i] < nurseFreeAt[nurseIdx]) nurseIdx = i;
    }
    clock = Math.max(clock, nurseFreeAt[nurseIdx]);

    if (waiting.length === 0 && remaining.length > 0 && remaining[0].input.arrivalMinute > clock) {
      clock = remaining[0].input.arrivalMinute;
    }
    // Keep all idle nurses synchronized with the monotonic clock
    for (let i = 0; i < numNurses; i++) {
      if (nurseFreeAt[i] < clock) nurseFreeAt[i] = clock;
    }

    while (remaining.length > 0 && remaining[0].input.arrivalMinute <= clock) {
      waiting.push(remaining.shift()!);
    }
    if (waiting.length === 0) break;

    const rfIndex = waiting.findIndex((p) => p.isRedFlag);
    const p = waiting.splice(rfIndex !== -1 ? rfIndex : 0, 1)[0];
    const rec = makeSoloRecord(p, clock, nurseIdx);
    nurseFreeAt[nurseIdx] = rec.endMinute;
    schedule.push(rec);
  }

  return schedule;
}

function simulateClearline(patients: PreparedPatient[], numNurses: number): SimScheduledPatient[] {
  const remaining = [...patients].sort((a, b) => a.input.arrivalMinute - b.input.arrivalMinute);
  const waiting: PreparedPatient[] = [];
  const nurseFreeAt = new Array<number>(numNurses).fill(0);
  const schedule: SimScheduledPatient[] = [];
  let batchSeq = 1;
  let clock = 0;

  while (remaining.length > 0 || waiting.length > 0) {
    // Pick the nurse who becomes free earliest
    let nurseIdx = 0;
    for (let i = 1; i < numNurses; i++) {
      if (nurseFreeAt[i] < nurseFreeAt[nurseIdx]) nurseIdx = i;
    }
    clock = Math.max(clock, nurseFreeAt[nurseIdx]);

    // If nobody is currently waiting, advance global monotonic clock to next arrival
    if (waiting.length === 0 && remaining.length > 0 && remaining[0].input.arrivalMinute > clock) {
      clock = remaining[0].input.arrivalMinute;
    }

    // Advance every idle nurse up to `clock` so no nurse can ever serve a queued patient from the past
    for (let i = 0; i < numNurses; i++) {
      if (nurseFreeAt[i] < clock) nurseFreeAt[i] = clock;
    }

    // Pull in all patients who have arrived by `clock`
    while (remaining.length > 0 && remaining[0].input.arrivalMinute <= clock) {
      waiting.push(remaining.shift()!);
    }

    if (waiting.length === 0) break;

    // 1. Preemptive Priority 0: Deterministic Red-Flag patients ALWAYS take the next free nurse immediately
    const rfIndex = waiting.findIndex((p) => p.cohortId === 'red_flag');
    if (rfIndex !== -1) {
      const p = waiting.splice(rfIndex, 1)[0];
      const rec = makeSoloRecord(p, clock, nurseIdx);
      nurseFreeAt[nurseIdx] = rec.endMinute;
      schedule.push(rec);
      continue;
    }

    // 2. Nurse Manual Review safety-fallback lane (never wait past 10-min ceiling)
    const nrIndex = waiting.findIndex(
      (p) => p.cohortId === 'nurse_review' && clock - p.input.arrivalMinute >= COHORT_CONFIGS.nurse_review.maxWaitCeilingMin
    );
    if (nrIndex !== -1) {
      const p = waiting.splice(nrIndex, 1)[0];
      const rec = makeSoloRecord(p, clock, nurseIdx);
      nurseFreeAt[nurseIdx] = rec.endMinute;
      schedule.push(rec);
      continue;
    }

    // 3. Anti-starvation check for overdue non-batchable routine consults (e.g. general_consult > 30 min)
    const overdueSoloIdx = waiting.findIndex(
      (p) =>
        !COHORT_CONFIGS[p.cohortId].isBatchable &&
        clock - p.input.arrivalMinute >= COHORT_CONFIGS[p.cohortId].maxWaitCeilingMin * 2
    );
    if (overdueSoloIdx !== -1) {
      const p = waiting.splice(overdueSoloIdx, 1)[0];
      const rec = makeSoloRecord(p, clock, nurseIdx);
      nurseFreeAt[nurseIdx] = rec.endMinute;
      schedule.push(rec);
      continue;
    }

    // 4. Evaluate batchable cohorts: ready if size >= batchTarget OR oldest waited >= maxWaitCeilingMin OR rush ended
    // Overdue lanes strictly escalate above newly-full non-overdue lanes so no small cohort starves.
    const groups = new Map<CohortId, PreparedPatient[]>();
    for (const p of waiting) {
      if (!COHORT_CONFIGS[p.cohortId].isBatchable) continue;
      const list = groups.get(p.cohortId) ?? [];
      list.push(p);
      groups.set(p.cohortId, list);
    }

    let chosenCohort: CohortId | null = null;
    let chosenScore = -1;

    for (const [cohortId, members] of groups.entries()) {
      const cfg = COHORT_CONFIGS[cohortId];
      const oldestArrival = Math.min(...members.map((m) => m.input.arrivalMinute));
      const oldestWait = clock - oldestArrival;
      const overdue = Math.max(0, oldestWait - cfg.maxWaitCeilingMin);
      const hitTarget = members.length >= cfg.batchTarget;
      const hitCeiling = oldestWait >= cfg.maxWaitCeilingMin;
      const rushEnded = remaining.length === 0;

      if (hitTarget || hitCeiling || rushEnded) {
        // Priority hierarchy:
        // - Critically overdue (>=15m past ceiling): outranks everything to prevent starvation
        // - Full target batch + mild aging: highest throughput
        // - Ceiling-triggered partial batch: grows smoothly with overdue minutes
        const score =
          (overdue >= 15 ? 250 + overdue * 6 : 0) +
          (hitTarget ? 120 : 0) +
          (hitCeiling ? 40 + overdue * 4 : 0) +
          members.length * 8 +
          oldestWait;
        if (score > chosenScore) {
          chosenScore = score;
          chosenCohort = cohortId;
        }
      }
    }

    if (chosenCohort) {
      const cfg = COHORT_CONFIGS[chosenCohort];
      const batchMembers: PreparedPatient[] = [];
      for (let i = 0; i < waiting.length && batchMembers.length < cfg.batchTarget; ) {
        if (waiting[i].cohortId === chosenCohort) {
          batchMembers.push(waiting.splice(i, 1)[0]);
        } else {
          i++;
        }
      }

      // Singleton uses the clean solo station model (never clips incubation or mixes formulas)
      if (batchMembers.length === 1) {
        const rec = makeSoloRecord(batchMembers[0], clock, nurseIdx);
        nurseFreeAt[nurseIdx] = rec.endMinute;
        schedule.push(rec);
        continue;
      }

      const batchDuration = computeBatchDuration(chosenCohort, batchMembers.length);
      const batchId = `${cfg.shortCode}-B${String(batchSeq++).padStart(2, '0')}`;
      const batchDispatch = round1(clock);
      const batchEnd = round1(clock + batchDuration);
      const incubation = cfg.incubationMin ?? 0;
      nurseFreeAt[nurseIdx] = batchEnd;

      // Patients are seen progressively after one shared tray setup;
      // RDT cassettes incubate in parallel for their full kit read window (no clipping).
      batchMembers.forEach((p, idx) => {
        const patientStart = round1(clock + cfg.batchSetupMin + idx * cfg.batchPerPatientMin);
        const contactEnd = round1(patientStart + cfg.batchPerPatientMin);
        const patientEnd = round1(contactEnd + incubation);
        const waitMinutes = round1(patientStart - p.input.arrivalMinute);
        const overdueMinutes = Math.max(0, round1(batchDispatch - p.input.arrivalMinute - cfg.maxWaitCeilingMin));
        // Off-bench allowance: return-window time above 8 min before batch dispatch
        const benchSavedMinutes = Math.max(0, round1(batchDispatch - p.input.arrivalMinute - 8));

        schedule.push({
          id: p.input.id,
          token: p.input.token,
          name: p.input.name,
          cohortId: p.cohortId,
          isRedFlag: false,
          arrivalMinute: p.input.arrivalMinute,
          dispatchMinute: batchDispatch,
          startMinute: patientStart,
          contactEndMinute: contactEnd,
          endMinute: patientEnd,
          waitMinutes,
          overdueMinutes,
          nurseId: nurseIdx + 1,
          batchId,
          batchSize: batchMembers.length,
          benchSavedMinutes,
        });
      });
      continue;
    }

    // 5. Otherwise serve any waiting non-batchable patient rather than idling
    const soloIdx = waiting.findIndex((p) => !COHORT_CONFIGS[p.cohortId].isBatchable);
    if (soloIdx !== -1) {
      const p = waiting.splice(soloIdx, 1)[0];
      const rec = makeSoloRecord(p, clock, nurseIdx);
      nurseFreeAt[nurseIdx] = rec.endMinute;
      schedule.push(rec);
      continue;
    }

    // 6. All waiting patients are in incomplete cohorts below ceiling and more arrivals remain:
    // advance this nurse cleanly to the next arrival OR earliest cohort ceiling hit.
    let nextCeilingTime = Infinity;
    for (const [cohortId, members] of groups.entries()) {
      const oldestArrival = Math.min(...members.map((m) => m.input.arrivalMinute));
      const ceilingAt = oldestArrival + COHORT_CONFIGS[cohortId].maxWaitCeilingMin;
      if (ceilingAt < nextCeilingTime) nextCeilingTime = ceilingAt;
    }
    const nextArrivalTime = remaining.length > 0 ? remaining[0].input.arrivalMinute : Infinity;
    const nextEvent = Math.min(nextCeilingTime, nextArrivalTime);
    nurseFreeAt[nurseIdx] = Number.isFinite(nextEvent) ? Math.max(clock + 1, nextEvent) : clock + 1;
  }

  return schedule;
}

export function runClinicSimulation(
  inputs: SimPatientInput[],
  numNurses = 2,
  shiftStartHour = 8
): SimComparisonResult {
  const safeNurses = Math.max(1, Math.min(4, Math.floor(numNurses)));

  const prepared: PreparedPatient[] = inputs.map((input) => {
    const decision = evaluateTriageRules({
      rawText: input.rawComplaint,
      language: input.language,
      englishSummary: input.englishSummary,
      patientName: input.name,
      ageYears: input.ageYears,
      ageMonths: input.ageMonths,
      isPregnant: input.isPregnant,
      isPostpartum: input.isPostpartum,
      symptoms: input.symptoms,
      durationHours: null,
      vitals: input.vitals,
      confidence: 0.92,
      extractionSource: 'deterministic-nlp',
      matchedPhrases: [],
    });

    return {
      input,
      cohortId: decision.lane,
      isRedFlag: decision.lane === 'red_flag',
    };
  });

  const fifoSchedule = simulateFifo(prepared, safeNurses);
  const emergencyFirstSchedule = simulateEmergencyFirstFifo(prepared, safeNurses);
  const clearlineSchedule = simulateClearline(prepared, safeNurses);

  const fifoMetrics = summarize(fifoSchedule, shiftStartHour);
  const emergencyFirstMetrics = summarize(emergencyFirstSchedule, shiftStartHour);
  const clearlineMetrics = summarize(clearlineSchedule, shiftStartHour);

  const medianWaitSavedMin = round1(fifoMetrics.medianWaitMin - clearlineMetrics.medianWaitMin);
  const medianWaitReductionPct =
    fifoMetrics.medianWaitMin > 0
      ? round1((medianWaitSavedMin / fifoMetrics.medianWaitMin) * 100)
      : 0;
  const redFlagWaitSavedMin = round1(
    fifoMetrics.redFlagMedianWaitMin - clearlineMetrics.redFlagMedianWaitMin
  );
  // Compute patient-hours saved ONCE from unrounded raw wait minutes (no double-rounding drift)
  const patientHoursReturned = round1(
    (fifoMetrics.rawTotalWaitMin - clearlineMetrics.rawTotalWaitMin) / 60
  );
  const offBenchHours = clearlineMetrics.offBenchHours;
  const makespanSavedMin = round1(fifoMetrics.makespanMin - clearlineMetrics.makespanMin);

  return {
    numNurses: safeNurses,
    shiftStartHour,
    fifo: {
      schedule: fifoSchedule,
      metrics: fifoMetrics,
    },
    emergencyFirstFifo: {
      schedule: emergencyFirstSchedule,
      metrics: emergencyFirstMetrics,
    },
    clearline: {
      schedule: clearlineSchedule,
      metrics: clearlineMetrics,
    },
    delta: {
      medianWaitSavedMin,
      medianWaitReductionPct,
      redFlagWaitSavedMin,
      patientHoursReturned,
      offBenchHours,
      makespanSavedMin,
    },
  };
}

export function formatShiftTime(minutesFromStart: number, shiftStartHour = 8): string {
  const totalMinutes = Math.round(shiftStartHour * 60 + minutesFromStart);
  const hours24 = Math.floor(totalMinutes / 60) % 24;
  const mins = totalMinutes % 60;
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(mins).padStart(2, '0')} ${period}`;
}
