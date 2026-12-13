import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ClinicPatient,
  CohortId,
  PatientStatus,
  SimPatientInput,
} from '../engine/types';
import { COHORT_CONFIGS, evaluateTriageRules } from '../engine/triageRules';
import { LAGOS_PHC_MORNING_40 } from '../engine/presets';

const CHANNEL_NAME = 'clearline-clinic-sync';
const STORAGE_KEY = 'clearline-clinic-state-v1';
const GEMINI_KEY = 'clearline-gemini-key';

export interface ClinicState {
  patients: ClinicPatient[];
  nurseCount: number;
  soundEnabled: boolean;
}

interface ClinicContextValue extends ClinicState {
  nowMs: number;
  geminiApiKey: string;
  setGeminiApiKey: (k: string) => void;
  setNurseCount: (n: number) => void;
  setSoundEnabled: (on: boolean) => void;
  checkInPatient: (p: ClinicPatient) => void;
  callToEmergencyBay: (id: string) => void;
  markSeen: (id: string) => void;
  reassignLane: (id: string, lane: CohortId) => void;
  startBatchSession: (cohort: CohortId) => void;
  setPatientStatus: (id: string, status: PatientStatus) => void;
  completeBatch: (cohort: CohortId) => void;
  loadFullRush: () => void;
  resetMorning: () => void;
  nextToken: () => string;
}

const ClinicContext = createContext<ClinicContextValue | null>(null);

function simToClinic(input: SimPatientInput, checkedInAtIso: string): ClinicPatient {
  const decision = evaluateTriageRules({
    rawText: input.rawComplaint,
    language: input.language,
    englishSummary: input.englishSummary,
    patientName: input.name,
    ageYears: input.ageYears,
    isPregnant: input.isPregnant,
    symptoms: input.symptoms,
    durationHours: null,
    vitals: input.vitals,
    confidence: 0.92,
    extractionSource: 'deterministic-nlp',
    matchedPhrases: [],
  });
  return {
    id: input.id,
    token: input.token,
    name: input.name,
    ageYears: input.ageYears,
    isPregnant: input.isPregnant,
    language: input.language,
    rawComplaint: input.rawComplaint,
    englishSummary: input.englishSummary,
    symptoms: input.symptoms,
    arrivalMinute: input.arrivalMinute,
    checkedInAtIso,
    decision,
    extractionSource: 'deterministic-nlp',
    confidence: 0.92,
    status: 'waiting',
    nurseConfirmed: false,
    returnWindowMinute: null,
  };
}

// Morning snapshot: first 18 arrivals mapped to a vivid live board —
// 2 active Red Flags, 6 Malaria RDT, 4 Antenatal, 3 Chronic Refills,
// 2 Immunizations, 1 Wound Dressing (p01-p16 + p18 + p25).
const SEED_IDS = [
  'p01', 'p02', 'p03', 'p04', 'p05', 'p06', 'p07', 'p08', 'p09', 'p10',
  'p11', 'p12', 'p13', 'p14', 'p15', 'p16', 'p18', 'p25',
];

export function seedMorningState(): ClinicState {
  const now = Date.now();
  const inputs = LAGOS_PHC_MORNING_40.filter((p) => SEED_IDS.includes(p.id));
  const maxArrival = Math.max(...inputs.map((p) => p.arrivalMinute));
  return {
    patients: inputs.map((p) =>
      simToClinic(p, new Date(now - (maxArrival - p.arrivalMinute) * 60_000).toISOString())
    ),
    nurseCount: 2,
    soundEnabled: true,
  };
}

export function fullRushState(): ClinicState {
  const now = Date.now();
  const maxArrival = Math.max(...LAGOS_PHC_MORNING_40.map((p) => p.arrivalMinute));
  return {
    patients: LAGOS_PHC_MORNING_40.map((p) =>
      simToClinic(p, new Date(now - (maxArrival - p.arrivalMinute) * 60_000).toISOString())
    ),
    nurseCount: 2,
    soundEnabled: true,
  };
}

function loadPersisted(): ClinicState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ClinicState;
    if (!Array.isArray(parsed.patients)) return null;
    return parsed;
  } catch {
    return null;
  }
}

// ---- Web Audio chimes (never throw) ----
let audioCtx: AudioContext | null = null;
function getCtx(): AudioContext | null {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === 'suspended') void audioCtx.resume().catch(() => {});
    return audioCtx;
  } catch {
    return null;
  }
}

function tone(freq: number, startAt: number, dur: number, gain = 0.12) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, ctx.currentTime + startAt);
    g.gain.linearRampToValueAtTime(gain, ctx.currentTime + startAt + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startAt + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(ctx.currentTime + startAt);
    osc.stop(ctx.currentTime + startAt + dur + 0.05);
  } catch {
    /* audio locked — silent */
  }
}

export function playBatchChime() {
  try {
    tone(523.25, 0, 0.35);
    tone(659.25, 0.12, 0.4);
    tone(783.99, 0.24, 0.5);
  } catch { /* noop */ }
}

export function playRedFlagChime() {
  try {
    tone(880, 0, 0.18, 0.14);
    tone(880, 0.22, 0.18, 0.14);
    tone(1174.66, 0.44, 0.3, 0.14);
  } catch { /* noop */ }
}

export function ClinicProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ClinicState>(() => loadPersisted() ?? seedMorningState());
  const [nowMs, setNowMs] = useState(Date.now());
  const [geminiApiKey, setGeminiApiKeyState] = useState<string>(() => {
    try {
      return sessionStorage.getItem(GEMINI_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const channelRef = useRef<BroadcastChannel | null>(null);
  const applyingRemote = useRef(false);

  // live clock tick for wait timers
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 4000);
    return () => clearInterval(t);
  }, []);

  // persist + broadcast on every local state change
  const publish = useCallback((next: ClinicState) => {
    setState(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      channelRef.current?.postMessage({ type: 'state', state: next });
    } catch {
      /* storage full or channel closed — ignore */
    }
  }, []);

  useEffect(() => {
    try {
      channelRef.current = new BroadcastChannel(CHANNEL_NAME);
      channelRef.current.onmessage = (ev) => {
        if (ev.data?.type === 'state' && ev.data.state) {
          applyingRemote.current = true;
          setState(ev.data.state as ClinicState);
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(ev.data.state));
          } catch { /* noop */ }
        }
      };
    } catch {
      /* BroadcastChannel unsupported — localStorage events still sync */
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          setState(JSON.parse(e.newValue) as ClinicState);
        } catch { /* noop */ }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      channelRef.current?.close();
    };
  }, []);

  const updatePatients = useCallback(
    (mut: (patients: ClinicPatient[]) => ClinicPatient[]) => {
      setState((prev) => {
        const next = { ...prev, patients: mut(prev.patients) };
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
          channelRef.current?.postMessage({ type: 'state', state: next });
        } catch { /* noop */ }
        return next;
      });
    },
    []
  );

  const nextToken = useCallback(() => {
    const n = state.patients.length + 1;
    return `T-${String(n).padStart(2, '0')}`;
  }, [state.patients.length]);

  const checkInPatient = useCallback((p: ClinicPatient) => {
    updatePatients((ps) => [...ps, p]);
    if (p.decision.lane === 'red_flag') playRedFlagChime();
  }, [updatePatients]);

  const callToEmergencyBay = useCallback((id: string) => {
    updatePatients((ps) =>
      ps.map((p) =>
        p.id === id
          ? { ...p, status: 'in_session' as PatientStatus, calledAtIso: new Date().toISOString(), nurseConfirmed: true }
          : p
      )
    );
    playRedFlagChime();
  }, [updatePatients]);

  const markSeen = useCallback((id: string) => {
    updatePatients((ps) =>
      ps.map((p) =>
        p.id === id
          ? { ...p, status: 'completed' as PatientStatus, completedAtIso: new Date().toISOString(), nurseConfirmed: true }
          : p
      )
    );
  }, [updatePatients]);

  const reassignLane = useCallback((id: string, lane: CohortId) => {
    updatePatients((ps) =>
      ps.map((p) => {
        if (p.id !== id) return p;
        const cfg = COHORT_CONFIGS[lane];
        return {
          ...p,
          overriddenFrom: p.decision.lane,
          decision: {
            ...p.decision,
            lane,
            cohortLabel: cfg.label,
            stationName: cfg.stationName,
            priority: lane === 'red_flag' ? 'immediate' : p.decision.priority,
            rationale: `${p.decision.rationale} (Nurse override → ${cfg.label})`,
          },
        };
      })
    );
  }, [updatePatients]);

  const startBatchSession = useCallback((cohort: CohortId) => {
    const cfg = COHORT_CONFIGS[cohort];
    const nowIso = new Date().toISOString();
    let called = 0;
    updatePatients((ps) => {
      const waiting = ps
        .filter((p) => p.decision.lane === cohort && p.status === 'waiting')
        .sort((a, b) => a.checkedInAtIso.localeCompare(b.checkedInAtIso));
      const ids = new Set(waiting.slice(0, cfg.batchTarget).map((p) => p.id));
      called = ids.size;
      return ps.map((p) =>
        ids.has(p.id)
          ? { ...p, status: 'batch_called' as PatientStatus, calledAtIso: nowIso }
          : p
      );
    });
    if (called > 0) playBatchChime();
  }, [updatePatients]);

  const setPatientStatus = useCallback((id: string, status: PatientStatus) => {
    updatePatients((ps) =>
      ps.map((p) =>
        p.id === id
          ? {
              ...p,
              status,
              nurseConfirmed: true,
              completedAtIso: status === 'completed' ? new Date().toISOString() : p.completedAtIso,
            }
          : p
      )
    );
  }, [updatePatients]);

  const completeBatch = useCallback((cohort: CohortId) => {
    const nowIso = new Date().toISOString();
    updatePatients((ps) =>
      ps.map((p) =>
        p.decision.lane === cohort && (p.status === 'batch_called' || p.status === 'in_session')
          ? { ...p, status: 'completed' as PatientStatus, completedAtIso: nowIso, nurseConfirmed: true }
          : p
      )
    );
  }, [updatePatients]);

  const setNurseCount = useCallback((n: number) => {
    setState((prev) => {
      const next = { ...prev, nurseCount: Math.max(1, Math.min(3, n)) };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        channelRef.current?.postMessage({ type: 'state', state: next });
      } catch { /* noop */ }
      return next;
    });
  }, []);

  const setSoundEnabled = useCallback((on: boolean) => {
    setState((prev) => {
      const next = { ...prev, soundEnabled: on };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        channelRef.current?.postMessage({ type: 'state', state: next });
      } catch { /* noop */ }
      return next;
    });
  }, []);

  const setGeminiApiKey = useCallback((k: string) => {
    setGeminiApiKeyState(k);
    try {
      if (k) sessionStorage.setItem(GEMINI_KEY, k);
      else sessionStorage.removeItem(GEMINI_KEY);
    } catch { /* noop */ }
  }, []);

  const value = useMemo<ClinicContextValue>(() => ({
    ...state,
    nowMs,
    geminiApiKey,
    setGeminiApiKey,
    setNurseCount,
    setSoundEnabled,
    checkInPatient,
    callToEmergencyBay,
    markSeen,
    reassignLane,
    startBatchSession,
    setPatientStatus,
    completeBatch,
    loadFullRush: () => publish(fullRushState()),
    resetMorning: () => publish(seedMorningState()),
    nextToken,
  }), [state, nowMs, geminiApiKey, publish, nextToken, checkInPatient, callToEmergencyBay,
       markSeen, reassignLane, startBatchSession, setPatientStatus, completeBatch,
       setNurseCount, setSoundEnabled, setGeminiApiKey]);

  return <ClinicContext.Provider value={value}>{children}</ClinicContext.Provider>;
}

export function useClinic(): ClinicContextValue {
  const ctx = useContext(ClinicContext);
  if (!ctx) throw new Error('useClinic must be used within ClinicProvider');
  return ctx;
}
