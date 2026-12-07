# architecture.md — System Architecture

## High-Level Flow (patient session, end to end)

```
Patient opens Patient Portal
        │
        ▼
Browser requests webcam access
        │
        ▼
MediaPipe/BlazePose runs CLIENT-SIDE (in-browser JS)
        │  → detects body landmarks every frame
        ▼
Joint-angle rule engine (client-side)
        │  → compares live angles to safe reference ranges for the assigned exercise
        │  → drives the rep/set counter (motion state machine)
        │  → triggers on-screen + spoken (Web Speech API) corrective cues
        ▼
Only small JSON (angles/landmarks/rep count/form score) is sent to the backend
        │  ⚠️ raw video NEVER leaves the device
        ▼
Backend API logs the session (PostgreSQL)
        │
        ▼
Doctor Dashboard queries aggregated session data
        │  → adherence %, form-score trend, pain trend, at-risk flags
        ▼
Doctor reviews, adjusts plan, or flags patient for a video call (Twilio/Agora)
```

This client-side-first design is the key architectural decision: it keeps the platform usable on low bandwidth and avoids ever storing sensitive patient video.

## 4-Layer Architecture

1. **Client Portals** — one per role: Patient (with Self-Guided Practice nested inside it), Doctor, Admin, Caregiver/Public.
2. **Backend API Layer** — internally organized into services:
   - `Auth` — JWT issuance, role checks
   - `Exercise/CV Engine` — exercise definitions, safe angle ranges, session ingestion
   - `Self-Guided Practice Engine` — exercise packs for non-prescribed users
   - `Voice Coaching` — cue text/config served to the client's Web Speech API calls
   - `Scheduling & Notifications` — reminders, missed-session alerts
   - `Content Management` — exercise library CRUD, admin approval workflow
   - `Reporting & Analytics` — adherence/form aggregation, PDF report generation (LLM)
   - `Admin & Audit` — doctor verification, audit log writes/reads
3. **Data Layer** — PostgreSQL: users, exercise library, exercise plans, sessions, audit logs, media storage (icons/thumbnails only — not patient video).
4. **External Services** — LLM API (report generation), Notification Gateway, Twilio/Agora (video calls), wearable device APIs (future scope).

## Tech Stack

| Layer | Tool | Notes |
|---|---|---|
| Pose detection | MediaPipe Pose (BlazePose) | Runs client-side in JS — never server-side |
| Frontend | React + Tailwind | See `design.md` for visual direction (TBD) |
| Backend | Node.js + Express — locked in Phase 1 (MERN stack) | |
| Database | MongoDB | |
| ODM | Mongoose | schema definitions + validation on top of MongoDB |
| LLM (reports) | Gemini API or Claude API | Used only for generating human-readable PDF session summaries, not real-time inference |
| Voice/TTS | Web Speech API | Free, browser-native, no external dependency |
| Charts | Recharts or Chart.js | Doctor dashboard trend charts |
| Auth | JWT with a `role` field | Roles: patient, doctor, admin, caregiver, public |
| Video calls | Twilio or Agora | Differentiator feature, not MVP |
| Deployment | Vercel (frontend) + Render/Railway (backend) | |

## Suggested Folder / File Structure

```
physiosense/
├── README.md
├── memory.md
├── project.md
├── architecture.md
├── rules.md
├── phase.md
├── design.md
│
├── frontend/
│   ├── src/
│   │   ├── portals/
│   │   │   ├── patient/           # includes self-guided-practice/
│   │   │   ├── doctor/
│   │   │   ├── admin/
│   │   │   └── caregiver/
│   │   ├── components/            # shared UI components
│   │   ├── cv-engine/              # MediaPipe integration, angle math, rep counter state machine
│   │   ├── voice/                  # Web Speech API wrapper, coaching cue scripts
│   │   ├── hooks/
│   │   ├── lib/                    # API client, auth helpers
│   │   ├── routes/                 # role-based routing
│   │   └── App.jsx
│   └── package.json
│
├── backend/
│   ├── src/
│   │   ├── auth/
│   │   ├── exercises/              # exercise/CV engine service
│   │   ├── self-guided/
│   │   ├── scheduling/
│   │   ├── content/                # exercise library CRUD, approval workflow
│   │   ├── reporting/              # analytics + LLM PDF report generation
│   │   ├── admin/                  # verification, audit logs
│   │   ├── db/                     # models, migrations
│   │   └── server.js               # or main.py for FastAPI
│   └── package.json / requirements.txt
│
└── docs/
    └── (diagrams, ER schema exports, etc.)
```

## Database Schema

- `users` — _id, name, email, password_hash, role (patient/doctor/admin/caregiver/public), created_at
- `exercises` — _id, name, body_part, safe_angle_ranges (embedded object), instructions, demo_video_url (String)
  - tracking_config (embedded object):
      - landmark_triplet: [Number, Number, Number] // MediaPipe BlazePose landmark indices (e.g. 12=right shoulder, 14=right elbow, 16=right wrist)
      - safe_min: Number
      - safe_max: Number
      - phase_high_threshold: Number
      - phase_low_threshold: Number
  - `source` (Enum: 'library', 'patient_submitted'), `submitted_by_patient_id` (ref→users)
  - `status` (Enum: 'pending', 'approved', 'rejected'), `approved_by_doctor_id` (ref→users)
  - `approved_by_admin` (bool)
- `plans` — _id, patient_id (ref→users), doctor_id (ref→users), start_date, `items` (Array of { exercise_id (ref→exercises), sets, reps, frequency, injury_profile, limit_overrides: { safe_min, safe_max } })
  - **Injury-Profile Safety Limits (`backend/src/config/injuryProfiles.js`):** Profiles (`none`, `post_op_knee`, `shoulder_impingement`, `low_back_pain`, `elbow_tendinopathy`) tighten `safe_min`/`safe_max` and `min_rep_duration_ms` per `body_part`; effective limits are always the tighter of the exercise's `tracking_config` and the profile/overrides (never wider). **Note:** All profile values are **DRAFT placeholders** and must be reviewed by a physiotherapy professional — they are **not clinical guidance**.
- `sessions` — _id, patient_id (ref→users), plan_id (ref→plans, nullable for self-guided), exercise_id (ref→exercises), reps_completed, form_score (% of reps with no unsafe excursion), breakdown_score (criteria-based score 0–100), threshold_mode ('fixed'|'adaptive'), assessment_breakdown (derived per-criterion & per-rep JSON), pain_rating, landmark_summary (embedded object/array — small JSON, never raw video), created_at
- `patientBaselines` — _id, patient_id (ref→users), exercise_id (ref→exercises), created_at, n_reps, rom_min, rom_max, rom_mean, rom_sd, mean_velocity, mean_rep_duration_s, consistency_cv, status ('pending'|'approved'|'rejected'), approved_by_doctor_id (ref→users)
  - **Baseline metric definitions:** Given calibration reps $i = 1..n$ with flexion extreme $f_i$ (`peak_flex_angle`), extension extreme $e_i$ (`peak_extend_angle`), and per-rep amplitude $a_i = |e_i - f_i|$:
    - `rom_min` $= \min_i(f_i)$ (deepest flexion angle observed)
    - `rom_max` $= \max_i(e_i)$ (fullest extension angle observed)
    - `rom_mean` $= \frac{1}{n}\sum_i a_i$ (mean per-rep angular amplitude)
    - `rom_sd` $= \sqrt{\frac{1}{n}\sum_i (a_i - \text{rom\_mean})^2}$ (population SD of per-rep amplitude)
  - **Adaptive effective safe range & phase thresholds:**
    - `effective_min = clamp(rom_min - k * rom_sd, safe_min, safe_max)`
    - `effective_max = clamp(rom_max + k * rom_sd, safe_min, safe_max)`
    - Clinical envelope (`safe_min`/`safe_max`) always wins; adaptation can never widen it.
    - `adaptive_phase_low = effective_min + 0.15 * (effective_max - effective_min)`
    - `adaptive_phase_high = effective_max - 0.15 * (effective_max - effective_min)`
- `auditLogs` — _id, actor_id (ref→users), action, target_type, target_id, timestamp
- `caregiverLinks` — _id, caregiver_id (ref→users), patient_id (ref→users), permissions

**Note:** Relational integrity (e.g. on `plans`) must be enforced at the Mongoose-schema/application level since MongoDB won't do it the way SQL foreign keys would.

**Future ML Service (Phase 5):**
If Phase 5's Auto Exercise Recognition (ML classifier) gets built, consider it as a separate Python/FastAPI microservice the Node backend calls, rather than rewriting the core backend — not needed for MVP, revisit only if Phase 5 is reached.

## API Contracts

**Auth Service**
- `POST /api/auth/register` (Body: `{ email, password, name, role }`) -> JWT + User
- `POST /api/auth/login` (Body: `{ email, password }`) -> JWT + User

**Exercise / CV Engine (Patient)**
- `GET /api/exercises/plan`
  - Auth: Patient
  - Returns: The active `Plan` populated with `Exercise` data.
- `POST /api/sessions`
  - Auth: Patient
  - Rules: `verifyPatientPlanOwnership` ensures `plan_id` belongs to `req.user.id`. `verifyExerciseInPlan` validates `exercise_id`.
  - Body: `{ plan_id, exercise_id, reps_completed, form_score, pain_rating, landmark_summary }`
  - Returns: `201 Created`
- `POST /api/exercises/personal`
  - Auth: Patient
  - Rules: Patient submits a personal exercise (status defaults to 'pending').
  - Body: `{ name, body_part, instructions, demo_video_url }`
  - Returns: Created `Exercise`.

**Reporting & Management (Doctor)**
- `GET /api/doctor/patients`
  - Auth: Doctor
  - Rules: `requireVerifiedDoctor` (403 if `is_verified` is false).
  - Returns: List of assigned Patients.
- `GET /api/doctor/patients/:patientId/trends`
  - Auth: Doctor
  - Rules: `requireVerifiedDoctor`, `verifyDoctorPatientLink` (checks if a Plan links doctor and patient).
  - Returns: Aggregated `Session` data.
- `POST /api/doctor/patients/:patientId/plan`
  - Auth: Doctor
  - Rules: `requireVerifiedDoctor`, `verifyDoctorPatientLink`, `verifyExerciseApproved`.
  - Body: `{ items: [{ exercise_id, sets, reps, frequency }] }`
  - Returns: Created `Plan`.
- `PATCH /api/doctor/exercises/:exerciseId/approve`
  - Auth: Doctor
  - Rules: `requireVerifiedDoctor`. Approves a specific patient's submitted exercise.
  - Returns: Updated `Exercise`.

**Admin Service**
- `GET /api/admin/stats` (Auth: Admin) -> Basic analytics (patients, doctors, weekly sessions, pending approvals).
- `GET /api/admin/exercises/pending` (Auth: Admin) -> Unapproved exercises.
- `PATCH /api/admin/exercises/:exerciseId/approve` (Auth: Admin) -> Approves exercise.
- `GET /api/admin/audit-logs`
  - Auth: Admin
  - Rules: Paginated response (e.g., `?page=1&limit=50`).
  - Returns: `{ data: [AuditLog], total, page, limit }`
