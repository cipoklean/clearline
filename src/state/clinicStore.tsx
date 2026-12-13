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
  epochId: string;
}

interface ClinicContextValue extends ClinicState {
  nowMs: number;
  geminiApiKey: string;
  setGeminiApiKey: (k: string) => void;
  setNurseCount: (n: number) => void;
  setSoundEnabled: (on: boolean) => void;
  checkInPatient: (p: ClinicPatient) => ClinicPatient;
  callToEmergencyBay: (id: string) => void;
  markSeen: (id: string) => void;
  reassignLane: (id: string, lane: CohortId) => void;
  startBatchSession: (cohort: CohortId) => string;
  acknowledgeCall: (id: string) => void;
  setPatientStatus: (id: string, status: PatientStatus) => void;
  completeBatch: (cohort: CohortId, opts?: { sessionId?: string; onlyCheckedIn?: boolean }) => void;
  loadFullRush: () => void;
  resetMorning: () => void;
  nextToken: () => string;
}

const ClinicContext = createContext<ClinicContextValue | null>(null);

export function generateEncounterId(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.randomUUID) return `enc-${c.randomUUID()}`;
  return `enc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const DEFAULT_SEED_EPOCH = 'seed-morning-v1';

function newEpochId(): string {
  return `e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// numeric epoch ordering: reset broadcasts replace, never merge across epochs
function epochRank(id: string | undefined): number {
  if (!id || id[0] !== 'e') return 0;
  return parseInt(id.slice(1, id.length - 4), 36) || 0;
}

function touch(p: ClinicPatient): ClinicPatient {
  return { ...p, version: (p.version ?? 0) + 1, updatedAtMs: Date.now() };
}

// Fixed return window: check-in time + deterministic estimate from the lane's
// live queue depth (same model as the pass preview & the sim).
function computeReturnWindowIso(
  lane: CohortId,
  checkedInAtIso: string,
  patients: ClinicPatient[]
): string | null {
  const cfg = COHORT_CONFIGS[lane];
  if (!cfg.isBatchable) return null;
  const ahead = patients.filter(
    (p) =>
      p.decision.lane === lane &&
      p.status === 'waiting' &&
      p.checkedInAtIso < checkedInAtIso
  ).length;
  const deficit = Math.max(0, cfg.batchTarget - (ahead + 1));
  const estMin = deficit * 4 + cfg.batchSetupMin + ahead * cfg.batchPerPatientMin + 6;
  return new Date(new Date(checkedInAtIso).getTime() + estMin * 60000).toISOString();
}

function simToClinic(
  input: SimPatientInput,
  checkedInAtIso: string,
  seeded: ClinicPatient[]
): ClinicPatient {
  const decision = evaluateTriageRules({
    rawText: input.rawComplaint,
    language: input.language,
    englishSummary: input.englishSummary,
    patientName: input.name,
    ageYears: input.ageYears,
    ageMonths: input.ageMonths ?? null,
    isPregnant: input.isPregnant,
    isPostpartum: input.isPostpartum,
    symptoms: input.symptoms,
    durationHours: null,
    vitals: input.vitals,
    confidence: 0.92,
    extractionSource: 'deterministic-nlp',
    matchedPhrases: [],
  });
  const base: ClinicPatient = {
    id: input.id,
    token: input.token,
    name: input.name,
    ageYears: input.ageYears,
    ageMonths: input.ageMonths ?? undefined,
    isPregnant: input.isPregnant,
    isPostpartum: input.isPostpartum,
    language: input.language,
    rawComplaint: input.rawComplaint,
    englishSummary: input.englishSummary,
    symptoms: input.symptoms,
    vitals: input.vitals,
    arrivalMinute: input.arrivalMinute,
    checkedInAtIso,
    decision,
    extractionSource: 'deterministic-nlp',
    confidence: 0.92,
    status: 'waiting',
    nurseConfirmed: false,
    returnWindowMinute: null,
    returnWindowIso: null,
    version: 1,
    updatedAtMs: 0,
  };
  return {
    ...base,
    returnWindowIso: computeReturnWindowIso(decision.lane, checkedInAtIso, [...seeded, base]),
  };
}

// Morning snapshot: first 18 arrivals mapped to a vivid live board —
// 2 active Red Flags, 6 Malaria RDT, 4 Antenatal, 3 Chronic Refills,
// 2 Immunizations, 1 Wound Dressing (p01-p16 + p18 + p25).
const SEED_IDS = [
  'p01', 'p02', 'p03', 'p04', 'p05', 'p06', 'p07', 'p08', 'p09', 'p10',
  'p11', 'p12', 'p13', 'p14', 'p15', 'p16', 'p18', 'p25',
];

export function seedMorningState(explicitReset = false): ClinicState {
  const now = Date.now();
  const inputs = LAGOS_PHC_MORNING_40.filter((p) => SEED_IDS.includes(p.id));
  const maxArrival = Math.max(...inputs.map((p) => p.arrivalMinute));
  const patients: ClinicPatient[] = [];
  for (const p of inputs) {
    patients.push(
      simToClinic(p, new Date(now - (maxArrival - p.arrivalMinute) * 60_000).toISOString(), patients)
    );
  }
  return { patients, nurseCount: 2, soundEnabled: true, epochId: explicitReset ? newEpochId() : DEFAULT_SEED_EPOCH };
}

export function fullRushState(): ClinicState {
  const now = Date.now();
  const maxArrival = Math.max(...LAGOS_PHC_MORNING_40.map((p) => p.arrivalMinute));
  const patients: ClinicPatient[] = [];
  for (const p of LAGOS_PHC_MORNING_40) {
    patients.push(
      simToClinic(p, new Date(now - (maxArrival - p.arrivalMinute) * 60_000).toISOString(), patients)
    );
  }
  return { patients, nurseCount: 2, soundEnabled: true, epochId: newEpochId() };
}

function loadPersisted(): ClinicState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ClinicState;
    if (!Array.isArray(parsed.patients)) return null;
    if (!parsed.epochId) parsed.epochId = DEFAULT_SEED_EPOCH;
    // records persisted before return windows existed: backfill so no pass shows `~—`
    for (const p of parsed.patients) {
      if (
        p.status === 'waiting' &&
        p.returnWindowIso == null &&
        COHORT_CONFIGS[p.decision.lane]?.isBatchable
      ) {
        p.returnWindowIso = computeReturnWindowIso(p.decision.lane, p.checkedInAtIso, parsed.patients);
      }
    }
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

// Same-epoch sync: merge patients by id, higher (version, updatedAtMs) wins,
// so concurrent edits in two tabs never overwrite each other. A different
// epochId means an explicit reset/load — the newer epoch replaces wholesale.
function mergeRemote(local: ClinicState, remote: ClinicState): { next: ClinicState; changed: boolean } {
  if (remote.epochId !== local.epochId) {
    return epochRank(remote.epochId) > epochRank(local.epochId)
      ? { next: remote, changed: true }
      : { next: local, changed: false };
  }
  let changed = false;
  const byId = new Map(local.patients.map((p) => [p.id, p]));
  for (const rp of remote.patients) {
    const lp = byId.get(rp.id);
    if (!lp) {
      byId.set(rp.id, rp);
      changed = true;
    } else {
      const rv = rp.version ?? 0;
      const lv = lp.version ?? 0;
      if (rv > lv || (rv === lv && (rp.updatedAtMs ?? 0) > (lp.updatedAtMs ?? 0))) {
        byId.set(rp.id, rp);
        changed = true;
      }
    }
  }
  return { next: { ...remote, patients: [...byId.values()] }, changed };
}

export function ClinicProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ClinicState>(() => {
    const persisted = loadPersisted();
    if (persisted) return persisted;
    const seeded = seedMorningState(false);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
    } catch { /* noop */ }
    return seeded;
  });
  const [nowMs, setNowMs] = useState(Date.now());
  const [geminiApiKey, setGeminiApiKeyState] = useState<string>(() => {
    try {
      return sessionStorage.getItem(GEMINI_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const channelRef = useRef<BroadcastChannel | null>(null);
  const soundEnabledRef = useRef(state.soundEnabled);
  soundEnabledRef.current = state.soundEnabled;

  // live clock tick for wait timers
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  // unlock the AudioContext on the first real user gesture (autoplay policy)
  useEffect(() => {
    const unlock = () => { getCtx(); };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const chimeBatch = useCallback(() => { if (soundEnabledRef.current) playBatchChime(); }, []);
  const chimeRf = useCallback(() => { if (soundEnabledRef.current) playRedFlagChime(); }, []);

  // persist + broadcast; each transport fails independently
  const publish = useCallback((next: ClinicState) => {
    setState(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch { /* storage full — broadcast still goes out */ }
    try {
      channelRef.current?.postMessage({ type: 'state', state: next });
    } catch { /* channel closed — localStorage events still sync */ }
  }, []);

  useEffect(() => {
    const apply = (incoming: ClinicState) => {
      setState((prev) => mergeRemote(prev, incoming).next);
    };
    try {
      channelRef.current = new BroadcastChannel(CHANNEL_NAME);
      channelRef.current.onmessage = (ev) => {
        if (ev.data?.type === 'state' && ev.data.state) apply(ev.data.state as ClinicState);
      };
    } catch {
      /* BroadcastChannel unsupported — localStorage events still sync */
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          apply(JSON.parse(e.newValue) as ClinicState);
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
        // merge with whatever another tab persisted since our last render, so a
        // concurrent write never drops a patient added elsewhere
        const persisted = loadPersisted();
        const base = persisted ? mergeRemote(prev, persisted).next : prev;
        const next = { ...base, patients: mut(base.patients) };
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch { /* noop */ }
        try {
          channelRef.current?.postMessage({ type: 'state', state: next });
        } catch { /* noop */ }
        return next;
      });
    },
    []
  );

  const nextToken = useCallback(() => {
    let max = 0;
    for (const p of state.patients) {
      const m = /(\d+)\s*$/.exec(p.token);
      if (m) max = Math.max(max, Number(m[1]));
    }
    return `T-${String(max + 1).padStart(2, '0')}`;
  }, [state.patients]);

  const checkInPatient = useCallback((p: ClinicPatient): ClinicPatient => {
    // token collision safety: read the freshest merged roster before assigning
    const persisted = loadPersisted();
    const merged = persisted ? mergeRemote(state, persisted).next : state;
    const ps = merged.patients;
    let token = p.token;
    if (ps.some((q) => q.id !== p.id && q.token === token)) {
      let max = 0;
      for (const q of ps) {
        const m = /(\d+)\s*$/.exec(q.token);
        if (m) max = Math.max(max, Number(m[1]));
      }
      token = `T-${String(max + 1).padStart(2, '0')}`;
    }
    const saved = touch({
      ...p,
      token,
      returnWindowIso:
        p.returnWindowIso ?? computeReturnWindowIso(p.decision.lane, p.checkedInAtIso, ps),
    });
    updatePatients((cur) => [...cur.filter((q) => q.id !== p.id), saved]);
    if (p.decision.lane === 'red_flag') chimeRf();
    return saved;
  }, [state, updatePatients, chimeRf]);

  const callToEmergencyBay = useCallback((id: string) => {
    updatePatients((ps) =>
      ps.map((p) =>
        p.id === id
          ? touch({ ...p, status: 'in_session' as PatientStatus, calledAtIso: new Date().toISOString(), nurseConfirmed: true })
          : p
      )
    );
    chimeRf();
  }, [updatePatients, chimeRf]);

  const markSeen = useCallback((id: string) => {
    updatePatients((ps) =>
      ps.map((p) =>
        p.id === id
          ? touch({ ...p, status: 'completed' as PatientStatus, completedAtIso: new Date().toISOString(), nurseConfirmed: true })
          : p
      )
    );
  }, [updatePatients]);

  const reassignLane = useCallback((id: string, lane: CohortId) => {
    updatePatients((ps) =>
      ps.map((p) => {
        if (p.id !== id) return p;
        const cfg = COHORT_CONFIGS[lane];
        return touch({
          ...p,
          overriddenFrom: p.decision.lane,
          returnWindowIso: computeReturnWindowIso(lane, p.checkedInAtIso, ps),
          decision: {
            ...p.decision,
            lane,
            cohortLabel: cfg.label,
            stationName: cfg.stationName,
            priority: lane === 'red_flag' ? 'immediate' : p.decision.priority,
            rationale: `${p.decision.rationale} (Nurse override → ${cfg.label})`,
          },
        });
      })
    );
  }, [updatePatients]);

  const startBatchSession = useCallback((cohort: CohortId): string => {
    const cfg = COHORT_CONFIGS[cohort];
    const nowIso = new Date().toISOString();
    const sessionId = `${cfg.shortCode}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
    let called = 0;
    updatePatients((ps) => {
      const waiting = ps
        .filter((p) => p.decision.lane === cohort && p.status === 'waiting')
        .sort((a, b) => a.checkedInAtIso.localeCompare(b.checkedInAtIso));
      const ids = new Set(waiting.slice(0, cfg.batchTarget).map((p) => p.id));
      called = ids.size;
      return ps.map((p) =>
        ids.has(p.id)
          ? touch({ ...p, status: 'batch_called' as PatientStatus, calledAtIso: nowIso, batchSessionId: sessionId, patientAcknowledgedAtIso: null })
          : p
      );
    });
    if (called > 0) chimeBatch();
    return sessionId;
  }, [updatePatients, chimeBatch]);

  const acknowledgeCall = useCallback((id: string) => {
    updatePatients((ps) =>
      ps.map((p) =>
        p.id === id
          ? touch({ ...p, patientAcknowledgedAtIso: new Date().toISOString() })
          : p
      )
    );
  }, [updatePatients]);

  const setPatientStatus = useCallback((id: string, status: PatientStatus) => {
    updatePatients((ps) =>
      ps.map((p) =>
        p.id === id
          ? touch({
              ...p,
              status,
              nurseConfirmed: true,
              completedAtIso: status === 'completed' ? new Date().toISOString() : p.completedAtIso,
            })
          : p
      )
    );
  }, [updatePatients]);

  const completeBatch = useCallback(
    (cohort: CohortId, opts?: { sessionId?: string; onlyCheckedIn?: boolean }) => {
      const nowIso = new Date().toISOString();
      const onlyCheckedIn = opts?.onlyCheckedIn ?? false;
      const sessionId = opts?.sessionId;
      updatePatients((ps) =>
        ps.map((p) => {
          if (p.decision.lane !== cohort) return p;
          if (sessionId && p.batchSessionId !== sessionId) return p;
          const isCalled = p.status === 'batch_called';
          const isInSession = p.status === 'in_session';
          if (!isCalled && !isInSession) return p;
          if (onlyCheckedIn && isCalled) {
            // no-show: return the token to the waiting bench
            return touch({ ...p, status: 'waiting' as PatientStatus, batchSessionId: null, calledAtIso: undefined, patientAcknowledgedAtIso: null });
          }
          return touch({ ...p, status: 'completed' as PatientStatus, completedAtIso: nowIso, nurseConfirmed: true });
        })
      );
    },
    [updatePatients]
  );

  const setNurseCount = useCallback((n: number) => {
    setState((prev) => {
      const next = { ...prev, nurseCount: Math.max(1, Math.min(3, n)) };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch { /* noop */ }
      try {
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
      } catch { /* noop */ }
      try {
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
    acknowledgeCall,
    setPatientStatus,
    completeBatch,
    loadFullRush: () => publish(fullRushState()),
    resetMorning: () => publish(seedMorningState(true)),
    nextToken,
  }), [state, nowMs, geminiApiKey, publish, nextToken, checkInPatient, callToEmergencyBay,
       markSeen, reassignLane, startBatchSession, acknowledgeCall, setPatientStatus,
       completeBatch, setNurseCount, setSoundEnabled, setGeminiApiKey]);

  return <ClinicContext.Provider value={value}>{children}</ClinicContext.Provider>;
}

export function useClinic(): ClinicContextValue {
  const ctx = useContext(ClinicContext);
  if (!ctx) throw new Error('useClinic must be used within ClinicProvider');
  return ctx;
}
