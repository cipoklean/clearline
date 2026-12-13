# Clearline

Shorter clinic lines, urgent care first — multilingual check-in and routine-care grouping for Nigerian primary health centres.

> Morning queues at primary health centres run first-come, first-served: urgent patients wait behind routine refills, and nurses repeat identical tray setups one person at a time. Clearline turns that single waiting bench into three safer operational lanes — an emergency bay, grouped routine sessions, and a nurse manual review desk — so danger signs are seen immediately and routine care shares its setup overhead.

- **Live overview:** https://clearline-alpha-sable.vercel.app/
- **Live clinic app (Nurse Board):** https://clearline-alpha-sable.vercel.app/app.html
- **Direct views:** [Check-In](https://clearline-alpha-sable.vercel.app/app.html#intake) · [Line Comparison](https://clearline-alpha-sable.vercel.app/app.html#simulator) · [Patient Ticket (Q-01)](https://clearline-alpha-sable.vercel.app/app.html?pass=Q-01) · [Waiting Room Screen](https://clearline-alpha-sable.vercel.app/app.html#display)
- **Hackathon:** Zura Hack: Beta Edition — Social Impact Track
- **Safety boundary:** Deterministic danger-sign rules with nurse confirmation on every check-in; never diagnoses.

## Why This Matters

A morning bench at a busy Lagos primary health centre (PHC) mixes completely different clinical workloads into one first-in, first-out line:

- **Malaria rapid diagnostic tests (RDTs)** require finger-prick sampling followed by a **15–30 minute** read window ([WHO Global Malaria Programme — Rapid Diagnostic Tests](https://www.who.int/teams/global-malaria-programme/case-management/diagnosis/rapid-diagnostic-tests)). Running RDTs one by one ties up a nurse sequentially; running them in a small group lets cassette incubation happen in parallel.
- **Immunizations** share a cold-chain desk and multi-dose vials; **antenatal vitals** repeat the same cuff/scale workflow; **BP and chronic refills** follow short, repeatable folder pulls.
- **Acute danger signs** — such as a child under 5 who is unable to drink or feed, vomiting everything, convulsing, or lethargic ([WHO IMCI Danger Signs, WHO/MCA/19.02](https://www.who.int/publications/i/item/WHO-MCA-19.02)), or a pregnant mother reporting bleeding or severe headache with blurred vision — cannot safely wait behind routine visits.

Putting urgent cases first alone protects emergencies, but leaves normal patients waiting *longer* (`98.5 min` vs `91.5 min` modeled median). Only combining **deterministic urgent escalation** with **grouped routine care** cuts both emergency and routine waits at the same time.

## How It Works

```
 Walk-in speech or text                 Optional desk vitals & flags
 (Pidgin, Yoruba, Hausa,                (Temp, BP, SpO2, Pulse, RR,
  Igbo, or English)                      3-state pregnancy, <=6wk postpartum)
         |                                           |
         v                                           v
 +---------------------------------------------------------------+
 | Layer 1 — Multilingual Normalization (Local-First)            |
 | Built-in 5-language extractor with clause-bound negation,     |
 | multi-occurrence scanning, vital-range validation, and        |
 | highlighted phrase trace. Optional Gemini 2.5 Flash booster.  |
 +---------------------------------------------------------------+
         |  symptoms[], negated[], ambiguous[], invalidVitals[], clarity %
         v
 +---------------------------------------------------------------+
 | Layer 2 — Auditable Deterministic Rule Engine                 |
 | 6 red-flag rules: RF-MAT-01, RF-PED-01, RF-CARD-01,           |
 |                   RF-NEURO-01, RF-TRAUMA-01, RF-VITALS-01     |
 | 4 safety fallbacks: FS-CONF-01 (<65% clarity), FS-SUBJ-01     |
 | (relative symptom), FS-AMBIG-01 (double negation),            |
 | FS-VITALS-01 (implausible vital reading)                      |
 +---------------------------------------------------------------+
         |                     |                       |
         |        Nurse confirms or changes every desk |
         v                     v                       v
  Emergency Bay 1       Routine Care Groups      Nurse Manual Review
  (urgent cases         (Malaria RDT, Antenatal, (patient stays at
   pinned first)         BP Refills, Vaccines,    triage desk for a
                         Wound Dressing; 20-min   quick human check)
                         anti-starvation cap)
         |                     |                       |
         v                     v                       v
 +---------------------------------------------------------------+
 | Return Ticket & Clinic Screens (Live Cross-Tab Sync)          |
 | - Fixed return window locked at check-in                      |
 | - Printable Paper QR Ticket (no smartphone needed)            |
 | - Simulated 140-char SMS preview                              |
 | - Patient taps "I'm on my way" -> updates Nurse checklist     |
 | - Privacy-safe Waiting Room Screen (tokens & desks only)      |
 +---------------------------------------------------------------+
```

## Architecture & Capability Mapping

| Module | Live Screen / Surface | Powers |
| --- | --- | --- |
| `src/engine/multilingualIntake.ts` | **Check-In** (`app.html#intake`) | 5-language complaint extraction (Pidgin, Yoruba, Hausa, Igbo, English), clause-bound negation, multi-occurrence scanning, subject-switch & double-negation detection, vital-sign validation, raw-text highlight spans, optional Gemini 2.5 Flash hook |
| `src/engine/triageRules.ts` | **Check-In** & **Nurse Board** | 6 deterministic danger-sign rules (`RF-*`), 4 safety fail-safes (`FS-*`), routine cohort router, and `COHORT_CONFIGS` station/batch timing parameters |
| `src/engine/cohortScheduler.ts` | **Line Comparison** (`app.html#simulator`) | Discrete-event simulator comparing One Single Line (FIFO), Urgent First (No Groups), and Clearline Groups on the exact same patient arrival stream, including parallel 15-min malaria RDT incubation |
| `src/engine/presets.ts` | **Check-In** & **Line Comparison** | 6 multilingual sample patients + seeded 40-patient Lagos PHC morning stream (`LAGOS_PHC_MORNING_40`) |
| `src/engine/types.ts` | Shared engine & UI | Strict TypeScript contracts for patients, vitals, rules, cohorts, sessions, and simulation traces |
| `src/state/clinicStore.tsx` | All live screens | Shared clinic board state, per-patient versioned merge, deterministic seed-epoch cross-tab sync (`BroadcastChannel` + `localStorage`), unique token allocation, legacy backfill, Web Audio chimes |
| `src/app/CommandBoard.tsx` | **Nurse Board** (`app.html`) | Pinned `Urgent — See First` escalation strip, active handover tracking, KPI strip, waiting groups, multi-session arrival checklist with live patient acknowledgments, 40-patient rush loader |
| `src/app/IntakeKiosk.tsx` | **Check-In** (`app.html#intake`) | Mic + typed intake, 3-state pregnancy & `<=6 week` postpartum toggles, desk vitals with invalid-reading alerts, `Highlighted Words` trace, `Recommended Desk` inspector, nurse confirmation button |
| `src/app/ProofSimulator.tsx` | **Line Comparison** (`app.html#simulator`) | Live 3-arm playback (play/pause/speed/scrub/jump), nurse count switcher (`1–3`), walk-in injection (`+ Malaria test`, `+ Urgent case`), paired 3-track patient timeline, dynamic delta cards, plain-language assumptions table |
| `src/app/PatientPass.tsx` | **Patient Ticket** (`app.html#pass`, `?pass=TOKEN`) | Live return ticket card, `"I'm on my way"` acknowledgment, printable Paper Ticket with scannable QR code, 140-char simulated SMS preview, privacy-scoped `?pass=TOKEN` patient view |
| `src/app/WaitingRoomDisplay.tsx` | **Waiting Room Screen** (`app.html#display`) | Privacy-safe waiting-room wallboard showing called tokens and desk names only — zero patient names or medical conditions |
| `index.html` | **Overview** (`/`) | Static landing page presenting the clinic problem, board preview, 5-language routing diagram, 40-patient comparison, and plain-language FAQ |

## Try It in 5 Minutes (Judge Walkthrough)

### Option A — Live Browser Walkthrough (2 Minutes, Zero Install)

Open **https://clearline-alpha-sable.vercel.app/app.html** and try these five flows:

1. **Urgent Care First (`Nurse Board`):** At the top under **Urgent — See First**, click **Call to Emergency Bay** on Baby Tobi (`Q-14`). Notice the case stays pinned during active care until the nurse clicks **Complete Handover**.
2. **5-Language Check-In & Negation (`Check-In`):** Click **Sick child (urgent)** or **Pregnancy warning** under *Try a sample patient*, or type:
   - `I no get fever but I no dey fit breathe` — Clearline strikes out `no get fever` (`said no`) and flags `no dey fit breathe` (`RF-CARD-01` → Emergency Bay 1).
   - Click **Check In Patient** to confirm as a nurse.
3. **Adversarial Safety Fallbacks (`Check-In`):** Test what happens when input is ambiguous or unsafe:
   - Type `I cannot say I have no chest pain. BP refill` → routes to **Nurse Manual Review** (`FS-AMBIG-01`) instead of guessing a routine refill.
   - Type `I am here for BP refill but my brother had chest pain yesterday` → routes to **Nurse Manual Review** (`FS-SUBJ-01`).
   - Open **Add vital signs (optional)** and enter `Temp 99` on a routine refill → triggers **Nurse Manual Review** (`FS-VITALS-01`) with a red recheck banner instead of silently dropping the bad number.
4. **Live Two-Tab Sync & No-Smartphone Inclusion (`Patient Ticket` + `Waiting Room Screen`):**
   - Go to **Patient Ticket**, select `Q-01`, and click **Open in New Tab (Test Live Update)** (notice the patient-scoped `?pass=Q-01` view hides staff controls and raw check-in notes).
   - Back on **Nurse Board**, click **Call Group** on **Malaria RDT Batch**. The patient ticket in Tab 2 flips green live; tap **I'm on my way** and watch `On their way ✓` appear live on the Nurse Board checklist.
   - Click **Waiting Room Screen** in the top bar to see tokens and desks called with zero patient names or conditions.
5. **40-Patient Morning Proof (`Line Comparison`):** Press **Play** (or **Jump to End**) to compare **One Single Line**, **Urgent First (No Groups)**, and **Clearline Groups** on the exact same 40-patient Lagos morning. Try switching between `1`, `2`, or `3` nurses and injecting **`+ Urgent case`** to follow a walk-in across all three timelines.

### Option B — Run Locally

```bash
pnpm install
pnpm test        # 65/65 automated clinical, NLP, and scheduler tests
pnpm dev         # http://localhost:5173/ (landing) and /app.html (live clinic)
```

## Safety, Privacy & Guardrails

1. **Decision support, never diagnosis:** Clearline highlights recognized warning phrases and suggests a clinic desk; a nurse confirms, changes, or escalates every single check-in.
2. **Inspectable deterministic rules:** Every urgent escalation shows its exact rule ID (`RF-MAT-01`, `RF-PED-01`, `RF-CARD-01`, `RF-NEURO-01`, `RF-TRAUMA-01`, `RF-VITALS-01`) and plain-English reason — never an opaque score.
3. **Conservative safety fallbacks:** Low-clarity complaints (`<65%`, `FS-CONF-01`), relative-vs-patient subject switches (`FS-SUBJ-01`), double-negation ambiguity (`FS-AMBIG-01`), and implausible vital readings (`FS-VITALS-01`) always route to **Nurse Manual Review** at the triage desk, never into a routine waiting group.
4. **Multi-occurrence & conflict protection:** A historical denial never masks a later affirmative symptom (`"No chest pain yesterday but I have chest pain now"` still escalates), and a conflicting `Not pregnant` toggle cannot silence pregnant-bleeding notes.
5. **No-smartphone inclusion & privacy:** Every check-in produces a printable paper ticket with a fixed return window locked at check-in (overdue/imminent tickets instruct patients to stay nearby, never to step out). The `?pass=TOKEN` patient view removes staff navigation and raw clinical check-in summaries, and `#display` shows token numbers and desk names only.
6. **Honest prototype boundaries:** Clearline runs local-first in the browser with no required backend or API keys. In this browser prototype, QR live links sync between tabs on the same browser via `BroadcastChannel` + `localStorage` (not a remote cloud portal), SMS notices are simulated 140-character previews (no real SMS is sent), and typed complaints stay on-device unless a user enters an optional Google Gemini 2.5 Flash key in **Settings** (`sessionStorage` only; sends complaint text to Google's API). Browser microphone speech input may use the browser vendor's speech service (noted on the mic button).

## Engineering Highlights (Verified)

- **Automated tests:** `pnpm test` passes **65 / 65** Vitest cases across `triageRules.test.ts`, `multilingualIntake.test.ts`, and `cohortScheduler.test.ts` (including adversarial negation, changing assertions, `<=42-day` postpartum bounds, infant poor feeding, elderly head trauma, subject switching, double negation, invalid vitals, simultaneous emergencies, and parallel malaria RDT read modeling).
- **Type safety & build:** `pnpm exec tsc --noEmit` exits with **0 errors**; `pnpm build` produces a clean multi-page static bundle (`dist/index.html` + `dist/app.html`).
- **Modeled 40-patient Lagos PHC morning comparison** (`runClinicSimulation(LAGOS_PHC_MORNING_40, 2, 8)` — identical arrival stream across 2 nurses; modeled scenario, not clinical trial outcomes):

  | Metric | One Single Line (FIFO) | Urgent First (No Groups) | Clearline Groups |
  | --- | --- | --- | --- |
  | Typical wait (median) | 91.5 min | 98.5 min | **45.0 min (-50.8%)** |
  | Urgent wait median (worst) | 108 (132) min | 8 (9) min | **7 (17) min** |
  | Total bench wait | 55.9 h | 56.9 h | **29.8 h** |
  | Finished before noon | 35 / 40 | 34 / 40 | **40 / 40 (8 groups)** |
  | Morning shift duration | 281 min | 283 min | **179 min** |

  - **26.0 patient-hours** of waiting saved versus a single line, plus **16.3 hours** of off-bench return allowance.
- **Cross-tab state integrity:** Per-patient `version` + `updatedAtMs` merge with deterministic initial seed epoch (`seed-morning-v1`), zero receiver echo loops, and collision-free token allocation across tabs.
- **Landing page verification:** Passes the `design-taste-frontend` suite (`gate.mjs` **GATE: PASS**, `copy-lint` **0 FAIL / 0 WARN**, `consistency` **0 FAIL** across 1440 / 1024 / 820 / 768 / 390 viewports).

## Repository Structure

```
clearline/
├─ index.html                                  # Static landing page (overview)
├─ app.html                                    # Live clinic application entry
├─ package.json                                # pnpm scripts (dev, build, preview, test)
├─ pnpm-lock.yaml
├─ tsconfig.json
├─ vite.config.ts                              # Multi-page Vite config (index + app)
├─ vitest.config.ts
├─ public/
│  ├─ favicon.svg
│  ├─ share.jpg                                # Social preview image (og:image)
│  └─ assets/                                  # Static landing page CSS/JS/SVG kit
└─ src/
   ├─ engine/                                  # Deterministic core (pure TypeScript)
   │  ├─ types.ts
   │  ├─ multilingualIntake.ts                 # 5-language extractor + optional Gemini hook
   │  ├─ triageRules.ts                        # 6 red-flag rules, 4 fail-safes, cohort router
   │  ├─ cohortScheduler.ts                    # 3-way discrete-event queue simulator
   │  ├─ presets.ts                            # 6 sample patients + 40-patient Lagos stream
   │  └─ __tests__/
   │     ├─ multilingualIntake.test.ts
   │     ├─ triageRules.test.ts
   │     └─ cohortScheduler.test.ts
   ├─ state/
   │  └─ clinicStore.tsx                       # Versioned state, cross-tab sync, audio chimes
   └─ app/
      ├─ main.tsx
      ├─ App.tsx                               # Shell, navigation, settings, patient-link mode
      ├─ CommandBoard.tsx                      # Nurse Board & multi-session group checklist
      ├─ IntakeKiosk.tsx                       # 5-language Check-In & word-highlight inspector
      ├─ ProofSimulator.tsx                    # 3-way Line Comparison simulator & timelines
      ├─ PatientPass.tsx                       # Patient Ticket, QR paper slip, SMS preview
      ├─ WaitingRoomDisplay.tsx                # Privacy-safe Waiting Room Screen (#display)
      └─ styles.css
```

## Local Development & Verification

```bash
pnpm install                 # Install dependencies
pnpm dev                     # Local dev server (landing + /app.html)
pnpm test                    # Run all 65 Vitest unit tests
pnpm exec tsc --noEmit       # Strict TypeScript check (0 errors)
pnpm build                   # Production multi-page build -> dist/
pnpm preview                 # Preview production build locally
```

## Disclaimer & Attribution

Clearline is a queue-prioritization and workflow decision-support prototype built for **Zura Hack: Beta Edition**. It is not a certified medical device and does not replace clinical assessment; a nurse confirms every routing decision. All morning queue comparisons are modeled on a synthetic 40-patient arrival stream to compare queue disciplines fairly.

**Credits (Zura Hack Rule 3):** React, Vite, TypeScript, Vitest, and `qrcode-generator`; IBM Plex Sans and IBM Plex Mono typefaces; optional Google Gemini 2.5 Flash API for Layer-1 phrasing assistance; WHO IMCI danger-sign and WHO Malaria RDT operational references; and the `design-taste-frontend` asset kit used for the static overview page.
