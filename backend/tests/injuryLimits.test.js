const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const {
  validateLimitOverrides,
  computeEffectiveInjuryLimits
} = require('../src/config/injuryProfiles');
const User = require('../src/db/User');
const Exercise = require('../src/db/Exercise');
const doctorRoutes = require('../src/routes/doctor');
const patientRoutes = require('../src/routes/patient');
const sessionRoutes = require('../src/routes/sessions');

describe('Injury profile limits unit tests', () => {
  const squatEx = {
    name: 'Squat',
    body_part: 'leg',
    tracking_config: { safe_min: 70, safe_max: 175, min_rep_duration_ms: 350 }
  };
  const curlEx = {
    name: 'Right Bicep Curl',
    body_part: 'arm',
    tracking_config: { safe_min: 30, safe_max: 150, min_rep_duration_ms: 350 }
  };

  it('tightens safe_min, safe_max, and min_rep_duration_ms when profile matches body_part', () => {
    const eff = computeEffectiveInjuryLimits(squatEx, { injury_profile: 'post_op_knee' });
    assert.equal(eff.injury_profile, 'post_op_knee');
    assert.equal(eff.safe_min, 85);  // 70 + 15
    assert.equal(eff.safe_max, 160); // 175 - 15
    assert.equal(eff.min_rep_duration_ms, 800);
    assert.equal(eff.suggested_max_reps_per_set, 8);

    // Optional limit_overrides tightens further
    const effWithOv = computeEffectiveInjuryLimits(squatEx, {
      injury_profile: 'post_op_knee',
      limit_overrides: { safe_min: 90, safe_max: 150 }
    });
    assert.equal(effWithOv.safe_min, 90);
    assert.equal(effWithOv.safe_max, 150);
  });

  it('rejects widening overrides and never widens effective range', () => {
    const badMin = validateLimitOverrides(squatEx, { safe_min: 50 });
    assert.equal(badMin.valid, false);

    const badMax = validateLimitOverrides(squatEx, { safe_max: 180 });
    assert.equal(badMax.valid, false);

    // Even if passed directly to computeEffectiveInjuryLimits, base bounds win
    const eff = computeEffectiveInjuryLimits(squatEx, {
      injury_profile: 'none',
      limit_overrides: { safe_min: 10, safe_max: 180 }
    });
    assert.equal(eff.safe_min, 70);
    assert.equal(eff.safe_max, 175);
  });

  it('changes nothing when profile has no matching body_part', () => {
    const eff = computeEffectiveInjuryLimits(curlEx, { injury_profile: 'post_op_knee' });
    assert.equal(eff.safe_min, 30);
    assert.equal(eff.safe_max, 150);
    assert.equal(eff.min_rep_duration_ms, 350);
    assert.equal(eff.suggested_max_reps_per_set, null);
  });
});

describe('Injury profile plan assignment, GET /api/patient/plan, and session recording', () => {
  let mongod, server, baseUrl;
  let doctor, patient, dToken, pToken, squatEx;

  const signToken = (user) =>
    jwt.sign({ id: user._id.toString(), role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' });

  before(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-injury';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    const app = express();
    app.use(express.json());
    app.use('/api/doctor', doctorRoutes);
    app.use('/api/patient', patientRoutes);
    app.use('/api/sessions', sessionRoutes);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    doctor = await User.create({ name: 'Doc I', email: 'doci@test.com', password_hash: 'x', role: 'doctor', is_verified: true });
    patient = await User.create({ name: 'Pat I', email: 'pati@test.com', password_hash: 'x', role: 'patient', is_verified: true });
    squatEx = await Exercise.create({
      name: 'Squat I',
      body_part: 'leg',
      source: 'library',
      approved_by_admin: true,
      status: 'approved',
      tracking_config: {
        landmark_triplet: ['23', '25', '27'],
        safe_min: 70, phase_low_threshold: 100, phase_high_threshold: 160, safe_max: 175
      }
    });

    dToken = signToken(doctor);
    pToken = signToken(patient);
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('rejects widening limit_overrides on plan assignment, returns effective_limits in GET /api/patient/plan, and records injury_profile on session', async () => {
    const widenRes = await fetch(`${baseUrl}/api/doctor/patients/${patient._id}/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dToken}` },
      body: JSON.stringify({
        items: [{
          exercise_id: squatEx._id,
          sets: 3,
          reps: 8,
          frequency: 'daily',
          injury_profile: 'post_op_knee',
          limit_overrides: { safe_min: 50, safe_max: 175 }
        }]
      })
    });
    assert.equal(widenRes.status, 400);

    const okPlanRes = await fetch(`${baseUrl}/api/doctor/patients/${patient._id}/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dToken}` },
      body: JSON.stringify({
        items: [{
          exercise_id: squatEx._id,
          sets: 3,
          reps: 8,
          frequency: 'daily',
          injury_profile: 'post_op_knee',
          limit_overrides: { safe_min: 90, safe_max: 155 }
        }]
      })
    });
    assert.equal(okPlanRes.status, 201);
    const plan = await okPlanRes.json();

    const patPlanRes = await fetch(`${baseUrl}/api/patient/plan`, {
      headers: { Authorization: `Bearer ${pToken}` }
    });
    assert.equal(patPlanRes.status, 200);
    const patPlan = await patPlanRes.json();
    assert.deepEqual(patPlan.items[0].effective_limits, {
      injury_profile: 'post_op_knee',
      safe_min: 90,
      safe_max: 155,
      min_rep_duration_ms: 800,
      suggested_max_reps_per_set: 8
    });

    const sessRes = await fetch(`${baseUrl}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${pToken}` },
      body: JSON.stringify({
        plan_id: plan._id,
        exercise_id: squatEx._id,
        reps_completed: 8,
        form_score: 100,
        pain_rating: 1,
        injury_profile: 'post_op_knee'
      })
    });
    assert.equal(sessRes.status, 201);
    const savedSess = await sessRes.json();
    assert.equal(savedSess.injury_profile, 'post_op_knee');
  });
});
