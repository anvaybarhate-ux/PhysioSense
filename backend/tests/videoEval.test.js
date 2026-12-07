const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../src/db/User');
const Exercise = require('../src/db/Exercise');
const VideoEvalRun = require('../src/db/VideoEvalRun');
const researchRoutes = require('../src/routes/research');
const { buildVideoEvalCsv: buildBackendCsv } = require('../export-video-eval');

async function loadFrontendModules() {
  const synthUrl = pathToFileURL(
    path.resolve(__dirname, '../../research/tests/synthetic_reps.js')
  ).href;
  const repEngineUrl = pathToFileURL(
    path.resolve(__dirname, '../../frontend/src/cv-engine/repEngine.js')
  ).href;
  const filtersUrl = pathToFileURL(
    path.resolve(__dirname, '../../frontend/src/cv-engine/filters.js')
  ).href;
  const evalUtilsUrl = pathToFileURL(
    path.resolve(__dirname, '../../frontend/src/portals/research/videoEvalUtils.js')
  ).href;

  const [synth, repEngine, filters, evalUtils] = await Promise.all([
    import(synthUrl),
    import(repEngineUrl),
    import(filtersUrl),
    import(evalUtilsUrl)
  ]);
  return { ...synth, ...repEngine, ...filters, ...evalUtils };
}

describe('Synthetic landmark generator + rep counter & hysteresis unit tests', () => {
  it('counts exact reps on clean and noisy synthetic landmark sequences with smoothing', async () => {
    const {
      generateSyntheticRepSequence,
      createRepTracker,
      calculateAngle,
      createLandmarkSmoother
    } = await loadFrontendModules();

    const config = {
      landmark_triplet: ['12', '14', '16'],
      safe_min: 30,
      safe_max: 155,
      phase_low_threshold: 55,
      phase_high_threshold: 135
    };

    // Clean 6-rep sequence
    const clean = generateSyntheticRepSequence({ targetReps: 6, noiseStdDeg: 0, dropRate: 0 });
    const cleanTracker = createRepTracker({ trackingConfig: config, thresholdMode: 'fixed', targetReps: 10 });
    for (const f of clean.frames) {
      if (f.landmarks) {
        const angle = calculateAngle(f.landmarks[12], f.landmarks[14], f.landmarks[16]);
        cleanTracker.processFrame(angle, f.timestamp_ms);
      }
    }
    assert.equal(cleanTracker.getSummary().reps, clean.expectedReps);

    // Noisy + dropped-frame 6-rep sequence with One-Euro smoother
    const noisy = generateSyntheticRepSequence({ targetReps: 6, noiseStdDeg: 4, dropRate: 0.1, seed: 99 });
    const noisyTracker = createRepTracker({ trackingConfig: config, thresholdMode: 'fixed', targetReps: 10 });
    const smoother = createLandmarkSmoother({ mode: 'one_euro' });
    for (const f of noisy.frames) {
      if (f.landmarks) {
        const smoothed = smoother.smooth(f.landmarks, f.timestamp_ms);
        const angle = calculateAngle(smoothed[12], smoothed[14], smoothed[16]);
        noisyTracker.processFrame(angle, f.timestamp_ms);
      }
    }
    assert.equal(noisyTracker.getSummary().reps, noisy.expectedReps);
  });

  it('prevents boundary chatter double-counting via hysteresis', async () => {
    const {
      generateHysteresisChatterSequence,
      createRepTracker,
      calculateAngle
    } = await loadFrontendModules();

    const config = {
      landmark_triplet: ['12', '14', '16'],
      safe_min: 30,
      safe_max: 155,
      phase_low_threshold: 45,
      phase_high_threshold: 135
    };

    const chatter = generateHysteresisChatterSequence({
      phaseLowThreshold: 45,
      chatterAmplitudeDeg: 3, // smaller than 5 deg hysteresis
      chatterSteps: 12
    });

    const tracker = createRepTracker({ trackingConfig: config, thresholdMode: 'fixed', targetReps: 10 });
    for (const f of chatter.frames) {
      const angle = calculateAngle(f.landmarks[12], f.landmarks[14], f.landmarks[16]);
      tracker.processFrame(angle, f.timestamp_ms);
    }
    assert.equal(tracker.getSummary().reps, chatter.expectedReps);
  });
});

describe('videoEvalUtils metrics and evidence CSV filtering', () => {
  it('computes rep-count accuracy, median/p95 latency, avg fps, valid landmark %, and excludes synthetic from CSV', async () => {
    const { computeRunMetrics, buildVideoEvalCsv } = await loadFrontendModules();

    const metrics = computeRunMetrics({
      latenciesMs: [10, 12, 14, 16, 100],
      totalFrames: 300,
      validLandmarkFrames: 285,
      clipDurationS: 10,
      systemRepCount: 9,
      manualRepCount: 10
    });

    assert.equal(metrics.rep_count_accuracy_pct, 90);
    assert.equal(metrics.median_latency_ms, 14);
    assert.equal(metrics.p95_latency_ms, 83.2);
    assert.equal(metrics.average_fps, 30);
    assert.equal(metrics.valid_landmark_pct, 95);

    const csv = buildVideoEvalCsv([
      { _id: '1', source: 'internet', url_or_id: 'yt-1', system_rep_count: 10, manual_rep_count: 10 },
      { _id: '2', source: 'synthetic', url_or_id: 'synth-1', system_rep_count: 6, manual_rep_count: 6 }
    ]);
    const lines = csv.trim().split('\n');
    assert.equal(lines.length, 2); // header + 1 internet row (synthetic excluded)
    assert.ok(lines[1].includes('yt-1'));
  });
});

describe('Video File Evaluation API access control and CSV export', () => {
  let mongod;
  let server;
  let baseUrl;
  let researcherToken;
  let patientToken;
  let exercise;

  before(async () => {
    process.env.JWT_SECRET = 'test-secret-video-eval';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    const app = express();
    app.use(express.json());
    app.use('/api/research', researchRoutes);

    await new Promise(resolve => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const researcher = await User.create({
      name: 'Researcher',
      email: 'res-eval@test.com',
      password_hash: 'x',
      role: 'patient',
      researcher: true
    });
    const patient = await User.create({
      name: 'Patient',
      email: 'pat-eval@test.com',
      password_hash: 'x',
      role: 'patient',
      researcher: false
    });
    exercise = await Exercise.create({
      name: 'Bicep Curl',
      body_part: 'elbow',
      source: 'library',
      status: 'approved',
      tracking_config: {
        landmark_triplet: ['12', '14', '16'],
        safe_min: 30,
        safe_max: 150,
        phase_low_threshold: 45,
        phase_high_threshold: 135
      }
    });

    researcherToken = jwt.sign({ id: researcher._id, role: 'patient', researcher: true }, process.env.JWT_SECRET);
    patientToken = jwt.sign({ id: patient._id, role: 'patient', researcher: false }, process.env.JWT_SECRET);
  });

  after(async () => {
    await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('enforces researcher access, blocks media uploads, saves derived JSON, and exports non-synthetic CSV', async () => {
    // Unauthenticated & non-researcher blocked
    const noAuth = await fetch(`${baseUrl}/api/research/video-evals`);
    assert.equal(noAuth.status, 401);

    const nonRes = await fetch(`${baseUrl}/api/research/video-evals`, {
      headers: { Authorization: `Bearer ${patientToken}` }
    });
    assert.equal(nonRes.status, 403);

    // Media upload rejected
    const badMedia = await fetch(`${baseUrl}/api/research/video-evals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${researcherToken}` },
      body: JSON.stringify({
        exercise_id: exercise._id,
        source: 'internet',
        url_or_id: 'clip-1',
        video: 'base64-not-allowed',
        system_rep_count: 5,
        manual_rep_count: 5
      })
    });
    assert.equal(badMedia.status, 400);

    // Save internet run and synthetic run
    const saveInternet = await fetch(`${baseUrl}/api/research/video-evals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${researcherToken}` },
      body: JSON.stringify({
        exercise_id: exercise._id,
        source: 'internet',
        url_or_id: 'https://example.org/curl-clip',
        license: 'CC-BY-4.0',
        clip_start_s: 2,
        clip_end_s: 14,
        system_rep_count: 9,
        manual_rep_count: 10,
        median_latency_ms: 15.2,
        p95_latency_ms: 24.1,
        average_fps: 29.8,
        valid_landmark_pct: 96.5,
        total_frames: 358,
        valid_landmark_frames: 345
      })
    });
    assert.equal(saveInternet.status, 201);
    const saved = await saveInternet.json();
    assert.equal(saved.rep_count_accuracy_pct, 90);

    const saveSynth = await fetch(`${baseUrl}/api/research/video-evals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${researcherToken}` },
      body: JSON.stringify({
        exercise_id: exercise._id,
        source: 'synthetic',
        url_or_id: 'synth-seed-42',
        clip_start_s: 0,
        clip_end_s: 10,
        system_rep_count: 5,
        manual_rep_count: 5,
        median_latency_ms: 1,
        p95_latency_ms: 2,
        average_fps: 30,
        valid_landmark_pct: 100
      })
    });
    assert.equal(saveSynth.status, 201);

    // CSV export excludes synthetic runs
    const csvRes = await fetch(`${baseUrl}/api/research/video-evals/export.csv`, {
      headers: { Authorization: `Bearer ${researcherToken}` }
    });
    assert.equal(csvRes.status, 200);
    assert.ok(csvRes.headers.get('content-type').includes('text/csv'));
    const csvText = await csvRes.text();
    const lines = csvText.trim().split('\n');
    assert.equal(lines.length, 2);
    assert.ok(lines[1].includes('https://example.org/curl-clip'));
    assert.ok(!csvText.includes('synth-seed-42'));

    // Backend export helper matches
    const allRuns = await VideoEvalRun.find().lean();
    assert.equal(allRuns.length, 2);
    const helperCsv = buildBackendCsv(allRuns);
    assert.equal(helperCsv.trim().split('\n').length, 2);
  });
});
