const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { calculateStreaks, toLocalDateKey } = require('../src/utils/gamification');
const User = require('../src/db/User');
const Plan = require('../src/db/Plan');
const Exercise = require('../src/db/Exercise');
const Badge = require('../src/db/Badge');
const sessionRoutes = require('../src/routes/sessions');
const patientRoutes = require('../src/routes/patient');

describe('Streak calculation unit tests (gaps, rest days, time zones)', () => {
  it('counts consecutive daily sessions and breaks on a missed day for daily plan', () => {
    const dailyPlan = { items: [{ frequency: 'daily' }] };
    const sessions = [
      { createdAt: '2026-12-01T10:00:00Z' },
      { createdAt: '2026-12-02T10:00:00Z' },
      { createdAt: '2026-12-03T10:00:00Z' },
      // Gap on Dec 4
      { createdAt: '2026-12-05T10:00:00Z' }
    ];
    const res = calculateStreaks({
      sessions,
      plan: dailyPlan,
      timeZone: 'UTC',
      now: new Date('2026-12-05T12:00:00Z')
    });
    assert.equal(res.longest_streak, 3);
    assert.equal(res.current_streak, 1);
    assert.equal(res.total_sessions, 4);
  });

  it('respects rest days allowed by 3x/week plan frequency (2 rest days allowed)', () => {
    const plan3x = { items: [{ frequency: '3x/week' }] };
    const sessions = [
      { createdAt: '2026-12-01T10:00:00Z' }, // Tue
      // Wed, Thu rest (2 missed days <= 2 allowed)
      { createdAt: '2026-12-04T10:00:00Z' }, // Fri
      // Sat, Sun rest (2 missed days <= 2 allowed)
      { createdAt: '2026-12-07T10:00:00Z' }  // Mon
    ];
    const res = calculateStreaks({
      sessions,
      plan: plan3x,
      timeZone: 'UTC',
      now: new Date('2026-12-07T15:00:00Z')
    });
    assert.equal(res.current_streak, 3);
    assert.equal(res.longest_streak, 3);

    // If 3 missed days pass after last session (Dec 7 -> Dec 11 = 3 missed days > 2), streak resets to 0
    const broken = calculateStreaks({
      sessions,
      plan: plan3x,
      timeZone: 'UTC',
      now: new Date('2026-12-11T15:00:00Z')
    });
    assert.equal(broken.current_streak, 0);
    assert.equal(broken.longest_streak, 3);
  });

  it('respects caller timeZone around UTC midnight boundaries', () => {
    const dailyPlan = { items: [{ frequency: 'daily' }] };
    const sessions = [
      { createdAt: '2026-12-06T22:00:00Z' },
      { createdAt: '2026-12-07T02:00:00Z' }
    ];

    // In UTC: Dec 6 and Dec 7 -> 2 distinct days -> streak = 2
    const utcRes = calculateStreaks({
      sessions,
      plan: dailyPlan,
      timeZone: 'UTC',
      now: new Date('2026-12-07T03:00:00Z')
    });
    assert.equal(utcRes.current_streak, 2);

    // In America/New_York (UTC-5): both are Dec 6 (17:00 and 21:00) -> 1 day -> streak = 1
    assert.equal(toLocalDateKey(sessions[0].createdAt, 'America/New_York'), '2026-12-06');
    assert.equal(toLocalDateKey(sessions[1].createdAt, 'America/New_York'), '2026-12-06');
    const nyRes = calculateStreaks({
      sessions,
      plan: dailyPlan,
      timeZone: 'America/New_York',
      now: new Date('2026-12-07T03:00:00Z') // 22:00 Dec 6 in NY
    });
    assert.equal(nyRes.current_streak, 1);

    // In Asia/Kolkata (UTC+5:30): both are Dec 7 (03:30 and 07:30) -> 1 day -> streak = 1
    assert.equal(toLocalDateKey(sessions[0].createdAt, 'Asia/Kolkata'), '2026-12-07');
    assert.equal(toLocalDateKey(sessions[1].createdAt, 'Asia/Kolkata'), '2026-12-07');
    const istRes = calculateStreaks({
      sessions,
      plan: dailyPlan,
      timeZone: 'Asia/Kolkata',
      now: new Date('2026-12-07T03:00:00Z')
    });
    assert.equal(istRes.current_streak, 1);
  });
});

describe('Badge awarding idempotency & GET /api/patient/progress', () => {
  let mongod, server, baseUrl;
  let doctor, patient, pToken, exercise, plan;

  const signToken = (user) =>
    jwt.sign({ id: user._id.toString(), role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' });

  before(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-gamification';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    const app = express();
    app.use(express.json());
    app.use('/api/sessions', sessionRoutes);
    app.use('/api/patient', patientRoutes);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    doctor = await User.create({ name: 'Doc G', email: 'docg@test.com', password_hash: 'x', role: 'doctor', is_verified: true });
    patient = await User.create({ name: 'Pat G', email: 'patg@test.com', password_hash: 'x', role: 'patient', is_verified: true });
    exercise = await Exercise.create({
      name: 'Curl G',
      body_part: 'arm',
      source: 'library',
      approved_by_admin: true,
      status: 'approved',
      tracking_config: {
        landmark_triplet: ['12', '14', '16'],
        safe_min: 30, phase_low_threshold: 45, phase_high_threshold: 135, safe_max: 150
      }
    });
    plan = await Plan.create({
      patient_id: patient._id,
      doctor_id: doctor._id,
      items: [{ exercise_id: exercise._id, sets: 3, reps: 10, frequency: '3x/week' }],
      active: true
    });
    pToken = signToken(patient);
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('awards badges idempotently on session submit and returns streak, badges, and next_badge_hint', async () => {
    // Submit 10 perfect sessions -> should award FIRST_SESSION, PERFECT_SET, FULL_WEEK, TEN_SESSIONS once each
    for (let i = 0; i < 10; i++) {
      const res = await fetch(`${baseUrl}/api/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${pToken}` },
        body: JSON.stringify({
          plan_id: plan._id,
          exercise_id: exercise._id,
          reps_completed: 10,
          form_score: 100,
          pain_rating: 1
        })
      });
      assert.equal(res.status, 201);
      const body = await res.json();
      if (i === 0) {
        assert.ok(body.newly_awarded_badges.includes('FIRST_SESSION'));
        assert.ok(body.newly_awarded_badges.includes('PERFECT_SET'));
      } else {
        assert.equal(body.newly_awarded_badges.includes('FIRST_SESSION'), false);
        assert.equal(body.newly_awarded_badges.includes('PERFECT_SET'), false);
      }
    }

    const dbBadges = await Badge.find({ patient_id: patient._id }).lean();
    const codes = dbBadges.map(b => b.code);
    assert.equal(codes.filter(c => c === 'FIRST_SESSION').length, 1);
    assert.equal(codes.filter(c => c === 'PERFECT_SET').length, 1);
    assert.equal(codes.filter(c => c === 'FULL_WEEK').length, 1);
    assert.equal(codes.filter(c => c === 'TEN_SESSIONS').length, 1);

    const progRes = await fetch(`${baseUrl}/api/patient/progress?tz=UTC`, {
      headers: { Authorization: `Bearer ${pToken}` }
    });
    assert.equal(progRes.status, 200);
    const prog = await progRes.json();
    assert.equal(prog.total_sessions, 10);
    assert.equal(prog.current_streak, 1);
    assert.equal(prog.longest_streak, 1);
    assert.equal(prog.badges.length, 4);
    assert.equal(prog.next_badge_hint.code, 'STREAK_3');
  });
});
