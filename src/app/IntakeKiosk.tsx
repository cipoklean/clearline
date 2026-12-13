import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useClinic, generateEncounterId } from '../state/clinicStore';
import {
  extractWithOptionalGemini,
  parseMultilingualComplaint,
} from '../engine/multilingualIntake';
import { evaluateTriageRules, COHORT_CONFIGS } from '../engine/triageRules';
import { MULTILINGUAL_VOICE_PRESETS } from '../engine/presets';
import {
  ClinicPatient,
  CohortId,
  IntakeExtraction,
  MatchedSpan,
  PregnancyStatus,
  SupportedLanguage,
  VitalSigns,
} from '../engine/types';

const PRESET_LABELS: Record<string, string> = {
  'pcm-malaria': 'Malaria test',
  'pcm-ped-redflag': 'Sick child (urgent)',
  'yo-mat-redflag': 'Pregnancy warning',
  'ha-refill': 'BP & medicine refill',
  'ig-anc': 'Antenatal visit',
  'en-ambiguous': 'Unclear complaint',
};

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

const SPEECH_LANG: Record<SupportedLanguage | 'auto', string> = {
  auto: 'en-NG', en: 'en-NG', pcm: 'en-NG', yo: 'yo-NG', ha: 'ha-NG', ig: 'ig-NG',
};

type SpeechRecognitionType = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
};

function getSpeechRecognition(): (new () => SpeechRecognitionType) | null {
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as (new () => SpeechRecognitionType) | null;
}

// Split the raw complaint into annotated segments using matchedSpans
// (non-overlapping, sorted by offset).
function buildTraceSegments(text: string, spans: MatchedSpan[] | undefined) {
  const segs: Array<{ text: string; span?: MatchedSpan }> = [];
  if (!spans?.length) return segs;
  const sorted = [...spans]
    .filter((s) => s.end > s.start && s.start < text.length)
    .sort((a, b) => a.start - b.start);
  let cursor = 0;
  for (const s of sorted) {
    const start = Math.max(s.start, cursor);
    const end = Math.min(s.end, text.length);
    if (end <= start) continue;
    if (start > cursor) segs.push({ text: text.slice(cursor, start) });
    segs.push({ text: text.slice(start, end), span: s });
    cursor = end;
  }
  if (cursor < text.length) segs.push({ text: text.slice(cursor) });
  return segs;
}

function PhraseTrace({ text, active }: { text: string; active: IntakeExtraction }) {
  const segs = useMemo(
    () => buildTraceSegments(text, active.matchedSpans),
    [text, active.matchedSpans]
  );
  if (!text.trim()) return null;
  const conflictNote = [
    active.subjectNote,
    active.ambiguityNote,
    active.pregnancyConflict ? 'Pregnancy status conflicts with the typed complaint — confirm with the patient before check-in.' : '',
  ].filter(Boolean).join(' ');
  return (
    <div className="trace-box">
      <div className="trace-box__title">Highlighted Words</div>
      <div className="trace-text">
        {segs.length === 0 && <span className="hint">{text}</span>}
        {segs.map((seg, i) =>
          seg.span ? (
            <span key={i} className={`trace-span trace-span--${seg.span.kind}`} title={seg.span.label}>
              {seg.text}
              {seg.span.kind === 'danger' && seg.span.ruleHint && (
                <sup className="trace-tag">{seg.span.ruleHint}</sup>
              )}
              {seg.span.kind === 'negated' && <sup className="trace-pill">said no</sup>}
            </span>
          ) : (
            <span key={i}>{seg.text}</span>
          )
        )}
      </div>
      <div className="trace-legend">
        <span><span className="trace-span trace-span--danger">Red</span> = warning sign</span>
        <span><span className="trace-span trace-span--routine">Green</span> = routine group</span>
        <span><span className="trace-span trace-span--negated">Crossed out</span> = patient said "no"</span>
      </div>
      {conflictNote && (
        <div className="trace-conflict">⚠ {conflictNote}</div>
      )}
    </div>
  );
}

export default function IntakeKiosk({ onOpenPass }: { onOpenPass?: (token: string) => void }) {
  const clinic = useClinic();
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [pregnancyStatus, setPregnancyStatus] = useState<PregnancyStatus>('unknown');
  const [postpartum, setPostpartum] = useState(false);
  const [lang, setLang] = useState<SupportedLanguage | 'auto'>('auto');
  const [text, setText] = useState('');
  const [vitalsOpen, setVitalsOpen] = useState(false);
  const [tempC, setTempC] = useState('');
  const [sys, setSys] = useState('');
  const [dia, setDia] = useState('');
  const [spo2, setSpo2] = useState('');
  const [pulseBpm, setPulseBpm] = useState('');
  const [respRate, setRespRate] = useState('');
  const [listening, setListening] = useState(false);
  const [micError, setMicError] = useState('');
  const [overrideLane, setOverrideLane] = useState<CohortId | ''>('');
  const [checkedIn, setCheckedIn] = useState<ClinicPatient | null>(null);
  const [llmResult, setLlmResult] = useState<IntakeExtraction | null>(null);
  const recRef = useRef<SpeechRecognitionType | null>(null);
  const llmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reqSeqRef = useRef(0);
  const spokenPrefixRef = useRef('');

  const num = (v: string) => {
    const n = Number(v);
    return v !== '' && Number.isFinite(n) ? n : null;
  };

  const vitals = useMemo(() => {
    const v: VitalSigns = {};
    const t = num(tempC); if (t !== null) v.tempC = t;
    const s = num(sys); if (s !== null) v.systolicBp = s;
    const d = num(dia); if (d !== null) v.diastolicBp = d;
    const o = num(spo2); if (o !== null) v.spo2 = o;
    const p = num(pulseBpm); if (p !== null) v.pulseBpm = p;
    const r = num(respRate); if (r !== null) v.respRate = r;
    return Object.keys(v).length ? v : undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tempC, sys, dia, spo2, pulseBpm, respRate]);

  const extraction: IntakeExtraction = useMemo(
    () =>
      parseMultilingualComplaint({
        rawText: text || ' ',
        patientName: name,
        languageHint: lang === 'auto' ? 'en' : lang,
        ageOverride: age ? Number(age) : null,
        pregnantOverride: pregnancyStatus,
        postpartumOverride: postpartum,
        vitals,
      }),
    [text, name, lang, age, pregnancyStatus, postpartum, vitals]
  );

  // Optional Gemini boost (debounced, abortable, stale-safe) when an API key is set
  useEffect(() => {
    setLlmResult(null);
    if (!clinic.geminiApiKey || !text.trim()) return;
    if (llmTimer.current) clearTimeout(llmTimer.current);
    const seq = ++reqSeqRef.current;
    const ctrl = new AbortController();
    llmTimer.current = setTimeout(() => {
      void extractWithOptionalGemini({
        rawText: text,
        patientName: name,
        languageHint: lang === 'auto' ? 'en' : lang,
        ageOverride: age ? Number(age) : null,
        pregnantOverride: pregnancyStatus,
        postpartumOverride: postpartum,
        vitals,
        geminiApiKey: clinic.geminiApiKey,
        signal: ctrl.signal,
      })
        .then((res) => {
          if (seq === reqSeqRef.current && !ctrl.signal.aborted) setLlmResult(res);
        })
        .catch(() => { /* stale or aborted — deterministic result already shown */ });
    }, 700);
    return () => {
      ctrl.abort();
      if (llmTimer.current) clearTimeout(llmTimer.current);
    };
  }, [text, name, lang, age, pregnancyStatus, postpartum, vitals, clinic.geminiApiKey]);

  // stop speech recognition on unmount
  useEffect(() => {
    return () => {
      try { recRef.current?.stop(); } catch { /* noop */ }
    };
  }, []);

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
    rec.lang = SPEECH_LANG[lang];
    spokenPrefixRef.current = text ? `${text.trimEnd()} ` : '';
    rec.onresult = (e) => {
      let t = '';
      for (let i = 0; i < e.results.length; i++) {
        t += (e.results[i] as ArrayLike<{ transcript: string }>)[0].transcript + ' ';
      }
      setText((spokenPrefixRef.current + t).trim());
      setCheckedIn(null);
    };
    rec.onend = () => setListening(false);
    rec.onerror = (e) => {
      setListening(false);
      setMicError(`Microphone error${e?.error ? ` (${e.error})` : ''} — type the complaint or use a preset below.`);
    };
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
      setMicError('');
    } catch {
      setListening(false);
      setMicError('Microphone could not start — type the complaint or use a preset below.');
    }
  };

  const clearVitals = () => {
    setTempC(''); setSys(''); setDia(''); setSpo2(''); setPulseBpm(''); setRespRate('');
  };

  const applyPreset = (id: string) => {
    const p = MULTILINGUAL_VOICE_PRESETS.find((x) => x.id === id)!;
    setName(p.patientName);
    setAge(p.ageYears !== null ? String(p.ageYears) : '');
    setPregnancyStatus(p.isPregnant ? 'yes' : 'unknown');
    setPostpartum(false);
    setLang(p.language);
    setText(p.transcript);
    setOverrideLane('');
    setCheckedIn(null);
    clearVitals();
    spokenPrefixRef.current = '';
  };

  const resetForm = () => {
    setName(''); setAge(''); setPregnancyStatus('unknown'); setPostpartum(false);
    setLang('auto'); setText(''); setOverrideLane(''); setCheckedIn(null);
    clearVitals(); setLlmResult(null); spokenPrefixRef.current = '';
  };

  const hasInput = Boolean(text.trim()) || [tempC, sys, dia, spo2, pulseBpm, respRate].some((v) => v.trim() !== '');

  const checkIn = () => {
    const token = clinic.nextToken();
    const lane = effectiveLane;
    const cfg = COHORT_CONFIGS[lane];
    const patient: ClinicPatient = {
      id: generateEncounterId(),
      token,
      name: active.patientName,
      ageYears: active.ageYears,
      ageMonths: active.ageMonths ?? undefined,
      isPregnant: active.isPregnant,
      isPostpartum: active.isPostpartum,
      language: active.language,
      rawComplaint: active.rawText,
      englishSummary: active.englishSummary,
      symptoms: active.symptoms,
      negatedSymptoms: active.negatedSymptoms,
      matchedSpans: active.matchedSpans,
      vitals: active.vitals,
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
      returnWindowIso: null,
    };
    const saved = clinic.checkInPatient(patient);
    setCheckedIn(saved);
  };

  const SR = getSpeechRecognition();

  return (
    <div>
      <h2 className="section-title">Patient Check-In — Speak or Type in 5 Languages</h2>
      <div className="inspector">
        <div className="card">
          <div className="form-row">
            <div className="field">
              <label>Patient name (optional)</label>
              <input className="input" value={name} onChange={(e) => { setName(e.target.value); setCheckedIn(null); }} placeholder="Walk-in Patient" />
            </div>
            <div className="field">
              <label>Age (years)</label>
              <input className="input" type="number" min="0" max="120" value={age} onChange={(e) => { setAge(e.target.value); setCheckedIn(null); }} placeholder="—" />
            </div>
            <div className="field">
              <label>Language</label>
              <select className="input" value={lang} onChange={(e) => setLang(e.target.value as SupportedLanguage | 'auto')}>
                {LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
              </select>
            </div>
          </div>
          <div className="field" style={{ marginBottom: 10 }}>
            <label>Pregnancy status</label>
            <div className="seg">
              {([['unknown', 'Detect from notes'], ['yes', 'Pregnant'], ['no', 'Not pregnant']] as Array<[PregnancyStatus, string]>).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  className={`seg__btn ${pregnancyStatus === v ? 'seg__btn--on' : ''}`}
                  onClick={() => { setPregnancyStatus(v); setCheckedIn(null); }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="checkbox-row" style={{ marginBottom: 12 }}>
            <input id="pp" type="checkbox" checked={postpartum} onChange={(e) => { setPostpartum(e.target.checked); setCheckedIn(null); }} />
            <label htmlFor="pp">Gave birth within the last 6 weeks</label>
          </div>
          <button className="btn btn--sm" onClick={() => setVitalsOpen((v) => !v)} style={{ marginBottom: 12 }}>
            {vitalsOpen ? '▾' : '▸'} Add vital signs (optional)
          </button>
          {vitalsOpen && (
            <div className="form-row" style={{ marginBottom: 4 }}>
              <div className="field"><label>Temp °C</label><input className="input" type="number" step="0.1" value={tempC} onChange={(e) => setTempC(e.target.value)} /></div>
              <div className="field"><label>BP Top</label><input className="input" type="number" value={sys} onChange={(e) => setSys(e.target.value)} /></div>
              <div className="field"><label>BP Bottom</label><input className="input" type="number" value={dia} onChange={(e) => setDia(e.target.value)} /></div>
              <div className="field"><label>Oxygen %</label><input className="input" type="number" value={spo2} onChange={(e) => setSpo2(e.target.value)} /></div>
              <div className="field"><label>Pulse</label><input className="input" type="number" value={pulseBpm} onChange={(e) => setPulseBpm(e.target.value)} /></div>
              <div className="field"><label>Breaths/min</label><input className="input" type="number" value={respRate} onChange={(e) => setRespRate(e.target.value)} /></div>
            </div>
          )}
          {vitalsOpen && active.invalidVitals && active.invalidVitals.length > 0 && (
            <div className="banner banner--warn" style={{ marginBottom: 12 }}>
              {active.invalidVitals.map((msg) => <div key={msg}>⚠ {msg}</div>)}
            </div>
          )}

          <div className="field">
            <label>What brought the patient in today?</label>
            <textarea
              className="input"
              value={text}
              onChange={(e) => { setText(e.target.value); setOverrideLane(''); setCheckedIn(null); }}
              placeholder="e.g. “My body dey hot since yesterday, my mouth dey bitter…”"
            />
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 6, flexWrap: 'wrap' }}>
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
          <div className="hint" style={{ marginBottom: 14, fontSize: 12 }}>
            Typed notes stay on this device unless you add an optional Gemini key in Settings; browser voice input may use your browser's speech service.
          </div>
          {micError && <div className="banner banner--warn" style={{ marginTop: 0, marginBottom: 12 }}>{micError}</div>}

          <div className="section-title">Try a sample patient</div>
          <div className="presets">
            {MULTILINGUAL_VOICE_PRESETS.map((p) => (
              <button key={p.id} className="preset-btn" onClick={() => applyPreset(p.id)}>
                <span className="lang">{p.languageName}</span>
                {PRESET_LABELS[p.id] ?? p.label.split('·')[1]?.trim() ?? p.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="card">
            <div className="section-title">What Clearline Heard</div>
            {!hasInput ? (
              <div className="hint" style={{ padding: '10px 0', lineHeight: 1.55 }}>
                Speak, type what brought the patient in, or click a sample patient on the left.
                Clearline will highlight warning signs and suggest the right desk.
              </div>
            ) : (<>
            <PhraseTrace text={active.rawText} active={active} />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
              <span className="badge badge--accent">{LANG_NAME[active.language]}</span>
              {active.isPregnant && <span className="badge">pregnant</span>}
              {active.isPostpartum && <span className="badge">postpartum</span>}
              {active.ageMonths != null && active.ageMonths < 24
                ? <span className="badge">age {active.ageMonths}mo</span>
                : active.ageYears !== null && <span className="badge">age {active.ageYears}y</span>}
              <span className="badge">{active.extractionSource === 'gemini-2.5-flash' ? 'Gemini AI' : 'Built-in'}</span>
            </div>
            <div className="symp-chips" style={{ marginBottom: 10 }}>
              {active.symptoms.length === 0 && <span className="hint">No symptoms extracted yet.</span>}
              {active.symptoms.map((s) => <span key={s} className="badge">{s.replace(/_/g, ' ')}</span>)}
            </div>
            <div className="conf-bar" title={`Clarity ${(active.confidence * 100).toFixed(0)}%`}>
              <div className={`conf-bar__fill ${active.confidence < 0.65 ? 'conf-bar__fill--low' : ''}`} style={{ width: `${active.confidence * 100}%` }} />
            </div>
            <div className="hint" style={{ marginTop: 4 }}>Clarity {(active.confidence * 100).toFixed(0)}% — anything below 65% goes straight to a nurse at the desk.</div>
            {active.invalidVitals && active.invalidVitals.length > 0 && (
              <div className="banner banner--warn" style={{ marginTop: 8 }}>
                {active.invalidVitals.map((msg) => <div key={msg}>⚠ {msg}</div>)}
              </div>
            )}
            {active.extractionWarning && (
              <div className="hint" style={{ marginTop: 6, color: 'var(--rf-ink)' }}>{active.extractionWarning}</div>
            )}
            {active.matchedPhrases.length > 0 && (
              <div className="hint" style={{ marginTop: 8 }}>
                Matched phrases: {active.matchedPhrases.slice(0, 6).map((m) => `“${m}”`).join(', ')}{active.matchedPhrases.length > 6 ? '…' : ''}
              </div>
            )}
            <div className="hint" style={{ marginTop: 6 }}>{active.englishSummary}</div>
            </>)}
          </div>

          <div className="card">
            <div className="section-title">Recommended Desk</div>
            {!hasInput && <div className="hint" style={{ marginBottom: 10 }}>Waiting for patient notes — a nurse always confirms before check-in.</div>}
            {hasInput && (decision.firedRules.length > 0
              ? decision.firedRules.map((r) => (
                  <div className={`rulebox ${r.category === 'safety-fallback' ? 'rulebox--safe' : ''}`} key={r.ruleId}>
                    <div className="rulebox__id">{r.label} <span style={{ opacity: 0.6 }}>({r.ruleId})</span></div>
                    <div style={{ fontSize: 13, marginTop: 2 }}>{r.reason}</div>
                  </div>
                ))
              : <div className="rulebox rulebox--safe"><div className="rulebox__id">Routine group</div><div style={{ fontSize: 13 }}>{decision.rationale}</div></div>)}
            {hasInput && <div style={{ display: 'flex', gap: 10, alignItems: 'center', margin: '10px 0', flexWrap: 'wrap' }}>
              <span className={`badge ${effectiveLane === 'red_flag' ? 'badge--rf' : effectiveLane === 'nurse_review' ? '' : 'badge--live'}`}>
                → {COHORT_CONFIGS[effectiveLane].label} · {COHORT_CONFIGS[effectiveLane].stationName}
              </span>
              <select
                className="input"
                style={{ width: 'auto', padding: '5px 8px', fontSize: 12.5 }}
                value={overrideLane || decision.lane}
                onChange={(e) => setOverrideLane(e.target.value as CohortId)}
                title="Change desk"
              >
                {Object.values(COHORT_CONFIGS).map((c) => (
                  <option key={c.id} value={c.id}>Change desk → {c.label}</option>
                ))}
              </select>
            </div>}
            {hasInput && <div className="hint" style={{ marginBottom: 10 }}>A nurse always confirms before checking the patient in.</div>}
            <button className="btn btn--primary" disabled={!text.trim() || Boolean(checkedIn)} onClick={checkIn}>
              Check In Patient
            </button>
            {checkedIn && (
              <div className="banner">
                Checked in — Ticket <strong className="mono">{checkedIn.token}</strong> → {checkedIn.decision.cohortLabel}
                <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                  <button className="btn btn--sm btn--live" onClick={() => onOpenPass?.(checkedIn.token)}>
                    Open Patient Ticket
                  </button>
                  <button className="btn btn--sm" onClick={() => { window.location.hash = 'board'; }}>
                    View on Nurse Board
                  </button>
                  <button className="btn btn--sm" onClick={resetForm}>
                    Next Patient
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
