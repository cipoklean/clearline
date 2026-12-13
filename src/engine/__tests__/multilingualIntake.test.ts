import { describe, expect, it } from 'vitest';
import { parseMultilingualComplaint } from '../multilingualIntake';
import { evaluateTriageRules } from '../triageRules';
import { MULTILINGUAL_VOICE_PRESETS } from '../presets';
import { CohortId, SupportedLanguage } from '../types';

interface PresetExpectation {
  lane: CohortId;
  language: SupportedLanguage;
  ruleIds: string[];
}

const EXPECTED: Record<string, PresetExpectation> = {
  'pcm-malaria': { lane: 'malaria_rdt', language: 'pcm', ruleIds: [] },
  'pcm-ped-redflag': { lane: 'red_flag', language: 'pcm', ruleIds: ['RF-PED-01'] },
  'yo-mat-redflag': { lane: 'red_flag', language: 'yo', ruleIds: ['RF-MAT-01'] },
  'ha-refill': { lane: 'chronic_refill', language: 'ha', ruleIds: [] },
  'ig-anc': { lane: 'antenatal', language: 'ig', ruleIds: [] },
  'en-ambiguous': { lane: 'nurse_review', language: 'en', ruleIds: ['FS-CONF-01'] },
};

describe('MULTILINGUAL_VOICE_PRESETS end-to-end (parse -> triage)', () => {
  it('covers all 6 presets', () => {
    expect(MULTILINGUAL_VOICE_PRESETS).toHaveLength(6);
    for (const p of MULTILINGUAL_VOICE_PRESETS) {
      expect(EXPECTED[p.id], `missing expectation for preset ${p.id}`).toBeDefined();
    }
  });

  for (const preset of MULTILINGUAL_VOICE_PRESETS) {
    it(`${preset.id} (${preset.label}) routes to ${EXPECTED[preset.id].lane}`, () => {
      const ex = parseMultilingualComplaint({
        rawText: preset.transcript,
        patientName: preset.patientName,
        languageHint: preset.language,
        ageOverride: preset.ageYears,
        pregnantOverride: preset.isPregnant ? 'yes' : 'unknown',
      });
      const expected = EXPECTED[preset.id];

      expect(ex.language).toBe(expected.language);
      expect(ex.extractionSource).toBe('deterministic-nlp');
      if (expected.lane === 'nurse_review') {
        expect(ex.symptoms).toHaveLength(0);
        expect(ex.confidence).toBeLessThan(0.65);
      } else {
        expect(ex.matchedPhrases.length).toBeGreaterThan(0);
        expect(ex.symptoms.length).toBeGreaterThan(0);
      }

      const decision = evaluateTriageRules(ex);
      expect(decision.lane).toBe(expected.lane);
      const firedIds = decision.firedRules.map((r) => r.ruleId);
      for (const id of expected.ruleIds) {
        expect(firedIds).toContain(id);
      }
      if (expected.ruleIds.length === 0) {
        expect(firedIds.filter((i) => i.startsWith('RF-'))).toHaveLength(0);
      }
      expect(decision.requiresNurseConfirmation).toBe(true);
    });
  }
});

describe('Adversarial clinical safety & multilingual regression suite', () => {
  it('routes "I am pregnant and bleeding" on a fresh kiosk (unknown override) to RF-MAT-01', () => {
    const ex = parseMultilingualComplaint({
      rawText: 'I am pregnant and bleeding',
      pregnantOverride: 'unknown',
    });
    const d = evaluateTriageRules(ex);
    expect(ex.isPregnant).toBe(true);
    expect(d.lane).toBe('red_flag');
    expect(d.firedRules.map((r) => r.ruleId)).toContain('RF-MAT-01');
  });

  it('escalates conflicting pregnancy override ("I am pregnant and bleeding" with override=no)', () => {
    const ex = parseMultilingualComplaint({
      rawText: 'I am pregnant and bleeding',
      pregnantOverride: 'no',
    });
    const d = evaluateTriageRules(ex);
    expect(ex.pregnancyConflict).toBe(true);
    expect(d.lane).toBe('red_flag');
    expect(d.firedRules.map((r) => r.ruleId)).toContain('RF-MAT-01');
  });

  it('routes non-pregnant bleeding of unclear origin to nurse_review, never wound_dressing', () => {
    const ex = parseMultilingualComplaint({
      rawText: 'I have been bleeding since this morning',
      pregnantOverride: 'no',
    });
    const d = evaluateTriageRules(ex);
    expect(ex.symptoms).toContain('unclear_bleeding');
    expect(d.lane).toBe('nurse_review');
    expect(d.firedRules.map((r) => r.ruleId)).toContain('FS-BLEED-01');
  });

  it('handles clause-bound negation for bleeding, fever, and chest pain while preserving affirmative Pidgin danger phrases', () => {
    const n1 = evaluateTriageRules(parseMultilingualComplaint({ rawText: 'No bleeding', pregnantOverride: 'yes' }));
    expect(n1.lane).toBe('nurse_review');
    expect(n1.firedRules.map((r) => r.ruleId)).not.toContain('RF-MAT-01');

    const n2 = evaluateTriageRules(parseMultilingualComplaint({ rawText: 'no fever, just checkup' }));
    expect(n2.lane).toBe('nurse_review');

    const ex3 = parseMultilingualComplaint({ rawText: 'no chest pain today, BP refill' });
    const n3 = evaluateTriageRules(ex3);
    expect(ex3.negatedSymptoms).toContain('chest_pain');
    expect(ex3.matchedSpans?.some((s) => s.kind === 'negated' && /no chest pain/i.test(s.text))).toBe(true);
    expect(n3.lane).toBe('chronic_refill');

    // Affirmative Pidgin danger phrases MUST NOT be treated as negated
    const p1 = evaluateTriageRules(
      parseMultilingualComplaint({ rawText: 'My pikin no dey wake and e no dey fit breathe' })
    );
    expect(p1.lane).toBe('red_flag');
    expect(p1.firedRules.map((r) => r.ruleId)).toEqual(expect.arrayContaining(['RF-PED-01', 'RF-CARD-01', 'RF-NEURO-01']));
  });

  it('handles hyphenated infant ages, vomits everything, and newborn <2m hypothermia', () => {
    const ex1 = parseMultilingualComplaint({
      rawText: 'my 6-month-old vomits everything, here for vaccine',
    });
    expect(ex1.ageMonths).toBe(6);
    expect(ex1.symptoms).toContain('unable_to_feed_drink');
    const d1 = evaluateTriageRules(ex1);
    expect(d1.lane).toBe('red_flag');
    expect(d1.firedRules.map((r) => r.ruleId)).toContain('RF-PED-01');

    const ex2 = parseMultilingualComplaint({
      rawText: 'newborn here for vaccine',
      vitals: { tempC: 35.4 },
    });
    expect(ex2.ageMonths).toBeLessThan(2);
    const d2 = evaluateTriageRules(ex2);
    expect(d2.lane).toBe('red_flag');
    expect(d2.firedRules.map((r) => r.ruleId)).toEqual(expect.arrayContaining(['RF-PED-01', 'RF-VITALS-01']));
  });

  it('handles Unicode diacritics and plain-ASCII Yoruba/Igbo pairs identically and preserves spans', () => {
    const yo = parseMultilingualComplaint({
      rawText: 'Body dey hot, oju mi n sokunkun, aboyun ni mi',
      pregnantOverride: 'unknown',
    });
    expect(yo.isPregnant).toBe(true);
    expect(yo.symptoms).toContain('blurred_vision');
    expect(evaluateTriageRules(yo).lane).toBe('red_flag');

    for (const igText of ['Ọgwụ m agwụla', 'ogwu m agwula']) {
      const ig = parseMultilingualComplaint({ rawText: igText });
      expect(ig.symptoms).toContain('medication_refill');
      expect(evaluateTriageRules(ig).lane).toBe('chronic_refill');
      expect(ig.matchedSpans?.[0].text).toBe(igText);
    }
  });

  it('handles cross-age unresponsiveness, postpartum headache, altered mental state, and benign cut without blood', () => {
    expect(evaluateTriageRules(parseMultilingualComplaint({ rawText: 'My 5 year old is unresponsive' })).lane).toBe(
      'red_flag'
    );
    expect(evaluateTriageRules(parseMultilingualComplaint({ rawText: 'postpartum severe headache' })).lane).toBe(
      'red_flag'
    );
    expect(
      evaluateTriageRules(parseMultilingualComplaint({ rawText: 'He is confused and not making sense' })).lane
    ).toBe('red_flag');

    const cut = parseMultilingualComplaint({ rawText: 'my cut has no blood, just dressing' });
    expect(evaluateTriageRules(cut).lane).toBe('wound_dressing');
  });

  it('detects subject switching when speaker mentions a relative then asks for their own refill', () => {
    const ex = parseMultilingualComplaint({
      rawText: 'My mother is 60 years old, she get chest pain. I came for my refill',
    });
    expect(ex.subjectConflict).toBe(true);
    expect(ex.ageYears).toBeNull();
    const d = evaluateTriageRules(ex);
    expect(d.firedRules.map((r) => r.ruleId)).toContain('FS-SUBJ-01');
  });

  it('does not inflate confidence by double-counting severe_headache as both headache and severe_headache', () => {
    const ex = parseMultilingualComplaint({ rawText: 'postpartum severe headache' });
    expect(ex.symptoms).toEqual(['severe_headache']);
    expect(ex.confidence).toBeLessThan(0.91);
  });

  it('scans all symptom occurrences so an earlier denial never suppresses a later affirmation', () => {
    const c1 = parseMultilingualComplaint({
      rawText: 'No chest pain yesterday but I have chest pain now. BP refill.',
    });
    expect(c1.symptoms).toContain('chest_pain');
    expect(evaluateTriageRules(c1).lane).toBe('red_flag');
    expect(evaluateTriageRules(c1).firedRules.map((r) => r.ruleId)).toContain('RF-CARD-01');

    const c2 = parseMultilingualComplaint({
      rawText: 'I am pregnant. No bleeding yesterday but bleeding now. Antenatal check.',
    });
    expect(c2.symptoms).toContain('vaginal_bleeding');
    expect(evaluateTriageRules(c2).lane).toBe('red_flag');
    expect(evaluateTriageRules(c2).firedRules.map((r) => r.ruleId)).toContain('RF-MAT-01');
  });

  it('enforces the exact <=6-week postpartum window', () => {
    const within = parseMultilingualComplaint({
      rawText: 'I gave birth 9 days ago and I have fever and chills',
    });
    expect(within.isPostpartum).toBe(true);
    expect(evaluateTriageRules(within).lane).toBe('red_flag');
    expect(evaluateTriageRules(within).firedRules.map((r) => r.ruleId)).toContain('RF-MAT-01');

    const outside = parseMultilingualComplaint({
      rawText: 'I delivered 12 weeks ago. Fever and chills',
    });
    expect(outside.isPostpartum).toBe(false);
    expect(evaluateTriageRules(outside).lane).toBe('malaria_rdt');
  });

  it('catches poor young-infant feeding and elderly stair falls / head banging', () => {
    const baby = parseMultilingualComplaint({
      rawText: 'My 3-week-old baby is sucking poorly, here for immunization',
    });
    expect(baby.ageDays).toBe(21);
    expect(evaluateTriageRules(baby).lane).toBe('red_flag');
    expect(evaluateTriageRules(baby).firedRules.map((r) => r.ruleId)).toContain('RF-PED-01');

    const elder = parseMultilingualComplaint({
      rawText: '78 years old. Fell down stairs and banged my head. BP refill',
    });
    expect(evaluateTriageRules(elder).lane).toBe('red_flag');
    expect(evaluateTriageRules(elder).firedRules.map((r) => r.ruleId)).toContain('RF-TRAUMA-01');
  });

  it('routes past relative symptoms and double-negation ambiguity to Nurse Manual Review', () => {
    const bro = parseMultilingualComplaint({
      rawText: 'I am here for BP refill but my brother had chest pain yesterday',
    });
    expect(bro.subjectConflict).toBe(true);
    const dBro = evaluateTriageRules(bro);
    expect(dBro.lane).toBe('nurse_review');
    expect(dBro.firedRules.map((r) => r.ruleId)).toContain('FS-SUBJ-01');

    const amb = parseMultilingualComplaint({
      rawText: 'I cannot say I have no chest pain. BP refill',
    });
    expect(amb.ambiguousSymptoms).toContain('chest_pain');
    const dAmb = evaluateTriageRules(amb);
    expect(dAmb.lane).toBe('nurse_review');
    expect(dAmb.firedRules.map((r) => r.ruleId)).toContain('FS-AMBIG-01');
  });

  it('keeps matchedSpan offsets aligned to rawText even with leading whitespace', () => {
    const ex = parseMultilingualComplaint({
      rawText: '   Mo loyun, oju mi n sokunkun, ko si iba',
    });
    expect(evaluateTriageRules(ex).lane).toBe('red_flag');
    for (const sp of ex.matchedSpans ?? []) {
      expect(ex.rawText.slice(sp.start, sp.end)).toBe(sp.text);
    }
  });
});
