const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { buildRepCsv } = require('../export-research');
const User = require('../src/db/User');
const Exercise = require('../src/db/Exercise');
const researchRoutes = require('../src/routes/research');

const repEngineUrl = pathToFileURL(
  path.resolve(__dirname, '../../frontend/src/cv-engine/repEngine.js')
).href;

describe('Research recording mode access control, phase boundaries, and CSV export', () => {
  let mongod, server, baseUrl;
  let patient, researcher, admin;
  let pToken, rToken, aToken, exercise;
  let createRepTracker;

  const signToken = (user) =>
    jwt.sign({ id: user._id.toString(), role: user.role, researcher: Boolean(user.researcher) }, process.env.JWT_SECRET, { expiresIn: '1h' });

  const reqJson = async (urlPath, method, body, token) => {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json();
    return { status: res.status, data };
  };

  before(async () => {
    ({ createRepTracker } = await import(repEngineUrl));
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-research';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    const app = express();
    app.use(express.json());
    app.use('/api/research', researchRoutes);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    patient = await User.create({ name: 'Pat Res', email: 'patres@test.com', password_hash: 'x', role: 'patient', researcher: false });
    researcher = await User.create({ name: 'Res User', email: 'res@test.com', password_hash: 'x', role: 'patient', researcher: true });
    admin = await User.create({ name: 'Adm Res', email: 'admres@test.com', password_hash: 'x', role: 'admin', researcher: true });

    exercise = await Exercise.create({
      name: 'Curl Research', body_part: 'arm', source: 'library', approved_by_admin: true, status: 'approved',
      tracking_config: { landmark_triplet: ['12', '14', '16'], safe_min: 30, phase_low_threshold: 45, phase_high_threshold: 135, safe_max: 150 }
    });

    pToken = signToken(patient);
    rToken = signToken(researcher);
    aToken = signToken(admin);
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('blocks unauthenticated and non-researcher users, rejects media/no-consent, and saves + exports recordings', async () => {
    // 1. Unauthenticated -> 401
    const unauth = await reqJson('/api/research/recordings', 'GET', null, null);
    assert.equal(unauth.status, 401);

    // 2. Non-researcher patient -> 403
    const patGet = await reqJson('/api/research/recordings', 'GET', null, pToken);
    assert.equal(patGet.status, 403);
    const patPost = await reqJson('/api/research/recordings', 'POST', { subject_id: 'S01' }, pToken);
    assert.equal(patPost.status, 403);

    // 3. Reject missing consent and forbidden media keys
    const noConsent = await reqJson('/api/research/recordings', 'POST', {
      subject_id: 'S01', consent: false, exercise_id: exercise._id,
      intended_label: 'correct', viewpoint: 'front', lighting: 'normal',
      distance: 'medium', background: 'plain', occlusion: 'none'
    }, rToken);
    assert.equal(noConsent.status, 400);

    const withMedia = await reqJson('/api/research/recordings', 'POST', {
      subject_id: 'S01', consent: true, exercise_id: exercise._id,
      intended_label: 'correct', viewpoint: 'front', lighting: 'normal',
      distance: 'medium', background: 'plain', occlusion: 'none',
      video: 'base64...'
    }, rToken);
    assert.equal(withMedia.status, 400);

    // 4. Generate phase boundaries via repEngine
    const tracker = createRepTracker({ trackingConfig: exercise.tracking_config, targetReps: 2 });
    tracker.processFrame(145, 0);
    tracker.processFrame(40, 300);
    tracker.processFrame(145, 1000);
    tracker.processFrame(40, 1300);
    tracker.processFrame(145, 2000);
    const summary = tracker.getSummary();
    assert.equal(summary.repPhaseRecords.length, 2);
    assert.equal(summary.repPhaseRecords[0].phase_boundaries.start_ext_frame, 0);
    assert.equal(summary.repPhaseRecords[0].phase_boundaries.flex_enter_frame, 1);
    assert.equal(summary.repPhaseRecords[0].phase_boundaries.end_ext_frame, 2);

    // 5. Save recording as researcher
    const saveRes = await reqJson('/api/research/recordings', 'POST', {
      subject_id: 'S01',
      consent: true,
      exercise_id: exercise._id,
      intended_label: 'correct',
      viewpoint: 'front',
      lighting: 'normal',
      distance: 'medium',
      background: 'plain',
      occlusion: 'none',
      threshold_mode: 'fixed',
      frames: [
        { frame_index: 0, timestamp_ms: 0, landmarks_2d: [], world_landmarks_3d: [], visibility: 0.95, tracked_angle: 145 }
      ],
      reps: summary.repPhaseRecords
    }, rToken);
    assert.equal(saveRes.status, 201);

    // 6. Admin can list & fetch recording
    const admList = await reqJson('/api/research/recordings', 'GET', null, aToken);
    assert.equal(admList.status, 200);
    assert.equal(admList.data.length, 1);

    const admGet = await reqJson(`/api/research/recordings/${saveRes.data._id}`, 'GET', null, aToken);
    assert.equal(admGet.status, 200);

    // 7. Export CSV produces header + 1 row per rep
    const csv = buildRepCsv([admGet.data]);
    const lines = csv.trim().split('\n');
    assert.equal(lines.length, 3); // header + 2 reps
    assert.ok(lines[1].includes('S01'));
  });
});
