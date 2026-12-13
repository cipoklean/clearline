import { IntakeExtraction, SupportedLanguage, SymptomCode, VitalSigns } from './types';

interface PhraseRule {
  symptom: SymptomCode;
  patterns: RegExp[];
  summaryLabel: string;
}

const PHRASE_RULES: PhraseRule[] = [
  // Maternal danger signs
  {
    symptom: 'vaginal_bleeding',
    patterns: [
      /\bbleed(ing)?\b/i,
      /\bblood dey comot\b/i,
      /\bblood dey come\b/i,
      /\bèjẹ̀\b/i,
      /\beje n jade\b/i,
      /\bjini yana zuba\b/i,
      /\bọbara na-agba\b/i,
      /\bobara\b/i,
    ],
    summaryLabel: 'bleeding',
  },
  {
    symptom: 'blurred_vision',
    patterns: [
      /\bblur(red|ry)? vision\b/i,
      /\beye(s)? dey blur\b/i,
      /\bno dey see well\b/i,
      /\bojú mi ń ṣókùnkùn\b/i,
      /\boju n sokunkun\b/i,
      /\bgani yana dishi\b/i,
      /\banya na-agba ọchịchịrị\b/i,
    ],
    summaryLabel: 'blurred vision',
  },
  {
    symptom: 'swollen_face_hands',
    patterns: [
      /\bswoll(en)? (face|hand|leg|feet)\b/i,
      /\bface.*swell\b/i,
      /\bhand.*swell\b/i,
      /\boju.*wu\b/i,
      /\bfuska ta kumbura\b/i,
      /\bihu.*zaa\b/i,
    ],
    summaryLabel: 'facial/hand swelling',
  },
  {
    symptom: 'reduced_fetal_movement',
    patterns: [
      /\bbaby (no|not) (dey )?(kick|mov)/i,
      /\breduced fetal\b/i,
      /\bọmọ kò mí\b/i,
      /\byaro baya motsi\b/i,
    ],
    summaryLabel: 'reduced fetal movement',
  },
  {
    symptom: 'severe_headache',
    patterns: [
      /\bsevere headache\b/i,
      /\bhead dey (burst|split|scatter)\b/i,
      /\bstrong headache\b/i,
      /\borí ń fọ́ mi gan\b/i,
      /\bori n fo mi gan\b/i,
      /\bciwon kai mai tsanani\b/i,
      /\bisi na-awa m nke ukwuu\b/i,
    ],
    summaryLabel: 'severe headache',
  },
  {
    symptom: 'severe_abdominal_pain',
    patterns: [
      /\bsevere (stomach|belly|abdominal) pain\b/i,
      /\bbelle dey (tear|cut|pain me bad)\b/i,
      /\bciwon ciki mai tsanani\b/i,
    ],
    summaryLabel: 'severe abdominal pain',
  },

  // Pediatric & neuro danger signs
  {
    symptom: 'convulsions',
    patterns: [
      /\bconvuls(ion|ing)\b/i,
      /\bseizure\b/i,
      /\bfitting\b/i,
      /\bbody dey jerk\b/i,
      /\bgìrì\b/i,
      /\bgiri\b/i,
      /\bfarfadiya\b/i,
      /\bjijjiga\b/i,
    ],
    summaryLabel: 'convulsions/seizure',
  },
  {
    symptom: 'unable_to_feed_drink',
    patterns: [
      /\b(no|never|cannot|can't|refus\w*) (dey )?(eat|chop|drink|suck|breastfeed)\b/i,
      /\bvomit(ing)? everything\b/i,
      /\bkò lè jẹun\b/i,
      /\bko le jeun\b/i,
      /\bbaya cin abinci\b/i,
      /\banaghị eri nri\b/i,
    ],
    summaryLabel: 'unable to eat or drink',
  },
  {
    symptom: 'lethargy_unresponsive',
    patterns: [
      /\bunresponsive\b/i,
      /\bno dey wake\b/i,
      /\btoo weak to wake\b/i,
      /\bletharg/i,
      /\bfloppy\b/i,
      /\bsuma\b/i,
    ],
    summaryLabel: 'lethargy / unresponsive',
  },
  {
    symptom: 'fast_labored_breathing',
    patterns: [
      /\bfast breath/i,
      /\bchest indrawing\b/i,
      /\bbreath(ing)? fast\b/i,
      /\bnumfashi da sauri\b/i,
    ],
    summaryLabel: 'fast/labored breathing',
  },

  // Cardiopulmonary & acute
  {
    symptom: 'chest_pain',
    patterns: [
      /\bchest (pain|tight|heavy|dey pain|dey press)\b/i,
      /\bàyà ń dùn mí\b/i,
      /\baya n dun mi\b/i,
      /\bciwon kirji\b/i,
      /\bobi na-egbu m mgbu\b/i,
    ],
    summaryLabel: 'chest pain',
  },
  {
    symptom: 'shortness_of_breath',
    patterns: [
      /\bshort(ness)? of breath\b/i,
      /\bcan('t|not) breathe\b/i,
      /\bno dey fit breathe\b/i,
      /\bbreath dey seize\b/i,
      /\bkasa numfashi\b/i,
      /\biku ume siri ike\b/i,
    ],
    summaryLabel: 'shortness of breath',
  },
  {
    symptom: 'fainting_collapse',
    patterns: [/\bfaint(ed|ing)?\b/i, /\bcollaps(ed|e)\b/i, /\bslump(ed)?\b/i],
    summaryLabel: 'fainting / collapse',
  },
  {
    symptom: 'sudden_weakness_slurred_speech',
    patterns: [/\bslurred speech\b/i, /\bface drop/i, /\bone side.*weak\b/i, /\bstroke\b/i],
    summaryLabel: 'acute focal weakness / slurred speech',
  },
  {
    symptom: 'heavy_bleeding',
    patterns: [/\bheavy bleed/i, /\bcut.*blood\b/i, /\bdeep cut\b/i, /\baccident.*bleed\b/i],
    summaryLabel: 'heavy bleeding',
  },
  {
    symptom: 'severe_burn',
    patterns: [/\bhot (water|oil) pour\b/i, /\bsevere burn\b/i, /\bburn(ed|t) bad\b/i],
    summaryLabel: 'severe burn',
  },

  // High fever vs routine fever
  {
    symptom: 'high_fever',
    patterns: [
      /\bhigh fever\b/i,
      /\bbody dey burn\b/i,
      /\bbody hot (too much|well well|gan|scorch)\b/i,
      /\b40\s*°?c\b/i,
      /\b39\.[5-9]\s*°?c\b/i,
      /\bzazzabi mai zafi sosai\b/i,
      /\barụ ya na-ekpo ọkụ nke ukwuu\b/i,
    ],
    summaryLabel: 'high fever',
  },
  {
    symptom: 'fever',
    patterns: [
      /\bfever\b/i,
      /\bbody (dey )?hot\b/i,
      /\bhotness\b/i,
      /\bibà\b/i,
      /\biba\b/i,
      /\bzazzabi\b/i,
      /\bahụ ọkụ\b/i,
      /\bahu oku\b/i,
    ],
    summaryLabel: 'fever',
  },
  {
    symptom: 'malaria_check',
    patterns: [/\bmalaria\b/i, /\brdt\b/i, /\bbitter mouth\b/i, /\bmouth dey bitter\b/i],
    summaryLabel: 'malaria symptoms / RDT request',
  },
  {
    symptom: 'chills',
    patterns: [/\bchills?\b/i, /\bcold dey catch\b/i, /\bshiver(ing)?\b/i, /\bsanyi\b/i, /\boyi\b/i],
    summaryLabel: 'chills / shivering',
  },
  {
    symptom: 'body_ache',
    patterns: [/\bbody (pain|ache|weak|dey pain)\b/i, /\bjoint(s)? pain\b/i, /\bciwon jiki\b/i, /\bara n ro mi\b/i],
    summaryLabel: 'body aches',
  },
  {
    symptom: 'headache',
    patterns: [/\bheadache\b/i, /\bhead dey pain\b/i, /\borí ń fọ́\b/i, /\bori n fo\b/i, /\bciwon kai\b/i, /\bisi ọwụwa\b/i],
    summaryLabel: 'headache',
  },

  // Routine cohorts
  {
    symptom: 'antenatal_visit',
    patterns: [
      /\bantenatal\b/i,
      /\banc\b/i,
      /\bclinic day.*pregnan/i,
      /\bcheck (my )?baby\b/i,
      /\bìwòsàn aboyún\b/i,
      /\bzuwa awo\b/i,
      /\bawo ciki\b/i,
      /\bime.*lelee\b/i,
    ],
    summaryLabel: 'routine antenatal checkup',
  },
  {
    symptom: 'immunization',
    patterns: [
      /\bimmuniz/i,
      /\bvaccin/i,
      /\bpolio\b/i,
      /\bbcg\b/i,
      /\bpenta\b/i,
      /\bneedle for baby\b/i,
      /\babẹrẹ àjẹsára\b/i,
      /\bajesara\b/i,
      /\ballurar rigakafi\b/i,
      /\bọgwụ mgbochi\b/i,
    ],
    summaryLabel: 'routine childhood immunization',
  },
  {
    symptom: 'bp_check',
    patterns: [
      /\b(check )?(my )?bp\b/i,
      /\bblood pressure\b/i,
      /\bhypertension\b/i,
      /\bhawan jini\b/i,
      /\bẹ̀jẹ̀ ríru\b/i,
      /\beje riru\b/i,
      /\bọbara mgbali elu\b/i,
    ],
    summaryLabel: 'blood pressure check',
  },
  {
    symptom: 'sugar_check',
    patterns: [/\bsugar\b/i, /\bdiabet/i, /\bglucose\b/i, /\bciwon suga\b/i],
    summaryLabel: 'blood sugar check',
  },
  {
    symptom: 'medication_refill',
    patterns: [
      /\brefill\b/i,
      /\bdrug(s)? (don )?finish\b/i,
      /\bmedicine finish\b/i,
      /\bcollect (my )?(drug|medicine|tablet)/i,
      /\boògùn mi ti tán\b/i,
      /\boogun mi ti tan\b/i,
      /\bmagani na ya kare\b/i,
      /\bọgwụ m agwụla\b/i,
    ],
    summaryLabel: 'chronic medication refill',
  },
  {
    symptom: 'wound_dressing',
    patterns: [
      /\bwound\b/i,
      /\bdressing\b/i,
      /\bbandage\b/i,
      /\bstitch/i,
      /\bsuture\b/i,
      /\bclean.*sore\b/i,
      /\bchange.*plaster\b/i,
    ],
    summaryLabel: 'wound dressing / follow-up',
  },
  {
    symptom: 'cough_mild',
    patterns: [/\bcough\b/i, /\bcatarrh\b/i, /\btari\b/i, /\biko\b/i],
    summaryLabel: 'mild cough / catarrh',
  },
  {
    symptom: 'rash_mild',
    patterns: [/\brash\b/i, /\bitch(ing|y)\b/i, /\bskin\b/i],
    summaryLabel: 'skin rash / itching',
  },
];

const PREGNANCY_PATTERNS = [
  /\bpregnan(t|cy)\b/i,
  /\bget belle\b/i,
  /\bget belly\b/i,
  /\bcarrying (a )?baby\b/i,
  /\bexpecting\b/i,
  /\bantenatal\b/i,
  /\banc\b/i,
  /\baboyún\b/i,
  /\baboyun\b/i,
  /\bloyun\b/i,
  /\bmai ciki\b/i,
  /\bciki\b/i,
  /\bdị ime\b/i,
  /\bdi ime\b/i,
];

function extractAge(text: string): number | null {
  const monthMatch = text.match(/\b(\d{1,2})\s*(month|months|mo)\b/i);
  if (monthMatch) {
    const months = Number(monthMatch[1]);
    if (months >= 0 && months <= 36) return Number((months / 12).toFixed(1));
  }
  const yearMatch = text.match(/\b(\d{1,2})\s*(year|years|yr|yrs|years old|yr old|ọdún|shekara|afọ)\b/i);
  if (yearMatch) {
    return Number(yearMatch[1]);
  }
  if (/\b(newborn|infant|baby)\b/i.test(text)) return 0.5;
  if (/\b(pikin|toddler|small child)\b/i.test(text)) return 2;
  return null;
}

function extractDurationHours(text: string): number | null {
  const dayMatch = text.match(/\b(\d{1,2})\s*day/i);
  if (dayMatch) return Number(dayMatch[1]) * 24;
  if (/\byesterday\b/i.test(text) || /\bsince last night\b/i.test(text)) return 18;
  if (/\bthis morning\b/i.test(text)) return 4;
  const hourMatch = text.match(/\b(\d{1,2})\s*(hour|hr)/i);
  if (hourMatch) return Number(hourMatch[1]);
  return null;
}

export function detectLanguage(text: string, fallback: SupportedLanguage = 'en'): SupportedLanguage {
  if (/\b(dey|pikin|abeg|comot|belle|don|wahala|well well|chop)\b/i.test(text)) return 'pcm';
  if (/\b(aboyun|aboyún|orí|ori n fo|oogun|oògùn|èjẹ̀|eje|ko le jeun|iba|ibà|ajesara)\b/i.test(text)) return 'yo';
  if (/\b(zazzabi|ciwon|jini|yaro|magani|hawan jini|awo|mai ciki|allurar|numfashi)\b/i.test(text)) return 'ha';
  if (/\b(ọgwụ|ogwu|ọbara|obara|ahụ ọkụ|ahu oku|dị ime|di ime|anya|anaghị eri|isi na-awa)\b/i.test(text)) return 'ig';
  return fallback;
}

export function parseMultilingualComplaint(params: {
  rawText: string;
  patientName?: string;
  languageHint?: SupportedLanguage;
  ageOverride?: number | null;
  pregnantOverride?: boolean | null;
  vitals?: VitalSigns;
}): IntakeExtraction {
  const { rawText, patientName = 'Walk-in Patient', languageHint = 'en', ageOverride, pregnantOverride, vitals } = params;
  const cleaned = rawText.trim();
  const language = detectLanguage(cleaned, languageHint);

  const matchedSymptoms: SymptomCode[] = [];
  const matchedPhrases: string[] = [];
  const summaryParts: string[] = [];

  for (const rule of PHRASE_RULES) {
    for (const pattern of rule.patterns) {
      const m = cleaned.match(pattern);
      if (m) {
        if (!matchedSymptoms.includes(rule.symptom)) {
          matchedSymptoms.push(rule.symptom);
          summaryParts.push(rule.summaryLabel);
        }
        matchedPhrases.push(m[0]);
        break;
      }
    }
  }

  // Upgrade vaginal_bleeding if pregnant + bleeding
  const isPregnant =
    pregnantOverride !== undefined && pregnantOverride !== null
      ? pregnantOverride
      : PREGNANCY_PATTERNS.some((p) => p.test(cleaned));

  // If bleeding was matched via general "bleeding" while NOT pregnant and heavy_bleeding isn't set,
  // keep vaginal_bleeding only if pregnant or explicitly vaginal; otherwise map to heavy_bleeding or wound_dressing
  const normalizedSymptoms = matchedSymptoms.map((s) => {
    if (s === 'vaginal_bleeding' && !isPregnant && !/\bvaginal\b/i.test(cleaned)) {
      return /\b(heavy|profuse|nonstop|plenty)\b/i.test(cleaned) ? 'heavy_bleeding' : 'wound_dressing';
    }
    return s;
  });

  const uniqueSymptoms = Array.from(new Set(normalizedSymptoms));
  const ageYears = ageOverride !== undefined && ageOverride !== null ? ageOverride : extractAge(cleaned);
  const durationHours = extractDurationHours(cleaned);

  // Confidence calibration: transparent, conservative
  let confidence = 0.35;
  if (uniqueSymptoms.length >= 2) {
    confidence = 0.91;
  } else if (uniqueSymptoms.length === 1) {
    confidence = cleaned.split(/\s+/).length >= 3 ? 0.84 : 0.76;
  } else if (isPregnant) {
    confidence = 0.72;
  }

  // Explicitly vague / garbled input stays below 0.65 so safety fallback triggers
  if (/\b(unclear|not sure|just tired|somehow|hmm|don't know)\b/i.test(cleaned) && uniqueSymptoms.length === 0) {
    confidence = 0.42;
  }

  const contextTags: string[] = [];
  if (isPregnant) contextTags.push('pregnant');
  if (ageYears !== null) contextTags.push(`age ${ageYears}y`);
  if (durationHours !== null) contextTags.push(`${durationHours}h duration`);

  const englishSummary =
    summaryParts.length > 0
      ? `${contextTags.length ? `[${contextTags.join(', ')}] ` : ''}${Array.from(new Set(summaryParts)).join(', ')}.`
      : 'Unclassified complaint — requires nurse triage verification.';

  return {
    rawText: cleaned,
    language,
    englishSummary,
    patientName: patientName.trim() || 'Walk-in Patient',
    ageYears,
    isPregnant,
    symptoms: uniqueSymptoms,
    durationHours,
    vitals,
    confidence,
    extractionSource: 'deterministic-nlp',
    matchedPhrases: Array.from(new Set(matchedPhrases)),
  };
}

export async function extractWithOptionalGemini(params: {
  rawText: string;
  patientName?: string;
  languageHint?: SupportedLanguage;
  ageOverride?: number | null;
  pregnantOverride?: boolean | null;
  vitals?: VitalSigns;
  geminiApiKey?: string;
}): Promise<IntakeExtraction> {
  const local = parseMultilingualComplaint(params);
  const apiKey = params.geminiApiKey?.trim();
  if (!apiKey || !params.rawText.trim()) {
    return local;
  }

  try {
    const allowedSymptoms = PHRASE_RULES.map((r) => r.symptom).join(', ');
    const prompt = [
      'You are a clinical intake normalizer for a Nigerian Primary Healthcare Centre (PHC).',
      'Do NOT diagnose. Extract ONLY structured intake facts as strict JSON.',
      `Allowed symptom codes: [${allowedSymptoms}]`,
      'Return JSON with keys: language ("en"|"pcm"|"yo"|"ha"|"ig"), englishSummary (short plain English), ageYears (number|null), isPregnant (boolean), symptoms (array of allowed codes), durationHours (number|null), confidence (0..1).',
      `Complaint: "${params.rawText.replace(/"/g, '\\"')}"`,
    ].join('\n');

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
        }),
      }
    );

    if (!res.ok) return local;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return local;
    const parsed = JSON.parse(text);
    const validSet = new Set(PHRASE_RULES.map((r) => r.symptom));
    const llmSymptoms: SymptomCode[] = Array.isArray(parsed.symptoms)
      ? parsed.symptoms.filter((s: unknown): s is SymptomCode => typeof s === 'string' && validSet.has(s as SymptomCode))
      : [];

    // Union local deterministic catches with LLM extraction so a missed LLM symptom never drops a danger sign
    const mergedSymptoms = Array.from(new Set([...local.symptoms, ...llmSymptoms]));

    return {
      ...local,
      language: ['en', 'pcm', 'yo', 'ha', 'ig'].includes(parsed.language) ? parsed.language : local.language,
      englishSummary: typeof parsed.englishSummary === 'string' && parsed.englishSummary.trim() ? parsed.englishSummary.trim() : local.englishSummary,
      ageYears: params.ageOverride ?? (typeof parsed.ageYears === 'number' ? parsed.ageYears : local.ageYears),
      isPregnant: params.pregnantOverride ?? Boolean(parsed.isPregnant || local.isPregnant),
      symptoms: mergedSymptoms,
      durationHours: typeof parsed.durationHours === 'number' ? parsed.durationHours : local.durationHours,
      confidence: typeof parsed.confidence === 'number' ? Math.max(0, Math.min(1, parsed.confidence)) : local.confidence,
      extractionSource: 'gemini-2.5-flash',
    };
  } catch {
    return local;
  }
}
