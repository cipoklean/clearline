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
        pregnantOverride: preset.isPregnant,
      });
      const expected = EXPECTED[preset.id];

      expect(ex.language).toBe(expected.language);
      expect(ex.extractionSource).toBe('deterministic-nlp');
      if (expected.lane === 'nurse_review') {
        // ambiguous input: nothing extracted, confidence forced below safety threshold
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

describe('parseMultilingualComplaint basics', () => {
  it('keeps deterministic source label and cleans input', () => {
    const ex = parseMultilingualComplaint({ rawText: '  fever and chills  ' });
    expect(ex.rawText).toBe('fever and chills');
    expect(ex.extractionSource).toBe('deterministic-nlp');
    expect(ex.symptoms).toEqual(expect.arrayContaining(['fever', 'chills']));
  });

  it('extracts age from years and months', () => {
    expect(parseMultilingualComplaint({ rawText: 'my daughter is 3 years old with fever' }).ageYears).toBe(3);
    expect(parseMultilingualComplaint({ rawText: 'baby 8 months, fever' }).ageYears).toBeCloseTo(0.7, 1);
  });

  it('maps non-pregnant bleeding to wound_dressing or heavy_bleeding, not vaginal_bleeding', () => {
    const ex = parseMultilingualComplaint({ rawText: 'I have a cut and it is bleeding', pregnantOverride: false });
    expect(ex.symptoms).not.toContain('vaginal_bleeding');
  });
});
