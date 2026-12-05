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
      safe_max: 35
    }
  };

  it('scores all criteria pass when reps are within ROM, speed, alignment, and consistency targets', () => {
    const reps = [
      { rep_number: 1, peak_flex_angle: 40, peak_extend_angle: 145, duration_s: 2.0, secondary_min_angle: 5, secondary_max_angle: 20 },
      { rep_number: 2, peak_flex_angle: 42, peak_extend_angle: 144, duration_s: 2.1, secondary_min_angle: 6, secondary_max_angle: 22 },
      { rep_number: 3, peak_flex_angle: 39, peak_extend_angle: 146, duration_s: 1.9, secondary_min_angle: 4, secondary_max_angle: 19 }
    ];
    const bd = evaluateSessionBreakdown({ trackingConfig: baseConfig, repsData: reps });
    assert.equal(bd.mode_used, 'fixed');
    assert.equal(bd.form_score, 100);
    assert.equal(bd.criteria.rom.status, 'pass');
    assert.equal(bd.criteria.speed.status, 'pass');
    assert.equal(bd.criteria.alignment.status, 'pass');
    assert.equal(bd.criteria.consistency.status, 'pass');
    assert.equal(bd.per_rep.length, 3);
    assert.deepEqual(getFailedCriterionMessages(bd), []);
  });

  it('marks alignment as "not assessed" when secondary_check is absent', () => {
    const noSecondary = { ...baseConfig, secondary_check: undefined };
    const reps = [
      { rep_number: 1, peak_flex_angle: 40, peak_extend_angle: 145, duration_s: 2.0 },
      { rep_number: 2, peak_flex_angle: 41, peak_extend_angle: 144, duration_s: 2.2 }
    ];
    const bd = evaluateSessionBreakdown({ trackingConfig: noSecondary, repsData: reps });
    assert.equal(bd.criteria.alignment.status, 'not assessed');
    assert.equal(bd.criteria.alignment.measured, null);
    assert.equal(bd.form_score, 100);
    assert.equal(bd.per_rep[0].alignment.status, 'not assessed');
  });

  it('flags fail/warn criteria and generates one short plain-language line per failed criterion', () => {
    const reps = [
      { rep_number: 1, peak_flex_angle: 10, peak_extend_angle: 145, duration_s: 0.4, secondary_min_angle: 5, secondary_max_angle: 60 },
      { rep_number: 2, peak_flex_angle: 70, peak_extend_angle: 145, duration_s: 0.5, secondary_min_angle: 5, secondary_max_angle: 55 }
    ];
    const bd = evaluateSessionBreakdown({ trackingConfig: baseConfig, repsData: reps });
    assert.equal(bd.criteria.rom.status, 'fail');
    assert.equal(bd.criteria.speed.status, 'fail');
    assert.equal(bd.criteria.alignment.status, 'fail');
    assert.equal(bd.criteria.consistency.status, 'fail');
    assert.equal(bd.form_score, 0);

    const msgs = getFailedCriterionMessages(bd);
    assert.equal(msgs.length, 4);
    assert.ok(msgs.some(m => m.startsWith('ROM:')));
    assert.ok(msgs.some(m => m.startsWith('Speed:')));
    assert.ok(msgs.some(m => m.startsWith('Alignment (elbow drift):')));
    assert.ok(msgs.some(m => m.startsWith('Consistency:')));
  });

  it('uses adaptive baseline target when thresholdMode=adaptive and baseline is approved, and records mode_used', () => {
    const reps = [
      { rep_number: 1, peak_flex_angle: 75, peak_extend_angle: 105, duration_s: 2.0, secondary_min_angle: 5, secondary_max_angle: 20 },
      { rep_number: 2, peak_flex_angle: 78, peak_extend_angle: 102, duration_s: 2.0, secondary_min_angle: 5, secondary_max_angle: 20 }
    ];
    const bd = evaluateSessionBreakdown({
      trackingConfig: baseConfig,
      repsData: reps,
      thresholdMode: 'adaptive',
      baseline: { status: 'approved', rom_mean: 90, rom_sd: 10 },
      k: 2
    });
    assert.equal(bd.mode_used, 'adaptive');
    assert.deepEqual(bd.criteria.rom.target, { min: 70, max: 110 });
    assert.equal(bd.criteria.rom.status, 'pass');
  });

  it('createRepTracker captures secondaryAngle into assessmentBreakdown per_rep', () => {
    const tracker = createRepTracker({ trackingConfig: baseConfig, targetReps: 2 });
    const frames = [
      { a: 145, s: 10, t: 0 },
      { a: 40, s: 15, t: 300 },
      { a: 145, s: 12, t: 1500 },
      { a: 42, s: 50, t: 1800 }, // alignment > 35° max -> fail/warn
      { a: 144, s: 15, t: 3000 }
    ];
    for (const f of frames) {
      tracker.processFrame(f.a, f.t, f.s);
    }
    const summary = tracker.getSummary();
    assert.equal(summary.reps, 2);
    assert.equal(summary.assessmentBreakdown.per_rep[0].alignment.status, 'pass');
    assert.equal(summary.assessmentBreakdown.per_rep[1].alignment.status, 'fail');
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

  it('stores assessment_breakdown on POST /api/sessions and returns it in doctor trends', async () => {
    const sampleBreakdown = {
      mode_used: 'fixed',
      form_score: 75,
      criteria: {
        rom: { status: 'pass', measured: { min: 40, max: 145 }, target: { min: 30, max: 150 } },
        speed: { status: 'warn', measured: 0.7, target: { min: 0.8, max: 5.0 } },
        alignment: { status: 'not assessed', measured: null, target: null, label: null },
        consistency: { status: 'pass', measured: 2.1, target: { min: 0, max: 15 } }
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
        form_score: 75,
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
    assert.equal(trends.sessions[0].assessment_breakdown.form_score, 75);
    assert.equal(trends.sessions[0].assessment_breakdown.criteria.alignment.status, 'not assessed');
  });
});
