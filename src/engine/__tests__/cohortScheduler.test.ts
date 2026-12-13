import { describe, expect, it } from 'vitest';
import { runClinicSimulation, computeBatchDuration } from '../cohortScheduler';
import { LAGOS_PHC_MORNING_40 } from '../presets';
import { SimPatientInput } from '../types';

const result = runClinicSimulation(LAGOS_PHC_MORNING_40, 2, 8);

describe('runClinicSimulation(LAGOS_PHC_MORNING_40, 2 nurses, 8AM)', () => {
  it('schedules all 40 patients across FIFO, Emergency-First FIFO, and Clearline', () => {
    expect(result.fifo.schedule).toHaveLength(40);
    expect(result.emergencyFirstFifo.schedule).toHaveLength(40);
    expect(result.clearline.schedule).toHaveLength(40);
    expect(result.fifo.metrics.totalPatients).toBe(40);
    expect(result.emergencyFirstFifo.metrics.totalPatients).toBe(40);
    expect(result.clearline.metrics.totalPatients).toBe(40);
  });

  it('Clearline reduces median wait vs both FIFO and Emergency-First FIFO', () => {
    expect(result.clearline.metrics.medianWaitMin).toBeLessThan(result.fifo.metrics.medianWaitMin);
    expect(result.clearline.metrics.medianWaitMin).toBeLessThan(result.emergencyFirstFifo.metrics.medianWaitMin);
    expect(result.delta.medianWaitSavedMin).toBeGreaterThan(0);
    expect(result.delta.medianWaitReductionPct).toBeGreaterThan(0);
  });

  it('Clearline reduces Red-Flag median wait vs FIFO and clears all 40 by noon', () => {
    expect(result.fifo.metrics.redFlagCount).toBe(3);
    expect(result.clearline.metrics.redFlagMedianWaitMin).toBeLessThan(result.fifo.metrics.redFlagMedianWaitMin);
    expect(result.clearline.metrics.completedByNoon).toBe(40);
    expect(result.fifo.metrics.completedByNoon).toBeLessThan(40);
  });

  it('computes patientHoursReturned once from unrounded raw wait totals and separates offBenchHours', () => {
    const expectedHours =
      Math.round(((result.fifo.metrics.rawTotalWaitMin - result.clearline.metrics.rawTotalWaitMin) / 60) * 10) / 10;
    expect(result.delta.patientHoursReturned).toBe(expectedHours);
    expect(result.delta.offBenchHours).toBe(result.clearline.metrics.offBenchHours);
    expect(result.delta.offBenchHours).toBeGreaterThan(0);
    expect(result.delta.offBenchHours).not.toBe(result.delta.patientHoursReturned);
  });

  it('enforces arrival <= dispatch <= start < contactEnd <= end and zero negative waits across all 3 arms', () => {
    for (const s of [
      ...result.fifo.schedule,
      ...result.emergencyFirstFifo.schedule,
      ...result.clearline.schedule,
    ]) {
      expect(s.dispatchMinute).toBeGreaterThanOrEqual(s.arrivalMinute);
      expect(s.startMinute).toBeGreaterThanOrEqual(s.dispatchMinute);
      expect(s.contactEndMinute).toBeGreaterThan(s.startMinute);
      expect(s.endMinute).toBeGreaterThanOrEqual(s.contactEndMinute);
      expect(s.waitMinutes).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(s.endMinute)).toBe(true);
    }
    expect(result.clearline.metrics.maxWaitMin).toBeLessThan(result.fifo.metrics.maxWaitMin);
  });

  it('gives every batched Malaria RDT patient a full 15-min cassette incubation window with zero clipping', () => {
    const rdtPatients = result.clearline.schedule.filter((s) => s.cohortId === 'malaria_rdt');
    expect(rdtPatients.length).toBeGreaterThan(0);
    for (const s of rdtPatients) {
      expect(s.endMinute - s.contactEndMinute).toBeCloseTo(15, 5);
    }
  });

  it('maintains monotonic clock on simultaneous and late first arrivals (regression for -30 min wait)', () => {
    const simultaneous: SimPatientInput[] = [
      {
        id: 'r1',
        token: 'R1',
        name: 'Emergency 1',
        ageYears: 52,
        isPregnant: false,
        language: 'en',
        rawComplaint: 'chest pain',
        englishSummary: 'chest pain',
        symptoms: ['chest_pain'],
        arrivalMinute: 30,
      },
      {
        id: 'r2',
        token: 'R2',
        name: 'Emergency 2',
        ageYears: 48,
        isPregnant: false,
        language: 'en',
        rawComplaint: 'chest pain',
        englishSummary: 'chest pain',
        symptoms: ['chest_pain'],
        arrivalMinute: 30,
      },
    ];
    const sim = runClinicSimulation(simultaneous, 2, 8);
    for (const s of [...sim.fifo.schedule, ...sim.emergencyFirstFifo.schedule, ...sim.clearline.schedule]) {
      expect(s.startMinute).toBe(30);
      expect(s.waitMinutes).toBe(0);
      expect(s.endMinute).toBe(46);
    }
  });

  it('derives completedByNoon dynamically from shiftStartHour', () => {
    const lateStart = runClinicSimulation(LAGOS_PHC_MORNING_40, 2, 10);
    // Starting at 10 AM leaves only 120 min until noon, so fewer complete by noon than starting at 8 AM
    expect(lateStart.clearline.metrics.completedByNoon).toBeLessThan(result.clearline.metrics.completedByNoon);
  });

  it('dispatches real batches in Clearline arm and zero in FIFO arms', () => {
    expect(result.clearline.metrics.batchesDispatched).toBeGreaterThan(0);
    expect(result.fifo.metrics.batchesDispatched).toBe(0);
    expect(result.emergencyFirstFifo.metrics.batchesDispatched).toBe(0);
  });
});

describe('computeBatchDuration', () => {
  it('solo time for non-batchable cohorts', () => {
    expect(computeBatchDuration('general_consult', 5)).toBe(12);
  });
  it('batch = setup + per-patient*n + shared 15-min incubation tail', () => {
    // malaria: 4 setup + 3*8 + 15 incubation tail = 43
    expect(computeBatchDuration('malaria_rdt', 8)).toBeCloseTo(43);
  });
  it('single patient in batchable cohort uses solo station time (18m for RDT)', () => {
    expect(computeBatchDuration('malaria_rdt', 1)).toBe(18);
  });
});
