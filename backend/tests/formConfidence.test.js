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

const repEngineUrl = pathToFileURL(
  path.resolve(__dirname, '../../frontend/src/cv-engine/repEngine.js')
).href;

describe('Form confidence & stability calculation tests (synthetic landmarks)', () => {
  let computeFrameTripletConfidence, classifyConfidenceLevel, createConfidenceTracker, createRepTracker;

  before(async () => {
    ({
      computeFrameTripletConfidence,
      classifyConfidenceLevel,
      createConfidenceTracker,
      createRepTracker
    } = await import(repEngineUrl));
  });

  function makeTripletLandmarks(visibilities) {
    const lms = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }));
    lms[12].visibility = visibilities[0];
    lms[14].visibility = visibilities[1];
    lms[16].visibility = visibilities[2];
    return lms;
  }

  it('computes per-frame triplet confidence as minimum visibility and classifies Good / Fair / Poor', () => {
    const lms = makeTripletLandmarks([0.95, 0.88, 0.42]);
    const conf = computeFrameTripletConfidence(lms, ['12', '14', '16']);
    assert.equal(conf, 0.42);

    assert.equal(classifyConfidenceLevel(0.9, 2).level, 'Good');
    assert.equal(classifyConfidenceLevel(0.62, 4).level, 'Fair');
    const poor = classifyConfidenceLevel(0.42, 4);
    assert.equal(poor.level, 'Poor');
    assert.ok(poor.tip.includes('Step back'));
  });

  it('computes session confidence and stability, and flags low_confidence reps on poor-visibility synthetic sequence', () => {
    const cfg = {
      landmark_triplet: ['12', '14', '16'],
      safe_min: 30,
      safe_max: 150,
      phase_low_threshold: 45,
      phase_high_threshold: 135
    };

    // Sequence 1: High visibility, low jitter -> confidence=1, high stability, low_confidence=false
    const goodTracker = createRepTracker({ trackingConfig: cfg, targetReps: 2 });
    const goodFrames = [
      { ang: 145, raw: 146, vis: [0.95, 0.92, 0.9], t: 0 },
      { ang: 40, raw: 41, vis: [0.95, 0.92, 0.9], t: 400 },
      { ang: 145, raw: 145, vis: [0.95, 0.92, 0.9], t: 1000 }
    ];
    for (const f of goodFrames) {
      const fc = computeFrameTripletConfidence(makeTripletLandmarks(f.vis), cfg.landmark_triplet);
      goodTracker.processFrame(f.ang, f.t, null, { frameConfidence: fc, rawAngle: f.raw });
    }
    const goodSummary = goodTracker.getSummary();
    assert.equal(goodSummary.confidenceMetrics.confidence, 1);
    assert.ok(goodSummary.confidenceMetrics.stability >= 0.95);
    assert.equal(goodSummary.confidenceMetrics.low_confidence, false);
    assert.equal(goodSummary.landmarkSummary[0].low_confidence, false);

    // Sequence 2: Poor visibility (0.45) + high jitter (10 deg diff) -> low_confidence=true, lower stability
    const poorTracker = createRepTracker({ trackingConfig: cfg, targetReps: 2 });
    const poorFrames = [
      { ang: 145, raw: 155, vis: [0.9, 0.45, 0.9], t: 0 },
      { ang: 40, raw: 50, vis: [0.9, 0.45, 0.9], t: 400 },
      { ang: 145, raw: 135, vis: [0.9, 0.45, 0.9], t: 1000 }
    ];
    for (const f of poorFrames) {
      const fc = computeFrameTripletConfidence(makeTripletLandmarks(f.vis), cfg.landmark_triplet);
      poorTracker.processFrame(f.ang, f.t, null, { frameConfidence: fc, rawAngle: f.raw });
    }
    const poorSummary = poorTracker.getSummary();
    assert.equal(poorSummary.confidenceMetrics.confidence, 0);
    assert.equal(poorSummary.confidenceMetrics.stability, 0.5); // 1 - 10/20 = 0.5
    assert.equal(poorSummary.confidenceMetrics.low_confidence, true);
    assert.equal(poorSummary.landmarkSummary[0].low_confidence, true);
  });

  it('createConfidenceTracker accurately tracks mixed-visibility fraction', () => {
    const ct = createConfidenceTracker({ visibilityThreshold: 0.65 });
    ct.recordFrame({ frameConfidence: 0.9, rawAngle: 100, smoothedAngle: 100 });
    ct.recordFrame({ frameConfidence: 0.8, rawAngle: 100, smoothedAngle: 100 });
    ct.recordFrame({ frameConfidence: 0.5, rawAngle: 100, smoothedAngle: 100 });
    ct.recordFrame({ frameConfidence: 0.4, rawAngle: 100, smoothedAngle: 100 });
    const m = ct.getMetrics();
    assert.equal(m.confidence, 0.5);
    assert.equal(m.low_confidence, true);
  });
});

describe('Session confidence & stability persistence', () => {
  let mongod, server, baseUrl;
  let doctor, patient, pToken, exercise, plan;

  const signToken = (user) =>
    jwt.sign({ id: user._id.toString(), role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' });

  before(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-conf';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    const app = express();
    app.use(express.json());
    app.use('/api/sessions', sessionRoutes);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    doctor = await User.create({ name: 'Doc C', email: 'docc@test.com', password_hash: 'x', role: 'doctor', is_verified: true });
    patient = await User.create({ name: 'Pat C', email: 'patc@test.com', password_hash: 'x', role: 'patient', is_verified: true });
    exercise = await Exercise.create({
      name: 'Curl C',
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
    pToken = signToken(patient);
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('stores confidence, stability, and low_confidence on Session and rejects out-of-range values', async () => {
    const bad = await fetch(`${baseUrl}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${pToken}` },
      body: JSON.stringify({
        plan_id: plan._id,
        exercise_id: exercise._id,
        reps_completed: 5,
        form_score: 100,
        pain_rating: 1,
        confidence: 1.5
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
        form_score: 80,
        pain_rating: 2,
        confidence: 0.45,
        stability: 0.72,
        landmark_summary: [{ rep_number: 1, peak_flex_angle: 40, peak_extend_angle: 145, was_safe: true, low_confidence: true }]
      })
    });
    assert.equal(ok.status, 201);
    const saved = await ok.json();
    assert.equal(saved.confidence, 0.45);
    assert.equal(saved.stability, 0.72);
    assert.equal(saved.low_confidence, true);
  });
});
