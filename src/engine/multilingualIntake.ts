import {
  IntakeExtraction,
  MatchedSpan,
  PregnancyStatus,
  SupportedLanguage,
  SymptomCode,
  VitalSigns,
} from './types';
import { validateVitalSigns } from './triageRules';

interface PhraseRule {
  symptom: SymptomCode;
  patterns: RegExp[];
  summaryLabel: string;
  inherentNegation?: boolean;
  ruleHint?: string;
  isDanger?: boolean;
}

interface NormText {
  norm: string;
  starts: number[];
  ends: number[];
}

function normalizeWithMap(raw: string): NormText {
  let norm = '';
  const starts: number[] = [];
  const ends: number[] = [];
  let i = 0;
  while (i < raw.length) {
    const cp = raw.codePointAt(i)!;
    const charLen = cp > 0xffff ? 2 : 1;
    const origStart = i;
    i += charLen;
    while (i < raw.length && /[\u0300-\u036f]/.test(raw[i])) {
      i += 1;
    }
    const origEnd = i;
    const stripped = raw
      .slice(origStart, origEnd)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    for (let k = 0; k < stripped.length; k++) {
      norm += stripped[k];
      starts.push(origStart);
      ends.push(origEnd);
    }
  }
  return { norm, starts, ends };
}

function mapSpan(nt: NormText, normStart: number, normEnd: number, raw: string): { start: number; end: number } {
  if (nt.starts.length === 0) return { start: 0, end: 0 };
  const safeStart = Math.max(0, Math.min(normStart, nt.starts.length - 1));
  const safeEndIdx = Math.max(safeStart, Math.min(normEnd - 1, nt.ends.length - 1));
  return {
    start: nt.starts[safeStart],
    end: Math.min(raw.length, nt.ends[safeEndIdx]),
  };
}

// All patterns run against NFD-stripped lowercase ASCII (`norm`), so Yoruba/Igbo diacritics
// and plain-ASCII spellings match identically while preserving exact original character spans.
const PHRASE_RULES: PhraseRule[] = [
  // Maternal danger signs
  {
    symptom: 'vaginal_bleeding',
    patterns: [
      /\bvaginal\s+bleed(ing|s)?\b/,
      /\bbleed(ing|s)?\s+from\s+(below|down\s+there|private)\b/,
      /\bblood\s+dey\s+(comot|come)\b/,
      /\beje\s+n\s+jade\b/,
      /\beje\s+jade\b/,
      /\bjini\s+yana\s+zuba\b/,
      /\bobara\s+na-agba\b/,
      /\bbleed(ing|s)?\b/,
      /\bobara\b/,
    ],
    summaryLabel: 'bleeding',
    ruleHint: 'RF-MAT-01',
    isDanger: true,
  },
  {
    symptom: 'blurred_vision',
    patterns: [
      /\bblur(red|ry|ring)?\s+vision\b/,
      /\beye(s)?\s+dey\s+blur\b/,
      /\bno\s+dey\s+see\s+well\b/,
      /\bcan('t|not)\s+see\s+(clearly|well)\b/,
      /\boju\s+(mi\s+)?n\s+sokunkun\b/,
      /\bgani\s+yana\s+dishi\b/,
      /\banya\s+na-agba\s+ochichiri\b/,
    ],
    summaryLabel: 'blurred vision',
    inherentNegation: true,
    ruleHint: 'RF-MAT-01',
    isDanger: true,
  },
  {
    symptom: 'swollen_face_hands',
    patterns: [
      /\bswoll(en)?\s+(face|hand|hands|leg|legs|feet)\b/,
      /\b(face|hand|hands|feet)\s+(is|are|dey)?\s*swell(ing|ed)?\b/,
      /\boju\s+(mi\s+)?n?\s*wu\b/,
      /\bfuska\s+ta\s+kumbura\b/,
      /\bihu\s+(m\s+)?zaa\b/,
    ],
    summaryLabel: 'facial/hand swelling',
    ruleHint: 'RF-MAT-01',
    isDanger: true,
  },
  {
    symptom: 'reduced_fetal_movement',
    patterns: [
      /\bbaby\s+(no|not)\s+(dey\s+)?(kick|mov)/,
      /\breduced\s+fetal\b/,
      /\bomo\s+ko\s+mi\b/,
      /\byaro\s+baya\s+motsi\b/,
    ],
    summaryLabel: 'reduced fetal movement',
    inherentNegation: true,
    ruleHint: 'RF-MAT-01',
    isDanger: true,
  },
  {
    symptom: 'severe_headache',
    patterns: [
      /\bsevere\s+headache\b/,
      /\bhead\s+dey\s+(burst|split|scatter)\b/,
      /\bstrong\s+headache\b/,
      /\bworst\s+headache\b/,
      /\bori\s+n\s+fo\s+mi\s+gan\b/,
      /\bciwon\s+kai\s+mai\s+tsanani\b/,
      /\bisi\s+na-awa\s+m\s+nke\s+ukwuu\b/,
    ],
    summaryLabel: 'severe headache',
    ruleHint: 'RF-MAT-01',
    isDanger: true,
  },
  {
    symptom: 'severe_abdominal_pain',
    patterns: [
      /\bsevere\s+(stomach|belly|abdominal)\s+pain\b/,
      /\bbelle\s+dey\s+(tear|cut|pain\s+me\s+bad)\b/,
      /\bciwon\s+ciki\s+mai\s+tsanani\b/,
    ],
    summaryLabel: 'severe abdominal pain',
    ruleHint: 'RF-MAT-01',
    isDanger: true,
  },

  // Pediatric & neuro danger signs
  {
    symptom: 'convulsions',
    patterns: [
      /\bconvuls(ion|ions|ing)\b/,
      /\bseizure(s)?\b/,
      /\bfitting\b/,
      /\bbody\s+dey\s+jerk\b/,
      /\bgiri\b/,
      /\bfarfadiya\b/,
      /\bjijjiga\b/,
    ],
    summaryLabel: 'convulsions/seizure',
    ruleHint: 'RF-NEURO-01',
    isDanger: true,
  },
  {
    symptom: 'unable_to_feed_drink',
    patterns: [
      /\b(no|never|cannot|can't|won't|refus\w*)\s+(dey\s+)?(eat|chop|drink|suck|breastfeed|feed)\b/,
      /\bsuck(s|ing)?\s+poorly\b/,
      /\bfeed(s|ing)?\s+poorly\b/,
      /\bpoor(ly)?\s+(suck(ing)?|feed(ing)?|breastfeed(ing)?)\b/,
      /\bweak\s+suck(ing)?\b/,
      /\b(not|no\s+dey)\s+(suck(ing)?|feed(ing)?|breastfeed(ing)?)\s+well\b/,
      /\bvomit(s|ing|ed)?\s+everything\b/,
      /\bdey\s+vomit\s+everything\b/,
      /\bthrow(s|ing)?\s+up\s+everything\b/,
      /\bcan('t|not)\s+keep\s+(anything|water|food)\s+down\b/,
      /\bko\s+le\s+jeun\b/,
      /\bbaya\s+cin\s+abinci\b/,
      /\banaghi\s+eri\s+nri\b/,
    ],
    summaryLabel: 'unable to eat/drink or poor infant feeding',
    inherentNegation: true,
    ruleHint: 'RF-PED-01',
    isDanger: true,
  },
  {
    symptom: 'lethargy_unresponsive',
    patterns: [
      /\bunresponsive\b/,
      /\bunconscious\b/,
      /\bnot\s+responding\b/,
      /\bno\s+dey\s+(wake|respond)\b/,
      /\b(cannot|can't|won't|hard\s+to)\s+wake\b/,
      /\btoo\s+weak\s+to\s+wake\b/,
      /\bletharg\w*\b/,
      /\bfloppy\b/,
      /\bsuma\b/,
      /\bdaku\b/,
      /\bko\s+ji\b/,
    ],
    summaryLabel: 'unresponsive / lethargy',
    inherentNegation: true,
    ruleHint: 'RF-NEURO-01',
    isDanger: true,
  },
  {
    symptom: 'altered_mental_state',
    patterns: [
      /\bconfus(ed|ion)\b/,
      /\bnot\s+making\s+sense\b/,
      /\btalk(ing)?\s+nonsense\b/,
      /\bdisorient(ed|ation)?\b/,
      /\bdelirious\b/,
      /\bdoes\s+not\s+recognize\b/,
      /\bno\s+know\s+where\s+(e|he|she)\s+dey\b/,
      /\bori\s+daru\b/,
      /\brikicewa\b/,
      /\bmgbagwoju\s+anya\b/,
    ],
    summaryLabel: 'altered mental state / confusion',
    inherentNegation: true,
    ruleHint: 'RF-NEURO-01',
    isDanger: true,
  },
  {
    symptom: 'fast_labored_breathing',
    patterns: [
      /\bfast\s+breath\w*\b/,
      /\blabored\s+breath\w*\b/,
      /\bchest\s+indrawing\b/,
      /\bbreath(ing)?\s+(very\s+)?fast\b/,
      /\bstruggling\s+to\s+breathe\b/,
      /\bnumfashi\s+da\s+sauri\b/,
    ],
    summaryLabel: 'fast/labored breathing',
    ruleHint: 'RF-PED-01',
    isDanger: true,
  },
  {
    symptom: 'cyanosis',
    patterns: [
      /\bblu(e|ish)\s+(lips|tongue|fingers|skin)\b/,
      /\blips\s+(are\s+)?turning\s+blue\b/,
      /\bcyanosis\b/,
    ],
    summaryLabel: 'cyanosis (blue lips/extremities)',
    ruleHint: 'RF-CARD-01',
    isDanger: true,
  },
  {
    symptom: 'severe_dehydration',
    patterns: [
      /\bsunken\s+eyes\b/,
      /\bnot\s+passing\s+urine\b/,
      /\bno\s+urine\b/,
      /\bsevere\s+diarrhea\b/,
      /\bdehydrat(ed|ion)\b/,
    ],
    summaryLabel: 'severe dehydration signs',
    inherentNegation: true,
    ruleHint: 'RF-PED-01',
    isDanger: true,
  },
  {
    symptom: 'shock_signs',
    patterns: [
      /\bcold\s+(and\s+)?clammy\b/,
      /\bweak\s+fast\s+pulse\b/,
      /\bin\s+shock\b/,
    ],
    summaryLabel: 'shock signs',
    ruleHint: 'RF-CARD-01',
    isDanger: true,
  },

  // Cardiopulmonary & acute
  {
    symptom: 'chest_pain',
    patterns: [
      /\bchest\s+(pain|tight\w*|heavy|dey\s+pain|dey\s+press)\b/,
      /\baya\s+(mi\s+)?n\s+dun\s+mi\b/,
      /\bciwon\s+kirji\b/,
      /\bobi\s+na-egbu\s+m\s+mgbu\b/,
    ],
    summaryLabel: 'chest pain',
    ruleHint: 'RF-CARD-01',
    isDanger: true,
  },
  {
    symptom: 'shortness_of_breath',
    patterns: [
      /\bshort(ness)?\s+of\s+breath\b/,
      /\bcan('t|not)\s+breathe\b/,
      /\bno\s+dey\s+fit\s+breathe\b/,
      /\bbreath\s+dey\s+seize\b/,
      /\bkasa\s+numfashi\b/,
      /\biku\s+ume\s+siri\s+ike\b/,
    ],
    summaryLabel: 'shortness of breath',
    inherentNegation: true,
    ruleHint: 'RF-CARD-01',
    isDanger: true,
  },
  {
    symptom: 'fainting_collapse',
    patterns: [/\bfaint(ed|ing)?\b/, /\bcollaps(ed|e|ing)\b/, /\bslump(ed|ing)?\b/, /\bpassed\s+out\b/],
    summaryLabel: 'fainting / collapse',
    ruleHint: 'RF-CARD-01',
    isDanger: true,
  },
  {
    symptom: 'sudden_weakness_slurred_speech',
    patterns: [
      /\bslurred\s+speech\b/,
      /\bface\s+drop\w*\b/,
      /\bone\s+side\s+(is\s+)?weak\b/,
      /\bstroke\b/,
    ],
    summaryLabel: 'acute focal weakness / slurred speech',
    ruleHint: 'RF-NEURO-01',
    isDanger: true,
  },
  {
    symptom: 'heavy_bleeding',
    patterns: [
      /\b(heavy|profuse|nonstop|non-stop|gushing|severe)\s+bleed\w*\b/,
      /\bbleed(ing)?\s+(heavily|nonstop|non-stop|too\s+much|badly)\b/,
      /\bblood\s+(won't|will\s+not|no\s+dey)\s+stop\b/,
      /\bdeep\s+cut\b/,
      /\baccident\b.*\bbleed\w*\b/,
    ],
    summaryLabel: 'heavy bleeding',
    ruleHint: 'RF-TRAUMA-01',
    isDanger: true,
  },
  {
    symptom: 'severe_burn',
    patterns: [/\bhot\s+(water|oil)\s+pour\b/, /\bsevere\s+burn\b/, /\bburn(ed|t)\s+bad\b/],
    summaryLabel: 'severe burn',
    ruleHint: 'RF-TRAUMA-01',
    isDanger: true,
  },
  {
    symptom: 'high_risk_injury',
    patterns: [
      /\bhead\s+(injury|trauma)\b/,
      /\b(hit|bang(ed)?|knock(ed)?|struck|slam(med)?)\s+(his|her|my|their|the)?\s*head\b/,
      /\b(road|motor|car|okada)\s+accident\b/,
      /\bfell\s+(?:down|from)\s+(?:the\s+)?(height|roof|tree|stairs|steps|ladder|balcony)\b/,
      /\bstab(bed|bing)?\b/,
      /\bgunshot\b/,
      /\bfracture\b/,
      /\bbroken\s+bone\b/,
    ],
    summaryLabel: 'high-risk trauma / head injury',
    ruleHint: 'RF-TRAUMA-01',
    isDanger: true,
  },

  // High fever vs routine fever
  {
    symptom: 'high_fever',
    patterns: [
      /\bhigh\s+fever\b/,
      /\bbody\s+dey\s+burn\b/,
      /\bbody\s+hot\s+(too\s+much|well\s+well|gan|scorch)\b/,
      /\b40\s*°?c\b/,
      /\b39\.[5-9]\s*°?c\b/,
      /\bzazzabi\s+mai\s+zafi\s+sosai\b/,
      /\baru\s+ya\s+na-ekpo\s+oku\s+nke\s+ukwuu\b/,
    ],
    summaryLabel: 'high fever',
    ruleHint: 'RF-PED-01',
    isDanger: true,
  },
  {
    symptom: 'fever',
    patterns: [
      /\bfever\b/,
      /\bbody\s+(dey\s+)?hot\b/,
      /\bhotness\b/,
      /\biba\b/,
      /\bzazzabi\b/,
      /\bahu\s+oku\b/,
    ],
    summaryLabel: 'fever',
  },
  {
    symptom: 'malaria_check',
    patterns: [/\bmalaria\b/, /\brdt\b/, /\bbitter\s+mouth\b/, /\bmouth\s+dey\s+bitter\b/],
    summaryLabel: 'malaria symptoms / RDT request',
  },
  {
    symptom: 'chills',
    patterns: [/\bchills?\b/, /\bcold\s+dey\s+catch\b/, /\bshiver(ing)?\b/, /\bsanyi\b/, /\boyi\b/],
    summaryLabel: 'chills / shivering',
  },
  {
    symptom: 'body_ache',
    patterns: [/\bbody\s+(pain|ache|weak|dey\s+pain)\b/, /\bjoint(s)?\s+pain\b/, /\bciwon\s+jiki\b/, /\bara\s+n\s+ro\s+mi\b/],
    summaryLabel: 'body aches',
  },
  {
    symptom: 'headache',
    patterns: [/\bheadache\b/, /\bhead\s+dey\s+pain\b/, /\bori\s+n\s+fo\b/, /\bciwon\s+kai\b/, /\bisi\s+owuwa\b/],
    summaryLabel: 'headache',
  },

  // Routine cohorts
  {
    symptom: 'antenatal_visit',
    patterns: [
      /\bantenatal\b/,
      /\banc\b/,
      /\bclinic\s+day\b.*\bpregnan/,
      /\bcheck\s+(my\s+)?baby\b/,
      /\biwosan\s+aboyun\b/,
      /\bzuwa\s+awo\b/,
      /\bawo\s+ciki\b/,
      /\bime\b.*\blelee\b/,
    ],
    summaryLabel: 'routine antenatal checkup',
  },
  {
    symptom: 'immunization',
    patterns: [
      /\bimmuniz\w*\b/,
      /\bvaccin\w*\b/,
      /\bpolio\b/,
      /\bbcg\b/,
      /\bpenta\w*\b/,
      /\bneedle\s+for\s+baby\b/,
      /\babere\s+ajesara\b/,
      /\bajesara\b/,
      /\ballurar\s+rigakafi\b/,
      /\bogwu\s+mgbochi\b/,
    ],
    summaryLabel: 'routine childhood immunization',
  },
  {
    symptom: 'bp_check',
    patterns: [
      /\b(check\s+)?(my\s+)?bp\b/,
      /\bblood\s+pressure\b/,
      /\bhypertension\b/,
      /\bhawan\s+jini\b/,
      /\beje\s+riru\b/,
      /\bobara\s+mgbali\s+elu\b/,
    ],
    summaryLabel: 'blood pressure check',
  },
  {
    symptom: 'sugar_check',
    patterns: [/\bsugar\b/, /\bdiabet\w*\b/, /\bglucose\b/, /\bciwon\s+suga\b/],
    summaryLabel: 'blood sugar check',
  },
  {
    symptom: 'medication_refill',
    patterns: [
      /\brefill\b/,
      /\bdrug(s)?\s+(don\s+)?finish\b/,
      /\bmedicine\s+finish\b/,
      /\bcollect\s+(my\s+)?(drug|medicine|tablet)s?\b/,
      /\boogun\s+mi\s+ti\s+tan\b/,
      /\bmagani\s+na\s+ya\s+kare\b/,
      /\bogwu\s+m\s+agwula\b/,
    ],
    summaryLabel: 'chronic medication refill',
  },
  {
    symptom: 'wound_dressing',
    patterns: [
      /\bwound\b/,
      /\bdressing\b/,
      /\bbandage\b/,
      /\bstitch\w*\b/,
      /\bsuture\b/,
      /\bclean\b.*\bsore\b/,
      /\bchange\b.*\bplaster\b/,
    ],
    summaryLabel: 'wound dressing / follow-up',
  },
  {
    symptom: 'cough_mild',
    patterns: [/\bcough\b/, /\bcatarrh\b/, /\btari\b/, /\biko\b/],
    summaryLabel: 'mild cough / catarrh',
  },
  {
    symptom: 'rash_mild',
    patterns: [/\brash\b/, /\bitch(ing|y)?\b/, /\bskin\b/],
    summaryLabel: 'skin rash / itching',
  },
];

const PREGNANCY_PATTERNS = [
  /\bpregnan(t|cy)\b/,
  /\bget\s+belle\b/,
  /\bget\s+belly\b/,
  /\bcarrying\s+(a\s+)?baby\b/,
  /\bexpecting\b/,
  /\bantenatal\b/,
  /\banc\b/,
  /\baboyun\b/,
  /\bloyun\b/,
  /\bmai\s+ciki\b/,
  /\bawo\s+ciki\b/,
  /\bdi\s+ime\b/,
];

// Subsumption: when a stronger specific symptom matches overlapping text,
// drop the weaker parent code so confidence is never double-counted.
const SUBSUMED_BY: Partial<Record<SymptomCode, SymptomCode[]>> = {
  headache: ['severe_headache'],
  fever: ['high_fever'],
  vaginal_bleeding: ['heavy_bleeding'],
};

const NEGATION_RE =
  /\b(?:no|not|without|denies|denied|deny|zero|none|absent|never\s+had|free\s+of|has\s+no|have\s+no|had\s+no|is\s+no|are\s+no|no\s+get|no\s+be|no\s+bi|ko\s+si|babu|enweghi)\b/g;

// Double-negation / hedging cues that make a symptom assertion ambiguous (must go to nurse review!)
const AMBIGUOUS_HEDGE_RE =
  /\b(?:cannot\s+say|can't\s+say|couldn't\s+say|not\s+sure\s+(?:if|whether|that)?|hard\s+to\s+say|not\s+certain|don't\s+know\s+(?:if|whether)|might\s+not\s+have\s+no)\b/;

function getClauseBounds(norm: string, pos: number): { start: number; end: number } {
  let start = 0;
  for (let i = pos - 1; i >= 0; i--) {
    const ch = norm[i];
    if (ch === '.' || ch === ',' || ch === ';' || ch === '!' || ch === '?' || ch === '\n' || ch === ':') {
      start = i + 1;
      break;
    }
  }
  const before = norm.slice(start, pos);
  const contrastMatch = before.match(/.*\b(?:but|however|except|yet|though|instead)\b/i);
  if (contrastMatch) {
    start += contrastMatch[0].length;
  }

  let end = norm.length;
  for (let i = pos; i < norm.length; i++) {
    const ch = norm[i];
    if (ch === '.' || ch === ',' || ch === ';' || ch === '!' || ch === '?' || ch === '\n' || ch === ':') {
      end = i;
      break;
    }
  }
  const after = norm.slice(pos, end);
  const afterContrast = after.match(/\b(?:but|however|except|yet|though|instead)\b/i);
  if (afterContrast && afterContrast.index !== undefined) {
    end = pos + afterContrast.index;
  }
  return { start, end };
}

function findNegationBefore(norm: string, matchStart: number): { negStart: number | null; ambiguous: boolean } {
  const { start: clauseStart } = getClauseBounds(norm, matchStart);
  const prefix = norm.slice(clauseStart, matchStart);

  // Keep negation scope local within 40 chars inside the same clause
  const windowOffset = Math.max(0, prefix.length - 40);
  const windowText = prefix.slice(windowOffset);
  const absBase = clauseStart + windowOffset;

  let lastNegStart: number | null = null;
  let lastNegEnd = -1;
  NEGATION_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = NEGATION_RE.exec(windowText)) !== null) {
    lastNegStart = absBase + m.index;
    lastNegEnd = absBase + m.index + m[0].length;
  }
  if (lastNegStart === null) return { negStart: null, ambiguous: false };

  // Check if an explicit positive verb intervened between negation and the matched symptom
  const between = norm.slice(lastNegEnd, matchStart);
  if (/\b(and\s+(i|he|she|my|we)\s+(have|has|get|feel|came)|only\s+have|just\s+have|got)\b/.test(between)) {
    return { negStart: null, ambiguous: false };
  }

  // Check for double-negation or hedging earlier in the same clause (e.g. "I cannot say I have no chest pain")
  const beforeNeg = norm.slice(clauseStart, lastNegStart);
  if (AMBIGUOUS_HEDGE_RE.test(beforeNeg)) {
    return { negStart: clauseStart + (beforeNeg.search(/\S/) >= 0 ? beforeNeg.search(/\S/) : 0), ambiguous: true };
  }

  return { negStart: lastNegStart, ambiguous: false };
}

function findNegationAfter(norm: string, matchEnd: number): boolean {
  const { end: clauseEnd } = getClauseBounds(norm, matchEnd);
  const suffix = norm.slice(matchEnd, Math.min(clauseEnd, matchEnd + 24));
  return /^\s+(is\s+absent|has\s+stopped|stopped\s+completely|denied)\b/.test(suffix);
}

// Enforce the clinical <= 6 week (<= 42 day) postpartum window accurately.
function detectPostpartum(norm: string): { isPostpartum: boolean; span?: { start: number; end: number } } {
  const timedRe =
    /\b(?:gave\s+birth|delivered|had\s+(?:a|my)\s+baby|born\s+(?:a|my)\s+baby|childbirth|delivery)\s+(\d{1,3})\s*(day|days|week|weeks|wk|wks|month|months)\b(?:\s+ago)?/;
  const timed = timedRe.exec(norm);
  if (timed && timed.index !== undefined) {
    const neg = findNegationBefore(norm, timed.index);
    if (neg.negStart === null) {
      const qty = Number(timed[1]);
      const unit = timed[2];
      const withinSixWeeks =
        unit.startsWith('day')
          ? qty <= 42
          : unit.startsWith('w')
            ? qty <= 6
            : qty <= 1;
      if (withinSixWeeks) {
        return { isPostpartum: true, span: { start: timed.index, end: timed.index + timed[0].length } };
      }
      // Explicitly stated delivery outside 6-week postpartum window -> NOT postpartum
      return { isPostpartum: false };
    }
  }

  const recentPatterns = [
    /\bpostpartum\b/,
    /\bpost-partum\b/,
    /\bjust\s+(?:gave\s+birth|delivered|had\s+(?:a|my)\s+baby|born\s+(?:a\s+)?baby)\b/,
    /\bafter\s+(?:delivery|childbirth|giving\s+birth)\b/,
    /\b(?:delivered|gave\s+birth)\s+(?:yesterday|last\s+week|this\s+week)\b/,
    /\bnew\s+mother\b/,
    /\bbimo\s+tuntun\b/,
    /\bbayan\s+haihuwa\b/,
    /\bmgbe\s+m\s+muru\s+nwa\b/,
  ];

  for (const p of recentPatterns) {
    const m = p.exec(norm);
    if (m && m.index !== undefined) {
      const neg = findNegationBefore(norm, m.index);
      if (neg.negStart === null) {
        return { isPostpartum: true, span: { start: m.index, end: m.index + m[0].length } };
      }
    }
  }
  return { isPostpartum: false };
}

interface ParsedAge {
  ageYears: number | null;
  ageMonths: number | null;
  ageDays: number | null;
  span?: { start: number; end: number };
}

function extractAge(norm: string): ParsedAge {
  const dayMatch = norm.match(/\b(\d{1,2})[\s-]*(?:day|days)(?:[\s-]*old)?\b/);
  if (dayMatch && /old|newborn|baby|infant|neonate|pikin|born/.test(norm)) {
    const days = Number(dayMatch[1]);
    if (days >= 0 && days <= 90) {
      return {
        ageDays: days,
        ageMonths: Number((days / 30).toFixed(2)),
        ageYears: Number((days / 365).toFixed(3)),
        span: { start: dayMatch.index!, end: dayMatch.index! + dayMatch[0].length },
      };
    }
  }

  const weekMatch = norm.match(/\b(\d{1,2})[\s-]*(?:week|weeks|wk|wks)(?:[\s-]*old)?\b/);
  if (weekMatch && /old|newborn|baby|infant|neonate|pikin|born|vaccine|immuniz/.test(norm)) {
    const weeks = Number(weekMatch[1]);
    if (weeks >= 0 && weeks <= 24) {
      const days = weeks * 7;
      return {
        ageDays: days,
        ageMonths: Number((days / 30).toFixed(2)),
        ageYears: Number((days / 365).toFixed(3)),
        span: { start: weekMatch.index!, end: weekMatch.index! + weekMatch[0].length },
      };
    }
  }

  const monthMatch = norm.match(/\b(\d{1,2})[\s-]*(?:month|months|mo|mth|mths)(?:[\s-]*old)?\b/);
  if (monthMatch) {
    const months = Number(monthMatch[1]);
    if (months >= 0 && months <= 36) {
      return {
        ageDays: months < 2 ? Math.round(months * 30) : null,
        ageMonths: months,
        ageYears: Number((months / 12).toFixed(2)),
        span: { start: monthMatch.index!, end: monthMatch.index! + monthMatch[0].length },
      };
    }
  }

  const yearMatch = norm.match(/\b(\d{1,3})[\s-]*(?:year|years|yr|yrs|odun|shekara|afo)(?:[\s-]*old)?\b/);
  if (yearMatch) {
    const yrs = Number(yearMatch[1]);
    if (yrs >= 0 && yrs <= 120) {
      return {
        ageDays: null,
        ageMonths: yrs < 3 ? yrs * 12 : null,
        ageYears: yrs,
        span: { start: yearMatch.index!, end: yearMatch.index! + yearMatch[0].length },
      };
    }
  }

  const newbornMatch = norm.match(/\b(?:newborn|neonate|just\s+born)\b/);
  if (newbornMatch) {
    return {
      ageDays: 14,
      ageMonths: 0.5,
      ageYears: 0.04,
      span: { start: newbornMatch.index!, end: newbornMatch.index! + newbornMatch[0].length },
    };
  }

  const infantMatch = norm.match(/\b(?:infant|baby)\b/);
  if (infantMatch && !/\b(?:carrying\s+(?:a\s+)?baby|check\s+(?:my\s+)?baby|had\s+(?:a|my)\s+baby|baby\s+(?:no|not)\s+(?:dey\s+)?(?:kick|mov))\b/.test(norm)) {
    return {
      ageDays: null,
      ageMonths: 6,
      ageYears: 0.5,
      span: { start: infantMatch.index!, end: infantMatch.index! + infantMatch[0].length },
    };
  }

  const toddlerMatch = norm.match(/\b(?:pikin|toddler|small\s+child)\b/);
  if (toddlerMatch) {
    return {
      ageDays: null,
      ageMonths: 24,
      ageYears: 2,
      span: { start: toddlerMatch.index!, end: toddlerMatch.index! + toddlerMatch[0].length },
    };
  }

  return { ageYears: null, ageMonths: null, ageDays: null };
}

function extractDurationHours(norm: string): number | null {
  const dayMatch = norm.match(/\b(\d{1,2})\s*day/);
  if (dayMatch) return Number(dayMatch[1]) * 24;
  if (/\byesterday\b/.test(norm) || /\bsince\s+last\s+night\b/.test(norm)) return 18;
  if (/\bthis\s+morning\b/.test(norm)) return 4;
  const hourMatch = norm.match(/\b(\d{1,2})\s*(?:hour|hr)/);
  if (hourMatch) return Number(hourMatch[1]);
  return null;
}

const RELATIVE_RE =
  /\bmy\s+(mother|mama|mum|mom|father|papa|dad|husband|wife|brother|sister|uncle|aunt|friend|neighbor|neighbour)\b/;

interface SubjectInfo {
  conflict: boolean;
  relative?: string;
  relativeClause?: { start: number; end: number };
  relativeIsPastOnly: boolean;
  span?: { start: number; end: number };
}

function detectSubjectSwitch(norm: string): SubjectInfo {
  const relMatch = RELATIVE_RE.exec(norm);
  if (!relMatch || relMatch.index === undefined) {
    return { conflict: false, relativeIsPastOnly: false };
  }
  const selfCareRe =
    /\b(?:i\s+(?:came|am\s+here|'m\s+here|want|need)\s+(?:for|to\s+(?:get|check|collect))\b|for\s+my\s+(?:own\s+)?(?:refill|bp|checkup|malaria|test|vitals|medicine|drugs?)|my\s+own\s+(?:refill|bp|checkup))\b/;
  const selfCareMatch = selfCareRe.exec(norm);
  if (!selfCareMatch || selfCareMatch.index === undefined) {
    return { conflict: false, relativeIsPastOnly: false };
  }

  const relClause = getClauseBounds(norm, relMatch.index);
  const relClauseText = norm.slice(relClause.start, relClause.end);
  const relativeIsPastOnly = /\b(?:had|was|yesterday|last\s+week|last\s+month|ago)\b/.test(relClauseText) &&
    !/\b(?:now|today|currently|is\s+having|right\s+now)\b/.test(relClauseText);

  return {
    conflict: true,
    relative: relMatch[1],
    relativeClause: relClause,
    relativeIsPastOnly,
    span: { start: relMatch.index, end: relMatch.index + relMatch[0].length },
  };
}

export function detectLanguage(text: string, fallback: SupportedLanguage = 'en'): SupportedLanguage {
  const { norm } = normalizeWithMap(text);
  const scores: Record<SupportedLanguage, number> = { en: 0, pcm: 0, yo: 0, ha: 0, ig: 0 };

  const pcmHits = norm.match(/\b(dey|pikin|abeg|comot|belle|don|wahala|well well|chop)\b/g);
  const yoHits = norm.match(/\b(aboyun|loyun|ori n fo|oogun|eje n jade|ko le jeun|ko si|iba|ajesara|sokunkun|kaaro)\b/g);
  const haHits = norm.match(/\b(zazzabi|ciwon|jini|yaro|magani|hawan jini|awo|mai ciki|allurar|numfashi|kwana|haihuwa|ina da)\b/g);
  const igHits = norm.match(/\b(ogwu|obara|ahu oku|di ime|anya|anaghi eri|isi na-awa|ututu|agwula|obi na-egbu|mana)\b/g);

  if (pcmHits) scores.pcm = pcmHits.length;
  if (yoHits) scores.yo = yoHits.length;
  if (haHits) scores.ha = haHits.length;
  if (igHits) scores.ig = igHits.length;

  let best: SupportedLanguage = fallback;
  let bestScore = 0;
  for (const l of ['yo', 'ha', 'ig', 'pcm'] as SupportedLanguage[]) {
    if (scores[l] > bestScore) {
      bestScore = scores[l];
      best = l;
    }
  }
  return bestScore > 0 ? best : fallback;
}

function resolvePregnancyStatus(override?: PregnancyStatus | boolean | null): PregnancyStatus {
  if (override === true || override === 'yes') return 'yes';
  if (override === false || override === 'no') return 'no';
  return 'unknown';
}

export function parseMultilingualComplaint(params: {
  rawText: string;
  patientName?: string;
  languageHint?: SupportedLanguage;
  ageOverride?: number | null;
  ageMonthsOverride?: number | null;
  pregnantOverride?: PregnancyStatus | boolean | null;
  postpartumOverride?: boolean;
  vitals?: VitalSigns;
}): IntakeExtraction {
  const {
    rawText,
    patientName = 'Walk-in Patient',
    languageHint = 'en',
    ageOverride,
    ageMonthsOverride,
    pregnantOverride,
    postpartumOverride = false,
    vitals,
  } = params;
  const cleaned = rawText.trim();
  const nt = normalizeWithMap(cleaned);
  const { norm } = nt;
  const language = detectLanguage(cleaned, languageHint);
  const invalidVitals = validateVitalSigns(vitals);

  interface RawMatch {
    rule: PhraseRule;
    normStart: number;
    normEnd: number;
    status: 'affirmed' | 'negated' | 'ambiguous';
    negStart: number | null;
  }

  const rawMatches: RawMatch[] = [];

  // Scan ALL occurrences of every pattern per rule so an earlier denial ("no chest pain yesterday")
  // NEVER hides a later affirmation ("but I have chest pain now").
  for (const rule of PHRASE_RULES) {
    const ruleHits: RawMatch[] = [];
    for (const pattern of rule.patterns) {
      const globalRe = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
      let m: RegExpExecArray | null;
      while ((m = globalRe.exec(norm)) !== null) {
        if (m[0].length === 0) {
          globalRe.lastIndex += 1;
          continue;
        }
        const mStart = m.index;
        const mEnd = m.index + m[0].length;
        // Skip duplicate overlap already caught by a more specific pattern on the same rule
        if (ruleHits.some((h) => mStart < h.normEnd && mEnd > h.normStart)) {
          continue;
        }

        let status: 'affirmed' | 'negated' | 'ambiguous' = 'affirmed';
        let negStart: number | null = null;

        if (!rule.inherentNegation) {
          const neg = findNegationBefore(norm, mStart);
          if (neg.ambiguous) {
            status = 'ambiguous';
            negStart = neg.negStart;
          } else if (neg.negStart !== null || findNegationAfter(norm, mEnd)) {
            status = 'negated';
            negStart = neg.negStart;
          }
        }

        ruleHits.push({ rule, normStart: mStart, normEnd: mEnd, status, negStart });
      }
    }
    rawMatches.push(...ruleHits);
  }

  // Subject switching check (e.g. "I am here for BP refill but my brother had chest pain yesterday")
  const subj = detectSubjectSwitch(norm);
  const subjectConflict = subj.conflict;
  const subjectNote = subjectConflict
    ? `Complaint mentions both ${subj.relative} and the speaker — nurse must confirm whom is being checked in.`
    : undefined;

  // If a symptom occurs ONLY inside a past-tense relative-only clause while the speaker came for themselves,
  // quarantine it from being attributed directly to the speaker (subjectConflict still routes to Nurse Manual Review).
  const isInPastRelativeClause = (m: RawMatch): boolean => {
    if (!subj.conflict || !subj.relativeIsPastOnly || !subj.relativeClause) return false;
    return m.normStart >= subj.relativeClause.start && m.normEnd <= subj.relativeClause.end;
  };

  // Detect pregnancy and <=6-week postpartum signals in text
  let textSaysPregnant = false;
  let pregSpan: { start: number; end: number } | null = null;
  for (const p of PREGNANCY_PATTERNS) {
    const m = p.exec(norm);
    if (m && m.index !== undefined) {
      const neg = findNegationBefore(norm, m.index);
      if (neg.negStart === null) {
        textSaysPregnant = true;
        pregSpan = { start: m.index, end: m.index + m[0].length };
        break;
      }
    }
  }

  const ppDetected = detectPostpartum(norm);
  const pregnancyStatus = resolvePregnancyStatus(pregnantOverride);
  const pregnancyConflict = pregnancyStatus === 'no' && textSaysPregnant;
  const isPregnant =
    pregnancyStatus === 'yes' ? true : pregnancyStatus === 'no' ? false : textSaysPregnant;
  const isPostpartum = Boolean(postpartumOverride || ppDetected.isPostpartum);

  // Separate affirmed, ambiguous, and negated matches.
  // Any affirmed occurrence of a symptom overrides an earlier denial of that same symptom!
  const affirmedMatches = rawMatches.filter((m) => m.status === 'affirmed' && !isInPastRelativeClause(m));
  const ambiguousMatches = rawMatches.filter((m) => m.status === 'ambiguous');
  const negatedMatches = rawMatches.filter((m) => m.status === 'negated');
  const quarantinedRelativeMatches = rawMatches.filter((m) => m.status === 'affirmed' && isInPastRelativeClause(m));

  const affirmedSet = new Set(affirmedMatches.map((m) => m.rule.symptom));
  const filteredAffirmed = affirmedMatches.filter((m) => {
    const subsumers = SUBSUMED_BY[m.rule.symptom];
    if (!subsumers) return true;
    return !subsumers.some((parent) => affirmedSet.has(parent));
  });

  const matchedSymptoms: SymptomCode[] = [];
  const matchedPhrases: string[] = [];
  const summaryParts: string[] = [];
  const matchedSpans: MatchedSpan[] = [];

  for (const m of filteredAffirmed) {
    let symptom = m.rule.symptom;
    let label = m.rule.summaryLabel;
    let ruleHint = m.rule.ruleHint;
    let isDanger = Boolean(m.rule.isDanger);

    if (symptom === 'vaginal_bleeding' && !isPregnant && !isPostpartum && !pregnancyConflict) {
      const explicitVaginal = /\bvaginal\b|\bdown\s+there\b/.test(norm);
      if (!explicitVaginal) {
        if (/\b(heavy|profuse|nonstop|non-stop|plenty|gushing)\b/.test(norm)) {
          symptom = 'heavy_bleeding';
          label = 'heavy bleeding';
          ruleHint = 'RF-TRAUMA-01';
          isDanger = true;
        } else {
          symptom = 'unclear_bleeding';
          label = 'bleeding (origin unclear — nurse assessment)';
          ruleHint = 'FS-BLEED-01';
          isDanger = true;
        }
      }
    }

    if (!matchedSymptoms.includes(symptom)) {
      matchedSymptoms.push(symptom);
      summaryParts.push(label);
    }

    const orig = mapSpan(nt, m.normStart, m.normEnd, cleaned);
    const origText = cleaned.slice(orig.start, orig.end);
    matchedPhrases.push(origText);
    matchedSpans.push({
      start: orig.start,
      end: orig.end,
      text: origText,
      symptom,
      kind: isDanger ? 'danger' : 'routine',
      label,
      ruleHint,
    });
  }

  const ambiguousSymptoms: SymptomCode[] = [];
  for (const m of ambiguousMatches) {
    if (!affirmedSet.has(m.rule.symptom) && !ambiguousSymptoms.includes(m.rule.symptom)) {
      ambiguousSymptoms.push(m.rule.symptom);
    }
    const spanStart = m.negStart !== null ? m.negStart : m.normStart;
    const orig = mapSpan(nt, spanStart, m.normEnd, cleaned);
    matchedSpans.push({
      start: orig.start,
      end: orig.end,
      text: cleaned.slice(orig.start, orig.end),
      symptom: m.rule.symptom,
      kind: 'conflict',
      label: `unclear phrasing for ${m.rule.summaryLabel} — nurse check`,
      ruleHint: 'FS-AMBIG-01',
    });
  }

  for (const m of quarantinedRelativeMatches) {
    const orig = mapSpan(nt, m.normStart, m.normEnd, cleaned);
    matchedSpans.push({
      start: orig.start,
      end: orig.end,
      text: cleaned.slice(orig.start, orig.end),
      symptom: m.rule.symptom,
      kind: 'conflict',
      label: `attributed to ${subj.relative} (past) — verify who needs care`,
      ruleHint: 'FS-SUBJ-01',
    });
  }

  const negatedSymptoms: SymptomCode[] = [];
  for (const m of negatedMatches) {
    // Only record in negatedSymptoms if the symptom was NOT also affirmed elsewhere in the note
    if (!affirmedSet.has(m.rule.symptom) && !ambiguousSymptoms.includes(m.rule.symptom)) {
      if (!negatedSymptoms.includes(m.rule.symptom)) {
        negatedSymptoms.push(m.rule.symptom);
      }
    }
    const spanStart = m.negStart !== null ? m.negStart : m.normStart;
    const orig = mapSpan(nt, spanStart, m.normEnd, cleaned);
    matchedSpans.push({
      start: orig.start,
      end: orig.end,
      text: cleaned.slice(orig.start, orig.end),
      symptom: m.rule.symptom,
      kind: 'negated',
      label: `denied ${m.rule.summaryLabel}`,
    });
  }

  if (pregSpan) {
    const orig = mapSpan(nt, pregSpan.start, pregSpan.end, cleaned);
    matchedSpans.push({
      start: orig.start,
      end: orig.end,
      text: cleaned.slice(orig.start, orig.end),
      kind: pregnancyConflict ? 'conflict' : 'context',
      label: pregnancyConflict ? 'conflicts with Not-pregnant override' : 'pregnant',
      ruleHint: pregnancyConflict ? 'FS-CONFLICT-01' : 'RF-MAT-01',
    });
  }

  if (ppDetected.span) {
    const orig = mapSpan(nt, ppDetected.span.start, ppDetected.span.end, cleaned);
    matchedSpans.push({
      start: orig.start,
      end: orig.end,
      text: cleaned.slice(orig.start, orig.end),
      kind: 'context',
      label: 'recent delivery (<=6 wks)',
      ruleHint: 'RF-MAT-01',
    });
  }

  if (subj.span) {
    const orig = mapSpan(nt, subj.span.start, subj.span.end, cleaned);
    matchedSpans.push({
      start: orig.start,
      end: orig.end,
      text: cleaned.slice(orig.start, orig.end),
      kind: 'conflict',
      label: 'different person referenced — verify patient',
      ruleHint: 'FS-SUBJ-01',
    });
  }

  const parsedAge = extractAge(norm);
  let ageYears: number | null = null;
  let ageMonths: number | null = null;
  let ageDays: number | null = null;

  if (ageMonthsOverride !== undefined && ageMonthsOverride !== null && Number.isFinite(ageMonthsOverride)) {
    ageMonths = ageMonthsOverride;
    ageYears = Number((ageMonthsOverride / 12).toFixed(2));
    ageDays = ageMonthsOverride < 2 ? Math.round(ageMonthsOverride * 30) : null;
  } else if (ageOverride !== undefined && ageOverride !== null && Number.isFinite(ageOverride)) {
    ageYears = ageOverride;
    ageMonths = ageOverride < 3 ? Number((ageOverride * 12).toFixed(1)) : null;
  } else if (!subjectConflict) {
    ageYears = parsedAge.ageYears;
    ageMonths = parsedAge.ageMonths;
    ageDays = parsedAge.ageDays;
    if (parsedAge.span) {
      const orig = mapSpan(nt, parsedAge.span.start, parsedAge.span.end, cleaned);
      matchedSpans.push({
        start: orig.start,
        end: orig.end,
        text: cleaned.slice(orig.start, orig.end),
        kind: 'context',
        label: ageDays !== null && ageDays < 60 ? `age ${ageDays}d` : ageMonths !== null && ageMonths < 24 ? `age ${ageMonths}mo` : `age ${ageYears}y`,
        ruleHint: ageYears !== null && ageYears < 5 ? 'RF-PED-01' : undefined,
      });
    }
  }

  const uniqueSymptoms = Array.from(new Set(matchedSymptoms));
  const durationHours = extractDurationHours(norm);

  // Deduplicate overlapping spans (priority: danger > conflict > negated > routine > context)
  const kindRank: Record<MatchedSpan['kind'], number> = {
    danger: 5,
    conflict: 4,
    negated: 3,
    routine: 2,
    context: 1,
  };
  const sortedSpans = [...matchedSpans].sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    return kindRank[b.kind] - kindRank[a.kind];
  });
  const nonOverlappingSpans: MatchedSpan[] = [];
  for (const sp of sortedSpans) {
    if (sp.end <= sp.start) continue;
    const prev = nonOverlappingSpans[nonOverlappingSpans.length - 1];
    if (prev && sp.start < prev.end) {
      if (kindRank[sp.kind] > kindRank[prev.kind]) {
        nonOverlappingSpans[nonOverlappingSpans.length - 1] = sp;
      }
      continue;
    }
    nonOverlappingSpans.push(sp);
  }

  const distinctAffirmedSignals = nonOverlappingSpans.filter(
    (s) => s.kind === 'danger' || s.kind === 'routine'
  ).length;

  let confidence = 0.35;
  if (distinctAffirmedSignals >= 2 && uniqueSymptoms.length >= 2) {
    confidence = 0.91;
  } else if (uniqueSymptoms.length >= 1) {
    confidence = cleaned.split(/\s+/).length >= 3 ? 0.84 : 0.76;
  } else if (isPregnant && negatedSymptoms.length === 0) {
    confidence = 0.72;
  }

  if (/\b(unclear|not\s+sure|just\s+tired|somehow|hmm|don't\s+know)\b/.test(norm) && uniqueSymptoms.length === 0) {
    confidence = 0.42;
  }
  if (ambiguousSymptoms.length > 0 || invalidVitals.length > 0) {
    confidence = Math.min(confidence, 0.58);
  }

  const contextTags: string[] = [];
  if (isPregnant) contextTags.push('pregnant');
  if (pregnancyConflict) contextTags.push('pregnancy conflict');
  if (isPostpartum) contextTags.push('postpartum <=6w');
  if (ageDays !== null && ageDays < 60) contextTags.push(`age ${ageDays}d`);
  else if (ageMonths !== null && ageMonths < 24) contextTags.push(`age ${ageMonths}mo`);
  else if (ageYears !== null) contextTags.push(`age ${ageYears}y`);
  if (durationHours !== null) contextTags.push(`${durationHours}h duration`);

  const deniedSuffix =
    negatedSymptoms.length > 0
      ? ` (denied: ${negatedSymptoms.map((s) => s.replace(/_/g, ' ')).join(', ')})`
      : '';

  const englishSummary =
    summaryParts.length > 0
      ? `${contextTags.length ? `[${contextTags.join(', ')}] ` : ''}${Array.from(new Set(summaryParts)).join(', ')}${deniedSuffix}.`
      : negatedSymptoms.length > 0
        ? `Only denied symptoms extracted${deniedSuffix} — requires nurse triage verification.`
        : 'Unclassified complaint — requires nurse triage verification.';

  const ambiguityNote =
    ambiguousSymptoms.length > 0
      ? `Ambiguous phrasing around ${ambiguousSymptoms.map((s) => s.replace(/_/g, ' ')).join(', ')} — nurse should verify directly.`
      : undefined;

  return {
    rawText: cleaned,
    language,
    englishSummary,
    patientName: patientName.trim() || 'Walk-in Patient',
    ageYears,
    ageMonths,
    ageDays,
    isPregnant,
    pregnancyStatus,
    pregnancyConflict,
    isPostpartum,
    subjectConflict,
    subjectNote,
    symptoms: uniqueSymptoms,
    negatedSymptoms,
    ambiguousSymptoms,
    ambiguityNote,
    invalidVitals,
    durationHours,
    vitals,
    confidence,
    extractionSource: 'deterministic-nlp',
    matchedPhrases: Array.from(new Set(matchedPhrases)),
    matchedSpans: nonOverlappingSpans,
  };
}

export async function extractWithOptionalGemini(params: {
  rawText: string;
  patientName?: string;
  languageHint?: SupportedLanguage;
  ageOverride?: number | null;
  ageMonthsOverride?: number | null;
  pregnantOverride?: PregnancyStatus | boolean | null;
  postpartumOverride?: boolean;
  vitals?: VitalSigns;
  geminiApiKey?: string;
  signal?: AbortSignal;
}): Promise<IntakeExtraction> {
  const local = parseMultilingualComplaint(params);
  const apiKey = params.geminiApiKey?.trim();
  if (!apiKey || !params.rawText.trim()) {
    return local;
  }

  try {
    const allowedSymptoms = Array.from(new Set(PHRASE_RULES.map((r) => r.symptom))).join(', ');
    const prompt = [
      'You are a clinical intake normalizer for a Nigerian Primary Healthcare Centre (PHC).',
      'Do NOT diagnose. Extract ONLY affirmed (non-negated) structured intake facts as strict JSON.',
      `Allowed symptom codes: [${allowedSymptoms}]`,
      'Never include symptoms that the patient explicitly denied.',
      'Return JSON with keys: language ("en"|"pcm"|"yo"|"ha"|"ig"), englishSummary (short plain English), ageYears (number|null), isPregnant (boolean), isPostpartum (boolean), symptoms (array of allowed codes), durationHours (number|null), confidence (0..1).',
      `Complaint: "${params.rawText.replace(/"/g, '\\"')}"`,
    ].join('\n');

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: params.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
        }),
      }
    );

    if (!res.ok) {
      return {
        ...local,
        extractionWarning: `Gemini API returned HTTP ${res.status}; using built-in extraction.`,
      };
    }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return local;
    const parsed = JSON.parse(text);
    const validSet = new Set(PHRASE_RULES.map((r) => r.symptom));
    const negatedSet = new Set(local.negatedSymptoms ?? []);
    const llmSymptoms: SymptomCode[] = Array.isArray(parsed.symptoms)
      ? parsed.symptoms.filter(
          (s: unknown): s is SymptomCode =>
            typeof s === 'string' && validSet.has(s as SymptomCode) && !negatedSet.has(s as SymptomCode)
        )
      : [];

    const mergedSymptoms = Array.from(new Set([...local.symptoms, ...llmSymptoms]));
    const parsedAgeYears =
      typeof parsed.ageYears === 'number' && Number.isFinite(parsed.ageYears) && parsed.ageYears >= 0 && parsed.ageYears <= 120
        ? parsed.ageYears
        : null;
    const parsedDuration =
      typeof parsed.durationHours === 'number' && Number.isFinite(parsed.durationHours) && parsed.durationHours >= 0
        ? parsed.durationHours
        : null;
    const parsedConf =
      typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
        ? Math.max(0, Math.min(1, parsed.confidence))
        : local.confidence;

    const status = resolvePregnancyStatus(params.pregnantOverride);
    const llmPregnant = parsed.isPregnant === true;
    const pregnancyConflict = local.pregnancyConflict || (status === 'no' && llmPregnant);
    const isPregnant = status === 'yes' ? true : status === 'no' ? false : Boolean(llmPregnant || local.isPregnant);

    return {
      ...local,
      language: ['en', 'pcm', 'yo', 'ha', 'ig'].includes(parsed.language) ? parsed.language : local.language,
      englishSummary:
        typeof parsed.englishSummary === 'string' && parsed.englishSummary.trim()
          ? parsed.englishSummary.trim()
          : local.englishSummary,
      ageYears:
        params.ageOverride !== undefined && params.ageOverride !== null
          ? params.ageOverride
          : local.subjectConflict
            ? null
            : (parsedAgeYears ?? local.ageYears),
      isPregnant,
      pregnancyConflict,
      isPostpartum: Boolean(params.postpartumOverride || parsed.isPostpartum === true || local.isPostpartum),
      symptoms: mergedSymptoms,
      durationHours: parsedDuration ?? local.durationHours,
      confidence: parsedConf,
      extractionSource: 'gemini-2.5-flash',
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      ...local,
      extractionWarning: 'Gemini request failed; using built-in extraction.',
    };
  }
}
