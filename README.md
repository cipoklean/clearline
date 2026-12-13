# Clearline

Multilingual clinic triage and symptom-cohort batching for primary healthcare centres.

> Front-desk queues at primary health centres are first-in-first-out: acute cases wait behind routine refills, and every patient sits through each other's one-at-a-time service overhead. Clearline turns that queue into three safe lanes — an emergency bay, batched routine cohorts, and a nurse review lane — so danger signs are seen first and routine care shares its setup costs.

- Live demo: https://clearline-alpha-sable.vercel.app/ (Direct clinic app: https://clearline-alpha-sable.vercel.app/app.html)
- Track: Zura Hack — Beta Edition, Social Impact / AI & Agents
- Live app views: Command Board, Voice Intake, FIFO vs Cohort simulator, Patient Return Pass, Waiting-Room TV display (`app.html`)
- Safety architecture: deterministic rule engine, confidence fail-safe, nurse confirmation on every assignment

## Why This Matters

A morning queue at a Lagos primary health centre mixes very different work. A malaria rapid diagnostic test needs roughly 15 minutes of cassette incubation that can run in parallel for a whole group. Immunization visits share a multi-dose vial and a cold-chain station. Antenatal vitals repeat the same setup for every mother. Chronic-condition refills are short, identical encounters.

In a FIFO line, each of those patients pays the full solo service time — and a child with a pediatric danger sign, or a pregnant woman with severe headache and blurred vision, waits behind them. Batching the routine cohorts lets one setup serve many patients, and a hard rule check at intake moves the acute cases to the front deterministically instead of relying on whoever shouts loudest.

## How It Works

```
 Walk-in speech or text                 Desk vitals (optional)
 (Pidgin, Yoruba, Hausa,                (Temp, BP, SpO2,
  Igbo, English)                        pregnancy, age)
         |                                    |
         v                                    v
 +------------------------------------------------------+
 | Layer 1 — Symptom normalization                      |
 | Local multilingual NLP; optional Gemini 2.5 Flash    |
 | (session key only) to sharpen extraction             |
 +------------------------------------------------------+
         |  symptoms[] + confidence
         v
 +------------------------------------------------------+
 | Layer 2 — Auditable rule engine                      |
 | 6 deterministic danger-sign rules (RF-MAT/PED/CARD/  |
 | NEURO/TRAUMA/VITALS) + FS-CONF-01: under 65%         |
 | confidence, or no recognized symptom, routes to      |
 | Nurse Manual Review                                  |
 +------------------------------------------------------+
         |                          |                |
         v                          v                v
   Emergency Bay 1        Routine cohorts      Nurse Manual Review
   (red flags bypass      (Malaria RDT, ANC,   (10-minute ceiling,
    every queue)           refills, immunization, manual triage)
                           wound, general;       
                           20-minute anti-starvation ceiling)
         |                          |                |
         v                          v                v
 +------------------------------------------------------+
 | Return-window pass — synced across tabs: calm "step  |
 | out — return ~HH:MM" -> green "batch open, return    |
 | now" + chime; printable paper token slip and         |
 | 140-character SMS preview for patients without a     |
 | smartphone                                           |
 +------------------------------------------------------+
```

## Architecture & Capability Mapping

| Module | Powers |
| --- | --- |
| `src/engine/triageRules.ts` | The 6 deterministic red-flag rules, routine cohort routing, `COHORT_CONFIGS` station/batch parameters |
| `src/engine/multilingualIntake.ts` | Pidgin/Yoruba/Hausa/Igbo/English phrase extraction, confidence scoring, optional Gemini 2.5 Flash hook |
| `src/engine/cohortScheduler.ts` | Discrete-event simulator: standard FIFO vs emergency-first FIFO vs Clearline cohort batching on the same arrival stream |
| `src/engine/presets.ts` | 6 multilingual voice presets + the 40-patient Lagos PHC morning stream |
| `src/state/clinicStore.tsx` | Shared board state, versioned/epoch cross-tab merge via `BroadcastChannel` + `localStorage`, Web Audio chimes with mute enforcement |
| `src/app/CommandBoard.tsx` | Metrics strip, pinned red-flag escalations (including in-session handover), cohort lanes, batch-session checklist with synchronized patient acknowledgment |
| `src/app/IntakeKiosk.tsx` | Mic + typed intake, 3-state pregnancy + postpartum controls, full desk vitals, Phrase-to-Rule live trace, live two-layer safety inspector |
| `src/app/ProofSimulator.tsx` | Live 3-arm playback (play/pause/speed/scrub/jump), paired queue-timeline Gantt, honest 3-way baseline, computed delta cards, assumptions table |
| `src/app/PatientPass.tsx` | Token pass card with live status flip, "I'm on my way" acknowledgment, scannable QR paper slip, SMS preview, `?pass=` patient-scoped link |
| `src/app/WaitingRoomDisplay.tsx` | Privacy-safe `#display` wallboard — called tokens + stations only, no names or complaints |
| `index.html` | Static landing page built on the `design-taste-frontend` kit (hero collage, lanes diagram, iris-opens moment, FAQ, closing CTA) |

## Try It in 5 Minutes

1. `pnpm install && pnpm dev`, then open `http://localhost:5173/app.html`.
2. On **Voice Intake**, click the *Nigerian Pidgin Pediatric Red Flag* preset. Watch Layer 1 extract `unable to feed/drink` + `high fever` at ~91% confidence and Layer 2 fire `RF-PED-01` routing to Emergency Bay 1. Press **Confirm & Check In Patient**.
3. On the **Command Board**, the red-flag escalation strip shows the token with its rule IDs. Press **Call to Emergency Bay**, or **Start Batch Session** on *Malaria RDT Batch* — the waiting chips flip to `batch_called` and a chime plays.
4. On **Patient Pass**, pick that token and press **Open in New Tab**. Call another batch on the board: the pass in the second tab flips to green "Batch Open — Return now" live via `BroadcastChannel`.
5. On **FIFO vs Cohort**, press **Play** (or **Jump to End**) to run the same 40-patient morning through both queue disciplines; try injecting `+ Mid-Rush Red Flag` or switching nurse stations to 1 or 3.

## Safety, Privacy & Guardrails

1. Clearline never diagnoses. It normalizes complaints and applies explicit, auditable red-flag rules as decision support; a nurse confirms, overrides, or escalates every assignment.
2. The six clinical rules are deterministic and inspectable — each escalation on the board shows its exact rule ID (e.g. `RF-PED-01`) and plain-English rationale.
3. Any extraction under 65% confidence — or one with no recognized symptom — routes to the Nurse Manual Review lane, never to a routine batch.
4. Patients without smartphones are included: check-in prints a paper token slip with a scannable QR to the live pass, the waiting-room TV shows tokens only (no names or complaints), and the batch call maps to a 140-character SMS shown as an on-screen preview (no real SMS is sent in this browser prototype).
5. Nurse Manual Review and general-consult patients are always told to stay at their desk — only routine batchable cohorts get a fixed "step out" return window locked at check-in.
6. Local-first: rules, extraction, scheduling, and tab sync run in the browser — the QR live link syncs over `BroadcastChannel`/`localStorage` between tabs on the same browser in this prototype, it is not a remote patient portal. A Gemini 2.5 Flash key is an optional Layer-1 booster stored in `sessionStorage` only; enabling it sends complaint text to Google's Gemini API. Without a key, typed complaints never leave the kiosk (browser speech recognition may route mic audio through the browser vendor — noted on the mic button).

## Engineering Highlights (Verified)

- `pnpm test`: **65/65** Vitest cases pass across `triageRules`, `multilingualIntake`, `cohortScheduler`.
- `pnpm exec tsc --noEmit`: **0** TypeScript errors.
- `runClinicSimulation(LAGOS_PHC_MORNING_40, 2, 8)` — the same 40-patient Lagos PHC morning, three disciplines compared honestly:

  | Metric | Standard FIFO | Emergency-First FIFO | Clearline Cohorts |
  | --- | --- | --- | --- |
  | Median wait | 91.5 min | 98.5 min | **45.0 min (−50.8%)** |
  | Red-flag median (max) | 108 (132) min | 8 (9) min | **7 (17) min** |
  | Total bench wait | 55.9 h | 56.9 h | **29.8 h** |
  | Cleared by noon | 35 / 40 | 34 / 40 | **40 / 40 in 8 batches** |
  | Shift makespan | 281 min | 283 min | **179 min** |

  - `26.0` patient-hours of wait saved vs FIFO, plus `16.3 h` off-bench return-pass allowance.
  - Emergency-first FIFO protects red flags alone but makes the bench wait *worse* (98.5 vs 91.5 min median); only cohorting does both.
- Landing page (`index.html`) passes the `design-taste-frontend` suite: `gate.mjs` **GATE: PASS**, `copy-lint` **0 FAIL / 0 WARN**, `consistency` **0 FAIL** at 5 widths, `perf.mjs` **0 FAIL / 0 WARN** (CLS 0.002).

## Repository Structure

```
clearline/
├─ index.html                  # landing page (design-taste-frontend kit)
├─ app.html                    # the live clinic application entry
├─ package.json                # pnpm scripts: dev / build / preview / test
├─ vite.config.ts              # multi-page build (index + app)
├─ vitest.config.ts
├─ tsconfig.json
├─ public/
│  ├─ assets/                  # design-taste-frontend kit (verbatim, do not edit)
│  ├─ favicon.svg
│  └─ share.jpg                # og:image
└─ src/
   ├─ engine/                  # authoritative correctness core
   │  ├─ types.ts
   │  ├─ triageRules.ts        # 6 red-flag rules + cohort router + COHORT_CONFIGS
   │  ├─ multilingualIntake.ts # 5-language extractor + optional Gemini hook
   │  ├─ cohortScheduler.ts    # FIFO vs Clearline discrete-event simulator
   │  ├─ presets.ts            # 6 voice presets + 40-patient morning stream
   │  └─ __tests__/            # 65 Vitest cases
   ├─ state/clinicStore.tsx    # shared state, cross-tab sync, chimes
   └─ app/
      ├─ main.tsx, App.tsx, styles.css
      ├─ CommandBoard.tsx
      ├─ IntakeKiosk.tsx
      ├─ ProofSimulator.tsx
      ├─ PatientPass.tsx
      └─ WaitingRoomDisplay.tsx
```

## Local Development & Verification

```bash
pnpm install
pnpm dev                  # http://localhost:5173 (landing + app.html)
pnpm test                 # 65 unit tests
pnpm exec tsc --noEmit    # type check: 0 errors
pnpm build                # production build -> dist/
pnpm preview              # serve dist/ locally
```

## Disclaimer & Credits

Clearline is a queue-prioritization and decision-support prototype built for Zura Hack: Beta Edition. It is not a medical diagnostic device and must not be used as a substitute for clinical judgement; a nurse confirms every routing decision.

Credits (Zura Hack Rule 3): React, Vite, TypeScript, Vitest; IBM Plex Sans and IBM Plex Mono; the optional Google Gemini 2.5 Flash API for Layer-1 extraction; WHO IMCI and primary-healthcare danger-sign concepts for the deterministic rule set; the `design-taste-frontend` asset kit for the landing page system.
