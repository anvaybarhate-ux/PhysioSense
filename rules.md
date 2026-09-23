# rules.md — What To Use, What To Avoid, How To Build

This file is the standing constraint set for any AI agent (Claude, Antigravity) or human writing code in this repo. When in doubt, follow this file over general defaults.

## Libraries & Tools — Use These

| Purpose | Use |
|---|---|
| Pose estimation | `@mediapipe/tasks-vision` (BlazePose) — client-side only |
| Frontend framework | React (functional components + hooks only) |
| Styling | Tailwind CSS |
| Charts | Recharts (preferred) or Chart.js |
| Backend | Node.js + Express (MERN stack — locked in Phase 1) |
| Database | MongoDB, accessed via Mongoose |
| Auth | JWT (`jsonwebtoken` / `python-jose`), bcrypt for password hashing |
| Voice | Native browser `Web Speech API` — no paid TTS service for MVP |
| LLM calls (reports only) | Claude API or Gemini API — server-side only, never expose API keys client-side |
| Video calls (later phase) | Twilio or Agora SDK |
| Deployment | Vercel (frontend), Render or Railway (backend) |

## What To Avoid

- ❌ **Never store video files or binary blobs in MongoDB.** `demo_video_url` is always a plain external URL string (e.g., Cloudinary, YouTube).
- ❌ **Never send raw video frames to the backend or any server.** Pose detection and angle math must stay client-side; only derived JSON (angles, landmark summaries, scores) is transmitted. This is a privacy requirement, not a preference.
- ❌ Don't store patient video anywhere — not in the DB, not in cloud storage, not in logs.
- ❌ Don't introduce a second backend framework or database — this is a locked MERN stack; no mixing in FastAPI, Prisma/SQL, or a second DB without logging why in memory.md.
- ❌ Don't hardcode secrets/API keys in source files — use environment variables (`.env`, excluded via `.gitignore`).
- ❌ Don't use `localStorage`/`sessionStorage` for JWTs if avoidable — prefer httpOnly cookies; if `localStorage` is used for MVP speed, document the tradeoff in `memory.md`.
- ❌ Don't build the entire app in one giant pass — follow `phase.md` strictly, one phase at a time.
- ❌ Don't silently swallow errors — see Error Handling below.
- ❌ Don't introduce a new major library/dependency without logging the decision (and why) in `memory.md`.
- ❌ Avoid premature optimization or production-grade infra (load balancers, k8s, etc.) — this is a semester prototype; see `project.md` scope.
- ❌ Don't skip role checks on any backend route — every endpoint must validate the caller's JWT role.

## Coding Conventions

- **Naming:** camelCase for JS/TS variables and functions, PascalCase for React components, snake_case for DB columns/Python.
- **File organization:** one component/service per file; keep files under ~300 lines where reasonable — split if larger.
- **Commits:** small, scoped commits with messages like `feat(patient): add rep counter state machine` or `fix(auth): correct JWT role check on doctor routes`.
- **Comments:** explain *why*, not *what*, for non-obvious logic (especially angle-threshold math and the rep-counting state machine).
- **No dead code:** remove commented-out blocks before committing; if it's worth keeping context on, put it in `memory.md` instead.

## Error Handling Standards

- **Frontend:**
  - Wrap camera/MediaPipe initialization in try/catch; show a clear user-facing message if webcam access is denied or the model fails to load (don't fail silently to a blank screen).
  - Use a top-level React error boundary around each portal so one component crashing doesn't blank the whole app.
  - Network calls: handle loading/error/success states explicitly in every data-fetching component.
- **Backend:**
  - Every route handler wrapped in try/catch (or FastAPI exception handlers); return consistent JSON error shape: `{ "error": { "code": "...", "message": "..." } }`.
  - Validate all incoming request bodies (e.g. with `zod` or `pydantic`) before hitting the DB.
  - Log errors server-side with enough context to debug (route, user id, timestamp) — but never log raw patient video/PII beyond what's needed.
  - Distinguish 4xx (client/validation errors) from 5xx (server errors) correctly — don't return 500 for bad input.
- **Database:**
  - Use Mongoose transactions (multi-document, requires a replica set — MongoDB Atlas provides this by default) for multi-collection writes that must succeed/fail together.
  - Define ObjectId relationships explicitly in Mongoose schemas and validate them at the application level since MongoDB won't enforce referential integrity for you.

## Security & Privacy Rules

- Consent capture (a simple "I agree to camera-based tracking" flow) must exist before any patient session starts — treat this as an MVP requirement, not a nice-to-have (per `project.md` objectives).
- Audit log every admin/doctor action that touches patient data (view, edit, flag).
- Role-based access control enforced on both frontend (route guards) and backend (middleware) — never rely on frontend hiding alone.

## Process Rules For AI Agents

1. Read `memory.md` and `phase.md` before writing any code.
2. Build only the current phase's scope — don't jump ahead into later phases even if it seems efficient.
3. After any meaningful change, append an entry to `memory.md` (see its template) — this is not optional.
4. If a requirement in `project.md`/`architecture.md` conflicts with something practical you discover while coding, flag it in `memory.md` under "Open issues" rather than silently deviating.
5. Prefer working, testable increments over large untested changes.
6. **Do not add visual styling before Phase 7.** During Phases 3–6, use plain unstyled HTML elements (default buttons, inputs, tables) — the goal is to prove every feature works end to end, not to make it look good. Do not import Tailwind classes for colors/spacing polish, do not reference `design.md`, and do not build the hero section or any styled dashboard during these phases, even if it seems like a small addition. The one exception is the pose-detection camera view and rep-counter UI in Phase 3 — that logic must be fully real and functional (it has no server-side equivalent), just visually plain. All visual design work happens once, together, in Phase 7.
