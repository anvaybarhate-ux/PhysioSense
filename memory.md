# memory.md — Living Build Log

**Purpose:** This file is the project's persistent memory across chat sessions, tools, and even different LLMs (Claude, Antigravity, etc.). It is the single source of truth for "what has been done and what's next." If you are an AI agent starting a new session, **read this file first**, then `phase.md`, before touching any code.

---

## ⚠️ Rules For Updating This File (read before editing)

1. **Never delete or rewrite past entries.** Always append a new entry at the top of the log (below), newest first. History is what makes this file useful — don't lose it.
2. **Update this file immediately after finishing any meaningful unit of work** — a feature, a bug fix, a phase, or a decision. Don't batch updates or skip it "for later."
3. Every entry must answer four things: what changed, why, what files were touched, and what should happen next.
4. If you hit a blocker, a rejected approach, or an open question, log it under "Open Issues / Decisions Needed" — don't just leave it unresolved and unrecorded.
5. Keep entries factual and specific (file names, function names, phase numbers) — not vague ("worked on backend"). The next agent/session should be able to resume with zero re-reading of code.
6. When a phase (from `phase.md`) is fully complete, mark it complete here and update the "Current Status" block below.

---

## Entry Template (copy this for every new update)

```
### [YYYY-MM-DD] — <Short title of what was done>
**Phase:** <Phase number/name from phase.md>
**Done by:** <Human / Claude / Antigravity>

**What changed:**
- ...

**Files touched:**
- ...

**Why / decisions made:**
- ...

**Next steps:**
- ...

**Open issues / questions:**
- ...
```

---

## 📍 Current Status (always keep this block up to date — overwrite this section only)

- **Current Phase:** Phase 5 / Feature Branch `research/metrics-harness` (Instrumentation, Metrics & Experiments A/D/V)
- **Last worked on:** Added in-app `performance.now()` instrumentation in `ResearchRecording.jsx` (per-frame processing time & capture-to-feedback latency, saving `median`, `p95`, and `average_fps` into `ResearchRecording` JSON), built `research/eval/` (`metrics.js`, `svgCharts.js`, `run_experiment_A.js`, `run_experiment_D.js`, `run_experiment_V.js`, `make_tables.js`), documented `research/GROUND_TRUTH_PROTOCOL.md`, and added `backend/tests/metricsHarness.test.js` (43/43 backend tests passing, frontend `vite build` clean).
- **Next up:** Review `research/metrics-harness` and merge into `main`, or proceed to Phase 7 visual polish.
- **Blocking issues:** None currently
- **Tracked Follow-up:** Resolved: Doctor-facing "Pending Personal Exercises" approval view is now implemented in `DoctorDashboard.jsx` / `PendingPersonalExercises.jsx`.
- **Note:** A styled hero component (`PhysioSenseHero.jsx`) and a cream/sage Bolt hero prototype already exist but are intentionally NOT wired into the app yet — they're parked for Phase 7

---

## Log (newest entries at the top)

### 2026-12-07 — `research/metrics-harness`: Instrumentation, Metrics & Experiments A / D / V
- **In-app Instrumentation:** Updated `ResearchRecording.jsx`, `ResearchRecording.js`, `research.js`, and `research/data/schema.json` to log per-frame processing time and capture-to-feedback latency via `performance.now()` and persist `median_processing_ms`, `p95_processing_ms`, `median_latency_ms`, `p95_latency_ms`, `average_fps`, and `sample_count` in each recording JSON.
- **Evaluation Harness (`research/eval/`):**
  - `metrics.js` & `svgCharts.js`: computes classification `accuracy`, `precision`, `recall`, `F1`, `rep_count_accuracy`, `MAE`, `robustness_drop`, peak-angle spread, and writes timestamped `research/results/<experiment>/<timestamp>/` outputs with `metadata.json` (`config`, `seed`, `commit_hash`), CSVs, and SVG figures.
  - `run_experiment_A.js` (fixed vs adaptive replay), `run_experiment_D.js` (baseline vs lighting/viewpoint/distance/background/occlusion), `run_experiment_V.js` (2D vs 3D world-landmark peak-angle spread across `front`/`side`/`45deg`, explicitly noting monocular 3D landmarks are model estimates), and `make_tables.js` (auto-generates `tables.md` and `tables.tex`).
- **Protocol & Tests:** Documented `research/GROUND_TRUTH_PROTOCOL.md` (manual rep counts, single-subject limitation, never copy numbers by hand) and added `backend/tests/metricsHarness.test.js` (3/3 passing; 43/43 total backend tests passing, `frontend` `vite build` clean).

### 2026-12-07 — `research/video-eval`: Video File Evaluation Mode & Synthetic Rep Generator
- **Added `frontend/src/portals/research/VideoEvalMode.jsx` & `videoEvalUtils.js` (gated by `user.researcher || user.role === 'admin'`, no public route):** Loads a local video file via `URL.createObjectURL` (never uploaded) and runs the same MediaPipe `PoseLandmarker` + `createLandmarkSmoother` + `createRepTracker` pipeline frame-by-frame with skeleton overlay, live angle, and rep counter. Computes `rep_count_accuracy_pct`, `median_latency_ms`, `p95_latency_ms`, `average_fps`, and `valid_landmark_pct`.
- **Backend & Export:** Added `backend/src/db/VideoEvalRun.js`, `/api/research/video-evals` (`POST`, `GET`, `GET /export.csv`) in `backend/src/routes/research.js`, `backend/export-video-eval.js` (writes `research/results/video_eval.csv`, excluding `source === 'synthetic'`), and `research/data/sources.csv` provenance header.
- **Synthetic Generator & Tests:** Added `research/tests/synthetic_reps.js` (`generateSyntheticRepSequence`, `generateHysteresisChatterSequence`) and `backend/tests/videoEval.test.js` (4/4 passing; 40/40 total backend tests passing, `frontend` `vite build` clean).

### 2026-12-07 — `research/robustness-runner`: Guided Robustness Protocol Runner
- **Added `frontend/src/portals/research/robustnessProtocol.js`:** Pure module implementing a reduced one-factor-at-a-time (OFAT) design around the baseline (`normal` light, `front` viewpoint, `medium` distance, `plain` background, `none` occlusion), covering `lighting` x3, `viewpoint` x3, `distance` x3, `background` x2, `occlusion` x2 minus baseline duplicates (9 unique conditions). Evaluates status (`not_recorded`, `recorded`, `needs_rerecord`) against `minReps` (default `10`) using existing `ResearchRecording` documents only (no new DB types) and generates a completeness report CSV.
- **Updated `frontend/src/portals/research/ResearchRecording.jsx`:** Added the Guided Robustness Protocol Runner checklist table with per-condition status, `Pre-fill Metadata` action, `Flag Re-record` toggle, `Min Reps` input (default `10`), subject-scoping toggle, live `Reps: X / minReps` indicator, auto-refresh on save, and `Export Completeness CSV` button.
- **Tests:** Added `backend/tests/robustnessProtocol.test.js` (3/3 passing; 36/36 total backend tests passing, `frontend` `vite build` clean).

### 2026-12-07 — `research/temporal-features`: Per-Rep Temporal & Kinematic Features
- **Added `frontend/src/cv-engine/temporalFeatures.js`:** Pure JS module (no React/DOM) exporting `TRAJECTORY_POINTS = 50`, `resampleTrajectory(validFrames, nPoints = 50)` (linear interpolation over normalized time `[0, 1]`), and `computeRepTemporalFeatures(frames, phaseTimestamps)` computing `rom`, `rep_duration_s`, `phase_durations` (`flex_phase_s`, `extend_phase_s`), `mean_velocity`, `peak_velocity`, `smoothness_normalized_jerk`, `trajectory_50`, and `valid_frame_count` while gracefully filtering `null`/`undefined`/`NaN` frames and `< 2` valid-frame edge cases.
- **Integrated into `repEngine.js`, `CameraView.jsx`, `ResearchRecording.js`, and `research/data/schema.json`:**
  - `repEngine.js` accumulates per-rep `{ timestamp_ms, angle }` samples and phase timestamps (`startExtMs`, `flexEnterMs`), attaching `temporal_features` to `repPhaseRecords` (saved in research recording JSONs) and exposing `sessionRepSummaries` (submitted by `CameraView.jsx` as `landmark_summary`, derived numbers only) while preserving the original 4-key `landmarkSummary` shape for regression compatibility.
  - `ResearchRecording.js` and `research/data/schema.json` updated to store and document `reps[].temporal_features`.
- **Tests:** Added `backend/tests/temporalFeatures.test.js` covering constant-velocity timing, smooth sinusoidal vs. jerky normalized jerk, missing/null frame handling, and `createRepTracker` integration. All 33/33 backend tests pass and `frontend` `vite build` succeeds.

### [2026-12-07] — Research Recording Mode (`research/recording-mode`)
**Phase:** Phase 5 (ML Dataset Recording Mode)
**Done by:** Antigravity

**What changed:**
- **Researcher Access & Seed (`User.js`, `auth.js`, `seed.js`, `middleware.js`):** Added `researcher: Boolean` to `User`, included it in JWT/login payloads, seeded `researcher: true` on admin and `anvaybarhate@gmail.com`, and added `requireResearcherOrAdmin` middleware (no public route).
- **Recording Model & Routes (`ResearchRecording.js`, `research.js`, `server.js`):** Created `ResearchRecording` storing anonymized `subject_id`, `consent`, exercise & environmental metadata (`intended_label`, `viewpoint`, `lighting`, `distance`, `background`, `occlusion`, `threshold_mode`), per-frame 2D/3D landmarks + visibility + `tracked_angle`, and per-rep `start_frame`/`end_frame`/`phase_boundaries`. Rejected any media keys (`video`, `image`, `audio`, etc.) with `400`.
- **Camera Pipeline & UI (`repEngine.js`, `ResearchRecording.jsx`, `App.jsx`):** Added `repPhaseRecords` to `createRepTracker.getSummary()`. Built `ResearchRecording.jsx` (accessible via `Research Recording` header toggle for `researcher`/`admin` users) with all metadata controls, consent checkbox, live frame/rep counters, save to DB, and `Download JSON` button.
- **Schema, Export & Gitignore (`research/data/schema.json`, `backend/export-research.js`, `.gitignore`):** Documented dataset format in `schema.json`, built `export-research.js` exporting JSON + flat `reps.csv` (1 row per rep) to `research/data/raw/`, and gitignored `research/videos_local/`, `research/data/raw/`, and media files.
- **Tests (`backend/tests/researchRecording.test.js`):** Verified `401`/`403` access control, consent & media rejection (`400`), `repPhaseRecords` phase boundaries, and `buildRepCsv` output (29/29 total tests passing).

**Files touched:**
- `.gitignore`
- `backend/export-research.js`
- `backend/seed.js`
- `backend/src/auth/middleware.js`
- `backend/src/db/ResearchRecording.js`, `User.js`
- `backend/src/routes/auth.js`, `research.js`
- `backend/src/server.js`
- `backend/tests/researchRecording.test.js`
- `frontend/src/App.jsx`
- `frontend/src/cv-engine/repEngine.js`
- `frontend/src/portals/research/ResearchRecording.jsx`
- `research/data/schema.json`
- `memory.md`

**Why / decisions made:**
- Placed the export script at `backend/export-research.js` so it resolves `mongoose` and `dotenv` from `backend/node_modules` cleanly while writing into `research/data/raw/`.

**Next steps:**
- Review `research/recording-mode` and merge into `main`.

**Open issues / questions:**
- None.

---

### [2026-12-07] — Tracking Robustness, Framing/Readiness Gates & Optional 3D Angle (`feat/tracking-robustness`)
**Phase:** Phase 5 (CV Robustness)
**Done by:** Antigravity

**What changed:**
- **One-Euro vs EMA Filter (`frontend/src/cv-engine/filters.js`, `CameraView.jsx`):** Implemented `createOneEuroFilter` (`minCutoff = 1.5`, `beta = 5.0`, `dCutoff = 1.0`) and `createLandmarkSmoother` supporting `smoothing_mode = 'ema' | 'one_euro'` (default `'ema'`).
  - **Filter Benchmark Numbers (`backend/tests/trackingRobustness.test.js`, 30fps synthetic sequences):**
    - Fast reps (0.4s/rep, ±2° noise): **EMA retention = 87.4%** (`reps = 0`) | **One-Euro retention = 92.5%** (`reps = 0`)
    - Slow reps (3.0s/rep, ±2° noise): **EMA retention = 100.9%** (`reps = 3`) | **One-Euro retention = 100.5%** (`reps = 3`)
    - Still noisy sequence (±3° noise): **EMA false_reps = 0** | **One-Euro false_reps = 0**
  - **Decision:** Kept default `smoothing_mode = 'ema'` because One-Euro (`92.5%`) did not reach the `>= 95%` fast-rep retention threshold.
- **Configurable `min_rep_duration_ms` (`Exercise.js`, `repEngine.js`):** Added `min_rep_duration_ms` (default `350`) to `Exercise.tracking_config` and `resolveMinRepDurationMs(trackingConfig, injuryProfile)` which takes the larger value when an injury profile sets a minimum duration.
- **Webcam FPS & Model Benchmark (`CameraView.jsx`):** Requested `frameRate: { ideal: 30, min: 24 }`, added live FPS display + `'Slow device'` notice (`< 20 fps` for 2s), added `pose_model = 'lite' | 'full'` (default `'lite'`) and a 100-frame `Benchmark` button (`runModelBenchmark`) with automatic fallback to `'lite'` if `'full'` yields `< 20 fps`. *(Note: 100-frame MediaPipe GPU/CPU benchmark requires a live browser webcam session; not yet measured in headless CLI.)*
- **Framing & Readiness Gates (`repEngine.js`, `CameraView.jsx`):** Added `isLandmarkUsable` (`visibility >= 0.65`, `x,y in [0.05, 0.95]`) and `checkFrameUsability` across primary + `secondary_check` triplets. Out-of-frame landmarks display `'Move back, keep your <joint names> in frame'`, pause counting, and call `abortCurrentRep()` so partial reps never count. Added 1s readiness hold (`visibility >= 0.7`) before counting starts, with `'Low visibility, face a light source'` after 3s of low visibility.
- **Optional 3D Angle (`repEngine.js`, `Session.js`, `PatientBaseline.js`, `sessions.js`, `patient.js`, `doctor.js`, `PatientTrends.jsx`, `CameraView.jsx`):** Added `calculateAngle3D` using `worldLandmarks` (`angle_space = '2d' | '3d'`, default `'2d'`), persisted `angle_space` on `Session` and `PatientBaseline`, and added a doctor trends warning when baseline and sessions mix `2d` and `3d`.
- **Tests (`backend/tests/trackingRobustness.test.js`):** Added 5 tests (28/28 total tests passing).

**Files touched:**
- `backend/src/db/Exercise.js`, `Session.js`, `PatientBaseline.js`
- `backend/src/routes/sessions.js`, `patient.js`, `doctor.js`
- `backend/tests/trackingRobustness.test.js`
- `frontend/src/cv-engine/filters.js`, `repEngine.js`
- `frontend/src/portals/patient/CameraView.jsx`
- `frontend/src/portals/doctor/PatientTrends.jsx`
- `memory.md`

**Why / decisions made:**
- Preserved `ema` as default `smoothing_mode`, `lite` as default `pose_model`, and `2d` as default `angle_space` so existing baseline/session behavior is completely unchanged unless opted in.

**Next steps:**
- Run the 100-frame `pose_model` benchmark in Chrome and record the ms/frame and fps numbers here.

**Open issues / questions:**
- None.

---

### [2026-12-06] — Web Speech API Voice Coaching (`feat/voice-coaching`)
**Phase:** Phase 5 (Differentiator — Voice Coaching)
**Done by:** Antigravity

**What changed:**
- **Cue Dictionary (`frontend/src/voice/cues.js`):** Centralized `VOICE_CUES` keyed by language (`en`) with `getUnsafeDirection` and `getCueText` supporting per-exercise `cue_over` and `cue_under` overrides in `tracking_config`.
- **Speech Wrapper (`frontend/src/voice/voiceCoach.js`):** Implemented `createVoiceCoach` around browser `window.speechSynthesis` (no external service) with 4-second per-cue rate limiting, single-utterance queue guard (`speaking || pending`), urgent cancellation on `set_complete`, mute toggle, `cancel()` on unmount, and `onCueText` fallback when `speechSynthesis` is unavailable.
- **Schema & UI (`backend/src/db/Exercise.js`, `frontend/src/portals/patient/CameraView.jsx`):** Added optional `cue_over` / `cue_under` to `Exercise.tracking_config`. Wired `createVoiceCoach` into `CameraView.jsx` with a `Mute Voice` / `Unmute Voice` button, visible text fallback notice when `speechSynthesis` is unavailable, `Coach Cue` display, and `cancel()` cleanup on unmount.
- **Tests (`backend/tests/voice.test.js`):** Added 4 unit tests with mocked `speechSynthesis` covering direction-based cue selection, `cue_over`/`cue_under` overrides, 4s rate-limiting, single-utterance queue guard, `onRepCounted` interval, mute toggle, `cancel()`, and unavailable fallback (23/23 total tests passing).

**Files touched:**
- `backend/src/db/Exercise.js`
- `backend/tests/voice.test.js`
- `frontend/src/voice/cues.js`
- `frontend/src/voice/voiceCoach.js`
- `frontend/src/portals/patient/CameraView.jsx`
- `memory.md`

**Why / decisions made:**
- Kept all cue text in `frontend/src/voice/cues.js` keyed by language code so additional languages can be added without modifying `voiceCoach.js` or `CameraView.jsx`.

**Next steps:**
- Review `feat/voice-coaching` and merge or continue to next Phase 5 feature.

**Open issues / questions:**
- None.

---

### [2026-12-05] — Adaptive ROM, Calibration, Breakdown & Seed Hardening (`feat/explainable-breakdown`)
**Phase:** Phase 5 (Hardening & Verification)
**Done by:** Antigravity

**What changed:**
- **Baseline Math & Adaptive Phase Thresholds (`backend/src/utils/baseline.js`, `frontend/src/cv-engine/repEngine.js`, `architecture.md`):** Documented `rom_min` ($\min_i f_i$), `rom_max` ($\max_i e_i$), `rom_mean` (mean per-rep amplitude), and `rom_sd` (SD of per-rep amplitude). Derived `effective_min = clamp(rom_min - k*rom_sd, safe_min, safe_max)`, `effective_max = clamp(rom_max + k*rom_sd, safe_min, safe_max)`, and adaptive `phase_low`/`phase_high` as a 15% inset inside `[effective_min, effective_max]` so limited-ROM patients (e.g. 70–120°) complete reps.
- **Peak-and-Valley Calibration (`repEngine.js`):** Replaced fixed-threshold calibration with `createCalibrationTracker` (peak-and-valley detection with 15° excursion prominence and 350ms min duration).
- **Point-in-Rep `secondary_check` & Consistency (`Exercise.js`, `seed.js`, `repEngine.js`):** Evaluated `secondary_check` only at the target rep point (`peak_flexion` / `bottom` / `peak_extension`). Updated Squat trunk angle to lower bound `45°` only (`safe_max: null`). Required `>= 3` reps for `consistency` (below 3 -> `'not assessed'`).
- **Score Separation & Server Validation (`Session.js`, `validateBreakdown.js`, `sessions.js`, `CameraView.jsx`, `PatientTrends.jsx`):** Preserved `Session.form_score` as safe-rep percentage and stored criteria-based score in `Session.breakdown_score`. Added `validateAssessmentBreakdown` on `POST /api/sessions` to reject malformed client payloads with `400`.
- **Recalibrate UI & Idempotent Seed (`CameraView.jsx`, `seed.js`):** Added `Recalibrate` button and active baseline date display in `CameraView.jsx`. Switched `seed.js` to `findOneAndUpdate` upsert by `name` so existing exercise `_id`s and plans stay valid.
- **Verification:** `npm test` (19/19 passing), `frontend` `npm run build` (clean), `node backend/seed.js` (existing plans verified), and `node test-flow.js` (all steps passing).

**Files touched:**
- `architecture.md`
- `backend/seed.js`
- `backend/src/db/Exercise.js`
- `backend/src/db/Session.js`
- `backend/src/routes/sessions.js`
- `backend/src/utils/baseline.js`
- `backend/src/utils/validateBreakdown.js`
- `backend/tests/baseline.test.js`
- `backend/tests/breakdown.test.js`
- `frontend/src/cv-engine/repEngine.js`
- `frontend/src/portals/patient/CameraView.jsx`
- `frontend/src/portals/doctor/PatientTrends.jsx`
- `memory.md`

**Why / decisions made:**
- Kept `Session.form_score` strictly as safe-rep percentage so existing doctor trends and adherence behavior remain unchanged while `breakdown_score` captures the multi-criterion assessment.

**Next steps:**
- Review `feat/explainable-breakdown` and merge.

**Open issues / questions:**
- None.

---

### [2026-12-05] — Explainable Form Breakdown (`feat/explainable-breakdown`)
**Phase:** Phase 5 (Differentiator — Explainable Assessment Breakdown)
**Done by:** Antigravity

**What changed:**
- **Exercise & Session Schemas (`Exercise.js`, `Session.js`, `seed.js`, `sessions.js`):** Extended `tracking_config` with optional `speed_min_s`, `speed_max_s`, `consistency_max_sd`, and optional `secondary_check` (`label`, `landmark_triplet`, `safe_min`, `safe_max`). Added `secondary_check` configs for `Right Bicep Curl` (`elbow drift`) and `Squat` (`trunk angle`) in `seed.js`. Added `assessment_breakdown` field to `Session` and `POST /api/sessions`.
- **Breakdown Engine (`frontend/src/cv-engine/repEngine.js`):** Added `evaluateSessionBreakdown` and `getFailedCriterionMessages`. Evaluates `rom`, `speed`, `alignment` (marked `'not assessed'` when `secondary_check` is absent), and `consistency` (SD of peak flex angles across reps), each with `status: pass | warn | fail | not assessed`, `measured`, and `target`, plus `per_rep` breakdown and `mode_used` (`fixed | adaptive`). Updated `createRepTracker.processFrame` to accept optional `secondaryAngle`.
- **Patient & Doctor UI (`CameraView.jsx`, `PatientTrends.jsx`):** `CameraView.jsx` computes optional `secondaryAngle`, stores `assessment_breakdown` on session submission, and renders one short plain-language line per failed criterion after set completion. `PatientTrends.jsx` displays the latest session's breakdown summary (`Form Score X%: ROM ..., Speed ..., Alignment ..., Consistency ...`) with an expandable `<details>` per-rep table.
- **Tests (`backend/tests/breakdown.test.js`):** Added 6 tests covering all-pass, `'not assessed'` alignment without `secondary_check`, fail/warn + plain-language messages, adaptive baseline target + `mode_used`, `createRepTracker` secondary angle capture, and `POST /api/sessions` → `GET /api/doctor/patients/:id/trends` persistence (18/18 total tests passing).

**Files touched:**
- `backend/src/db/Exercise.js`
- `backend/src/db/Session.js`
- `backend/src/routes/sessions.js`
- `backend/seed.js`
- `backend/tests/breakdown.test.js`
- `frontend/src/cv-engine/repEngine.js`
- `frontend/src/portals/patient/CameraView.jsx`
- `frontend/src/portals/doctor/PatientTrends.jsx`
- `memory.md`

**Why / decisions made:**
- Kept `createRepTracker().getSummary().formScore` as safe-rep percentage for backward compatibility with the fixed-mode regression test, while adding `breakdownFormScore` (`assessmentBreakdown.form_score`) for session submissions.

**Next steps:**
- Review `feat/explainable-breakdown` and merge or continue to next Phase 5 feature.

**Open issues / questions:**
- None.

---

### [2026-12-05] — Adaptive ROM & Patient Calibration Baselines (`feat/adaptive-rom`)
**Phase:** Phase 5 (Differentiator — Patient-Specific Baselines)
**Done by:** Antigravity

**What changed:**
- **Schema (`backend/src/db/PatientBaseline.js`, `Session.js`):** Added `PatientBaseline` (`patient_id`, `exercise_id`, `created_at`, `n_reps`, `rom_min`, `rom_max`, `rom_mean`, `rom_sd`, `mean_velocity`, `mean_rep_duration_s`, `consistency_cv`, `status: pending|approved|rejected`, `approved_by_doctor_id`). Added `threshold_mode` (`'fixed' | 'adaptive'`, default `'fixed'`) to `Session`.
- **Math & Clamping (`backend/src/utils/baseline.js`, `frontend/src/cv-engine/repEngine.js`):** Implemented `computeBaselineMetrics(reps)` and `computeEffectiveSafeRange(safetyEnvelope, baseline, k)` which computes `mean +/- k*SD` and strictly clamps inside the exercise's clinical `safe_min`/`safe_max` (clinical envelope always wins). Extracted pure `createRepTracker` into `repEngine.js` so `fixed` mode rep-counting behavior is unchanged.
- **Backend API (`patient.js`, `doctor.js`, `sessions.js`):** Added `GET /api/patient/baselines`, `POST /api/patient/baselines`, `GET /api/doctor/baselines/pending`, `PATCH /api/doctor/baselines/:baselineId/approve`, and `PATCH /api/doctor/baselines/:baselineId/reject` with active-plan doctor-patient ownership checks and audit logging (`APPROVE_BASELINE`, `REJECT_BASELINE`). Updated `POST /api/sessions` to store `threshold_mode`.
- **Frontend UI (`CameraView.jsx`, `PendingBaselines.jsx`, `DoctorDashboard.jsx`):** Added 5-rep un-scored calibration flow in `CameraView.jsx` before a patient's first session on an exercise, `threshold_mode` selector (`fixed` default, `adaptive` unlocked once baseline is approved), and `PendingBaselines.jsx` tab in `DoctorDashboard.jsx`.
- **Tests (`backend/tests/baseline.test.js`):** Added unit tests for baseline metrics & clamping, a fixed-mode rep-counting regression test using a recorded angle-over-time fixture, and integration tests for calibration submission, doctor ownership enforcement, audit logging, and `threshold_mode` persistence (12/12 tests passing).

**Files touched:**
- `backend/src/db/PatientBaseline.js`
- `backend/src/db/Session.js`
- `backend/src/utils/baseline.js`
- `backend/src/routes/patient.js`
- `backend/src/routes/doctor.js`
- `backend/src/routes/sessions.js`
- `backend/tests/baseline.test.js`
- `frontend/src/cv-engine/repEngine.js`
- `frontend/src/portals/patient/CameraView.jsx`
- `frontend/src/portals/doctor/PendingBaselines.jsx`
- `frontend/src/portals/doctor/DoctorDashboard.jsx`
- `memory.md`

**Why / decisions made:**
- Extracted `createRepTracker` into `frontend/src/cv-engine/repEngine.js` so the exact state machine can be regression-tested directly in Node (`node --test`) against recorded fixtures without DOM/MediaPipe mocks.

**Next steps:**
- Review `feat/adaptive-rom` and test live camera calibration in browser.

**Open issues / questions:**
- None.

---

### [2026-12-05] — Day 1 Fix: Side-Aware Joint Presets
**Phase:** Phase 4 (Stabilization Checkpoint)
**Done by:** Antigravity

**What changed:**
- **Side-Aware Presets (`backend/src/utils/trackingConfig.js`):** Expanded `JOINT_PRESETS` (`elbow`, `knee`, `shoulder`, `hip`) to map both `left` and `right` sides to their respective MediaPipe BlazePose landmark triplets (`getPresetTriplet(jointPreset, side)`), updated `validateTrackingConfig` to validate `side` (`'left' | 'right'`, defaulting to `'right'` when omitted), and preserved direct `landmark_triplet` compatibility so existing `Right Bicep Curl` and `Squat` exercises work unchanged.
- **Doctor Approve UI (`frontend/src/portals/doctor/PendingPersonalExercises.jsx`):** Added a `Side` (`left` / `right`) selector next to `Joint Preset`, sending `joint_preset`, `side`, and the corresponding `landmark_triplet` on approval.
- **Tests (`backend/tests/personalExercises.test.js`, `test-flow.js`):** Added unit test verifying `left` and `right` presets produce distinct landmark indices (and invalid `side` fails), plus integration test verifying an approved personal exercise with `side: 'left'` carries its triplet into `GET /api/patient/plan`. Extended `test-flow.js` with step 11 (personal exercise submit → approve with `side: 'left'` → assign → verify in `GET /api/patient/plan`).

**Files touched:**
- `backend/src/utils/trackingConfig.js`
- `frontend/src/portals/doctor/PendingPersonalExercises.jsx`
- `backend/tests/personalExercises.test.js`
- `test-flow.js`
- `memory.md`

**Why / decisions made:**
- Defaulted omitted `side` to `'right'` in `validateTrackingConfig` when `joint_preset` is used, while rejecting any non-`left`/`right` value, keeping backward compatibility.

**Next steps:**
- Review `stabilize/day1` branch and merge or proceed to Phase 5.

**Open issues / questions:**
- None.

---

### [2026-12-05] — Day 1 Stabilization: Full-Loop Verification & Pending Personal Exercises
**Phase:** Phase 4 (Stabilization Checkpoint)
**Done by:** Antigravity

**What changed:**
- **Full-Loop Verification (`test-flow.js`):** Extended `test-flow.js` to verify patient sees 404 before plan assignment, doctor sees newly registered patient in `/api/doctor/patients/all`, patient sees ONLY assigned exercise via `GET /api/patient/plan`, session submission uses `plan_id`, unassigned exercise is rejected by `verifyExerciseInPlan`, session appears in doctor trends, and `ASSIGN_PLAN` audit log is recorded.
- **Personal Exercise Submission & Scoping:** Added `POST /api/exercises/personal` for patients (`backend/src/routes/exercises.js`) and minimal unstyled `SubmitPersonalExercise.jsx` wired into `App.jsx` under a patient tab toggle. Updated `GET /api/exercises/approved` to only include approved `patient_submitted` exercises when `?patientId=` matches `submitted_by_patient_id`, and updated `verifyExerciseApproved` (`backend/src/auth/middleware.js`) to block cross-patient personal exercise assignment.
- **Doctor Pending Personal Exercises:** Added `GET /api/doctor/exercises/pending`, `PATCH /api/doctor/exercises/:exerciseId/approve`, and `PATCH /api/doctor/exercises/:exerciseId/reject` in `backend/src/routes/doctor.js`, with ownership checks against active plans and audit logging (`APPROVE_PERSONAL_EXERCISE`, `REJECT_PERSONAL_EXERCISE`). Added `rejection_reason` to `Exercise.js`.
- **Tracking Config Validation:** Created `backend/src/utils/trackingConfig.js` with joint presets (`elbow`, `knee`, `shoulder`, `hip`) and strict `safe_min < phase_low_threshold < phase_high_threshold < safe_max` validation within `0..180`.
- **Doctor UI:** Added `PendingPersonalExercises.jsx` and wired it into `DoctorDashboard.jsx`. Updated `PlanAssignmentForm.jsx` to reload `/api/exercises/approved?patientId=...` when the selected patient changes.
- **Tests:** Added `backend/tests/personalExercises.test.js` (7 tests covering `validateTrackingConfig` and pending/approve/reject/scoping endpoints using `node --test` and `mongodb-memory-server`).

**Files touched:**
- `test-flow.js`
- `backend/package.json`
- `backend/src/db/Exercise.js`
- `backend/src/auth/middleware.js`
- `backend/src/utils/trackingConfig.js`
- `backend/src/routes/exercises.js`
- `backend/src/routes/doctor.js`
- `backend/tests/personalExercises.test.js`
- `frontend/src/App.jsx`
- `frontend/src/portals/patient/SubmitPersonalExercise.jsx`
- `frontend/src/portals/doctor/DoctorDashboard.jsx`
- `frontend/src/portals/doctor/PendingPersonalExercises.jsx`
- `frontend/src/portals/doctor/PlanAssignmentForm.jsx`

**Why / decisions made:**
- Used Node's built-in `node --test` runner with existing `mongodb-memory-server` devDependency to avoid adding external test frameworks.
- Scoped `GET /api/exercises/approved` by `?patientId=` so approved personal exercises never leak into the shared library or other patients' plan options.

**Next steps:**
- Review `stabilize/day1` branch and merge or proceed to Phase 5.

**Open issues / questions:**
- None.

---

### [2026-09-10] — Phase 4: Doctor Dashboard
**Phase:** Phase 4
**Done by:** Antigravity

**What changed:**
- **Architecture Docs:** Corrected `landmark_triplet` to use Number types for MediaPipe indices.
- **Backend Doctor API:** Added `/api/doctor` router with `GET /patients/all`, `GET /patients`, `POST /patients/:patientId/plan`, and `GET /patients/:patientId/trends`. Added `GET /api/exercises/approved`.
- **Frontend Portal:** Created `DoctorDashboard` with tabs for Patient List, Patient Trends (including basic 7-day adherence calculations), and an Assign Plan Form that dynamically adds multiple exercises. 

**Next steps:**
- Proceed to Admin Views.

---

### [2026-09-10] — Hackathon submission scope locked (22 days)
**Phase:** Planning
**Done by:** Antigravity

**What changed:**
- **Hackathon Scope:** Submitting to GatewayHacks 2026 (Accessibility & Health) as a complete repo. 22 days runway.
- **Scope Includes:** MVP + all Phase 5 differentiators: Caregiver view, Public self-guided portal, Voice coaching, Gamification, Smart Alerts, Auto Exercise Recognition (ML), PDF generation, and Video Calls (Agora).
- **Video Calls:** Agora is a HARD requirement.
- **ML Classifier:** Will use a SELF-RECORDED dataset (recording mode built later) to train a lightweight classifier, avoiding licensing/mismatch risk.
- **Deployment:** Live deployment (Vercel/Render/Atlas) will happen early-mid build to catch infra bugs.
- **Build Order:** 
  1) Config-driven engine + squat + real auth
  2) Doctor/admin UI + dashboards
  3) Early deployment
  4) Video calls
  5) Caregiver/Public portals
  6) Voice coaching + gamification + smart alerts
  7) ML classifier
  8) Demo rehearsal/Devpost

---

### [2026-09-09] — Pre-Phase 4 Schema Revisions
**Phase:** Pre-Phase 4
**Done by:** Antigravity

**What changed:**
- **Plans & Exercises:** Replaced `ExercisePlan` with `Plan` to support an `items` array of multiple exercises. Added `demo_video_url`, `source` (library/patient_submitted), and `status` to `Exercise`.
- **Sessions:** Added `exercise_id` to the `Session` schema since a plan now has multiple exercises.
- **Middleware:** Updated ownership middleware (`verifyPatientPlanOwnership`, `verifyDoctorPatientLink`) to target the `Plan` model. Added `verifyExerciseInPlan`.
- **Testing 3d:** Updated `CameraView.jsx` test payload to include a hardcoded `exercise_id`.
- **Docs:** Updated `architecture.md`, `project.md`, and `rules.md` to reflect the new structure, API contracts, and the strict rule against storing video binaries in the database.

**Next steps:**
- Proceed to Phase 4: Dashboard & Role Implementation.

---

### [2026-09-09] — Phase 3d (Session Logging) & Phase 3 Complete
**Phase:** Phase 3 — Core Implementation
**Done by:** Antigravity

**What changed:**
- **3c Fix:** Added a 350ms minimum rep duration guard to the state machine to prevent erratic/noisy tracking from counting as valid reps.
- **Temporary Test Auth:** Created `backend/seed-user.js` to initialize a fake patient in the DB and generate a valid JWT. Hardcoded this JWT into the frontend purely as a testing shortcut for Phase 3d, intentionally avoiding building full Auth UI until Phase 4.
- **Backend Logging:** Built `POST /api/sessions` backend route, hooking into the `verifyPatientPlanOwnership` middleware written in Phase 2.
- **Frontend Submission:** Built the set-completion UI. It now pauses to ask for a self-reported `pain_rating` (0-10) before submitting.
- **Derived Form Score:** The state machine now tracks if the joint ever entered the `RED` zone during a rep's lifecycle. `form_score` is computed as the percentage of perfectly safe reps.
- **Landmark Summary:** Instead of streaming 30FPS frame data, the payload aggregates one tiny snapshot per rep: `{ rep_number, peak_flex_angle, peak_extend_angle, was_safe }` — maintaining the strictest privacy requirements while still giving the doctor analytics.

**Next steps:**
- Phase 3 is complete. The core patient camera loop is functional end-to-end.
- Proceed to Phase 4: Dashboard & Role Implementation.

---

### [2026-09-09] — Phase 3b Hysteresis & Phase 3c (Rep Counter)
**Phase:** Phase 3 — Core Implementation
**Done by:** Antigravity

**What changed:**
- **3b Hysteresis:** Replaced strict angle comparisons with a hysteresis buffer (`±5°`) for the safe/unsafe color toggle. This eliminates red/green flickering when hovering near the 30° and 150° thresholds.
- **3c Rep State Machine:** Built a finite state machine (`START -> EXTENDED -> FLEXED -> EXTENDED`) to count bicep curls on the right arm.
- **Form validation:** The state machine only processes transitions if the joint remains in the `GREEN` (safe) state. Reps attempted outside safe limits are ignored.
- **Sets Concept:** Placed a hardcoded target of 10 reps. The live counter iterates on screen, and upon reaching 10, marks the set as complete and stops counting.

**Next steps:**
- Proceed to Phase 3d: Session logging (wiring the completed session data up to the MongoDB backend).

---

### [2026-09-09] — Phase 3a adjustments & Phase 3b (Angle Rule Engine)
**Phase:** Phase 3 — Core Implementation
**Done by:** Antigravity

**What changed:**
- **3a fidelity tweaks:** Filtered the tracking to only draw primary body joints and connections (ignoring noisy face/hand data). Added EMA (Exponential Moving Average) frame smoothing to stabilize landmarks. Set visibility thresholds to hide occluded points. Mirrored the video horizontally via CSS to feel like a natural mirror. Resized canvas taking `devicePixelRatio` into account for sharp overlay rendering.
- **3a fallback:** Added an explicit `try/catch` wrapping the GPU delegate initialization in MediaPipe. If it fails (e.g., WebGL limitations), it logs a warning and falls back to CPU automatically without breaking the view.
- **3b joint-angle engine:** Built `calculateAngle()` for vector dot-product angle calculation. Computed left and right elbow angles dynamically from the smoothed landmarks. Set up a hardcoded safe range `(30° - 150°)` simulating a Bicep Curl.
- **3b visual feedback:** Integrated the angle engine into the canvas rendering loop. The elbow dots dynamically turn <span style="color:green">GREEN</span> when within the safe range, and <span style="color:red">RED</span> when over-extended or over-flexed.

**Next steps:**
- Proceed to Phase 3c: Rep/set counter as a motion state machine.

---

### [2026-09-09] — Persistent MongoDB and Phase 3a (Camera View)
**Phase:** Phase 3 — Core Implementation
**Done by:** Antigravity

**What changed:**
- `mongodb-community@7.0` installed locally via Homebrew and started as a persistent background service.
- Backend wired to use real database via `.env` `MONGODB_URI` connection.
- Initialized React/Vite in `frontend/`.
- Built `frontend/src/portals/patient/CameraView.jsx` combining `getUserMedia` webcam access with `@mediapipe/tasks-vision` (BlazePose).
- Implemented unstyled canvas overlay to draw 33 landmarks over the video feed.
- Added strict try/catch error handling for camera permissions and model loading.

**Why / decisions made:**
- Used a native Homebrew MongoDB installation rather than Docker or Atlas for immediate local persistence without browser UI setup.
- Kept UI completely unstyled per Phase 3 rules (functional-first).

**Next steps:**
- Proceed to Phase 3b: Joint-angle rule engine (once 3a is confirmed).

---

### [2026-09-09] — Schema finalized and Auth middleware implemented
**Phase:** Phase 2 — System Design
**Done by:** Antigravity

**What changed:**
- `backend/src/db/`: Created Mongoose models (`User.js`, `Exercise.js`, `ExercisePlan.js`, `Session.js`, `AuditLog.js`). Added `is_verified` to User.
- `backend/src/auth/middleware.js`: Built middleware for JWT auth, role checking, `requireVerifiedDoctor`, `verifyDoctorPatientLink`, `verifyPatientPlanOwnership`, and `verifyExerciseApproved`.
- `architecture.md`: Appended the finalized API contracts outlining the specific auth/ownership rules applied to each route (including audit log pagination).
- Ran a local MongoDB test (`mongodb-memory-server`) to verify Mongoose connectivity and model saving.

**Files touched:**
- Mongoose models, `middleware.js`, `test-db.js`, `architecture.md`, `memory.md`

**Why / decisions made:**
- Reusable middleware keeps route handlers clean and prevents authorization gaps (e.g. enforcing patient plan ownership and doctor-patient links).
- Used `mongodb-memory-server` to confirm Mongoose configuration works without relying on a persistent local Mongo daemon for the test.

**Next steps:**
- Proceed to Phase 3: Core Implementation.
- Build the patient camera view (webcam + MediaPipe).

**Open issues / questions:**
- None.

---

### [2026-09-09] — Scope decisions: Caregiver/Public deferred, Admin capped
**Phase:** Phase 1 — Requirement Analysis
**Done by:** Antigravity

**What changed:**
- `project.md`: Moved Caregiver and Public/General Fitness User roles to Phase 5 (post-MVP). Capped Admin analytics to basic counts (patients, doctors, weekly sessions, pending approvals).
- `phase.md`: Moved Caregiver view from Phase 4 to Phase 5. Added Public portal to Phase 5. Updated Phase 4 exit criteria from 5 roles to 3 (Patient, Doctor, Admin).
- `memory.md`: Logged these scope cuts/deferrals and updated the current status to Phase 2.

**Files touched:**
- `project.md`, `phase.md`, `memory.md`

**Why / decisions made:**
- Caregiver and Public roles are moved to Phase 5 to reduce MVP surface area. They are safe to defer because Caregiver is read-only against existing data, and Public reuses the existing CV engine on a generic library, meaning no core infrastructure is missing by deferring them.
- Admin analytics is capped to basic counts to avoid a time-sink on complex aggregation charts during MVP.

**Next steps:**
- Proceed to Phase 2: System Design.
- Draft MongoDB schemas and API contracts for review.

**Open issues / questions:**
- None.

---

### [2026-09-09] — Requirement analysis complete
**Phase:** Phase 1 — Requirement Analysis
**Done by:** Antigravity

**What changed:**
- Confirmed the 5 user roles (Patient, Doctor, Admin, Caregiver, Public) and their views.
- Reviewed MVP features against semester prototype constraints.
- Confirmed non-functional requirements (low-bandwidth, no-raw-video privacy).
- Checked off remaining Phase 1 tasks in `phase.md`.

**Files touched:**
- `phase.md`, `memory.md`

**Why / decisions made:**
- Roles and non-functional requirements look sound and align with the client-side CV architecture.
- Flagged Caregiver and Public roles as potential scope risks for a semester timeline in the conversation with the user, to be discussed with the team, but kept them in the MVP checklist for now.

**Next steps:**
- Proceed to Phase 2: System Design.
- Finalize MongoDB schemas, write API contracts, set up dev DB.

**Open issues / questions:**
- Review potential scope reduction: can Caregiver or Public roles be shifted to Phase 5 (Differentiator Features) if time gets tight?

---

### [2026-09-09] — Backend stack locked: MERN (MongoDB, Express, React, Node)
**Phase:** Phase 1 — Requirement Analysis
**Done by:** Antigravity

**What changed:**
- `architecture.md`: Updated tech stack table to MERN, rewrote DB schema to use MongoDB collections with ObjectId references, added note about Phase 5 ML service.
- `rules.md`: Updated allowed libraries to MERN/Mongoose, adjusted avoidance rules against mixing frameworks, updated DB error handling for Mongoose transactions/validation.
- `phase.md`: Marked backend decision complete in Phase 1; updated Phase 2 setup steps for MongoDB/Mongoose instead of Postgres.
- `memory.md`: Logged this stack decision and updated current status.

**Files touched:**
- `architecture.md`, `rules.md`, `phase.md`, `memory.md`

**Why / decisions made:**
- The CV pipeline is entirely client-side JS so no server-side ML need for Python.
- One language across the stack reduces context-switching for a 3-person team.
- MongoDB's document shape fits session/landmark data better than JSON-in-a-column on a relational DB.

**Next steps:**
- Finish remaining Phase 1 items (confirm roles, MVP checklist, non-functional requirements).

**Open issues / questions:**
- None new.

---

### [2026-09-09] — Initialized project skeleton
**Phase:** Phase 0 — Documentation & Project Setup
**Done by:** Antigravity

**What changed:**
- Initialized a git repository in the root directory.
- Created a standard `.gitignore`.
- Scaffolded frontend and backend skeleton directories according to `architecture.md`.

**Files touched:**
- `.gitignore`, `frontend/*`, `backend/*`, `docs/`, `phase.md`, `memory.md`

**Why / decisions made:**
- Set up the required base file structures to close out Phase 0 and prepare for Phase 1. Used blank placeholder files like `App.jsx`, `server.js`, and `main.py` just to establish the directory structure.

**Next steps:**
- Proceed to Phase 1: Requirement Analysis.
- Need to finalize MVP scope, user roles, non-functional requirements, and choose between Node/Express or FastAPI for the backend.

**Open issues / questions:**
- Backend framework (Node/Express vs FastAPI) needs to be decided in Phase 1.

---

### [2026-09-09] — Build order clarified: functional-first, styling deferred to a new Phase 7
**Phase:** Phase 0 — Documentation & Project Setup
**Done by:** Claude (with team)

**What changed:**
- Restructured `phase.md`: inserted a new **Phase 7 — Visual Polish** (final design pass across the whole app) and renumbered the old Phase 7 (Deployment) to **Phase 8**.
- Added a "functional first, styled last" principle to the top of `phase.md`: Phases 3–6 must use plain unstyled markup; no Tailwind/design-system polish until Phase 7.
- Added an explicit process rule in `rules.md` (#6) telling AI agents not to add visual styling before Phase 7, with one carve-out: the pose-detection camera view and rep-counter logic in Phase 3 must be fully functional (not deferred), since MediaPipe has no server-side equivalent — only its visual styling is deferred, not its logic.

**Files touched:**
- phase.md, rules.md, memory.md

**Why / decisions made:**
- Team decided to build all backend/feature logic first and verify everything end-to-end before investing in final visual design, to avoid re-styling UI every time a feature's shape changes underneath it.
- Explicitly excluded the camera/pose-tracking feature from "defer to later" since it's core product logic that happens to live in the browser, not decoration.

**Next steps:**
- Proceed with Phase 1 (Requirement Analysis) using this build order.
- `PhysioSenseHero.jsx` and any other styled components already built stay parked until Phase 7 — don't wire them into the main app flow before then.

**Open issues / questions:**
- None new.

---

### [2026-09-08] — Initial documentation set created
**Phase:** Phase 0 — Documentation & Project Setup
**Done by:** Claude (with team)

**What changed:**
- Created `README.md`, `memory.md`, `project.md`, `architecture.md`, `rules.md`, `phase.md`, and a placeholder `design.md`.
- Established the doc-reading workflow for AI agents (memory.md → phase.md → build).

**Files touched:**
- README.md, memory.md, project.md, architecture.md, rules.md, phase.md, design.md (all new)

**Why / decisions made:**
- Project will be built with Claude + Antigravity; since no single AI session can build the whole platform at once, work is broken into phases (see `phase.md`) with this file as the handoff mechanism between sessions/tools.

**Next steps:**
- Team to review docs and adjust feature scope if needed.
- Begin Phase 1: finalize MVP scope, set up repo structure, initialize frontend/backend skeletons.

**Open issues / questions:**
- `design.md` is intentionally a placeholder — team will supply frontend design direction later.
- Backend framework not finalized: Node.js/Express vs FastAPI (see `rules.md` — decide before Phase 2 ends).
