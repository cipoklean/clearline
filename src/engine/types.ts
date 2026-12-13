export type SupportedLanguage = 'en' | 'pcm' | 'yo' | 'ha' | 'ig';

export type SymptomCode =
  | 'fever'
  | 'high_fever'
  | 'chills'
  | 'body_ache'
  | 'headache'
  | 'severe_headache'
  | 'blurred_vision'
  | 'swollen_face_hands'
  | 'vaginal_bleeding'
  | 'reduced_fetal_movement'
  | 'severe_abdominal_pain'
  | 'convulsions'
  | 'lethargy_unresponsive'
  | 'unable_to_feed_drink'
  | 'fast_labored_breathing'
  | 'chest_pain'
  | 'shortness_of_breath'
  | 'fainting_collapse'
  | 'altered_mental_state'
  | 'sudden_weakness_slurred_speech'
  | 'heavy_bleeding'
  | 'severe_burn'
  | 'malaria_check'
  | 'antenatal_visit'
  | 'immunization'
  | 'bp_check'
  | 'sugar_check'
  | 'medication_refill'
  | 'wound_dressing'
  | 'cough_mild'
  | 'rash_mild';

export type CohortId =
  | 'red_flag'
  | 'malaria_rdt'
  | 'antenatal'
  | 'chronic_refill'
  | 'immunization'
  | 'wound_dressing'
  | 'nurse_review'
  | 'general_consult';

export interface VitalSigns {
  tempC?: number | null;
  systolicBp?: number | null;
  diastolicBp?: number | null;
  spo2?: number | null;
}

export interface IntakeExtraction {
  rawText: string;
  language: SupportedLanguage;
  englishSummary: string;
  patientName: string;
  ageYears: number | null;
  isPregnant: boolean;
  symptoms: SymptomCode[];
  durationHours: number | null;
  vitals?: VitalSigns;
  confidence: number;
  extractionSource: 'deterministic-nlp' | 'gemini-2.5-flash';
  matchedPhrases: string[];
}

export interface FiredRule {
  ruleId: string;
  category: 'maternal' | 'pediatric' | 'cardiopulmonary' | 'neurological' | 'trauma' | 'vitals' | 'safety-fallback';
  label: string;
  reason: string;
}

export interface TriageDecision {
  lane: CohortId;
  priority: 'immediate' | 'review' | 'cohort' | 'standard';
  firedRules: FiredRule[];
  cohortLabel: string;
  stationName: string;
  rationale: string;
  requiresNurseConfirmation: true;
}

export type PatientStatus = 'waiting' | 'batch_called' | 'in_session' | 'completed';

export interface ClinicPatient {
  id: string;
  token: string;
  name: string;
  ageYears: number | null;
  isPregnant: boolean;
  language: SupportedLanguage;
  rawComplaint: string;
  englishSummary: string;
  symptoms: SymptomCode[];
  arrivalMinute: number;
  checkedInAtIso: string;
  decision: TriageDecision;
  extractionSource: 'deterministic-nlp' | 'gemini-2.5-flash';
  confidence: number;
  status: PatientStatus;
  nurseConfirmed: boolean;
  overriddenFrom?: CohortId;
  returnWindowMinute: number | null;
  calledAtIso?: string;
  completedAtIso?: string;
}

export interface CohortConfig {
  id: CohortId;
  label: string;
  shortCode: string;
  stationName: string;
  batchTarget: number;
  maxWaitCeilingMin: number;
  soloStationMin: number;
  batchSetupMin: number;
  batchPerPatientMin: number;
  sharedIncubationTailMin: number;
  isBatchable: boolean;
  description: string;
}

export interface SimPatientInput {
  id: string;
  token: string;
  name: string;
  ageYears: number;
  isPregnant: boolean;
  language: SupportedLanguage;
  rawComplaint: string;
  englishSummary: string;
  symptoms: SymptomCode[];
  arrivalMinute: number;
  vitals?: VitalSigns;
}

export interface SimScheduledPatient {
  id: string;
  token: string;
  name: string;
  cohortId: CohortId;
  isRedFlag: boolean;
  arrivalMinute: number;
  startMinute: number;
  endMinute: number;
  waitMinutes: number;
  nurseId: number;
  batchId: string | null;
  batchSize: number;
  benchSavedMinutes: number;
}

export interface SimSummaryMetrics {
  totalPatients: number;
  medianWaitMin: number;
  averageWaitMin: number;
  p90WaitMin: number;
  redFlagCount: number;
  redFlagMedianWaitMin: number;
  redFlagMaxWaitMin: number;
  totalPatientWaitHours: number;
  makespanMin: number;
  completedByNoon: number;
  batchesDispatched: number;
}

export interface SimComparisonResult {
  numNurses: number;
  shiftStartHour: number;
  fifo: {
    schedule: SimScheduledPatient[];
    metrics: SimSummaryMetrics;
  };
  clearline: {
    schedule: SimScheduledPatient[];
    metrics: SimSummaryMetrics;
  };
  delta: {
    medianWaitSavedMin: number;
    medianWaitReductionPct: number;
    redFlagWaitSavedMin: number;
    patientHoursReturned: number;
    makespanSavedMin: number;
  };
}
