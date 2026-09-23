# project.md — What We're Building

## Project

**PhysioSense — Adaptive Vision-Based Remote Rehabilitation Monitor**
Domain: Healthcare & MedTech

## Problem

Physiotherapy's effectiveness depends on what happens *between* clinic visits, not during them — and that's exactly where oversight disappears. Patients are sent home with a routine and left to judge, on their own, whether they're doing it correctly. Distance, cost, mobility limits, and poor internet make regular in-person supervision impractical. Without remote verification, doctors have no signal on how a patient is really performing until the next visit — by which point bad technique may have already caused harm or slowed recovery.

## Proposed Solution

A browser-based platform where patients exercise in front of a webcam while a **client-side computer-vision engine** (no video ever leaves the device) overlays body landmarks, checks joint angles against safe thresholds, counts reps/sets, and gives real-time spoken + on-screen corrective feedback. Doctors get a dashboard summarizing adherence, form-score trends, and reported pain — without watching raw footage — and can flag at-risk patients. A parallel **Self-Guided Practice** mode reuses the same engine for people without a prescription.

## Target Users

| Role | Needs | What they get |
|---|---|---|
| **Patient** | Know if they're doing exercises correctly, without a clinic visit | Real-time camera feedback, rep/set counting, voice coaching, pain logging |
| **Doctor** | Remote visibility into patient adherence & form without watching video | Dashboard: adherence %, form-score trends, pain trends, at-risk flags, plan assignment |
| **Admin** | Platform integrity | Doctor verification, exercise-library approval, platform analytics, audit logs |
| **Caregiver (Phase 5 post-MVP)** | Peace of mind for a dependent's recovery | View-only progress access, reminder management |
| **Public / Fitness User (Phase 5 post-MVP)** | Everyday aches, no diagnosis, no doctor | Same CV engine on a generic, non-clinical exercise library |

## Core Feature Set (MVP — must-have)

- [ ] Role-based auth (Patient, Doctor, Admin) — JWT-based
- [ ] Client-side pose estimation (MediaPipe/BlazePose) with body-landmark overlay
- [ ] Joint-angle rule engine checking form against configurable safe ranges per exercise
- [ ] Automated rep/set counting via a motion state machine
- [ ] Session logging: reps, form score, self-reported pain (angle/landmark JSON only — no raw video stored)
- [ ] Doctor dashboard: patient list, adherence %, form-score trend charts, approve patient-submitted exercises
- [ ] Patient portal: assigned plan (multi-exercise), live camera session, session history, submit personal exercises
- [ ] Admin: doctor verification, exercise library approval, audit log view, platform analytics (counts of patients, doctors, weekly sessions, pending approvals)

## Enhanced / Differentiator Features (build if time permits, after MVP)

- [ ] **Gamification** — streaks, badges, milestone messages
- [ ] **Smart Alerts** — flag rising pain despite good form, or sudden drop in range of motion
- [ ] **Auto Exercise Recognition (ML)** — lightweight classifier detects the exercise from pose data automatically
- [ ] **Reports & Reminders** — one-click PDF session reports (LLM-generated), automated missed-session reminders
- [ ] **Self-Guided Practice mode** — pre-curated, body-part-specific exercise packs, multi-language voice coaching
- [ ] **Video calls** (Twilio/Agora) between doctor and patient
- [ ] **Caregiver view** — read-only patient progress + reminders
- [ ] **Public / General Fitness User portal** — self-guided exercise library, no doctor/plan required

## Non-Functional Requirements

- **Privacy by design:** only aggregated angle/landmark data is logged — never raw video. Consent capture and audit logging are built in from the start, not bolted on.
- **Low-bandwidth usability:** since pose detection runs client-side, the platform must remain usable on poor connections (only small JSON payloads sent to the backend).
- **Prototype scope, not production scope:** this project targets a working, demonstrable MVP within the semester — not a hospital-deployable system.

## Objectives

**General:** Build a web-based platform giving patients real-time, camera-driven exercise feedback at home while keeping doctors informed of adherence and progress — and make the same tech usable without any prescription at all.

**Specific:**
1. Design a role-based system with five distinct, purpose-built views.
2. Build a client-side pose-estimation engine that checks joint angles and gives immediate corrective feedback without sending video to a server.
3. Automate rep/set counting via a motion state machine; capture session-level data for review.
4. Give doctors a dashboard summarizing adherence rate and form-score trend so declining performance is caught early.
5. Ship a Self-Guided Practice mode with body-part-specific exercise packs and multi-language voice coaching.
6. Treat patient privacy as a design constraint from day one.

## Out of Scope (for this semester)

- Real wearable-device integration (steps, heart rate) — future scope
- Custom ML-trained exercise classifiers on real patient data — future scope
- Integration with government tele-health/insurance schemes — future scope
- Production-grade hospital deployment, HIPAA-level compliance, multi-tenant scaling
