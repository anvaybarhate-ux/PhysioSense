const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../src/db/User');
const Plan = require('../src/db/Plan');
const Exercise = require('../src/db/Exercise');
const sessionRoutes = require('../src/routes/sessions');
const doctorRoutes = require('../src/routes/doctor');

const repEngineUrl = pathToFileURL(
  path.resolve(__dirname, '../../frontend/src/cv-engine/repEngine.js')
).href;

describe('Explainable breakdown evaluation unit tests', () => {
  let evaluateSessionBreakdown;
  let getFailedCriterionMessages;
  let createRepTracker;

  before(async () => {
    const mod = await import(repEngineUrl);
    evaluateSessionBreakdown = mod.evaluateSessionBreakdown;
    getFailedCriterionMessages = mod.getFailedCriterionMessages;
    createRepTracker = mod.createRepTracker;
  });

  const baseConfig = {
    landmark_triplet: ['12', '14', '16'],
    safe_min: 30,
    safe_max: 150,
    phase_low_threshold: 45,
    phase_high_threshold: 135,
    speed_min_s: 0.8,
    speed_max_s: 5.0,
    consistency_max_sd: 15,
    secondary_check: {
      label: 'elbow drift',
      landmark_triplet: ['24', '12', '14'],
      safe_min: 0,
      safe_max: 35,
      evaluate_at: 'peak_flexion'
    }
  };

  it('scores all criteria pass when reps (>=3) are within ROM, speed, alignment, and consistency targets', () => {
    const reps = [
      { rep_number: 1, peak_flex_angle: 40, peak_extend_angle: 145, duration_s: 2.0, secondary_angle_at_target: 15 },
      { rep_number: 2, peak_flex_angle: 42, peak_extend_angle: 144, duration_s: 2.1, secondary_angle_at_target: 18 },
      { rep_number: 3, peak_flex_angle: 39, peak_extend_angle: 146, duration_s: 1.9, secondary_angle_at_target: 14 }
    ];
    const bd = evaluateSessionBreakdown({ trackingConfig: baseConfig, repsData: reps });
    assert.equal(bd.mode_used, 'fixed');
    assert.equal(bd.breakdown_score, 100);
    assert.equal(bd.criteria.rom.status, 'pass');
    assert.equal(bd.criteria.speed.status, 'pass');
    assert.equal(bd.criteria.alignment.status, 'pass');
    assert.equal(bd.criteria.consistency.status, 'pass');
    assert.equal(bd.per_rep.length, 3);
    assert.deepEqual(getFailedCriterionMessages(bd), []);
  });

  it('marks alignment as "not assessed" when secondary_check is absent and consistency as "not assessed" for < 3 reps', () => {
    const noSecondary = { ...baseConfig, secondary_check: undefined };
    const reps = [
      { rep_number: 1, peak_flex_angle: 40, peak_extend_angle: 145, duration_s: 2.0 },
      { rep_number: 2, peak_flex_angle: 41, peak_extend_angle: 144, duration_s: 2.2 }
    ];
    const bd = evaluateSessionBreakdown({ trackingConfig: noSecondary, repsData: reps });
    assert.equal(bd.criteria.alignment.status, 'not assessed');
    assert.equal(bd.criteria.alignment.measured, null);
    assert.equal(bd.criteria.consistency.status, 'not assessed');
    assert.equal(bd.criteria.consistency.measured, null);
    assert.equal(bd.breakdown_score, 100);
    assert.equal(bd.per_rep[0].alignment.status, 'not assessed');
  });

  it('flags fail/warn criteria and generates one short plain-language line per failed criterion', () => {
    const reps = [
      { rep_number: 1, peak_flex_angle: 10, peak_extend_angle: 145, duration_s: 0.4, secondary_angle_at_target: 60 },
      { rep_number: 2, peak_flex_angle: 70, peak_extend_angle: 145, duration_s: 0.5, secondary_angle_at_target: 55 },
      { rep_number: 3, peak_flex_angle: 15, peak_extend_angle: 145, duration_s: 0.4, secondary_angle_at_target: 58 }
    ];
    const bd = evaluateSessionBreakdown({ trackingConfig: baseConfig, repsData: reps });
    assert.equal(bd.criteria.rom.status, 'fail');
    assert.equal(bd.criteria.speed.status, 'fail');
    assert.equal(bd.criteria.alignment.status, 'fail');
    assert.equal(bd.criteria.consistency.status, 'fail');
    assert.equal(bd.breakdown_score, 0);

    const msgs = getFailedCriterionMessages(bd);
    assert.equal(msgs.length, 4);
    assert.ok(msgs.some(m => m.startsWith('ROM:')));
    assert.ok(msgs.some(m => m.startsWith('Speed:')));
    assert.ok(msgs.some(m => m.startsWith('Alignment (elbow drift):')));
    assert.ok(msgs.some(m => m.startsWith('Consistency:')));
  });

  it('uses adaptive baseline target when thresholdMode=adaptive and baseline is approved, and records mode_used', () => {
    const reps = [
      { rep_number: 1, peak_flex_angle: 75, peak_extend_angle: 115, duration_s: 2.0, secondary_angle_at_target: 15 },
      { rep_number: 2, peak_flex_angle: 78, peak_extend_angle: 112, duration_s: 2.0, secondary_angle_at_target: 18 },
      { rep_number: 3, peak_flex_angle: 76, peak_extend_angle: 114, duration_s: 2.1, secondary_angle_at_target: 16 }
    ];
    const bd = evaluateSessionBreakdown({
      trackingConfig: baseConfig,
      repsData: reps,
      thresholdMode: 'adaptive',
      baseline: { status: 'approved', rom_min: 75, rom_max: 115, rom_sd: 2.5 },
      k: 2
    });
    assert.equal(bd.mode_used, 'adaptive');
    assert.deepEqual(bd.criteria.rom.target, { min: 70, max: 120 });
    assert.equal(bd.criteria.rom.status, 'pass');
  });

  it('evaluates squat trunk angle ONLY at bottom with lower bound only: normal squat passes, excessive lean fails', () => {
    const squatConfig = {
      landmark_triplet: ['23', '25', '27'],
      safe_min: 70,
      safe_max: 175,
      phase_low_threshold: 100,
      phase_high_threshold: 160,
      secondary_check: {
        label: 'trunk angle',
        landmark_triplet: ['11', '23', '25'],
        safe_min: 45,
        safe_max: null,
        evaluate_at: 'bottom'
      }
    };

    // Normal squat: standing knee ~175 (trunk ~170), bottom knee ~100 (trunk ~75 >= 45) -> alignment PASS
    const normalTracker = createRepTracker({ trackingConfig: squatConfig, targetReps: 1 });
    normalTracker.processFrame(175, 0, 170);
    normalTracker.processFrame(95, 500, 75);
    normalTracker.processFrame(172, 1500, 170);
    const normalBd = normalTracker.getSummary().assessmentBreakdown;
    assert.equal(normalBd.criteria.alignment.status, 'pass');
    assert.equal(normalBd.per_rep[0].alignment.measured, 75);

    // Excessive forward lean at bottom: standing trunk ~170, bottom trunk ~25 (< 45 - 10) -> alignment FAIL
    const leanTracker = createRepTracker({ trackingConfig: squatConfig, targetReps: 1 });
    leanTracker.processFrame(175, 0, 170);
    leanTracker.processFrame(95, 500, 25);
    leanTracker.processFrame(172, 1500, 170);
    const leanBd = leanTracker.getSummary().assessmentBreakdown;
    assert.equal(leanBd.criteria.alignment.status, 'fail');
    assert.equal(leanBd.per_rep[0].alignment.measured, 25);
  });
});

describe('Session assessment_breakdown persistence & trends retrieval', () => {
  let mongod, server, baseUrl;
  let doctor, patient, dToken, pToken, exercise, plan;

  const signToken = (user) =>
    jwt.sign({ id: user._id.toString(), role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' });

  before(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-breakdown';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    const app = express();
    app.use(express.json());
    app.use('/api/sessions', sessionRoutes);
    app.use('/api/doctor', doctorRoutes);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    doctor = await User.create({ name: 'Doc B', email: 'docb@test.com', password_hash: 'x', role: 'doctor', is_verified: true });
    patient = await User.create({ name: 'Pat B', email: 'patb@test.com', password_hash: 'x', role: 'patient', is_verified: true });
    exercise = await Exercise.create({
      name: 'Curl Breakdown',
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
      items: [{ exercise_id: exercise._id, sets: 3, reps: 10, frequency: 'daily' }],
      active: true
    });
    dToken = signToken(doctor);
    pToken = signToken(patient);
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('stores assessment_breakdown and breakdown_score while preserving form_score, and rejects malformed breakdowns', async () => {
    const badRes = await fetch(`${baseUrl}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${pToken}` },
      body: JSON.stringify({
        plan_id: plan._id,
        exercise_id: exercise._id,
        reps_completed: 1,
        form_score: 100,
        pain_rating: 2,
        assessment_breakdown: {
          mode_used: 'fixed',
          breakdown_score: 150, // invalid > 100
          criteria: { rom: { status: 'invalid_status' } },
          per_rep: 'not-an-array'
        }
      })
    });
    assert.equal(badRes.status, 400);

    const sampleBreakdown = {
      mode_used: 'fixed',
      breakdown_score: 75,
      criteria: {
        rom: { status: 'pass', measured: { min: 40, max: 145 }, target: { min: 30, max: 150 } },
        speed: { status: 'warn', measured: 0.7, target: { min: 0.8, max: 5.0 } },
        alignment: { status: 'not assessed', measured: null, target: null, label: null },
        consistency: { status: 'not assessed', measured: null, target: { min: 0, max: 15 } }
      },
      per_rep: [
        { rep_number: 1, rom: { status: 'pass', measured: { min: 40, max: 145 } }, speed: { status: 'warn', measured: 0.7 }, alignment: { status: 'not assessed', measured: null } }
      ]
    };

    const postRes = await fetch(`${baseUrl}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${pToken}` },
      body: JSON.stringify({
        plan_id: plan._id,
        exercise_id: exercise._id,
        reps_completed: 1,
        form_score: 100,
        breakdown_score: 75,
        pain_rating: 2,
        threshold_mode: 'fixed',
        assessment_breakdown: sampleBreakdown
      })
    });
    assert.equal(postRes.status, 201);

    const trendsRes = await fetch(`${baseUrl}/api/doctor/patients/${patient._id}/trends`, {
      headers: { Authorization: `Bearer ${dToken}` }
    });
    assert.equal(trendsRes.status, 200);
    const trends = await trendsRes.json();
    assert.equal(trends.sessions.length, 1);
    assert.equal(trends.sessions[0].form_score, 100);
    assert.equal(trends.sessions[0].breakdown_score, 75);
    assert.equal(trends.sessions[0].assessment_breakdown.breakdown_score, 75);
    assert.equal(trends.sessions[0].assessment_breakdown.criteria.alignment.status, 'not assessed');
  });
});
