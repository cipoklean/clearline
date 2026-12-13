import {
  CohortConfig,
  CohortId,
  FiredRule,
  IntakeExtraction,
  SymptomCode,
  TriageDecision,
  VitalSigns,
} from './types';

export const COHORT_CONFIGS: Record<CohortId, CohortConfig> = {
  red_flag: {
    id: 'red_flag',
    label: 'Red-Flag Priority',
    shortCode: 'RF',
    stationName: 'Emergency Bay 1',
    batchTarget: 1,
    maxWaitCeilingMin: 0,
    soloStationMin: 16,
    batchSetupMin: 0,
    batchPerPatientMin: 16,
    sharedIncubationTailMin: 0,
    incubationMin: 0,
    isBatchable: false,
    description: 'Immediate deterministic escalation to next free nurse.',
  },
  malaria_rdt: {
    id: 'malaria_rdt',
    label: 'Malaria RDT Batch',
    shortCode: 'M',
    stationName: 'Lab Desk 2',
    batchTarget: 8,
    maxWaitCeilingMin: 20,
    soloStationMin: 18,
    batchSetupMin: 4,
    batchPerPatientMin: 3,
    sharedIncubationTailMin: 15,
    incubationMin: 15,
    isBatchable: true,
    description: 'One 4-min tray setup, 3-min sample prick per patient, parallel 15-min cassette read.',
  },
  antenatal: {
    id: 'antenatal',
    label: 'Antenatal Vitals',
    shortCode: 'A',
    stationName: 'ANC Room 1',
    batchTarget: 6,
    maxWaitCeilingMin: 20,
    soloStationMin: 12,
    batchSetupMin: 3,
    batchPerPatientMin: 6,
    sharedIncubationTailMin: 0,
    incubationMin: 0,
    isBatchable: true,
    description: 'Shared BP cuff, scale, and dipstick bench with zero room turnover.',
  },
  chronic_refill: {
    id: 'chronic_refill',
    label: 'BP & Chronic Refills',
    shortCode: 'R',
    stationName: 'Refill Window',
    batchTarget: 6,
    maxWaitCeilingMin: 20,
    soloStationMin: 10,
    batchSetupMin: 3,
    batchPerPatientMin: 4,
    sharedIncubationTailMin: 0,
    incubationMin: 0,
    isBatchable: true,
    description: 'Batch folder pull, rapid BP/glucose check, and pharmacy refill stamp.',
  },
  immunization: {
    id: 'immunization',
    label: 'Immunization Cohort',
    shortCode: 'I',
    stationName: 'Cold-Chain Desk',
    batchTarget: 6,
    maxWaitCeilingMin: 20,
    soloStationMin: 11,
    batchSetupMin: 4,
    batchPerPatientMin: 4,
    sharedIncubationTailMin: 0,
    incubationMin: 0,
    isBatchable: true,
    description: 'Single multi-dose vial draw from cold chain with zero wasted doses.',
  },
  wound_dressing: {
    id: 'wound_dressing',
    label: 'Wound & Dressing',
    shortCode: 'W',
    stationName: 'Procedure Bay',
    batchTarget: 4,
    maxWaitCeilingMin: 20,
    soloStationMin: 13,
    batchSetupMin: 3,
    batchPerPatientMin: 8,
    sharedIncubationTailMin: 0,
    incubationMin: 0,
    isBatchable: true,
    description: 'Single sterile trolley preparation cleared across consecutive follow-ups.',
  },
  nurse_review: {
    id: 'nurse_review',
    label: 'Nurse Manual Review',
    shortCode: 'NR',
    stationName: 'Triage Desk',
    batchTarget: 1,
    maxWaitCeilingMin: 10,
    soloStationMin: 10,
    batchSetupMin: 0,
    batchPerPatientMin: 10,
    sharedIncubationTailMin: 0,
    incubationMin: 0,
    isBatchable: false,
    description: 'Fail-safe lane for unclear, conflicting, or invalid intake records.',
  },
  general_consult: {
    id: 'general_consult',
    label: 'General Consult',
    shortCode: 'G',
    stationName: 'Consult Room 2',
    batchTarget: 1,
    maxWaitCeilingMin: 15,
    soloStationMin: 12,
    batchSetupMin: 0,
    batchPerPatientMin: 12,
    sharedIncubationTailMin: 0,
    incubationMin: 0,
    isBatchable: false,
    description: 'Individual nurse or clinician consultation for non-batchable complaints.',
  },
};

const MATERNAL_DANGER_SIGNS: SymptomCode[] = [
  'vaginal_bleeding',
  'severe_headache',
  'blurred_vision',
  'swollen_face_hands',
  'reduced_fetal_movement',
  'severe_abdominal_pain',
];

const POSTPARTUM_DANGER_SIGNS: SymptomCode[] = [
  ...MATERNAL_DANGER_SIGNS,
  'heavy_bleeding',
  'unclear_bleeding',
  'fever',
  'high_fever',
  'convulsions',
];

const PEDIATRIC_IMCI_DANGER_SIGNS: SymptomCode[] = [
  'convulsions',
  'lethargy_unresponsive',
  'unable_to_feed_drink',
  'fast_labored_breathing',
  'cyanosis',
  'severe_dehydration',
];

const CARDIOPULMONARY_RED_FLAGS: SymptomCode[] = [
  'chest_pain',
  'shortness_of_breath',
  'fainting_collapse',
  'cyanosis',
  'shock_signs',
  'fast_labored_breathing',
];

const NEUROLOGICAL_RED_FLAGS: SymptomCode[] = [
  'convulsions',
  'altered_mental_state',
  'sudden_weakness_slurred_speech',
  'lethargy_unresponsive',
];

const TRAUMA_RED_FLAGS: SymptomCode[] = [
  'heavy_bleeding',
  'severe_burn',
  'high_risk_injury',
];

export function validateVitalSigns(vitals?: VitalSigns): string[] {
  if (!vitals) return [];
  const errors: string[] = [];
  if (vitals.tempC != null) {
    if (!Number.isFinite(vitals.tempC) || vitals.tempC < 25 || vitals.tempC > 45) {
      errors.push(`Temperature ${vitals.tempC}°C is outside plausible range (25–45°C) — recheck measurement.`);
    }
  }
  if (vitals.systolicBp != null) {
    if (!Number.isFinite(vitals.systolicBp) || vitals.systolicBp < 30 || vitals.systolicBp > 300) {
      errors.push(`Top BP ${vitals.systolicBp} mmHg is outside plausible range (30–300) — recheck measurement.`);
    }
  }
  if (vitals.diastolicBp != null) {
    if (!Number.isFinite(vitals.diastolicBp) || vitals.diastolicBp < 20 || vitals.diastolicBp > 200) {
      errors.push(`Bottom BP ${vitals.diastolicBp} mmHg is outside plausible range (20–200) — recheck measurement.`);
    }
  }
  if (
    vitals.systolicBp != null &&
    vitals.diastolicBp != null &&
    Number.isFinite(vitals.systolicBp) &&
    Number.isFinite(vitals.diastolicBp) &&
    vitals.systolicBp >= 30 &&
    vitals.systolicBp <= 300 &&
    vitals.diastolicBp >= 20 &&
    vitals.diastolicBp <= 200 &&
    vitals.diastolicBp >= vitals.systolicBp
  ) {
    errors.push(`Bottom BP (${vitals.diastolicBp}) cannot be higher than or equal to top BP (${vitals.systolicBp}) — recheck.`);
  }
  if (vitals.spo2 != null) {
    if (!Number.isFinite(vitals.spo2) || vitals.spo2 < 40 || vitals.spo2 > 100) {
      errors.push(`Oxygen ${vitals.spo2}% is outside plausible range (40–100%) — recheck measurement.`);
    }
  }
  if (vitals.pulseBpm != null) {
    if (!Number.isFinite(vitals.pulseBpm) || vitals.pulseBpm < 20 || vitals.pulseBpm > 260) {
      errors.push(`Pulse ${vitals.pulseBpm} bpm is outside plausible range (20–260) — recheck measurement.`);
    }
  }
  if (vitals.respRate != null) {
    if (!Number.isFinite(vitals.respRate) || vitals.respRate < 4 || vitals.respRate > 120) {
      errors.push(`Breaths/min ${vitals.respRate} is outside plausible range (4–120) — recheck measurement.`);
    }
  }
  return errors;
}

function hasAny(symptoms: SymptomCode[], targets: SymptomCode[]): SymptomCode[] {
  const set = new Set(symptoms);
  return targets.filter((t) => set.has(t));
}

function isYoungInfant(ageYears: number | null, ageMonths?: number | null): boolean {
  if (ageMonths != null && Number.isFinite(ageMonths)) {
    return ageMonths < 2;
  }
  return ageYears != null && Number.isFinite(ageYears) && ageYears < 2 / 12;
}

function formatAgeDisplay(ageYears: number | null, ageMonths?: number | null, ageDays?: number | null): string {
  if (ageDays != null && Number.isFinite(ageDays) && ageDays < 60) {
    return `${Math.round(ageDays)}d`;
  }
  if (ageMonths != null && Number.isFinite(ageMonths) && ageMonths < 24) {
    return `${Number(ageMonths.toFixed(1))}mo`;
  }
  return ageYears !== null ? `${ageYears}y` : 'unknown age';
}

export function evaluateTriageRules(extraction: IntakeExtraction): TriageDecision {
  const firedRules: FiredRule[] = [];
  const {
    symptoms,
    ambiguousSymptoms = [],
    ambiguityNote,
    isPregnant,
    isPostpartum = false,
    pregnancyConflict = false,
    subjectConflict = false,
    subjectNote,
    ageYears,
    ageMonths,
    ageDays,
    vitals,
    confidence,
  } = extraction;

  const youngInfant = isYoungInfant(ageYears, ageMonths);
  const invalidVitals = validateVitalSigns(vitals);

  // 1. Maternal & Postpartum danger signs (WHO / Nigerian PHC ANC & PNC standing orders)
  if (isPregnant || pregnancyConflict) {
    const maternalHits = hasAny(symptoms, [
      ...MATERNAL_DANGER_SIGNS,
      ...(pregnancyConflict ? (['unclear_bleeding'] as SymptomCode[]) : []),
    ]);
    if (maternalHits.length > 0) {
      firedRules.push({
        ruleId: 'RF-MAT-01',
        category: 'maternal',
        label: pregnancyConflict ? 'Maternal danger sign (pregnancy conflict)' : 'Maternal danger sign',
        reason: `${pregnancyConflict ? 'Conflicting pregnancy status' : 'Pregnant patient'} with ${maternalHits.join(', ').replace(/_/g, ' ')}.`,
      });
    }
  } else if (isPostpartum) {
    const ppHits = hasAny(symptoms, POSTPARTUM_DANGER_SIGNS);
    if (ppHits.length > 0) {
      firedRules.push({
        ruleId: 'RF-MAT-01',
        category: 'maternal',
        label: 'Postpartum danger sign',
        reason: `Recent delivery (<=6 wks) with ${ppHits.join(', ').replace(/_/g, ' ')}.`,
      });
    }
  }

  // 2. Pediatric & Young-Infant (<2 months) danger signs
  if (ageYears !== null && ageYears < 5) {
    const pedHits = hasAny(symptoms, PEDIATRIC_IMCI_DANGER_SIGNS);
    const hasHighFever =
      symptoms.includes('high_fever') || (symptoms.includes('fever') && ageYears < 1);
    const youngInfantTempDanger =
      youngInfant &&
      vitals?.tempC != null &&
      Number.isFinite(vitals.tempC) &&
      vitals.tempC >= 25 &&
      vitals.tempC <= 45 &&
      (vitals.tempC < 35.5 || vitals.tempC >= 37.5);

    if (pedHits.length > 0 || hasHighFever || youngInfantTempDanger) {
      const reasons = [
        ...pedHits.map((s) => s.replace(/_/g, ' ')),
        ...(hasHighFever
          ? [ageYears < 1 ? 'infant fever (<1 yr)' : 'high fever (<5 yrs)']
          : []),
        ...(youngInfantTempDanger && vitals?.tempC != null
          ? [
              vitals.tempC < 35.5
                ? `young-infant hypothermia (${vitals.tempC.toFixed(1)}°C <35.5°C)`
                : `young-infant fever (${vitals.tempC.toFixed(1)}°C >=37.5°C)`,
            ]
          : []),
      ];
      firedRules.push({
        ruleId: 'RF-PED-01',
        category: 'pediatric',
        label: youngInfant ? 'Young-infant (<2m) danger sign' : 'Child danger sign',
        reason: `Child age ${formatAgeDisplay(ageYears, ageMonths, ageDays)} with ${reasons.join(', ')}.`,
      });
    }
  }

  // 3. Acute cardiopulmonary distress & shock
  const cardioHits = hasAny(symptoms, CARDIOPULMONARY_RED_FLAGS);
  if (cardioHits.length > 0) {
    firedRules.push({
      ruleId: 'RF-CARD-01',
      category: 'cardiopulmonary',
      label: 'Cardiopulmonary / shock distress',
      reason: `Reported ${cardioHits.join(', ').replace(/_/g, ' ')}.`,
    });
  }

  // 4. Acute neurological deficit (cross-age — includes unresponsive/lethargic at any age)
  const neuroHits = hasAny(symptoms, NEUROLOGICAL_RED_FLAGS);
  if (neuroHits.length > 0) {
    firedRules.push({
      ruleId: 'RF-NEURO-01',
      category: 'neurological',
      label: 'Acute neurological sign',
      reason: `Reported ${neuroHits.join(', ').replace(/_/g, ' ')}.`,
    });
  }

  // 5. Active heavy bleeding, severe burn, or high-risk trauma
  const traumaHits = hasAny(symptoms, TRAUMA_RED_FLAGS);
  if (traumaHits.length > 0) {
    firedRules.push({
      ruleId: 'RF-TRAUMA-01',
      category: 'trauma',
      label: 'Acute hemorrhage, burn, or trauma',
      reason: `Reported ${traumaHits.join(', ').replace(/_/g, ' ')}.`,
    });
  }

  // 6. Independently evaluated, range-checked vital sign thresholds
  if (vitals) {
    const vitalReasons: string[] = [];

    if (vitals.tempC != null && Number.isFinite(vitals.tempC) && vitals.tempC >= 25 && vitals.tempC <= 45) {
      if (vitals.tempC >= 39.5) {
        vitalReasons.push(`Temp ${vitals.tempC.toFixed(1)}°C (>=39.5°C)`);
      } else if (vitals.tempC < 35.5) {
        vitalReasons.push(`Hypothermia ${vitals.tempC.toFixed(1)}°C (<35.5°C)`);
      } else if (youngInfant && vitals.tempC >= 37.5) {
        vitalReasons.push(`Young-infant Temp ${vitals.tempC.toFixed(1)}°C (>=37.5°C)`);
      }
    }

    const validSys =
      vitals.systolicBp != null &&
      Number.isFinite(vitals.systolicBp) &&
      vitals.systolicBp >= 30 &&
      vitals.systolicBp <= 300;
    const validDia =
      vitals.diastolicBp != null &&
      Number.isFinite(vitals.diastolicBp) &&
      vitals.diastolicBp >= 20 &&
      vitals.diastolicBp <= 200;

    if (validSys && vitals.systolicBp! >= 160) {
      vitalReasons.push(`Severe high systolic BP ${vitals.systolicBp} mmHg (>=160)`);
    } else if (validSys && vitals.systolicBp! < 90) {
      vitalReasons.push(`Hypotension systolic BP ${vitals.systolicBp} mmHg (<90)`);
    }

    if (validDia && vitals.diastolicBp! >= 110) {
      vitalReasons.push(`Severe high diastolic BP ${vitals.diastolicBp} mmHg (>=110)`);
    } else if (validDia && vitals.diastolicBp! < 50) {
      vitalReasons.push(`Low diastolic BP ${vitals.diastolicBp} mmHg (<50)`);
    }

    if (vitals.spo2 != null && Number.isFinite(vitals.spo2) && vitals.spo2 >= 40 && vitals.spo2 <= 100) {
      if (vitals.spo2 < 92) {
        vitalReasons.push(`SpO2 ${vitals.spo2}% (<92%)`);
      }
    }

    if (vitals.pulseBpm != null && Number.isFinite(vitals.pulseBpm) && vitals.pulseBpm >= 20 && vitals.pulseBpm <= 260) {
      const highPulse = ageYears != null && ageYears < 5 ? 160 : 120;
      const lowPulse = ageYears != null && ageYears < 5 ? 70 : 50;
      if (vitals.pulseBpm >= highPulse) {
        vitalReasons.push(`Tachycardia ${vitals.pulseBpm} bpm (>=${highPulse})`);
      } else if (vitals.pulseBpm < lowPulse) {
        vitalReasons.push(`Bradycardia ${vitals.pulseBpm} bpm (<${lowPulse})`);
      }
    }

    if (vitals.respRate != null && Number.isFinite(vitals.respRate) && vitals.respRate >= 4 && vitals.respRate <= 120) {
      const highRr = youngInfant ? 60 : ageYears != null && ageYears < 1 ? 50 : ageYears != null && ageYears < 5 ? 40 : 30;
      if (vitals.respRate >= highRr) {
        vitalReasons.push(`Tachypnea ${vitals.respRate}/min (>=${highRr})`);
      } else if (vitals.respRate < 10) {
        vitalReasons.push(`Bradypnea ${vitals.respRate}/min (<10)`);
      }
    }

    if (vitalReasons.length > 0) {
      firedRules.push({
        ruleId: 'RF-VITALS-01',
        category: 'vitals',
        label: 'Critical vital threshold',
        reason: vitalReasons.join('; '),
      });
    }
  }

  // Any deterministic red flag overrides batching immediately
  if (firedRules.length > 0) {
    if (subjectConflict) {
      firedRules.push({
        ruleId: 'FS-SUBJ-01',
        category: 'safety-fallback',
        label: 'Verify patient identity',
        reason:
          subjectNote ??
          'Multiple people referenced in complaint; verify whether the person with danger signs is present.',
      });
    }
    if (invalidVitals.length > 0) {
      firedRules.push({
        ruleId: 'FS-VITALS-01',
        category: 'safety-fallback',
        label: 'Invalid vital entry — recheck',
        reason: invalidVitals.join(' '),
      });
    }
    const cfg = COHORT_CONFIGS.red_flag;
    return {
      lane: 'red_flag',
      priority: 'immediate',
      firedRules,
      cohortLabel: cfg.label,
      stationName: cfg.stationName,
      rationale: `${firedRules.filter((r) => r.ruleId.startsWith('RF-')).length} warning rule(s) triggered. Bypasses routine groups for immediate nurse assessment.`,
      requiresNurseConfirmation: true,
    };
  }

  // Safety-fallback escalations to Nurse Manual Review (stay at Triage Desk — NEVER step out)
  const fallbackRules: FiredRule[] = [];

  if (invalidVitals.length > 0) {
    fallbackRules.push({
      ruleId: 'FS-VITALS-01',
      category: 'safety-fallback',
      label: 'Invalid vital reading — recheck',
      reason: invalidVitals.join(' '),
    });
  }

  if (ambiguousSymptoms.length > 0) {
    fallbackRules.push({
      ruleId: 'FS-AMBIG-01',
      category: 'safety-fallback',
      label: 'Unclear symptom phrasing — nurse check',
      reason:
        ambiguityNote ??
        `Ambiguous or double-negated mention of ${ambiguousSymptoms.join(', ').replace(/_/g, ' ')} — nurse must verify directly.`,
    });
  }

  if (pregnancyConflict) {
    fallbackRules.push({
      ruleId: 'FS-CONFLICT-01',
      category: 'safety-fallback',
      label: 'Conflicting pregnancy evidence',
      reason: 'Complaint mentions pregnancy while intake override is set to Not pregnant — nurse must verify.',
    });
  }

  if (subjectConflict) {
    fallbackRules.push({
      ruleId: 'FS-SUBJ-01',
      category: 'safety-fallback',
      label: 'Ambiguous patient subject',
      reason:
        subjectNote ??
        'Complaint references both another person and the speaker — nurse must confirm whom is checking in.',
    });
  }

  if (symptoms.includes('unclear_bleeding') || symptoms.includes('vaginal_bleeding')) {
    fallbackRules.push({
      ruleId: 'FS-BLEED-01',
      category: 'safety-fallback',
      label: 'Active bleeding — nurse assessment',
      reason: 'Bleeding of unclear origin or severity cannot enter a routine dressing group without nurse evaluation.',
    });
  }

  if (symptoms.includes('severe_dehydration')) {
    fallbackRules.push({
      ruleId: 'FS-DEHYD-01',
      category: 'safety-fallback',
      label: 'Dehydration signs — prompt review',
      reason: 'Signs of severe dehydration require direct nurse assessment rather than routine grouping.',
    });
  }

  if (confidence < 0.65 || symptoms.length === 0) {
    fallbackRules.push({
      ruleId: 'FS-CONF-01',
      category: 'safety-fallback',
      label: 'Unclear intake — nurse check',
      reason:
        symptoms.length === 0
          ? 'No affirmed clinical symptoms extracted; routed to nurse at Triage Desk.'
          : `Match clarity ${(confidence * 100).toFixed(0)}% is below 65% safety threshold.`,
    });
  }

  if (fallbackRules.length > 0) {
    const cfg = COHORT_CONFIGS.nurse_review;
    return {
      lane: 'nurse_review',
      priority: 'review',
      firedRules: fallbackRules,
      cohortLabel: cfg.label,
      stationName: cfg.stationName,
      rationale: 'Routed to Nurse Manual Review at Triage Desk — patient stays until nurse verifies.',
      requiresNurseConfirmation: true,
    };
  }

  // Routine deterministic group assignment
  const set = new Set(symptoms);

  if (set.has('immunization')) {
    const cfg = COHORT_CONFIGS.immunization;
    return {
      lane: 'immunization',
      priority: 'cohort',
      firedRules: [],
      cohortLabel: cfg.label,
      stationName: cfg.stationName,
      rationale: 'Routine immunization visit grouped to protect multi-dose cold-chain vials.',
      requiresNurseConfirmation: true,
    };
  }

  if (isPregnant || set.has('antenatal_visit')) {
    const cfg = COHORT_CONFIGS.antenatal;
    return {
      lane: 'antenatal',
      priority: 'cohort',
      firedRules: [],
      cohortLabel: cfg.label,
      stationName: cfg.stationName,
      rationale: 'Routine antenatal vitals with no maternal danger signs; grouped for ANC room.',
      requiresNurseConfirmation: true,
    };
  }

  if (set.has('malaria_check') || set.has('fever') || set.has('chills') || set.has('body_ache')) {
    const cfg = COHORT_CONFIGS.malaria_rdt;
    return {
      lane: 'malaria_rdt',
      priority: 'cohort',
      firedRules: [],
      cohortLabel: cfg.label,
      stationName: cfg.stationName,
      rationale: 'Uncomplicated febrile presentation suitable for parallel Malaria test group.',
      requiresNurseConfirmation: true,
    };
  }

  if (set.has('bp_check') || set.has('medication_refill') || set.has('sugar_check')) {
    const cfg = COHORT_CONFIGS.chronic_refill;
    return {
      lane: 'chronic_refill',
      priority: 'cohort',
      firedRules: [],
      cohortLabel: cfg.label,
      stationName: cfg.stationName,
      rationale: 'Routine BP/glucose check or chronic medication refill grouped at Refill Window.',
      requiresNurseConfirmation: true,
    };
  }

  if (set.has('wound_dressing')) {
    const cfg = COHORT_CONFIGS.wound_dressing;
    return {
      lane: 'wound_dressing',
      priority: 'cohort',
      firedRules: [],
      cohortLabel: cfg.label,
      stationName: cfg.stationName,
      rationale: 'Routine follow-up dressing grouped on a shared sterile tray.',
      requiresNurseConfirmation: true,
    };
  }

  const cfg = COHORT_CONFIGS.general_consult;
  return {
    lane: 'general_consult',
    priority: 'standard',
    firedRules: [],
    cohortLabel: cfg.label,
    stationName: cfg.stationName,
    rationale: 'Non-urgent complaint outside standard group protocols; queued for individual consult.',
    requiresNurseConfirmation: true,
  };
}
