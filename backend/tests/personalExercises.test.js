const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { validateTrackingConfig, JOINT_PRESETS } = require('../src/utils/trackingConfig');
const User = require('../src/db/User');
const Plan = require('../src/db/Plan');
const Exercise = require('../src/db/Exercise');
const AuditLog = require('../src/db/AuditLog');
const doctorRoutes = require('../src/routes/doctor');
const exerciseRoutes = require('../src/routes/exercises');
const patientRoutes = require('../src/routes/patient');

describe('validateTrackingConfig unit tests', () => {
  it('accepts valid landmark_triplet and min < low < high < max', () => {
    const res = validateTrackingConfig({
      landmark_triplet: [12, 14, 16],
      safe_min: 30,
      phase_low_threshold: 45,
      phase_high_threshold: 135,
      safe_max: 150
    });
    assert.equal(res.valid, true);
    assert.deepEqual(res.config.landmark_triplet, ['12', '14', '16']);
  });

  it('maps joint_preset + side (left vs right) to distinct landmark_triplet indices', () => {
    for (const [preset, sides] of Object.entries(JOINT_PRESETS)) {
      const leftRes = validateTrackingConfig({
        joint_preset: preset,
        side: 'left',
        safe_min: 20,
        phase_low_threshold: 40,
        phase_high_threshold: 120,
        safe_max: 160
      });
      const rightRes = validateTrackingConfig({
        joint_preset: preset,
        side: 'right',
        safe_min: 20,
        phase_low_threshold: 40,
        phase_high_threshold: 120,
        safe_max: 160
      });
      assert.equal(leftRes.valid, true);
      assert.equal(rightRes.valid, true);
      assert.deepEqual(leftRes.config.landmark_triplet, sides.left.map(String));
      assert.deepEqual(rightRes.config.landmark_triplet, sides.right.map(String));
      assert.notDeepEqual(leftRes.config.landmark_triplet, rightRes.config.landmark_triplet);
    }

    const badSide = validateTrackingConfig({
      joint_preset: 'elbow',
      side: 'center',
      safe_min: 20,
      phase_low_threshold: 40,
      phase_high_threshold: 120,
      safe_max: 160
    });
    assert.equal(badSide.valid, false);
  });

  it('rejects missing tracking_config', () => {
    const res = validateTrackingConfig(null);
    assert.equal(res.valid, false);
  });

  it('rejects invalid landmark_triplet length or out-of-range index', () => {
    assert.equal(validateTrackingConfig({
      landmark_triplet: [12, 14],
      safe_min: 30, phase_low_threshold: 45, phase_high_threshold: 135, safe_max: 150
    }).valid, false);

    assert.equal(validateTrackingConfig({
      landmark_triplet: [12, 14, 99],
      safe_min: 30, phase_low_threshold: 45, phase_high_threshold: 135, safe_max: 150
    }).valid, false);
  });

  it('rejects inconsistent angle thresholds (violating min < low < high < max)', () => {
    assert.equal(validateTrackingConfig({
      landmark_triplet: [12, 14, 16],
      safe_min: 50,
      phase_low_threshold: 45,
      phase_high_threshold: 135,
      safe_max: 150
    }).valid, false);

    assert.equal(validateTrackingConfig({
      landmark_triplet: [12, 14, 16],
      safe_min: 30,
      phase_low_threshold: 140,
      phase_high_threshold: 135,
      safe_max: 150
    }).valid, false);

    assert.equal(validateTrackingConfig({
      landmark_triplet: [12, 14, 16],
      safe_min: 30,
      phase_low_threshold: 45,
      phase_high_threshold: 155,
      safe_max: 150
    }).valid, false);
  });

  it('rejects angles outside 0..180', () => {
    assert.equal(validateTrackingConfig({
      landmark_triplet: [12, 14, 16],
      safe_min: -5, phase_low_threshold: 45, phase_high_threshold: 135, safe_max: 150
    }).valid, false);

    assert.equal(validateTrackingConfig({
      landmark_triplet: [12, 14, 16],
      safe_min: 30, phase_low_threshold: 45, phase_high_threshold: 135, safe_max: 190
    }).valid, false);
  });
});

describe('Pending / Approve / Reject personal exercises endpoints', () => {
  let mongod;
  let server;
  let baseUrl;
  let doctor1, doctor2, patient1, patient2;
  let d1Token, d2Token, p1Token;

  const signToken = (user) =>
    jwt.sign({ id: user._id.toString(), role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' });

  const reqJson = async (path, method, body, token) => {
    const res = await fetch(`${baseUrl}${path}`, {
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
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-day1';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    const app = express();
    app.use(express.json());
    app.use('/api/doctor', doctorRoutes);
    app.use('/api/exercises', exerciseRoutes);
    app.use('/api/patient', patientRoutes);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    doctor1 = await User.create({ name: 'Doc 1', email: 'doc1@test.com', password_hash: 'x', role: 'doctor', is_verified: true });
    doctor2 = await User.create({ name: 'Doc 2', email: 'doc2@test.com', password_hash: 'x', role: 'doctor', is_verified: true });
    patient1 = await User.create({ name: 'Pat 1', email: 'pat1@test.com', password_hash: 'x', role: 'patient', is_verified: true });
    patient2 = await User.create({ name: 'Pat 2', email: 'pat2@test.com', password_hash: 'x', role: 'patient', is_verified: true });

    const libEx = await Exercise.create({
      name: 'Library Curl',
      body_part: 'arm',
      source: 'library',
      approved_by_admin: true,
      status: 'approved',
      tracking_config: {
        landmark_triplet: ['12', '14', '16'],
        safe_min: 30, phase_low_threshold: 45, phase_high_threshold: 135, safe_max: 150
      }
    });

    // Link doctor1 <-> patient1 and doctor1 <-> patient2 via active plans
    await Plan.create({
      patient_id: patient1._id,
      doctor_id: doctor1._id,
      items: [{ exercise_id: libEx._id, sets: 3, reps: 10, frequency: 'daily' }],
      active: true
    });
    await Plan.create({
      patient_id: patient2._id,
      doctor_id: doctor1._id,
      items: [{ exercise_id: libEx._id, sets: 3, reps: 10, frequency: 'daily' }],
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

  it('scopes pending exercises to linked doctor, validates tracking_config, scopes approved personal exercise to submitting patient, and audit-logs approve/reject', async () => {
    // 1. Patient 1 submits two personal exercises
    const sub1 = await reqJson('/api/exercises/personal', 'POST', {
      name: 'Pat1 Wall Slide',
      body_part: 'shoulder',
      instructions: 'Slide arm up wall'
    }, p1Token);
    assert.equal(sub1.status, 201);
    assert.equal(sub1.data.status, 'pending');

    const sub2 = await reqJson('/api/exercises/personal', 'POST', {
      name: 'Pat1 Unwanted Stretch',
      body_part: 'hip',
      instructions: 'Stretch'
    }, p1Token);
    assert.equal(sub2.status, 201);

    // 2. Unlinked doctor2 sees 0 pending and gets 403 on approve
    const d2Pending = await reqJson('/api/doctor/exercises/pending', 'GET', null, d2Token);
    assert.equal(d2Pending.status, 200);
    assert.equal(d2Pending.data.length, 0);

    const d2Approve = await reqJson(`/api/doctor/exercises/${sub1.data._id}/approve`, 'PATCH', {
      tracking_config: {
        landmark_triplet: [24, 12, 14],
        safe_min: 20, phase_low_threshold: 40, phase_high_threshold: 140, safe_max: 170
      }
    }, d2Token);
    assert.equal(d2Approve.status, 403);

    // 3. Linked doctor1 sees both pending exercises
    const d1Pending = await reqJson('/api/doctor/exercises/pending', 'GET', null, d1Token);
    assert.equal(d1Pending.status, 200);
    assert.equal(d1Pending.data.length, 2);

    // 4. Approve rejected when tracking_config is missing or inconsistent
    const badMissing = await reqJson(`/api/doctor/exercises/${sub1.data._id}/approve`, 'PATCH', {}, d1Token);
    assert.equal(badMissing.status, 400);

    const badOrder = await reqJson(`/api/doctor/exercises/${sub1.data._id}/approve`, 'PATCH', {
      tracking_config: {
        landmark_triplet: [24, 12, 14],
        safe_min: 50, phase_low_threshold: 40, phase_high_threshold: 140, safe_max: 170
      }
    }, d1Token);
    assert.equal(badOrder.status, 400);

    // 5. Approve succeeds with valid tracking_config + optional demo_video_url
    const okApprove = await reqJson(`/api/doctor/exercises/${sub1.data._id}/approve`, 'PATCH', {
      tracking_config: {
        landmark_triplet: [24, 12, 14],
        safe_min: 20, phase_low_threshold: 40, phase_high_threshold: 140, safe_max: 170
      },
      demo_video_url: 'https://example.com/wall-slide.mp4'
    }, d1Token);
    assert.equal(okApprove.status, 200);
    assert.equal(okApprove.data.status, 'approved');
    assert.equal(okApprove.data.demo_video_url, 'https://example.com/wall-slide.mp4');

    // 6. Approved personal exercise is NOT in shared library or patient2's list, ONLY patient1's
    const shared = await reqJson('/api/exercises/approved', 'GET', null, d1Token);
    assert.equal(shared.data.some(e => e._id === sub1.data._id), false);

    const forP2 = await reqJson(`/api/exercises/approved?patientId=${patient2._id}`, 'GET', null, d1Token);
    assert.equal(forP2.data.some(e => e._id === sub1.data._id), false);

    const forP1 = await reqJson(`/api/exercises/approved?patientId=${patient1._id}`, 'GET', null, d1Token);
    assert.equal(forP1.data.some(e => e._id === sub1.data._id), true);

    // 7. Assigning patient1's personal exercise to patient2 is blocked (403)
    const crossAssign = await reqJson(`/api/doctor/patients/${patient2._id}/plan`, 'POST', {
      items: [{ exercise_id: sub1.data._id, sets: 2, reps: 8, frequency: 'daily' }]
    }, d1Token);
    assert.equal(crossAssign.status, 403);

    // 8. Reject requires reason, updates status, and writes audit log
    const badReject = await reqJson(`/api/doctor/exercises/${sub2.data._id}/reject`, 'PATCH', { reason: '' }, d1Token);
    assert.equal(badReject.status, 400);

    const okReject = await reqJson(`/api/doctor/exercises/${sub2.data._id}/reject`, 'PATCH', {
      reason: 'Not suitable for current recovery stage'
    }, d1Token);
    assert.equal(okReject.status, 200);
    assert.equal(okReject.data.status, 'rejected');

    const logs = await AuditLog.find({ actor_id: doctor1._id }).lean();
    assert.ok(logs.some(l => l.action === 'APPROVE_PERSONAL_EXERCISE' && l.target_id.toString() === sub1.data._id));
    assert.ok(logs.some(l => l.action === 'REJECT_PERSONAL_EXERCISE' && l.target_id.toString() === sub2.data._id));
  });

  it('carries side-aware preset landmark_triplet from approved personal exercise into GET /api/patient/plan', async () => {
    const subLeft = await reqJson('/api/exercises/personal', 'POST', {
      name: 'Left Knee Extension',
      body_part: 'leg',
      instructions: 'Extend left knee'
    }, p1Token);
    assert.equal(subLeft.status, 201);

    const approvedLeft = await reqJson(`/api/doctor/exercises/${subLeft.data._id}/approve`, 'PATCH', {
      tracking_config: {
        joint_preset: 'knee',
        side: 'left',
        safe_min: 70,
        phase_low_threshold: 95,
        phase_high_threshold: 160,
        safe_max: 175
      }
    }, d1Token);
    assert.equal(approvedLeft.status, 200);
    assert.deepEqual(approvedLeft.data.tracking_config.landmark_triplet, ['23', '25', '27']);

    const assignRes = await reqJson(`/api/doctor/patients/${patient1._id}/plan`, 'POST', {
      items: [{ exercise_id: subLeft.data._id, sets: 3, reps: 12, frequency: 'daily' }]
    }, d1Token);
    assert.equal(assignRes.status, 201);

    const planRes = await reqJson('/api/patient/plan', 'GET', null, p1Token);
    assert.equal(planRes.status, 200);
    assert.equal(planRes.data.items.length, 1);
    assert.equal(planRes.data.items[0].exercise_id._id, subLeft.data._id);
    assert.deepEqual(planRes.data.items[0].exercise_id.tracking_config.landmark_triplet, ['23', '25', '27']);
  });
});
