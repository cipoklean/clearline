import {
  CohortConfig,
  CohortId,
  FiredRule,
  IntakeExtraction,
  SymptomCode,
  TriageDecision,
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
    soloStationMin: 14,
    batchSetupMin: 4,
    batchPerPatientMin: 4,
    sharedIncubationTailMin: 10,
    isBatchable: true,
    description: 'One tray setup, rhythmic prick-and-drop, parallel 15-min cassette read.',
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
    isBatchable: false,
    description: 'Fail-safe lane for low-confidence or ambiguous intake records.',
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

const PEDIATRIC_IMCI_DANGER_SIGNS: SymptomCode[] = [
  'convulsions',
  'lethargy_unresponsive',
  'unable_to_feed_drink',
  'fast_labored_breathing',
];

const CARDIOPULMONARY_RED_FLAGS: SymptomCode[] = [
  'chest_pain',
  'shortness_of_breath',
  'fainting_collapse',
];

const NEUROLOGICAL_RED_FLAGS: SymptomCode[] = [
  'convulsions',
  'altered_mental_state',
  'sudden_weakness_slurred_speech',
];

const TRAUMA_RED_FLAGS: SymptomCode[] = ['heavy_bleeding', 'severe_burn'];

function hasAny(symptoms: SymptomCode[], targets: SymptomCode[]): SymptomCode[] {
  const set = new Set(symptoms);
  return targets.filter((t) => set.has(t));
}

export function evaluateTriageRules(extraction: IntakeExtraction): TriageDecision {
  const firedRules: FiredRule[] = [];
  const { symptoms, isPregnant, ageYears, vitals, confidence } = extraction;

  // 1. Maternal danger signs (WHO / Nigerian PHC ANC standing orders)
  if (isPregnant) {
    const maternalHits = hasAny(symptoms, MATERNAL_DANGER_SIGNS);
    if (maternalHits.length > 0) {
      firedRules.push({
        ruleId: 'RF-MAT-01',
        category: 'maternal',
        label: 'Maternal danger sign',
        reason: `Pregnant patient with ${maternalHits.join(', ').replace(/_/g, ' ')}.`,
      });
    }
  }

  // 2. Pediatric IMCI danger signs (children under 5)
  if (ageYears !== null && ageYears < 5) {
    const pedHits = hasAny(symptoms, PEDIATRIC_IMCI_DANGER_SIGNS);
    const hasHighFever = symptoms.includes('high_fever') || (symptoms.includes('fever') && ageYears < 1);
    if (pedHits.length > 0 || hasHighFever) {
      const reasons = [
        ...pedHits.map((s) => s.replace(/_/g, ' ')),
        ...(hasHighFever ? [ageYears < 1 ? 'infant fever (<1 yr)' : 'high fever (<5 yrs)'] : []),
      ];
      firedRules.push({
        ruleId: 'RF-PED-01',
        category: 'pediatric',
        label: 'Pediatric IMCI danger sign',
        reason: `Child age ${ageYears}y with ${reasons.join(', ')}.`,
      });
    }
  }

  // 3. Acute cardiopulmonary distress
  const cardioHits = hasAny(symptoms, CARDIOPULMONARY_RED_FLAGS);
  if (cardioHits.length > 0) {
    firedRules.push({
      ruleId: 'RF-CARD-01',
      category: 'cardiopulmonary',
      label: 'Cardiopulmonary distress',
      reason: `Reported ${cardioHits.join(', ').replace(/_/g, ' ')}.`,
    });
  }

  // 4. Acute neurological deficit
  const neuroHits = hasAny(symptoms, NEUROLOGICAL_RED_FLAGS);
  if (neuroHits.length > 0) {
    firedRules.push({
      ruleId: 'RF-NEURO-01',
      category: 'neurological',
      label: 'Acute neurological sign',
      reason: `Reported ${neuroHits.join(', ').replace(/_/g, ' ')}.`,
    });
  }

  // 5. Active heavy bleeding / severe trauma
  const traumaHits = hasAny(symptoms, TRAUMA_RED_FLAGS);
  if (traumaHits.length > 0) {
    firedRules.push({
      ruleId: 'RF-TRAUMA-01',
      category: 'trauma',
      label: 'Acute hemorrhage or burn',
      reason: `Reported ${traumaHits.join(', ').replace(/_/g, ' ')}.`,
    });
  }

  // 6. Hard vital sign thresholds when measured at intake desk
  if (vitals) {
    const vitalReasons: string[] = [];
    if (vitals.tempC != null && vitals.tempC >= 39.5) {
      vitalReasons.push(`Temp ${vitals.tempC.toFixed(1)}°C (>=39.5°C)`);
    }
    if (
      vitals.systolicBp != null &&
      vitals.diastolicBp != null &&
      (vitals.systolicBp >= 160 || vitals.diastolicBp >= 110)
    ) {
      vitalReasons.push(`BP ${vitals.systolicBp}/${vitals.diastolicBp} mmHg`);
    }
    if (vitals.spo2 != null && vitals.spo2 < 92) {
      vitalReasons.push(`SpO2 ${vitals.spo2}% (<92%)`);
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
    const cfg = COHORT_CONFIGS.red_flag;
    return {
      lane: 'red_flag',
      priority: 'immediate',
      firedRules,
      cohortLabel: cfg.label,
      stationName: cfg.stationName,
      rationale: `${firedRules.length} deterministic red-flag rule(s) triggered. Bypasses routine cohorts for immediate nurse assessment.`,
      requiresNurseConfirmation: true,
    };
  }

  // Fail-safe: uncertainty or empty symptom parse NEVER enters a routine batch
  if (confidence < 0.65 || symptoms.length === 0) {
    const cfg = COHORT_CONFIGS.nurse_review;
    return {
      lane: 'nurse_review',
      priority: 'review',
      firedRules: [
        {
          ruleId: 'FS-CONF-01',
          category: 'safety-fallback',
          label: 'Low-confidence escalation',
          reason:
            symptoms.length === 0
              ? 'No recognized clinical symptoms extracted; routed to nurse.'
              : `Extraction confidence ${(confidence * 100).toFixed(0)}% is below 65% safety threshold.`,
        },
      ],
      cohortLabel: cfg.label,
      stationName: cfg.stationName,
      rationale: 'Routed to Nurse Manual Review rather than a routine cohort because input is ambiguous.',
      requiresNurseConfirmation: true,
    };
  }

  // Routine deterministic cohort assignment
  const set = new Set(symptoms);

  if (set.has('immunization')) {
    const cfg = COHORT_CONFIGS.immunization;
    return {
      lane: 'immunization',
      priority: 'cohort',
      firedRules: [],
      cohortLabel: cfg.label,
      stationName: cfg.stationName,
      rationale: 'Routine immunization visit batched to protect multi-dose cold-chain vials.',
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
      rationale: 'Routine antenatal vitals with no maternal danger signs; batched for ANC station.',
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
      rationale: 'Uncomplicated febrile presentation suitable for parallel Malaria RDT batch.',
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
      rationale: 'Routine BP/glucose check or chronic medication refill batched at Refill Window.',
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
      rationale: 'Routine follow-up dressing grouped on a shared sterile trolley.',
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
    rationale: 'Non-urgent complaint outside standard batch protocols; queued for individual consult.',
    requiresNurseConfirmation: true,
  };
}
