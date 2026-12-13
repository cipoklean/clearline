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

function summarize(schedule: SimScheduledPatient[], shiftNoonMinute = 240): SimSummaryMetrics {
  const waits = schedule.map((s) => s.waitMinutes);
  const redFlags = schedule.filter((s) => s.isRedFlag);
  const rfWaits = redFlags.map((s) => s.waitMinutes);
  const totalWaitMin = waits.reduce((acc, w) => acc + w, 0);
  const makespanMin = schedule.reduce((acc, s) => Math.max(acc, s.endMinute), 0);
  const batchIds = new Set(schedule.map((s) => s.batchId).filter(Boolean));

  return {
    totalPatients: schedule.length,
    medianWaitMin: round1(median(waits)),
    averageWaitMin: round1(waits.length ? totalWaitMin / waits.length : 0),
    p90WaitMin: round1(percentile(waits, 90)),
    redFlagCount: redFlags.length,
    redFlagMedianWaitMin: round1(median(rfWaits)),
    redFlagMaxWaitMin: round1(rfWaits.length ? Math.max(...rfWaits) : 0),
    totalPatientWaitHours: round1(totalWaitMin / 60),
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
    const serviceTime = COHORT_CONFIGS[p.cohortId].soloStationMin;
    const endMinute = round1(startMinute + serviceTime);
    nurseFreeAt[bestNurse] = endMinute;

    schedule.push({
      id: p.input.id,
      token: p.input.token,
      name: p.input.name,
      cohortId: p.cohortId,
      isRedFlag: p.isRedFlag,
      arrivalMinute: p.input.arrivalMinute,
      startMinute: round1(startMinute),
      endMinute,
      waitMinutes: round1(startMinute - p.input.arrivalMinute),
      nurseId: bestNurse + 1,
      batchId: null,
      batchSize: 1,
      benchSavedMinutes: 0,
    });
  }

  return schedule;
}

function simulateClearline(patients: PreparedPatient[], numNurses: number): SimScheduledPatient[] {
  const remaining = [...patients].sort((a, b) => a.input.arrivalMinute - b.input.arrivalMinute);
  const waiting: PreparedPatient[] = [];
  const nurseFreeAt = new Array<number>(numNurses).fill(0);
  const schedule: SimScheduledPatient[] = [];
  let batchSeq = 1;

  while (remaining.length > 0 || waiting.length > 0) {
    // Pick the nurse who becomes free earliest
    let nurseIdx = 0;
    for (let i = 1; i < numNurses; i++) {
      if (nurseFreeAt[i] < nurseFreeAt[nurseIdx]) nurseIdx = i;
    }
    let now = nurseFreeAt[nurseIdx];

    // If nobody is currently waiting, advance clock to next arrival
    if (waiting.length === 0 && remaining.length > 0 && remaining[0].input.arrivalMinute > now) {
      now = remaining[0].input.arrivalMinute;
      nurseFreeAt[nurseIdx] = now;
    }

    // Pull in all patients who have arrived by `now`
    while (remaining.length > 0 && remaining[0].input.arrivalMinute <= now) {
      waiting.push(remaining.shift()!);
    }

    if (waiting.length === 0) break;

    // 1. Preemptive Priority 0: Deterministic Red-Flag patients ALWAYS go first
    const rfIndex = waiting.findIndex((p) => p.cohortId === 'red_flag');
    if (rfIndex !== -1) {
      const p = waiting.splice(rfIndex, 1)[0];
      const dur = COHORT_CONFIGS.red_flag.soloStationMin;
      const end = round1(now + dur);
      nurseFreeAt[nurseIdx] = end;
      schedule.push({
        id: p.input.id,
        token: p.input.token,
        name: p.input.name,
        cohortId: p.cohortId,
        isRedFlag: true,
        arrivalMinute: p.input.arrivalMinute,
        startMinute: round1(now),
        endMinute: end,
        waitMinutes: round1(now - p.input.arrivalMinute),
        nurseId: nurseIdx + 1,
        batchId: null,
        batchSize: 1,
        benchSavedMinutes: 0,
      });
      continue;
    }

    // 2. Nurse Manual Review safety-fallback lane (never wait longer than 10 min)
    const nrIndex = waiting.findIndex(
      (p) => p.cohortId === 'nurse_review' && now - p.input.arrivalMinute >= COHORT_CONFIGS.nurse_review.maxWaitCeilingMin
    );
    if (nrIndex !== -1) {
      const p = waiting.splice(nrIndex, 1)[0];
      const dur = COHORT_CONFIGS.nurse_review.soloStationMin;
      const end = round1(now + dur);
      nurseFreeAt[nurseIdx] = end;
      schedule.push({
        id: p.input.id,
        token: p.input.token,
        name: p.input.name,
        cohortId: p.cohortId,
        isRedFlag: false,
        arrivalMinute: p.input.arrivalMinute,
        startMinute: round1(now),
        endMinute: end,
        waitMinutes: round1(now - p.input.arrivalMinute),
        nurseId: nurseIdx + 1,
        batchId: null,
        batchSize: 1,
        benchSavedMinutes: 0,
      });
      continue;
    }

    // 3. Evaluate batchable cohorts: ready if size >= batchTarget OR oldest waited >= maxWaitCeilingMin OR no more arrivals remain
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
      const oldestWait = now - oldestArrival;
      const hitTarget = members.length >= cfg.batchTarget;
      const hitCeiling = oldestWait >= cfg.maxWaitCeilingMin;
      const rushEnded = remaining.length === 0;

      if (hitTarget || hitCeiling || rushEnded) {
        // Prefer full batches first, then urgent aging cohorts
        const score = (hitTarget ? 100 : 0) + members.length * 8 + oldestWait;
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

      const batchDuration = computeBatchDuration(chosenCohort, batchMembers.length);
      const batchId = `${cfg.shortCode}-B${String(batchSeq++).padStart(2, '0')}`;
      const batchEnd = round1(now + batchDuration);
      nurseFreeAt[nurseIdx] = batchEnd;

      // Patients in a batch are seen progressively across the batch session
      batchMembers.forEach((p, idx) => {
        const patientStart = round1(now + cfg.batchSetupMin + idx * cfg.batchPerPatientMin);
        const patientEnd = Math.min(batchEnd, round1(patientStart + cfg.batchPerPatientMin + cfg.sharedIncubationTailMin));
        const waitMinutes = round1(patientStart - p.input.arrivalMinute);
        // With return-window pass, wait above 8 min before batch opens is spent off the clinic bench
        const benchSavedMinutes = Math.max(0, round1(now - p.input.arrivalMinute - 8));

        schedule.push({
          id: p.input.id,
          token: p.input.token,
          name: p.input.name,
          cohortId: p.cohortId,
          isRedFlag: false,
          arrivalMinute: p.input.arrivalMinute,
          startMinute: patientStart,
          endMinute: patientEnd,
          waitMinutes,
          nurseId: nurseIdx + 1,
          batchId,
          batchSize: batchMembers.length,
          benchSavedMinutes,
        });
      });
      continue;
    }

    // 4. Otherwise serve any waiting general consult / nurse review rather than idling
    const soloIdx = waiting.findIndex((p) => !COHORT_CONFIGS[p.cohortId].isBatchable);
    if (soloIdx !== -1) {
      const p = waiting.splice(soloIdx, 1)[0];
      const dur = COHORT_CONFIGS[p.cohortId].soloStationMin;
      const end = round1(now + dur);
      nurseFreeAt[nurseIdx] = end;
      schedule.push({
        id: p.input.id,
        token: p.input.token,
        name: p.input.name,
        cohortId: p.cohortId,
        isRedFlag: false,
        arrivalMinute: p.input.arrivalMinute,
        startMinute: round1(now),
        endMinute: end,
        waitMinutes: round1(now - p.input.arrivalMinute),
        nurseId: nurseIdx + 1,
        batchId: null,
        batchSize: 1,
        benchSavedMinutes: 0,
      });
      continue;
    }

    // 5. All waiting patients are in incomplete cohorts below aging ceiling and more arrivals are coming:
    // advance this nurse briefly to the next arrival OR earliest cohort ceiling hit (at most a few minutes)
    let nextCeilingTime = Infinity;
    for (const [cohortId, members] of groups.entries()) {
      const oldestArrival = Math.min(...members.map((m) => m.input.arrivalMinute));
      const ceilingAt = oldestArrival + COHORT_CONFIGS[cohortId].maxWaitCeilingMin;
      if (ceilingAt < nextCeilingTime) nextCeilingTime = ceilingAt;
    }
    const nextArrivalTime = remaining.length > 0 ? remaining[0].input.arrivalMinute : Infinity;
    const nextEvent = Math.min(nextCeilingTime, nextArrivalTime);
    nurseFreeAt[nurseIdx] = Number.isFinite(nextEvent) ? Math.max(now + 1, nextEvent) : now + 1;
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
      isPregnant: input.isPregnant,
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
  const clearlineSchedule = simulateClearline(prepared, safeNurses);

  const fifoMetrics = summarize(fifoSchedule);
  const clearlineMetrics = summarize(clearlineSchedule);

  const medianWaitSavedMin = round1(fifoMetrics.medianWaitMin - clearlineMetrics.medianWaitMin);
  const medianWaitReductionPct =
    fifoMetrics.medianWaitMin > 0
      ? round1((medianWaitSavedMin / fifoMetrics.medianWaitMin) * 100)
      : 0;
  const redFlagWaitSavedMin = round1(
    fifoMetrics.redFlagMedianWaitMin - clearlineMetrics.redFlagMedianWaitMin
  );
  const patientHoursReturned = round1(
    fifoMetrics.totalPatientWaitHours - clearlineMetrics.totalPatientWaitHours
  );
  const makespanSavedMin = round1(fifoMetrics.makespanMin - clearlineMetrics.makespanMin);

  return {
    numNurses: safeNurses,
    shiftStartHour,
    fifo: {
      schedule: fifoSchedule,
      metrics: fifoMetrics,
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
