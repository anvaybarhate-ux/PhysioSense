# PhysioSense — Adaptive Vision-Based Remote Rehabilitation Monitor

A browser-based physiotherapy platform that uses real-time, camera-based pose estimation to check exercise form, count reps, and coach patients at home — while giving doctors visibility into adherence, form quality, and pain trends without a video call every session.

**Department:** Computer Engineering, Semester 3 | **Academic Year:** 26-27 | **Division:** CS-B — Group SY-17

**Team:** Aditya Avhad, Mayank Bachute, Anvay Barhate
**Guide:** Prof. Sanyukta Deshmukh

---

## Elevator Pitch

Most physiotherapy fails not in the clinic, but between clinic visits — patients go home with a routine and no way to verify they're doing it right. PhysioSense runs pose estimation (MediaPipe) client-side in the browser, so a patient's webcam becomes a form-checking coach: it overlays body landmarks, checks joint angles, counts reps/sets, gives spoken corrective cues, and logs only small JSON angle data (never raw video) back to a doctor dashboard. A parallel **Self-Guided Practice** mode lets anyone without a prescription use the same tech for everyday aches.

## Who This Is For

| Role | What they do |
|---|---|
| Patient | Follows doctor-assigned plans or Self-Guided Practice; gets real-time camera feedback and voice coaching |
| Doctor | Assigns plans, monitors adherence/form/pain trends, gets flagged for at-risk patients, can hold video calls |
| Admin | Verifies doctors, approves new exercises, views platform-wide analytics, oversees audit logs |
| Caregiver | View-only access to a patient's progress; manages reminders |
| Public / Fitness User | No doctor or diagnosis needed; uses the same camera tech on a generic exercise library |

## Tech Stack (short version — see `architecture.md` for full detail)

`MediaPipe Pose (client-side)` · `React + Tailwind` · `Node.js/Express or FastAPI` · `PostgreSQL` · `JWT Auth` · `Web Speech API` · `Recharts/Chart.js` · `Twilio/Agora` · `Vercel + Render/Railway`

## Project Docs — Read These In Order

This repo is documented so that an AI coding agent (or a new human/LLM picking up the project) can get full context without re-reading the whole codebase.

1. **`memory.md`** — 🔴 **Read this FIRST, always.** The living build log. Every session/phase appends an entry here so work can resume from exactly where it left off, even in a fresh chat with a different LLM.
2. **`project.md`** — What we're building, for whom, and the feature list (MVP vs. stretch).
3. **`architecture.md`** — System architecture, data flow, folder/file structure, full tech stack, DB schema outline.
4. **`rules.md`** — What to use, what to avoid, coding conventions, error handling standards.
5. **`phase.md`** — The project broken into buildable phases (AI agents build one phase at a time, not the whole thing at once).
6. **`design.md`** — Frontend design direction (colors, layout, components) — to be filled in by the team.

## Workflow For AI-Assisted Development (Claude + Antigravity)

1. Before starting any work, read `memory.md`, then `phase.md` to find the current phase.
2. Only build what the current phase in `phase.md` scopes — do not jump ahead.
3. Follow `rules.md` for every technical decision (libraries, error handling, security).
4. After finishing a task or phase, **append an entry to `memory.md`** (don't overwrite history) so the next session/agent has full context.
5. If a decision isn't covered by these docs, ask the team before assuming.

## Local Setup

To run the project locally:

1. **Database:** Ensure MongoDB is running locally on port `27017`.
2. **Backend Environment:** In the `backend` folder, create a `.env` file containing:
   ```env
   MONGODB_URI=mongodb://127.0.0.1:27017/physiosense
   JWT_SECRET=your_super_secret_key
   ADMIN_EMAIL=your_admin_email@example.com
   ADMIN_PASSWORD=your_secure_password
   ```
   **Important:** `ADMIN_EMAIL` and `ADMIN_PASSWORD` are required before running the seed script.
3. **Seed Database:** Run `node seed.js` in the `backend` folder to create the admin account and initial exercises.
4. **Start Backend:** Run `npm run dev` in the `backend` folder.
5. **Start Frontend:** Run `npm run dev` in the `frontend` folder.

## Status

🟡 Project scaffolding & documentation phase — implementation has not started yet. See `phase.md` for Phase 0/1 status and `memory.md` for the latest update.
