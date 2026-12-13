import { describe, expect, it } from 'vitest';
import { evaluateTriageRules } from '../triageRules';
import { IntakeExtraction, SymptomCode, VitalSigns } from '../types';

function extraction(overrides: Partial<IntakeExtraction> = {}): IntakeExtraction {
  return {
    rawText: 'test complaint',
    language: 'en',
    englishSummary: 'test',
    patientName: 'Test Patient',
    ageYears: 30,
    isPregnant: false,
    symptoms: ['cough_mild'] as SymptomCode[],
    durationHours: null,
    vitals: undefined,
    confidence: 0.9,
    extractionSource: 'deterministic-nlp',
    matchedPhrases: [],
    ...overrides,
  };
}

describe('evaluateTriageRules — deterministic red-flag rules', () => {
  it('RF-MAT-01 fires for pregnant patient with maternal danger signs', () => {
    const d = evaluateTriageRules(extraction({ isPregnant: true, symptoms: ['severe_headache', 'blurred_vision'] }));
    expect(d.lane).toBe('red_flag');
    expect(d.priority).toBe('immediate');
    expect(d.firedRules.map((r) => r.ruleId)).toContain('RF-MAT-01');
    expect(d.requiresNurseConfirmation).toBe(true);
  });

  it('RF-MAT-01 fires for pregnant vaginal bleeding', () => {
    const d = evaluateTriageRules(extraction({ isPregnant: true, symptoms: ['vaginal_bleeding'] }));
    expect(d.lane).toBe('red_flag');
    expect(d.firedRules[0].ruleId).toBe('RF-MAT-01');
  });

  it('RF-MAT-01 fires for postpartum severe headache or bleeding', () => {
    const d = evaluateTriageRules(extraction({ isPostpartum: true, symptoms: ['severe_headache'] }));
    expect(d.lane).toBe('red_flag');
    expect(d.firedRules.map((r) => r.ruleId)).toContain('RF-MAT-01');
  });

  it('RF-MAT-01 fires conservatively when pregnancyConflict + bleeding occur', () => {
    const d = evaluateTriageRules(
      extraction({ isPregnant: false, pregnancyConflict: true, symptoms: ['vaginal_bleeding'] })
    );
    expect(d.lane).toBe('red_flag');
    expect(d.firedRules.map((r) => r.ruleId)).toContain('RF-MAT-01');
  });

  it('RF-MAT-01 does NOT fire for non-pregnant, non-postpartum patient with severe_headache alone', () => {
    const d = evaluateTriageRules(extraction({ isPregnant: false, isPostpartum: false, symptoms: ['severe_headache'] }));
    expect(d.lane).not.toBe('red_flag');
    expect(d.firedRules.map((r) => r.ruleId)).not.toContain('RF-MAT-01');
  });

  it('RF-PED-01 fires for under-5 child with IMCI danger sign', () => {
    const d = evaluateTriageRules(extraction({ ageYears: 2, symptoms: ['unable_to_feed_drink', 'high_fever'] }));
    expect(d.lane).toBe('red_flag');
    expect(d.firedRules.map((r) => r.ruleId)).toContain('RF-PED-01');
  });

  it('RF-PED-01 fires for under-5 with convulsions', () => {
    const d = evaluateTriageRules(extraction({ ageYears: 3, symptoms: ['convulsions'] }));
    expect(d.firedRules.map((r) => r.ruleId)).toContain('RF-PED-01');
  });

  it('RF-PED-01 fires for infant (<1yr) with ordinary fever', () => {
    const d = evaluateTriageRules(extraction({ ageYears: 0.5, ageMonths: 6, symptoms: ['fever'] }));
    expect(d.firedRules.map((r) => r.ruleId)).toContain('RF-PED-01');
  });

  it('RF-PED-01 and RF-VITALS-01 fire for newborn (<2m) at 35.4°C even when presenting for vaccine', () => {
    const d = evaluateTriageRules(
      extraction({ ageYears: 0.04, ageMonths: 0.5, symptoms: ['immunization'], vitals: { tempC: 35.4 } })
    );
    expect(d.lane).toBe('red_flag');
    expect(d.firedRules.map((r) => r.ruleId)).toContain('RF-PED-01');
    expect(d.firedRules.map((r) => r.ruleId)).toContain('RF-VITALS-01');
  });

  it('RF-PED-01 does NOT fire for a 6-year-old with ordinary fever', () => {
    const d = evaluateTriageRules(extraction({ ageYears: 6, symptoms: ['fever', 'malaria_check'] }));
    expect(d.firedRules.map((r) => r.ruleId)).not.toContain('RF-PED-01');
    expect(d.lane).toBe('malaria_rdt');
  });

  it('RF-CARD-01 fires for chest pain / shortness of breath / cyanosis / shock', () => {
    for (const s of ['chest_pain', 'shortness_of_breath', 'fainting_collapse', 'cyanosis', 'shock_signs'] as SymptomCode[]) {
      const d = evaluateTriageRules(extraction({ symptoms: [s] }));
      expect(d.lane).toBe('red_flag');
      expect(d.firedRules.map((r) => r.ruleId)).toContain('RF-CARD-01');
    }
  });

  it('RF-NEURO-01 fires for unresponsiveness at ANY age (including 5-year-old and adult)', () => {
    const child5 = evaluateTriageRules(extraction({ ageYears: 5, symptoms: ['lethargy_unresponsive'] }));
    expect(child5.lane).toBe('red_flag');
    expect(child5.firedRules.map((r) => r.ruleId)).toContain('RF-NEURO-01');

    const adult = evaluateTriageRules(extraction({ ageYears: 45, symptoms: ['altered_mental_state'] }));
    expect(adult.lane).toBe('red_flag');
    expect(adult.firedRules.map((r) => r.ruleId)).toContain('RF-NEURO-01');
  });

  it('RF-NEURO-01 fires for slurred speech and adult convulsions', () => {
    const d1 = evaluateTriageRules(extraction({ symptoms: ['sudden_weakness_slurred_speech'] }));
    expect(d1.firedRules.map((r) => r.ruleId)).toContain('RF-NEURO-01');
    const d2 = evaluateTriageRules(extraction({ ageYears: 40, symptoms: ['convulsions'] }));
    expect(d2.firedRules.map((r) => r.ruleId)).toContain('RF-NEURO-01');
  });

  it('RF-TRAUMA-01 fires for heavy bleeding, severe burn, or high-risk injury', () => {
    for (const s of ['heavy_bleeding', 'severe_burn', 'high_risk_injury'] as SymptomCode[]) {
      const d = evaluateTriageRules(extraction({ symptoms: [s] }));
      expect(d.lane).toBe('red_flag');
      expect(d.firedRules.map((r) => r.ruleId)).toContain('RF-TRAUMA-01');
    }
  });

  it('RF-VITALS-01 evaluates systolic, diastolic, temp, SpO2, pulse, and resp rate independently', () => {
    const cases: VitalSigns[] = [
      { tempC: 40.1 },
      { tempC: 35.2 },
      { systolicBp: 180 }, // lone systolic without diastolic!
      { diastolicBp: 112 }, // lone diastolic
      { systolicBp: 70, diastolicBp: 40 }, // hypotension / shock
      { spo2: 89 },
      { pulseBpm: 132 },
      { respRate: 34 },
    ];
    for (const vitals of cases) {
      const d = evaluateTriageRules(extraction({ symptoms: ['bp_check'], vitals }));
      expect(d.lane).toBe('red_flag');
      expect(d.firedRules.map((r) => r.ruleId)).toContain('RF-VITALS-01');
    }
  });

  it('RF-VITALS-01 does NOT fire for borderline-normal vitals', () => {
    const d = evaluateTriageRules(
      extraction({
        symptoms: ['fever', 'malaria_check'],
        vitals: { tempC: 38.2, systolicBp: 128, diastolicBp: 84, spo2: 97, pulseBpm: 88, respRate: 18 },
      })
    );
    expect(d.firedRules.map((r) => r.ruleId)).not.toContain('RF-VITALS-01');
    expect(d.lane).toBe('malaria_rdt');
  });
});

describe('evaluateTriageRules — safety fallbacks (never enter routine cohorts)', () => {
  it('routes empty symptom parse to nurse_review (FS-CONF-01)', () => {
    const d = evaluateTriageRules(extraction({ symptoms: [], confidence: 0.9 }));
    expect(d.lane).toBe('nurse_review');
    expect(d.priority).toBe('review');
    expect(d.firedRules[0].ruleId).toBe('FS-CONF-01');
  });

  it('routes confidence below 0.65 to nurse_review even with symptoms', () => {
    const d = evaluateTriageRules(extraction({ symptoms: ['fever', 'malaria_check'], confidence: 0.42 }));
    expect(d.lane).toBe('nurse_review');
    expect(d.firedRules[0].ruleId).toBe('FS-CONF-01');
  });

  it('routes unclear_bleeding to nurse_review (FS-BLEED-01), never wound_dressing', () => {
    const d = evaluateTriageRules(extraction({ symptoms: ['unclear_bleeding'], confidence: 0.84 }));
    expect(d.lane).toBe('nurse_review');
    expect(d.firedRules.map((r) => r.ruleId)).toContain('FS-BLEED-01');
  });

  it('routes pregnancyConflict without danger signs to nurse_review (FS-CONFLICT-01)', () => {
    const d = evaluateTriageRules(
      extraction({ isPregnant: false, pregnancyConflict: true, symptoms: ['bp_check'], confidence: 0.84 })
    );
    expect(d.lane).toBe('nurse_review');
    expect(d.firedRules.map((r) => r.ruleId)).toContain('FS-CONFLICT-01');
  });

  it('routes subjectConflict without danger signs to nurse_review (FS-SUBJ-01)', () => {
    const d = evaluateTriageRules(
      extraction({ subjectConflict: true, symptoms: ['medication_refill'], confidence: 0.84 })
    );
    expect(d.lane).toBe('nurse_review');
    expect(d.firedRules.map((r) => r.ruleId)).toContain('FS-SUBJ-01');
  });

  it('flags out-of-range invalid vitals (temp 99°C, systolic 400) via FS-VITALS-01 instead of silently ignoring them', () => {
    const d1 = evaluateTriageRules(extraction({ symptoms: ['bp_check', 'medication_refill'], vitals: { tempC: 99 } }));
    expect(d1.lane).toBe('nurse_review');
    expect(d1.firedRules.map((r) => r.ruleId)).toContain('FS-VITALS-01');

    const d2 = evaluateTriageRules(extraction({ symptoms: ['bp_check', 'medication_refill'], vitals: { systolicBp: 400 } }));
    expect(d2.lane).toBe('nurse_review');
    expect(d2.firedRules.map((r) => r.ruleId)).toContain('FS-VITALS-01');

    // Valid critical diastolic 20 still fires RF-VITALS-01 while flagging invalid systolic 400
    const d3 = evaluateTriageRules(
      extraction({ symptoms: ['bp_check', 'medication_refill'], vitals: { systolicBp: 400, diastolicBp: 20 } })
    );
    expect(d3.lane).toBe('red_flag');
    expect(d3.firedRules.map((r) => r.ruleId)).toEqual(expect.arrayContaining(['RF-VITALS-01', 'FS-VITALS-01']));
  });
});

describe('evaluateTriageRules — routine cohort assignment', () => {
  const cases: Array<[string, Partial<IntakeExtraction>, string]> = [
    ['malaria_rdt', { symptoms: ['fever', 'chills', 'malaria_check'] }, 'malaria_rdt'],
    ['antenatal (pregnant, no danger signs)', { isPregnant: true, symptoms: ['antenatal_visit'] }, 'antenatal'],
    ['antenatal (antenatal_visit code)', { symptoms: ['antenatal_visit'] }, 'antenatal'],
    ['chronic_refill (bp_check)', { symptoms: ['bp_check'] }, 'chronic_refill'],
    ['chronic_refill (medication_refill)', { symptoms: ['medication_refill'] }, 'chronic_refill'],
    ['chronic_refill (sugar_check)', { symptoms: ['sugar_check'] }, 'chronic_refill'],
    ['immunization', { symptoms: ['immunization'] }, 'immunization'],
    ['wound_dressing', { symptoms: ['wound_dressing'] }, 'wound_dressing'],
    ['general_consult', { symptoms: ['cough_mild', 'rash_mild'] }, 'general_consult'],
  ];

  for (const [name, overrides, expectedLane] of cases) {
    it(`routes ${name} correctly`, () => {
      const d = evaluateTriageRules(extraction(overrides));
      expect(d.lane).toBe(expectedLane);
      expect(d.firedRules.filter((r) => r.ruleId.startsWith('RF-'))).toHaveLength(0);
    });
  }

  it('immunization takes precedence over routine fever codes in older children', () => {
    const d = evaluateTriageRules(extraction({ ageYears: 6, symptoms: ['immunization', 'fever'] }));
    expect(d.lane).toBe('immunization');
  });
});
