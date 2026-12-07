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
const PatientBaseline = require('../src/db/PatientBaseline');
const sessionRoutes = require('../src/routes/sessions');
const doctorRoutes = require('../src/routes/doctor');

const filtersUrl = pathToFileURL(
  path.resolve(__dirname, '../../frontend/src/cv-engine/filters.js')
).href;
const repEngineUrl = pathToFileURL(
  path.resolve(__dirname, '../../frontend/src/cv-engine/repEngine.js')
).href;

describe('Tracking robustness: One-Euro vs EMA filter benchmark, framing gate, min_rep_duration_ms, 3D angle', () => {
  let createLandmarkSmoother;
  let createRepTracker, checkFrameUsability, calculateAngle, calculateAngle3D, resolveMinRepDurationMs;

  before(async () => {
    ({ createLandmarkSmoother } = await import(filtersUrl));
    ({
      createRepTracker,
      checkFrameUsability,
      calculateAngle,
      calculateAngle3D,
      resolveMinRepDurationMs
    } = await import(repEngineUrl));
  });

  // Helper: convert angle (deg) at elbow (0.5, 0.5) to synthetic 2D landmarks
  function angleToLandmarks(angleDeg, xOffset = 0, vis = 0.95) {
    const rad = (angleDeg * Math.PI) / 180;
    const lms = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }));
    lms[12] = { x: 0.5, y: 0.3, z: 0, visibility: vis }; // right shoulder
    lms[14] = { x: 0.5, y: 0.5, z: 0, visibility: vis }; // right elbow
    lms[16] = {
      x: 0.5 + 0.2 * Math.sin(rad) + xOffset,
      y: 0.5 - 0.2 * Math.cos(rad),
      z: 0,
      visibility: vis
    }; // right wrist
    return lms;
  }

  function deterministicNoise(i, amp) {
    return Math.sin(i * 1.7) * amp;
  }

  function runFilterBenchmark(mode, sequence) {
    const smoother = createLandmarkSmoother({ mode, emaAlpha: 0.4, minCutoff: 1.5, beta: 5.0, dCutoff: 1.0 });
    const cfg = {
      landmark_triplet: ['12', '14', '16'],
      safe_min: 30,
      safe_max: 150,
      phase_low_threshold: 45,
      phase_high_threshold: 135,
      min_rep_duration_ms: 250
    };
    const tracker = createRepTracker({ trackingConfig: cfg, targetReps: 50 });

    let minAngle = Infinity;
    let maxAngle = -Infinity;

    for (const frame of sequence) {
      const smoothed = smoother.smooth(frame.lms, frame.t);
      const ang = calculateAngle(smoothed[12], smoothed[14], smoothed[16]);
      if (ang < minAngle) minAngle = ang;
      if (ang > maxAngle) maxAngle = ang;
      tracker.processFrame(ang, frame.t);
    }

    return {
      amplitude: maxAngle - minAngle,
      reps: tracker.getSummary().reps
    };
  }

  it('benchmarks EMA vs One-Euro on fast reps (~0.4s), slow reps (~3.0s), and noisy still sequence', () => {
    const fps = 30;
    const dt = 1000 / fps; // 33.33ms

    // 1. Fast reps: 5 reps at 0.4s/rep (12 frames/rep), oscillating 40..140 deg (true amp = 100) + ±2 deg noise
    const fastSeq = [];
    for (let i = 0; i < 65; i++) {
      const t = i * dt;
      const phase = ((t / 400) % 1) * 2 * Math.PI;
      const baseAngle = 90 + 50 * Math.cos(phase); // 140 -> 40 -> 140
      const noisyAngle = baseAngle + deterministicNoise(i, 2);
      fastSeq.push({ t, lms: angleToLandmarks(noisyAngle) });
    }

    // 2. Slow reps: 3 reps at 3.0s/rep (90 frames/rep), oscillating 40..140 deg + ±2 deg noise
    const slowSeq = [];
    for (let i = 0; i < 275; i++) {
      const t = i * dt;
      const phase = ((t / 3000) % 1) * 2 * Math.PI;
      const baseAngle = 90 + 50 * Math.cos(phase);
      const noisyAngle = baseAngle + deterministicNoise(i, 2);
      slowSeq.push({ t, lms: angleToLandmarks(noisyAngle) });
    }

    // 3. Noisy still sequence: constant 140 deg + ±3 deg noise for 3 seconds
    const stillSeq = [];
    for (let i = 0; i < 90; i++) {
      const t = i * dt;
      const noisyAngle = 140 + deterministicNoise(i, 3);
      stillSeq.push({ t, lms: angleToLandmarks(noisyAngle) });
    }

    const emaFast = runFilterBenchmark('ema', fastSeq);
    const oeFast = runFilterBenchmark('one_euro', fastSeq);
    const emaSlow = runFilterBenchmark('ema', slowSeq);
    const oeSlow = runFilterBenchmark('one_euro', slowSeq);
    const emaStill = runFilterBenchmark('ema', stillSeq);
    const oeStill = runFilterBenchmark('one_euro', stillSeq);

    const emaFastRetention = Number(((emaFast.amplitude / 100) * 100).toFixed(1));
    const oeFastRetention = Number(((oeFast.amplitude / 100) * 100).toFixed(1));
    const emaSlowRetention = Number(((emaSlow.amplitude / 100) * 100).toFixed(1));
    const oeSlowRetention = Number(((oeSlow.amplitude / 100) * 100).toFixed(1));

    console.log(
      `[Filter Benchmark] Fast (0.4s/rep): EMA retention=${emaFastRetention}% (reps=${emaFast.reps}) | One-Euro retention=${oeFastRetention}% (reps=${oeFast.reps})`
    );
    console.log(
      `[Filter Benchmark] Slow (3.0s/rep): EMA retention=${emaSlowRetention}% (reps=${emaSlow.reps}) | One-Euro retention=${oeSlowRetention}% (reps=${oeSlow.reps})`
    );
    console.log(
      `[Filter Benchmark] Still (noise):  EMA false_reps=${emaStill.reps} | One-Euro false_reps=${oeStill.reps}`
    );

    assert.equal(emaStill.reps, 0);
    assert.equal(oeStill.reps, 0);
    assert.equal(emaSlow.reps, 3);
    assert.equal(oeSlow.reps, 3);
  });

  it('resolves min_rep_duration_ms from tracking_config and takes larger injuryProfile override', () => {
    assert.equal(resolveMinRepDurationMs({}), 350);
    assert.equal(resolveMinRepDurationMs({ min_rep_duration_ms: 500 }), 500);
    assert.equal(resolveMinRepDurationMs({ min_rep_duration_ms: 500 }, { min_rep_duration_ms: 800 }), 800);
    assert.equal(resolveMinRepDurationMs({ min_rep_duration_ms: 900 }, { min_rep_duration_ms: 600 }), 900);
  });

  it('framing gate detects out-of-frame wrist, aborts rep in progress, and resumes cleanly', () => {
    const cfg = {
      landmark_triplet: ['12', '14', '16'],
      safe_min: 30,
      safe_max: 150,
      phase_low_threshold: 45,
      phase_high_threshold: 135
    };

    // Check usability helper
    const outOfFrameLms = angleToLandmarks(90, 0.5, 0.95); // wrist x > 0.95
    const check = checkFrameUsability(outOfFrameLms, cfg);
    assert.equal(check.usable, false);
    assert.ok(check.missingJoints.includes('right wrist'));

    const tracker = createRepTracker({ trackingConfig: cfg, targetReps: 5 });

    // Start rep 1 -> FLEXED -> wrist leaves frame mid-rep (null) -> returns at 145 -> must NOT count partial rep!
    tracker.processFrame(145, 0);
    tracker.processFrame(40, 300);
    const aborted = tracker.processFrame(null, 600);
    assert.equal(aborted.aborted, true);
    assert.equal(aborted.repState, 'START');
    tracker.processFrame(145, 900);
    assert.equal(tracker.getSummary().reps, 0);

    // Fresh rep after returning to frame -> counts cleanly
    tracker.processFrame(145, 1100);
    tracker.processFrame(40, 1400);
    tracker.processFrame(145, 2000);
    assert.equal(tracker.getSummary().reps, 1);
  });

  it('computes 3D angle accurately on known vectors', () => {
    // 90 degrees
    assert.ok(Math.abs(calculateAngle3D({ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }) - 90) < 1e-6);
    // 180 degrees
    assert.ok(Math.abs(calculateAngle3D({ x: -1, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }) - 180) < 1e-6);
    // 60 degrees
    assert.ok(Math.abs(calculateAngle3D({ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0.5, y: Math.sqrt(3) / 2, z: 0 }) - 60) < 1e-6);
  });
});

describe('angle_space persistence and mixed-space doctor trends data', () => {
  let mongod, server, baseUrl;
  let doctor, patient, dToken, pToken, exercise, plan;

  const signToken = (user) =>
    jwt.sign({ id: user._id.toString(), role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' });

  before(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-robustness';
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

    doctor = await User.create({ name: 'Doc R', email: 'docr@test.com', password_hash: 'x', role: 'doctor', is_verified: true });
    patient = await User.create({ name: 'Pat R', email: 'patr@test.com', password_hash: 'x', role: 'patient', is_verified: true });
    exercise = await Exercise.create({
      name: 'Curl R',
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
    await PatientBaseline.create({
      patient_id: patient._id,
      exercise_id: exercise._id,
      n_reps: 5,
      rom_min: 40,
      rom_max: 140,
      rom_mean: 100,
      rom_sd: 2,
      mean_velocity: 50,
      mean_rep_duration_s: 2,
      consistency_cv: 0.02,
      angle_space: '2d',
      status: 'approved',
      approved_by_doctor_id: doctor._id
    });

    dToken = signToken(doctor);
    pToken = signToken(patient);
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('stores angle_space on Session, rejects invalid values, and returns approvedBaselines in trends', async () => {
    const bad = await fetch(`${baseUrl}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${pToken}` },
      body: JSON.stringify({
        plan_id: plan._id,
        exercise_id: exercise._id,
        reps_completed: 5,
        form_score: 100,
        pain_rating: 1,
        angle_space: '4d'
      })
    });
    assert.equal(bad.status, 400);

    const ok = await fetch(`${baseUrl}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${pToken}` },
      body: JSON.stringify({
        plan_id: plan._id,
        exercise_id: exercise._id,
        reps_completed: 5,
        form_score: 100,
        pain_rating: 1,
        angle_space: '3d'
      })
    });
    assert.equal(ok.status, 201);
    const saved = await ok.json();
    assert.equal(saved.angle_space, '3d');

    const trendsRes = await fetch(`${baseUrl}/api/doctor/patients/${patient._id}/trends`, {
      headers: { Authorization: `Bearer ${dToken}` }
    });
    const trends = await trendsRes.json();
    assert.equal(trends.approvedBaselines[0].angle_space, '2d');
    assert.equal(trends.sessions[0].angle_space, '3d');
  });
});
