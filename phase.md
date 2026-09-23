# phase.md — Build Phases

An AI coding agent cannot (and should not) build this entire platform in one pass. This file breaks the project into sequential phases, each small enough to build, test, and log to `memory.md` before moving on. **Do not start a phase until the previous one's exit criteria are met and logged.**

When telling Antigravity/Claude to work, always specify: *"We are on Phase X — only build what's in Phase X."*

**Build order principle: functional first, styled last.** Phases 3–6 use plain, unstyled markup (default HTML form elements, unstyled buttons/tables, no Tailwind polish) — the goal is proving every feature works end to end, not making it look good yet. The one exception: the pose-detection camera view, joint-angle engine, and rep counter in Phase 3 are NOT "frontend to defer" — they're core product logic that happens to run in the browser (MediaPipe has no server-side equivalent), so they must be built for real in Phase 3, just left visually unstyled. Visual design (colors, typography, `design.md`, the hero section, dashboard styling) is deliberately its own phase — **Phase 7** — done once, at the end, instead of piecemeal per feature. Do not reach for Tailwind styling, custom colors, or polish during Phases 3–6 unless explicitly told to.

---

## Phase 0 — Documentation & Project Setup ✅ (current)

**Goal:** Establish shared context so any AI session can pick up work correctly.

- [x] Create README.md, memory.md, project.md, architecture.md, rules.md, phase.md
- [ ] design.md filled in by team (pending)
- [x] Initialize git repo, `.gitignore`, base folder structure from `architecture.md`

**Exit criteria:** All docs exist and are reviewed by the team; empty frontend/backend skeleton folders exist.

---

## Phase 1 — Requirement Analysis

**Goal:** Lock the MVP scope and non-functional requirements before any code is written.

- [x] Confirm the five user roles and their must-have views (already drafted in `project.md`)
- [x] Finalize the MVP feature checklist in `project.md` (mark anything cut)
- [x] Confirm non-functional requirements: low-bandwidth usability, no-raw-video privacy rule
- [x] Decide backend framework: Node.js + Express + MongoDB (MERN stack) — decided and logged in memory.md.

**Exit criteria:** MVP scope is frozen in `project.md`; backend framework decision logged in `memory.md`.

---

## Phase 2 — System Design

**Goal:** Design before building — schema and contracts first.

- [ ] Finalize the normalized DB schema (users, exercises, exercise_plans, sessions, audit_logs, caregiver_links)
- [ ] Write out API contracts for each backend service (Auth, Exercise/CV Engine, Reporting, etc.) — method, route, request/response shape
- [ ] Confirm the 4-layer architecture diagram against `architecture.md`
- [ ] Set up the MongoDB instance (local or Atlas dev cluster) and confirm Mongoose connects and can write/read a test document.

**Exit criteria:** DB schema + API contracts documented (append to `architecture.md`); dev DB running with empty collections matching the MongoDB schemas.

---

## Phase 3 — Core Implementation (largest phase — build in sub-steps, don't do it all at once)

**Goal:** The heart of the product — camera-based form checking.

- [ ] 3a. Patient camera view: webcam access + MediaPipe pose overlay rendering
- [ ] 3b. Joint-angle rule engine: compute angles from landmarks, compare to configurable safe ranges per exercise
- [ ] 3c. Rep/set counter as a motion state machine
- [ ] 3d. Session logging: send only derived JSON (reps, form score, pain input) to backend and persist

**Exit criteria:** A patient can complete one full exercise session in the browser, see live feedback, and have the session logged to the DB — verifiable end to end.

---

## Phase 4 — Dashboard & Role Implementation

**Goal:** Make the loop visible to doctors and manageable by admins.

- [ ] Role-based auth (JWT) + route guards, frontend and backend
- [ ] Doctor dashboard: patient list, adherence %, form-score trend charts
- [ ] Admin views: doctor verification, exercise library approval, audit log viewer

**Exit criteria:** All three roles (Patient, Doctor, Admin) can log in and see their correct, functional portal; doctor dashboard reflects real session data from Phase 3.

---

## Phase 5 — Differentiator Features (time-permitting, prioritize by remaining time)

**Goal:** Layer in value beyond the MVP loop.

- [ ] Safety limits per injury type
- [ ] Confidence scoring on form assessments
- [ ] Voice coaching via Web Speech API (multi-language cues)
- [ ] Self-Guided Practice mode with body-part exercise packs
- [ ] Gamification (streaks, badges)
- [ ] Smart Alerts (rising pain / dropping range of motion)
- [ ] Auto Exercise Recognition (ML classifier)
- [ ] PDF report generation (LLM-powered) + missed-session reminders
- [ ] Caregiver view: read-only patient progress + reminders
- [ ] Public/General Fitness User portal: self-guided exercise library, no doctor/plan required

**Exit criteria:** Pick and complete features in priority order above based on time remaining before Phase 6 — log what was cut in `memory.md`.

---

## Phase 6 — Testing & Evaluation

**Goal:** Confirm correctness before demoing.

- [ ] Unit-test joint-angle thresholds against sample exercise recordings
- [ ] Usability-test the end-to-end camera flow with a small group of test users
- [ ] Validate that dashboard adherence/form-score numbers match underlying session logs

**Exit criteria:** Test report written; known bugs fixed or explicitly logged as known issues in `memory.md`.

---

## Phase 7 — Visual Polish

**Goal:** Everything already works (Phases 3–6 proved that). Now make it look like a real product, in one focused pass, instead of restyling piecemeal as features were built.

- [ ] Lock the final palette, type scale, and layout tokens in `design.md` (if not already finalized)
- [ ] Apply the finished hero section (e.g. `PhysioSenseHero.jsx`) and consistent nav/footer across the app
- [ ] Restyle the patient camera view and session flow with Tailwind, per `design.md`
- [ ] Restyle the doctor dashboard: tables → proper cards/charts, styled trend visualizations
- [ ] Restyle admin and caregiver views for visual consistency with the rest of the app
- [ ] Pass over responsiveness (mobile/tablet) and accessibility (contrast, focus states, reduced motion) per `rules.md`

**Exit criteria:** Every screen from Phases 3–6 uses the finalized design system; no unstyled default-browser elements remain; responsive and accessible per `rules.md`.

---

## Phase 8 — Deployment & Demonstration

**Goal:** Ship it and present it.

- [ ] Deploy frontend to Vercel
- [ ] Deploy backend to Render/Railway
- [ ] Prepare a live demo covering a full patient session through to the doctor dashboard
- [ ] Finalize the project report and documentation

**Exit criteria:** Live deployed URL works end-to-end; demo script ready; final report submitted.
