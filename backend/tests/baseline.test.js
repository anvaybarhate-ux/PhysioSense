const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { computeBaselineMetrics, computeEffectiveSafeRange } = require('../src/utils/baseline');
const User = require('../src/db/User');
const Plan = require('../src/db/Plan');
const Exercise = require('../src/db/Exercise');
const Session = require('../src/db/Session');
const AuditLog = require('../src/db/AuditLog');
const patientRoutes = require('../src/routes/patient');
const doctorRoutes = require('../src/routes/doctor');
const sessionRoutes = require('../src/routes/sessions');

describe('Baseline computation and clamping unit tests', () => {
  it('computes rom_min, rom_max, rom_mean, rom_sd, mean_velocity, mean_rep_duration_s, consistency_cv', () => {
    const reps = [
      { peak_flex_angle: 40, peak_extend_angle: 140, duration_s: 2.0 }, // amp=100, vel=50
      { peak_flex_angle: 45, peak_extend_angle: 135, duration_s: 1.5 }, // amp=90,  vel=60
      { peak_flex_angle: 40, peak_extend_angle: 140, duration_s: 2.0 }, // amp=100, vel=50
      { peak_flex_angle: 35, peak_extend_angle: 145, duration_s: 2.5 }, // amp=110, vel=44
      { peak_flex_angle: 40, peak_extend_angle: 140, duration_s: 2.0 }  // amp=100, vel=50
    ];
    const m = computeBaselineMetrics(reps);
    assert.equal(m.n_reps, 5);
    assert.equal(m.rom_min, 35);
    assert.equal(m.rom_max, 145);
    assert.equal(m.rom_mean, 100);
    // variance = (0 + 100 + 0 + 100 + 0)/5 = 40 -> sd = sqrt(40) ~= 6.32
    assert.equal(m.rom_sd, 6.32);
    assert.equal(m.mean_rep_duration_s, 2.0);
    assert.equal(m.mean_velocity, 50.8);
    assert.equal(m.consistency_cv, 0.0632);
  });

  it('clamps baseline-derived range (rom_min - k*SD, rom_max + k*SD) inside clinical safety envelope and derives adaptive phase thresholds', () => {
    const envelope = { safe_min: 30, safe_max: 150, phase_low_threshold: 45, phase_high_threshold: 135 };

    // Case 1: Strictly inside envelope (70 - 2*0 = 70, 120 + 2*0 = 120)
    const limited = computeEffectiveSafeRange(envelope, { rom_min: 70, rom_max: 120, rom_sd: 0 }, 2);
    assert.deepEqual(limited, {
      safe_min: 70,
      safe_max: 120,
      phase_low_threshold: 77.5,
      phase_high_threshold: 112.5,
      mode: 'adaptive'
    });

    // Case 2: With SD=5, k=2 -> [60, 130]
    const withMargin = computeEffectiveSafeRange(envelope, { rom_min: 70, rom_max: 120, rom_sd: 5 }, 2);
    assert.deepEqual(withMargin, {
      safe_min: 60,
      safe_max: 130,
      phase_low_threshold: 70.5,
      phase_high_threshold: 119.5,
      mode: 'adaptive'
    });

    // Case 3: Would exceed both sides -> clamped to clinical envelope [30, 150]
    const wide = computeEffectiveSafeRange(envelope, { rom_min: 40, rom_max: 140, rom_sd: 20 }, 2);
    assert.deepEqual(wide, {
      safe_min: 30,
      safe_max: 150,
      phase_low_threshold: 48,
      phase_high_threshold: 132,
      mode: 'adaptive'
    });
  });
});

describe('Fixed-mode rep-counting regression test (recorded fixture)', () => {
  it('counts reps, enforces 350ms minimum duration, and tracks safe/unsafe reps identically in fixed mode', async () => {
    const repEngineUrl = pathToFileURL(
      path.resolve(__dirname, '../../frontend/src/cv-engine/repEngine.js')
    ).href;
    const { createRepTracker } = await import(repEngineUrl);

    const bicepCurlConfig = {
      landmark_triplet: ['12', '14', '16'],
      safe_min: 30,
      safe_max: 150,
      phase_low_threshold: 45,
      phase_high_threshold: 135
    };

    // Even if an approved baseline exists, fixed mode must ignore it
    const tracker = createRepTracker({
      trackingConfig: bicepCurlConfig,
      thresholdMode: 'fixed',
      baseline: { status: 'approved', rom_mean: 90, rom_sd: 5 },
      targetReps: 10
    });

    // Recorded angle-over-time fixture (ms)
    const fixture = [
      // Rep 1: clean safe rep (145 -> 40 -> 145, duration 700ms)
      { angle: 145, t: 0 },
      { angle: 40, t: 300 },
      { angle: 145, t: 1000 },
      // Too-fast noise rep (< 350ms) -> must NOT count
      { angle: 40, t: 1100 },
      { angle: 145, t: 1300 },
      // Rep 2: clean safe rep (42 -> 142, duration 600ms)
      { angle: 42, t: 1500 },
      { angle: 142, t: 2100 },
      // Rep 3: unsafe rep (dips to 20° < safe_min 30° - hys 5° = 25°) -> counts rep, was_safe=false
      { angle: 20, t: 2300 },
      { angle: 144, t: 3000 },
      // Rep 4: clean safe rep
      { angle: 38, t: 3200 },
      { angle: 146, t: 3900 }
    ];

    for (const frame of fixture) {
      tracker.processFrame(frame.angle, frame.t);
    }

    const summary = tracker.getSummary();
    assert.equal(summary.reps, 4);
    assert.equal(summary.safeRepsCount, 3);
    assert.equal(summary.formScore, 75);
    assert.deepEqual(summary.landmarkSummary, [
      { rep_number: 1, peak_flex_angle: 40, peak_extend_angle: 145, was_safe: true },
      { rep_number: 2, peak_flex_angle: 40, peak_extend_angle: 145, was_safe: true },
      { rep_number: 3, peak_flex_angle: 20, peak_extend_angle: 144, was_safe: false },
      { rep_number: 4, peak_flex_angle: 38, peak_extend_angle: 146, was_safe: true }
    ]);
  });

  it('limited-ROM patient (70-120 deg) calibrates via peak/valley detection and completes every rep in adaptive mode', async () => {
    const repEngineUrl = pathToFileURL(
      path.resolve(__dirname, '../../frontend/src/cv-engine/repEngine.js')
    ).href;
    const { createRepTracker } = await import(repEngineUrl);

    const bicepCurlConfig = {
      landmark_triplet: ['12', '14', '16'],
      safe_min: 30,
      safe_max: 150,
      phase_low_threshold: 45,
      phase_high_threshold: 135
    };

    // 5 calibration reps oscillating 70-120 deg (never crosses fixed 45 or 135!)
    const calTracker = createRepTracker({
      trackingConfig: bicepCurlConfig,
      isCalibration: true,
      targetReps: 5
    });

    const calFrames = [];
    let t = 0;
    for (let r = 0; r < 5; r++) {
      calFrames.push({ angle: 120, t }); t += 400;
      calFrames.push({ angle: 95, t });  t += 400;
      calFrames.push({ angle: 70, t });  t += 400;
      calFrames.push({ angle: 95, t });  t += 400;
      calFrames.push({ angle: 120, t }); t += 400;
    }

    for (const f of calFrames) {
      calTracker.processFrame(f.angle, f.t);
    }

    const calSummary = calTracker.getSummary();
    assert.equal(calSummary.reps, 5);
    const metrics = computeBaselineMetrics(calSummary.calibrationReps);
    assert.equal(metrics.rom_min, 70);
    assert.equal(metrics.rom_max, 120);
    assert.equal(metrics.rom_mean, 50);

    const approvedBaseline = { ...metrics, status: 'approved' };

    // Fixed mode on the same 70-120 deg sequence counts 0 reps
    const fixedTracker = createRepTracker({
      trackingConfig: bicepCurlConfig,
      thresholdMode: 'fixed',
      baseline: approvedBaseline,
      targetReps: 3
    });
    // Adaptive mode counts every rep (3/3)
    const adaptiveTracker = createRepTracker({
      trackingConfig: bicepCurlConfig,
      thresholdMode: 'adaptive',
      baseline: approvedBaseline,
      targetReps: 3
    });

    let t2 = 0;
    for (let r = 0; r < 3; r++) {
      for (const angle of [120, 95, 70, 95, 120]) {
        fixedTracker.processFrame(angle, t2);
        adaptiveTracker.processFrame(angle, t2);
        t2 += 400;
      }
    }

    assert.equal(fixedTracker.getSummary().reps, 0);
    assert.equal(adaptiveTracker.getSummary().reps, 3);
    assert.equal(adaptiveTracker.getSummary().safeRepsCount, 3);
  });
});

describe('PatientBaseline calibration & doctor ownership approval endpoints', () => {
  let mongod;
  let server;
  let baseUrl;
  let doctor1, doctor2, patient1;
  let d1Token, d2Token, p1Token;
  let curlEx, plan1;

  const signToken = (user) =>
    jwt.sign({ id: user._id.toString(), role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' });

  const reqJson = async (urlPath, method, body, token) => {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json();
    return { status: res.status, data };
  };

  before(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-adaptive';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    const app = express();
    app.use(express.json());
    app.use('/api/patient', patientRoutes);
    app.use('/api/doctor', doctorRoutes);
    app.use('/api/sessions', sessionRoutes);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    doctor1 = await User.create({ name: 'Doc 1', email: 'd1-base@test.com', password_hash: 'x', role: 'doctor', is_verified: true });
    doctor2 = await User.create({ name: 'Doc 2', email: 'd2-base@test.com', password_hash: 'x', role: 'doctor', is_verified: true });
    patient1 = await User.create({ name: 'Pat 1', email: 'p1-base@test.com', password_hash: 'x', role: 'patient', is_verified: true });

    curlEx = await Exercise.create({
      name: 'Right Bicep Curl',
      body_part: 'arm',
      source: 'library',
      approved_by_admin: true,
      status: 'approved',
      tracking_config: {
        landmark_triplet: ['12', '14', '16'],
        safe_min: 30, phase_low_threshold: 45, phase_high_threshold: 135, safe_max: 150
      }
    });

    plan1 = await Plan.create({
      patient_id: patient1._id,
      doctor_id: doctor1._id,
      items: [{ exercise_id: curlEx._id, sets: 3, reps: 10, frequency: 'daily' }],
      active: true
    });

    d1Token = signToken(doctor1);
    d2Token = signToken(doctor2);
    p1Token = signToken(patient1);
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('saves 5-rep calibration as pending, enforces doctor ownership on approve/reject, audit-logs, and stores threshold_mode on sessions', async () => {
    // Require at least 5 reps
    const tooFew = await reqJson('/api/patient/baselines', 'POST', {
      exercise_id: curlEx._id,
      reps: [{ peak_flex_angle: 40, peak_extend_angle: 140, duration_s: 2 }]
    }, p1Token);
    assert.equal(tooFew.status, 400);

    // Valid 5-rep calibration
    const calRes = await reqJson('/api/patient/baselines', 'POST', {
      exercise_id: curlEx._id,
      reps: [
        { peak_flex_angle: 40, peak_extend_angle: 140, duration_s: 2.0 },
        { peak_flex_angle: 42, peak_extend_angle: 138, duration_s: 1.8 },
        { peak_flex_angle: 38, peak_extend_angle: 142, duration_s: 2.2 },
        { peak_flex_angle: 41, peak_extend_angle: 139, duration_s: 2.0 },
        { peak_flex_angle: 39, peak_extend_angle: 141, duration_s: 2.0 }
      ]
    }, p1Token);
    assert.equal(calRes.status, 201);
    assert.equal(calRes.data.status, 'pending');
    assert.equal(calRes.data.n_reps, 5);

    // Unlinked doctor2 cannot see or approve/reject
    const d2Pending = await reqJson('/api/doctor/baselines/pending', 'GET', null, d2Token);
    assert.equal(d2Pending.status, 200);
    assert.equal(d2Pending.data.length, 0);

    const d2Approve = await reqJson(`/api/doctor/baselines/${calRes.data._id}/approve`, 'PATCH', null, d2Token);
    assert.equal(d2Approve.status, 403);

    const d2Reject = await reqJson(`/api/doctor/baselines/${calRes.data._id}/reject`, 'PATCH', { reason: 'Nope' }, d2Token);
    assert.equal(d2Reject.status, 403);

    // Linked doctor1 sees and approves
    const d1Pending = await reqJson('/api/doctor/baselines/pending', 'GET', null, d1Token);
    assert.equal(d1Pending.status, 200);
    assert.equal(d1Pending.data.length, 1);

    const d1Approve = await reqJson(`/api/doctor/baselines/${calRes.data._id}/approve`, 'PATCH', null, d1Token);
    assert.equal(d1Approve.status, 200);
    assert.equal(d1Approve.data.status, 'approved');
    assert.equal(d1Approve.data.approved_by_doctor_id, doctor1._id.toString());

    // Audit log created
    const logs = await AuditLog.find({ actor_id: doctor1._id }).lean();
    assert.ok(logs.some(l => l.action === 'APPROVE_BASELINE' && l.target_id.toString() === calRes.data._id));

    // Patient now sees approvedBaseline
    const patBaselines = await reqJson(`/api/patient/baselines?exerciseId=${curlEx._id}`, 'GET', null, p1Token);
    assert.equal(patBaselines.status, 200);
    assert.equal(patBaselines.data.approvedBaseline._id, calRes.data._id);

    // Sessions store threshold_mode (default fixed, or adaptive)
    const sFixed = await reqJson('/api/sessions', 'POST', {
      plan_id: plan1._id,
      exercise_id: curlEx._id,
      reps_completed: 10,
      form_score: 90,
      pain_rating: 2
    }, p1Token);
    assert.equal(sFixed.status, 201);
    assert.equal(sFixed.data.threshold_mode, 'fixed');

    const sAdaptive = await reqJson('/api/sessions', 'POST', {
      plan_id: plan1._id,
      exercise_id: curlEx._id,
      reps_completed: 10,
      form_score: 95,
      pain_rating: 1,
      threshold_mode: 'adaptive'
    }, p1Token);
    assert.equal(sAdaptive.status, 201);
    assert.equal(sAdaptive.data.threshold_mode, 'adaptive');
  });
});
