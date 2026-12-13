import { SimPatientInput, SupportedLanguage } from './types';

export interface VoicePreset {
  id: string;
  label: string;
  language: SupportedLanguage;
  languageName: string;
  patientName: string;
  ageYears: number | null;
  isPregnant: boolean;
  transcript: string;
  expectedOutcome: string;
}

export const MULTILINGUAL_VOICE_PRESETS: VoicePreset[] = [
  {
    id: 'pcm-malaria',
    label: 'Pidgin · Malaria RDT',
    language: 'pcm',
    languageName: 'Nigerian Pidgin',
    patientName: 'Chinedu Eze',
    ageYears: 29,
    isPregnant: false,
    transcript: 'Good morning nurse, my body dey hot since yesterday night, my mouth dey bitter and body pain dey worry me for malaria test.',
    expectedOutcome: 'Malaria RDT Batch',
  },
  {
    id: 'pcm-ped-redflag',
    label: 'Pidgin · Pediatric Red Flag',
    language: 'pcm',
    languageName: 'Nigerian Pidgin',
    patientName: 'Baby Tobi Adeyemi',
    ageYears: 2,
    isPregnant: false,
    transcript: 'Abeg nurse my pikin 2 years old body dey burn too much since last night, e no dey eat or drink anything today.',
    expectedOutcome: 'Red-Flag Priority (RF-PED-01)',
  },
  {
    id: 'yo-mat-redflag',
    label: 'Yoruba · Maternal Red Flag',
    language: 'yo',
    languageName: 'Yoruba',
    patientName: 'Funke Ogunleye',
    ageYears: 27,
    isPregnant: true,
    transcript: 'E kaaro nurse, aboyun ni mi, ori n fo mi gan oju n sokunkun, eje n jade die lati aro.',
    expectedOutcome: 'Red-Flag Priority (RF-MAT-01)',
  },
  {
    id: 'ha-refill',
    label: 'Hausa · BP & Refill',
    language: 'ha',
    languageName: 'Hausa',
    patientName: 'Musa Abdullahi',
    ageYears: 56,
    isPregnant: false,
    transcript: 'Ina kwana nurse, na zo awo hawan jini, magani na ya kare jiya.',
    expectedOutcome: 'BP & Chronic Refills',
  },
  {
    id: 'ig-anc',
    label: 'Igbo · Routine Antenatal',
    language: 'ig',
    languageName: 'Igbo',
    patientName: 'Ngozi Nwosu',
    ageYears: 25,
    isPregnant: true,
    transcript: 'Ututu oma nurse, a di ime, m biara maka antenatal routine checkup taa, ahụ dị m mma.',
    expectedOutcome: 'Antenatal Vitals',
  },
  {
    id: 'en-ambiguous',
    label: 'English · Ambiguous Fail-Safe',
    language: 'en',
    languageName: 'English',
    patientName: 'Seyi Balogun',
    ageYears: 41,
    isPregnant: false,
    transcript: 'Hmm I am not sure what is wrong, I just feel somehow since Tuesday.',
    expectedOutcome: 'Nurse Manual Review (FS-CONF-01)',
  },
];

// Deterministic realistic 40-patient Lagos PHC morning stream (8:00 AM - 10:15 AM)
// Mirrors typical urban Nigerian PHC mix: 12 Malaria RDT, 8 Antenatal, 7 BP/Chronic Refills,
// 6 Immunizations, 3 Red Flags arriving mid-rush, 2 Wound Dressings, 2 General Consults.
export const LAGOS_PHC_MORNING_40: SimPatientInput[] = [
  { id: 'p01', token: 'Q-01', name: 'Amina Yusuf', ageYears: 31, isPregnant: false, language: 'pcm', rawComplaint: 'Body dey hot since yesterday, mouth bitter', englishSummary: 'Fever and bitter mouth (malaria RDT)', symptoms: ['fever', 'malaria_check'], arrivalMinute: 0 },
  { id: 'p02', token: 'Q-02', name: 'Bola Adesina', ageYears: 26, isPregnant: true, language: 'yo', rawComplaint: 'Routine antenatal checkup', englishSummary: 'Routine ANC vitals check', symptoms: ['antenatal_visit'], arrivalMinute: 2 },
  { id: 'p03', token: 'Q-03', name: 'Ibrahim Sani', ageYears: 58, isPregnant: false, language: 'ha', rawComplaint: 'Hawan jini check, magani ya kare', englishSummary: 'BP check and hypertension refill', symptoms: ['bp_check', 'medication_refill'], arrivalMinute: 4 },
  { id: 'p04', token: 'Q-04', name: 'Chika Okoli', ageYears: 24, isPregnant: false, language: 'en', rawComplaint: 'Fever and chills for 2 days, malaria test', englishSummary: 'Fever, chills, malaria RDT', symptoms: ['fever', 'chills', 'malaria_check'], arrivalMinute: 6 },
  { id: 'p05', token: 'Q-05', name: 'Baby Zainab Lawal', ageYears: 1, isPregnant: false, language: 'ha', rawComplaint: 'Allurar rigakafi routine polio vaccine', englishSummary: 'Routine infant immunization', symptoms: ['immunization'], arrivalMinute: 8 },
  { id: 'p06', token: 'Q-06', name: 'Tunde Fashola', ageYears: 35, isPregnant: false, language: 'pcm', rawComplaint: 'Malaria body pain and fever', englishSummary: 'Fever and body aches (RDT)', symptoms: ['fever', 'body_ache', 'malaria_check'], arrivalMinute: 10 },
  { id: 'p07', token: 'Q-07', name: 'Grace Udoh', ageYears: 28, isPregnant: true, language: 'en', rawComplaint: '28-week antenatal vitals', englishSummary: 'Routine ANC vitals', symptoms: ['antenatal_visit'], arrivalMinute: 12 },
  { id: 'p08', token: 'Q-08', name: 'Dele Ogunbiyi', ageYears: 62, isPregnant: false, language: 'yo', rawComplaint: 'Eje riru refill and sugar check', englishSummary: 'BP/glucose refill', symptoms: ['bp_check', 'sugar_check', 'medication_refill'], arrivalMinute: 14 },
  { id: 'p09', token: 'Q-09', name: 'Kemi Adebayo', ageYears: 22, isPregnant: false, language: 'en', rawComplaint: 'Fever and headache since last night', englishSummary: 'Uncomplicated fever, malaria RDT', symptoms: ['fever', 'headache'], arrivalMinute: 16 },
  { id: 'p10', token: 'Q-10', name: 'Baby Chidi Okafor', ageYears: 1, isPregnant: false, language: 'ig', rawComplaint: 'Ogwu mgbochi pentavalent vaccine', englishSummary: 'Infant immunization', symptoms: ['immunization'], arrivalMinute: 18 },
  { id: 'p11', token: 'Q-11', name: 'Sadiq Bello', ageYears: 44, isPregnant: false, language: 'en', rawComplaint: 'Follow-up leg wound dressing change', englishSummary: 'Routine wound dressing', symptoms: ['wound_dressing'], arrivalMinute: 20 },
  { id: 'p12', token: 'Q-12', name: 'Nkechi Agu', ageYears: 30, isPregnant: true, language: 'ig', rawComplaint: 'Routine antenatal clinic check', englishSummary: 'Routine ANC check', symptoms: ['antenatal_visit'], arrivalMinute: 22 },
  { id: 'p13', token: 'Q-13', name: 'Emeka Nwachukwu', ageYears: 33, isPregnant: false, language: 'pcm', rawComplaint: 'Body hot and shivering, malaria RDT', englishSummary: 'Fever and chills (RDT)', symptoms: ['fever', 'chills', 'malaria_check'], arrivalMinute: 24 },
  { id: 'p14', token: 'Q-14', name: 'Baby Tobi Adeyemi', ageYears: 2, isPregnant: false, language: 'pcm', rawComplaint: 'Pikin body dey burn 2 years, no dey eat or drink', englishSummary: '[age 2y] High fever, unable to feed/drink', symptoms: ['high_fever', 'unable_to_feed_drink'], arrivalMinute: 26, vitals: { tempC: 39.8 } },
  { id: 'p15', token: 'Q-15', name: 'Hauwa Garba', ageYears: 52, isPregnant: false, language: 'ha', rawComplaint: 'BP check and drug refill', englishSummary: 'Hypertension refill', symptoms: ['bp_check', 'medication_refill'], arrivalMinute: 28 },
  { id: 'p16', token: 'Q-16', name: 'Yemi Oladipo', ageYears: 27, isPregnant: false, language: 'en', rawComplaint: 'Fever and body aches for malaria test', englishSummary: 'Fever, body ache (RDT)', symptoms: ['fever', 'body_ache', 'malaria_check'], arrivalMinute: 30 },
  { id: 'p17', token: 'Q-17', name: 'Baby Fareeda Musa', ageYears: 1, isPregnant: false, language: 'en', rawComplaint: 'Routine 9-month measles vaccine', englishSummary: 'Routine immunization', symptoms: ['immunization'], arrivalMinute: 32 },
  { id: 'p18', token: 'Q-18', name: 'Blessing Akpan', ageYears: 25, isPregnant: true, language: 'en', rawComplaint: 'Routine antenatal vitals and iron refill', englishSummary: 'Routine ANC vitals', symptoms: ['antenatal_visit'], arrivalMinute: 35 },
  { id: 'p19', token: 'Q-19', name: 'Femi Bakare', ageYears: 38, isPregnant: false, language: 'pcm', rawComplaint: 'Malaria fever and bitter mouth', englishSummary: 'Suspected malaria (RDT)', symptoms: ['fever', 'malaria_check'], arrivalMinute: 38 },
  { id: 'p20', token: 'Q-20', name: 'Uche Eze', ageYears: 49, isPregnant: false, language: 'en', rawComplaint: 'Hypertension medication refill', englishSummary: 'Chronic refill', symptoms: ['bp_check', 'medication_refill'], arrivalMinute: 41 },
  { id: 'p21', token: 'Q-21', name: 'Segun Ajayi', ageYears: 34, isPregnant: false, language: 'en', rawComplaint: 'Mild dry cough and catarrh 3 days', englishSummary: 'Mild cough, general consult', symptoms: ['cough_mild'], arrivalMinute: 44 },
  { id: 'p22', token: 'Q-22', name: 'Rukayat Sulaiman', ageYears: 29, isPregnant: true, language: 'yo', rawComplaint: 'Routine ANC vitals', englishSummary: 'Routine ANC check', symptoms: ['antenatal_visit'], arrivalMinute: 46 },
  { id: 'p23', token: 'Q-23', name: 'Obinna Igwe', ageYears: 23, isPregnant: false, language: 'en', rawComplaint: 'Fever and chills, request malaria RDT', englishSummary: 'Fever and chills (RDT)', symptoms: ['fever', 'chills', 'malaria_check'], arrivalMinute: 49 },
  { id: 'p24', token: 'Q-24', name: 'Baby David Okon', ageYears: 1, isPregnant: false, language: 'en', rawComplaint: 'Pentavalent immunization', englishSummary: 'Infant immunization', symptoms: ['immunization'], arrivalMinute: 52 },
  { id: 'p25', token: 'Q-25', name: 'Funke Ogunleye', ageYears: 27, isPregnant: true, language: 'yo', rawComplaint: 'Aboyun ni mi, ori n fo mi gan oju n sokunkun, eje n jade', englishSummary: '[pregnant] Severe headache, blurred vision, bleeding', symptoms: ['severe_headache', 'blurred_vision', 'vaginal_bleeding'], arrivalMinute: 55, vitals: { systolicBp: 168, diastolicBp: 112 } },
  { id: 'p26', token: 'Q-26', name: 'Alhaji Danladi', ageYears: 65, isPregnant: false, language: 'ha', rawComplaint: 'Diabetes sugar check and refill', englishSummary: 'Glucose check and refill', symptoms: ['sugar_check', 'medication_refill'], arrivalMinute: 58 },
  { id: 'p27', token: 'Q-27', name: 'Tope Alabi', ageYears: 31, isPregnant: false, language: 'pcm', rawComplaint: 'Malaria symptoms, body hot since morning', englishSummary: 'Fever, malaria RDT', symptoms: ['fever', 'malaria_check'], arrivalMinute: 62 },
  { id: 'p28', token: 'Q-28', name: 'Chidinma Obi', ageYears: 26, isPregnant: true, language: 'ig', rawComplaint: 'Routine antenatal visit', englishSummary: 'Routine ANC check', symptoms: ['antenatal_visit'], arrivalMinute: 65 },
  { id: 'p29', token: 'Q-29', name: 'Baby Aisha Umar', ageYears: 1, isPregnant: false, language: 'ha', rawComplaint: 'Routine polio immunization', englishSummary: 'Infant immunization', symptoms: ['immunization'], arrivalMinute: 68 },
  { id: 'p30', token: 'Q-30', name: 'Kayode Olatunji', ageYears: 42, isPregnant: false, language: 'en', rawComplaint: 'Fever and body ache, malaria test', englishSummary: 'Fever, body ache (RDT)', symptoms: ['fever', 'body_ache', 'malaria_check'], arrivalMinute: 72 },
  { id: 'p31', token: 'Q-31', name: 'Mama Ngozi', ageYears: 59, isPregnant: false, language: 'ig', rawComplaint: 'Routine BP check and drugs', englishSummary: 'BP check and refill', symptoms: ['bp_check', 'medication_refill'], arrivalMinute: 76 },
  { id: 'p32', token: 'Q-32', name: 'Suleiman Abubakar', ageYears: 54, isPregnant: false, language: 'ha', rawComplaint: 'Ciwon kirji mai tsanani, kasa numfashi', englishSummary: 'Acute chest pain and shortness of breath', symptoms: ['chest_pain', 'shortness_of_breath'], arrivalMinute: 80, vitals: { spo2: 90 } },
  { id: 'p33', token: 'Q-33', name: 'Lola Coker', ageYears: 29, isPregnant: true, language: 'en', rawComplaint: 'Routine antenatal vitals', englishSummary: 'Routine ANC check', symptoms: ['antenatal_visit'], arrivalMinute: 84 },
  { id: 'p34', token: 'Q-34', name: 'Wale Adekunle', ageYears: 36, isPregnant: false, language: 'en', rawComplaint: 'Arm wound dressing follow-up', englishSummary: 'Wound dressing change', symptoms: ['wound_dressing'], arrivalMinute: 88 },
  { id: 'p35', token: 'Q-35', name: 'Baby Samuel Eze', ageYears: 1, isPregnant: false, language: 'en', rawComplaint: 'Routine BCG vaccination', englishSummary: 'Infant immunization', symptoms: ['immunization'], arrivalMinute: 92 },
  { id: 'p36', token: 'Q-36', name: 'Patience Bassey', ageYears: 33, isPregnant: false, language: 'pcm', rawComplaint: 'Fever and chills, malaria RDT', englishSummary: 'Fever and chills (RDT)', symptoms: ['fever', 'chills', 'malaria_check'], arrivalMinute: 96 },
  { id: 'p37', token: 'Q-37', name: 'Jide Sanwo', ageYears: 47, isPregnant: false, language: 'en', rawComplaint: 'Itchy skin rash on forearm 4 days', englishSummary: 'Mild skin rash, general consult', symptoms: ['rash_mild'], arrivalMinute: 100 },
  { id: 'p38', token: 'Q-38', name: 'Zainab Ibrahim', ageYears: 24, isPregnant: true, language: 'ha', rawComplaint: 'Awo ciki routine checkup', englishSummary: 'Routine ANC vitals', symptoms: ['antenatal_visit'], arrivalMinute: 105 },
  { id: 'p39', token: 'Q-39', name: 'Biodun Lawal', ageYears: 61, isPregnant: false, language: 'yo', rawComplaint: 'Oogun eje riru refill', englishSummary: 'Hypertension refill', symptoms: ['bp_check', 'medication_refill'], arrivalMinute: 110 },
  { id: 'p40', token: 'Q-40', name: 'Adaeze Chukwu', ageYears: 28, isPregnant: false, language: 'en', rawComplaint: 'Fever since yesterday, malaria test', englishSummary: 'Fever, malaria RDT', symptoms: ['fever', 'malaria_check'], arrivalMinute: 115 },
];
