import { describe, expect, it } from 'vitest';
import { runClinicSimulation, computeBatchDuration } from '../cohortScheduler';
import { LAGOS_PHC_MORNING_40 } from '../presets';

const result = runClinicSimulation(LAGOS_PHC_MORNING_40, 2, 8);

describe('runClinicSimulation(LAGOS_PHC_MORNING_40, 2 nurses, 8AM)', () => {
  it('schedules all 40 patients in both FIFO and Clearline', () => {
    expect(result.fifo.schedule).toHaveLength(40);
    expect(result.clearline.schedule).toHaveLength(40);
    expect(result.fifo.metrics.totalPatients).toBe(40);
    expect(result.clearline.metrics.totalPatients).toBe(40);
  });

  it('Clearline reduces median wait vs FIFO', () => {
    expect(result.clearline.metrics.medianWaitMin).toBeLessThan(result.fifo.metrics.medianWaitMin);
    expect(result.delta.medianWaitSavedMin).toBeGreaterThan(0);
    expect(result.delta.medianWaitReductionPct).toBeGreaterThan(0);
  });

  it('Clearline reduces Red-Flag median wait vs FIFO', () => {
    expect(result.fifo.metrics.redFlagCount).toBeGreaterThan(0);
    expect(result.clearline.metrics.redFlagMedianWaitMin).toBeLessThanOrEqual(
      result.fifo.metrics.redFlagMedianWaitMin
    );
    expect(result.delta.redFlagWaitSavedMin).toBeGreaterThan(0);
  });

  it('returns positive patient-hours to the community', () => {
    expect(result.delta.patientHoursReturned).toBeGreaterThan(0);
  });

  it('has zero starvation: every patient eventually seen in both arms', () => {
    for (const s of [...result.fifo.schedule, ...result.clearline.schedule]) {
      expect(s.endMinute).toBeGreaterThan(s.startMinute);
      expect(s.startMinute).toBeGreaterThanOrEqual(s.arrivalMinute);
      expect(s.waitMinutes).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(s.endMinute)).toBe(true);
    }
    // No starvation: Clearline's worst wait stays strictly below FIFO's worst wait
    const maxWait = Math.max(...result.clearline.schedule.map((s) => s.waitMinutes));
    const fifoMaxWait = Math.max(...result.fifo.schedule.map((s) => s.waitMinutes));
    expect(maxWait).toBeLessThan(fifoMaxWait);
  });

  it('dispatches real batches in Clearline arm', () => {
    expect(result.clearline.metrics.batchesDispatched).toBeGreaterThan(0);
    expect(result.fifo.metrics.batchesDispatched).toBe(0);
  });

  it('clears red flags first: Clearline red-flag waits are near zero', () => {
    const rfWaits = result.clearline.schedule.filter((s) => s.isRedFlag).map((s) => s.waitMinutes);
    // worst red-flag wait is bounded by a single nurse service interval, never a queue
    expect(Math.max(...rfWaits)).toBeLessThanOrEqual(20);
  });
});

describe('computeBatchDuration', () => {
  it('solo time for non-batchable cohorts', () => {
    expect(computeBatchDuration('general_consult', 5)).toBe(12);
  });
  it('batch = setup + per-patient*n + shared tail', () => {
    // malaria: 4 setup + 4*8 + 10 tail = 46
    expect(computeBatchDuration('malaria_rdt', 8)).toBeCloseTo(46);
  });
  it('single patient in batchable cohort uses solo time', () => {
    expect(computeBatchDuration('malaria_rdt', 1)).toBe(14);
  });
});

// eslint-disable-next-line no-console
console.log('SIM_METRICS ' + JSON.stringify({
  fifoMedianWait: result.fifo.metrics.medianWaitMin,
  clearlineMedianWait: result.clearline.metrics.medianWaitMin,
  fifoAvgWait: result.fifo.metrics.averageWaitMin,
  clearlineAvgWait: result.clearline.metrics.averageWaitMin,
  fifoP90: result.fifo.metrics.p90WaitMin,
  clearlineP90: result.clearline.metrics.p90WaitMin,
  fifoRedFlagMedian: result.fifo.metrics.redFlagMedianWaitMin,
  clearlineRedFlagMedian: result.clearline.metrics.redFlagMedianWaitMin,
  fifoRedFlagMax: result.fifo.metrics.redFlagMaxWaitMin,
  clearlineRedFlagMax: result.clearline.metrics.redFlagMaxWaitMin,
  fifoWaitHours: result.fifo.metrics.totalPatientWaitHours,
  clearlineWaitHours: result.clearline.metrics.totalPatientWaitHours,
  fifoMakespan: result.fifo.metrics.makespanMin,
  clearlineMakespan: result.clearline.metrics.makespanMin,
  fifoByNoon: result.fifo.metrics.completedByNoon,
  clearlineByNoon: result.clearline.metrics.completedByNoon,
  batchesDispatched: result.clearline.metrics.batchesDispatched,
  delta: result.delta,
}));
