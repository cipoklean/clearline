import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useClinic } from '../state/clinicStore';
import {
  extractWithOptionalGemini,
  parseMultilingualComplaint,
} from '../engine/multilingualIntake';
import { evaluateTriageRules, COHORT_CONFIGS } from '../engine/triageRules';
import { MULTILINGUAL_VOICE_PRESETS } from '../engine/presets';
import { ClinicPatient, CohortId, IntakeExtraction, SupportedLanguage } from '../engine/types';

const LANGS: Array<{ id: SupportedLanguage | 'auto'; label: string }> = [
  { id: 'auto', label: 'Auto-detect' },
  { id: 'en', label: 'English' },
  { id: 'pcm', label: 'Nigerian Pidgin' },
  { id: 'yo', label: 'Yoruba' },
  { id: 'ha', label: 'Hausa' },
  { id: 'ig', label: 'Igbo' },
];

const LANG_NAME: Record<SupportedLanguage, string> = {
  en: 'English', pcm: 'Nigerian Pidgin', yo: 'Yoruba', ha: 'Hausa', ig: 'Igbo',
};

type SpeechRecognitionType = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

function getSpeechRecognition(): (new () => SpeechRecognitionType) | null {
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as (new () => SpeechRecognitionType) | null;
}

export default function IntakeKiosk() {
  const clinic = useClinic();
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [pregnant, setPregnant] = useState(false);
  const [lang, setLang] = useState<SupportedLanguage | 'auto'>('auto');
  const [text, setText] = useState('');
  const [vitalsOpen, setVitalsOpen] = useState(false);
  const [tempC, setTempC] = useState('');
  const [sys, setSys] = useState('');
  const [dia, setDia] = useState('');
  const [spo2, setSpo2] = useState('');
  const [listening, setListening] = useState(false);
  const [overrideLane, setOverrideLane] = useState<CohortId | ''>('');
  const [checkedIn, setCheckedIn] = useState<ClinicPatient | null>(null);
  const [llmResult, setLlmResult] = useState<IntakeExtraction | null>(null);
  const recRef = useRef<SpeechRecognitionType | null>(null);
  const llmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const vitals = useMemo(() => {
    const v: Record<string, number> = {};
    if (tempC) v.tempC = Number(tempC);
    if (sys) v.systolicBp = Number(sys);
    if (dia) v.diastolicBp = Number(dia);
    if (spo2) v.spo2 = Number(spo2);
    return Object.keys(v).length ? v : undefined;
  }, [tempC, sys, dia, spo2]);

  const extraction: IntakeExtraction = useMemo(
    () =>
      parseMultilingualComplaint({
        rawText: text || ' ',
        patientName: name,
        languageHint: lang === 'auto' ? 'en' : lang,
        ageOverride: age ? Number(age) : null,
        pregnantOverride: pregnant,
        vitals,
      }),
    [text, name, lang, age, pregnant, vitals]
  );

  // Optional Gemini boost (debounced) when an API key is configured
  useEffect(() => {
    setLlmResult(null);
    if (!clinic.geminiApiKey || !text.trim()) return;
    if (llmTimer.current) clearTimeout(llmTimer.current);
    llmTimer.current = setTimeout(() => {
      void extractWithOptionalGemini({
        rawText: text,
        patientName: name,
        languageHint: lang === 'auto' ? 'en' : lang,
        ageOverride: age ? Number(age) : null,
        pregnantOverride: pregnant,
        vitals,
        geminiApiKey: clinic.geminiApiKey,
      }).then(setLlmResult);
    }, 700);
    return () => { if (llmTimer.current) clearTimeout(llmTimer.current); };
  }, [text, name, lang, age, pregnant, vitals, clinic.geminiApiKey]);

  const active = llmResult ?? extraction;
  const decision = useMemo(() => evaluateTriageRules(active), [active]);
  const effectiveLane = overrideLane || decision.lane;

  const startListening = () => {
    const SR = getSpeechRecognition();
    if (!SR) return;
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-NG';
    rec.onresult = (e) => {
      let t = '';
      for (let i = 0; i < e.results.length; i++) {
        t += (e.results[i] as ArrayLike<{ transcript: string }>)[0].transcript + ' ';
      }
      setText(t.trim());
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  const applyPreset = (id: string) => {
    const p = MULTILINGUAL_VOICE_PRESETS.find((x) => x.id === id)!;
    setName(p.patientName);
    setAge(p.ageYears !== null ? String(p.ageYears) : '');
    setPregnant(p.isPregnant);
    setLang(p.language);
    setText(p.transcript);
    setOverrideLane('');
    setCheckedIn(null);
  };

  const checkIn = () => {
    const token = clinic.nextToken();
    const lane = effectiveLane;
    const cfg = COHORT_CONFIGS[lane];
    const patient: ClinicPatient = {
      id: `live-${Date.now()}`,
      token,
      name: active.patientName,
      ageYears: active.ageYears,
      isPregnant: active.isPregnant,
      language: active.language,
      rawComplaint: active.rawText,
      englishSummary: active.englishSummary,
      symptoms: active.symptoms,
      arrivalMinute: 0,
      checkedInAtIso: new Date().toISOString(),
      decision: overrideLane
        ? { ...decision, lane, cohortLabel: cfg.label, stationName: cfg.stationName, priority: lane === 'red_flag' ? 'immediate' : decision.priority, rationale: `${decision.rationale} (Nurse override → ${cfg.label})` }
        : decision,
      extractionSource: active.extractionSource,
      confidence: active.confidence,
      status: 'waiting',
      nurseConfirmed: true,
      overriddenFrom: overrideLane ? decision.lane : undefined,
      returnWindowMinute: null,
    };
    clinic.checkInPatient(patient);
    setCheckedIn(patient);
  };

  const SR = getSpeechRecognition();

  return (
    <div>
      <h2 className="section-title">Multilingual Voice Intake — Two-Layer Safety</h2>
      <div className="inspector">
        <div className="card">
          <div className="form-row">
            <div className="field">
              <label>Patient name (optional)</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Walk-in Patient" />
            </div>
            <div className="field">
              <label>Age (yrs)</label>
              <input className="input" type="number" min="0" max="120" value={age} onChange={(e) => setAge(e.target.value)} placeholder="—" />
            </div>
            <div className="field">
              <label>Spoken language</label>
              <select className="input" value={lang} onChange={(e) => setLang(e.target.value as SupportedLanguage | 'auto')}>
                {LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
              </select>
            </div>
          </div>
          <div className="checkbox-row" style={{ marginBottom: 12 }}>
            <input id="preg" type="checkbox" checked={pregnant} onChange={(e) => setPregnant(e.target.checked)} />
            <label htmlFor="preg">Pregnant (activates maternal danger-sign rule RF-MAT-01)</label>
          </div>
          <button className="btn btn--sm" onClick={() => setVitalsOpen((v) => !v)} style={{ marginBottom: 12 }}>
            {vitalsOpen ? '▾' : '▸'} Desk vitals (optional — feeds RF-VITALS-01)
          </button>
          {vitalsOpen && (
            <div className="form-row" style={{ marginBottom: 4 }}>
              <div className="field"><label>Temp °C</label><input className="input" type="number" step="0.1" value={tempC} onChange={(e) => setTempC(e.target.value)} /></div>
              <div className="field"><label>Systolic BP</label><input className="input" type="number" value={sys} onChange={(e) => setSys(e.target.value)} /></div>
              <div className="field"><label>Diastolic BP</label><input className="input" type="number" value={dia} onChange={(e) => setDia(e.target.value)} /></div>
              <div className="field"><label>SpO2 %</label><input className="input" type="number" value={spo2} onChange={(e) => setSpo2(e.target.value)} /></div>
            </div>
          )}

          <div className="field">
            <label>Spoken complaint (any of 5 languages)</label>
            <textarea
              className="input"
              value={text}
              onChange={(e) => { setText(e.target.value); setCheckedIn(null); }}
              placeholder="e.g. “My body dey hot since yesterday, my mouth dey bitter…”"
            />
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 14, flexWrap: 'wrap' }}>
            <button
              className={`mic-btn ${listening ? 'mic-btn--on' : ''}`}
              onClick={startListening}
              disabled={!SR}
              title={SR ? 'Speak the complaint' : 'Speech recognition unsupported in this browser'}
            >
              <span className="mic-dot" />
              {listening ? 'Listening… tap to stop' : 'Start live microphone'}
            </button>
            {!SR && <span className="hint">Live speech recognition is not supported in this browser — type or use a preset below.</span>}
          </div>

          <div className="section-title">One-click multilingual test presets</div>
          <div className="presets">
            {MULTILINGUAL_VOICE_PRESETS.map((p) => (
              <button key={p.id} className="preset-btn" onClick={() => applyPreset(p.id)}>
                <span className="lang">{p.languageName}</span>
                {p.label.split('·')[1]?.trim() ?? p.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="card">
            <div className="section-title">Layer 1 — Extraction ({active.extractionSource === 'gemini-2.5-flash' ? 'Gemini 2.5 Flash' : 'Deterministic NLP'})</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
              <span className="badge badge--accent">{LANG_NAME[active.language]}</span>
              {active.isPregnant && <span className="badge">pregnant</span>}
              {active.ageYears !== null && <span className="badge">age {active.ageYears}y</span>}
              <span className="badge">{active.extractionSource === 'gemini-2.5-flash' ? 'Gemini 2.5 Flash' : 'Deterministic NLP'}</span>
            </div>
            <div className="symp-chips" style={{ marginBottom: 10 }}>
              {active.symptoms.length === 0 && <span className="hint">No symptoms extracted yet.</span>}
              {active.symptoms.map((s) => <span key={s} className="badge">{s.replace(/_/g, ' ')}</span>)}
            </div>
            <div className="conf-bar" title={`Confidence ${(active.confidence * 100).toFixed(0)}%`}>
              <div className={`conf-bar__fill ${active.confidence < 0.65 ? 'conf-bar__fill--low' : ''}`} style={{ width: `${active.confidence * 100}%` }} />
            </div>
            <div className="hint" style={{ marginTop: 4 }}>Confidence {(active.confidence * 100).toFixed(0)}% — below 65% forces Nurse Manual Review.</div>
            {active.matchedPhrases.length > 0 && (
              <div className="hint" style={{ marginTop: 8 }}>
                Matched phrases: {active.matchedPhrases.slice(0, 6).map((m) => `“${m}”`).join(', ')}{active.matchedPhrases.length > 6 ? '…' : ''}
              </div>
            )}
            <div className="hint" style={{ marginTop: 6 }}>{active.englishSummary}</div>
          </div>

          <div className="card">
            <div className="section-title">Layer 2 — Auditable Rule Engine</div>
            {decision.firedRules.length > 0
              ? decision.firedRules.map((r) => (
                  <div className={`rulebox ${r.category === 'safety-fallback' ? 'rulebox--safe' : ''}`} key={r.ruleId}>
                    <div className="rulebox__id">{r.ruleId} · {r.label}</div>
                    <div style={{ fontSize: 13, marginTop: 2 }}>{r.reason}</div>
                  </div>
                ))
              : <div className="rulebox rulebox--safe"><div className="rulebox__id">ROUTINE</div><div style={{ fontSize: 13 }}>{decision.rationale}</div></div>}
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', margin: '10px 0', flexWrap: 'wrap' }}>
              <span className={`badge ${effectiveLane === 'red_flag' ? 'badge--rf' : effectiveLane === 'nurse_review' ? '' : 'badge--live'}`}>
                → {COHORT_CONFIGS[effectiveLane].label} · {COHORT_CONFIGS[effectiveLane].stationName}
              </span>
              <select
                className="input"
                style={{ width: 'auto', padding: '5px 8px', fontSize: 12.5 }}
                value={overrideLane || decision.lane}
                onChange={(e) => setOverrideLane(e.target.value as CohortId)}
                title="Nurse override"
              >
                {Object.values(COHORT_CONFIGS).map((c) => (
                  <option key={c.id} value={c.id}>Nurse override → {c.label}</option>
                ))}
              </select>
            </div>
            <div className="hint" style={{ marginBottom: 10 }}>Decision support — the nurse always confirms before check-in.</div>
            <button className="btn btn--primary" disabled={!text.trim()} onClick={checkIn}>
              Confirm &amp; Check In Patient
            </button>
            {checkedIn && (
              <div className="banner">
                Checked in — token <strong className="mono">{checkedIn.token}</strong> → {checkedIn.decision.cohortLabel}.{' '}
                <a href={`app.html?pass=${encodeURIComponent(checkedIn.token)}`} target="_blank" rel="noreferrer">Open Patient Return Pass</a>
                {' · '}
                <a href="#board" onClick={() => { window.location.hash = 'board'; }}>View on Command Board</a>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
