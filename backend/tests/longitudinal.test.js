const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const {
  linearRegressionSlope,
  analyzeLongitudinalTrends
} = require('../src/utils/longitudinal');
const User = require('../src/db/User');
const Plan = require('../src/db/Plan');
const Exercise = require('../src/db/Exercise');
const Session = require('../src/db/Session');
const Alert = require('../src/db/Alert');
const AuditLog = require('../src/db/AuditLog');

const doctorRoutes = require('../src/routes/doctor');
const sessionRoutes = require('../src/routes/sessions');
const adminRoutes = require('../src/routes/admin');

describe('Longitudinal linear regression & trend flag unit tests', () => {
  it('computes exact linear regression slopes', () => {
    assert.equal(linearRegressionSlope([10, 20, 30, 40, 50]), 10);
    assert.equal(linearRegressionSlope([50, 40, 30, 20, 10]), -10);
    assert.equal(linearRegressionSlope([40, 40, 40, 40, 40]), 0);
  });

  it('flags insufficient_data when fewer than N sessions exist', () => {
    const res = analyzeLongitudinalTrends(
      [
        { rom_deg: 60, form_score: 70, pain_rating: 4 },
        { rom_deg: 70, form_score: 80, pain_rating: 3 }
      ],
      { windowSize: 5 }
    );
    assert.equal(res.flag, 'insufficient_data');
    assert.equal(res.numbers.sessions_available, 2);
    assert.ok(res.disclaimer.includes('not a clinical diagnosis'));
  });

  it('flags improving, divergence, and plateau with underlying numbers', () => {
    const improving = analyzeLongitudinalTrends([
      { rom_deg: 60, form_score: 70, pain_rating: 5 },
      { rom_deg: 70, form_score: 75, pain_rating: 4 },
      { rom_deg: 80, form_score: 80, pain_rating: 4 },
      { rom_deg: 90, form_score: 85, pain_rating: 3 },
      { rom_deg: 100, form_score: 90, pain_rating: 2 }
    ]);
    assert.equal(improving.flag, 'improving');
    assert.equal(improving.numbers.rom_slope, 10);
    assert.ok(improving.numbers.pain_slope < 0);

    const divergence = analyzeLongitudinalTrends([
      { rom_deg: 100, form_score: 90, pain_rating: 2 },
      { rom_deg: 90, form_score: 85, pain_rating: 3 },
      { rom_deg: 80, form_score: 78, pain_rating: 4 },
      { rom_deg: 70, form_score: 70, pain_rating: 5 },
      { rom_deg: 60, form_score: 62, pain_rating: 6 }
    ]);
    assert.equal(divergence.flag, 'divergence');
    assert.equal(divergence.numbers.rom_slope, -10);
    assert.equal(divergence.numbers.pain_slope, 1);

    const plateau = analyzeLongitudinalTrends([
      { rom_deg: 80, form_score: 85, pain_rating: 3 },
      { rom_deg: 80, form_score: 85, pain_rating: 3 },
      { rom_deg: 80, form_score: 85, pain_rating: 3 },
      { rom_deg: 80, form_score: 85, pain_rating: 3 },
      { rom_deg: 80, form_score: 85, pain_rating: 3 }
    ]);
    assert.equal(plateau.flag, 'plateau');
    assert.equal(plateau.numbers.rom_slope, 0);
  });
});

describe('Longitudinal endpoint, divergence alerts, and synthetic exclusion', () => {
  let mongod, server, baseUrl;
  let doctor1, doctor2, patient, synthPatient, admin;
  let d1Token, d2Token, pToken, aToken;
  let exercise, plan;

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
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-longitudinal';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    const app = express();
    app.use(express.json());
    app.use('/api/doctor', doctorRoutes);
    app.use('/api/sessions', sessionRoutes);
    app.use('/api/admin', adminRoutes);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    doctor1 = await User.create({ name: 'Doc L1', email: 'docl1@test.com', password_hash: 'x', role: 'doctor', is_verified: true });
    doctor2 = await User.create({ name: 'Doc L2', email: 'docl2@test.com', password_hash: 'x', role: 'doctor', is_verified: true });
    patient = await User.create({ name: 'Pat L', email: 'patl@test.com', password_hash: 'x', role: 'patient', is_verified: true });
    synthPatient = await User.create({ name: 'Synth Pat', email: 'synth@test.com', password_hash: 'x', role: 'patient', is_verified: true, synthetic: true });
    admin = await User.create({ name: 'Admin L', email: 'adminl@test.com', password_hash: 'x', role: 'admin', is_verified: true });

    exercise = await Exercise.create({
      name: 'Curl L', body_part: 'arm', source: 'library', approved_by_admin: true, status: 'approved',
      tracking_config: { landmark_triplet: ['12', '14', '16'], safe_min: 30, phase_low_threshold: 45, phase_high_threshold: 135, safe_max: 150 }
    });

    plan = await Plan.create({
      patient_id: patient._id,
      doctor_id: doctor1._id,
      items: [{ exercise_id: exercise._id, sets: 3, reps: 10, frequency: 'daily' }],
      active: true
    });

    // Synthetic plan + session + alert (must NEVER appear in standard endpoints/stats)
    const synthPlan = await Plan.create({
      patient_id: synthPatient._id,
      doctor_id: doctor1._id,
      items: [{ exercise_id: exercise._id, sets: 3, reps: 10, frequency: 'daily' }],
      active: true,
      synthetic: true
    });
    await Session.create({
      patient_id: synthPatient._id, plan_id: synthPlan._id, exercise_id: exercise._id,
      reps_completed: 10, form_score: 90, pain_rating: 2, synthetic: true
    });
    await Alert.create({
      patient_id: synthPatient._id, doctor_id: doctor1._id, exercise_id: exercise._id,
      type: 'divergence', details: { flag: 'divergence' }, synthetic: true
    });

    d1Token = signToken(doctor1);
    d2Token = signToken(doctor2);
    pToken = signToken(patient);
    aToken = signToken(admin);
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('enforces doctor ownership, creates divergence alert on 5th session, acknowledges alert, and excludes synthetic records', async () => {
    // 1. Unlinked doctor gets 403 on longitudinal
    const unlinked = await reqJson(`/api/doctor/patients/${patient._id}/longitudinal`, 'GET', null, d2Token);
    assert.equal(unlinked.status, 403);

    // 2. Submit 5 diverging sessions (ROM shrinking 105 -> 55, Pain rising 2 -> 6)
    const points = [
      { flex: 40, ext: 145, form: 90, pain: 2 },
      { flex: 50, ext: 140, form: 84, pain: 3 },
      { flex: 60, ext: 135, form: 78, pain: 4 },
      { flex: 70, ext: 130, form: 70, pain: 5 },
      { flex: 80, ext: 125, form: 62, pain: 6 }
    ];
    for (const pt of points) {
      const sRes = await reqJson('/api/sessions', 'POST', {
        plan_id: plan._id,
        exercise_id: exercise._id,
        reps_completed: 10,
        form_score: pt.form,
        pain_rating: pt.pain,
        landmark_summary: [{ rep_number: 1, peak_flex_angle: pt.flex, peak_extend_angle: pt.ext, was_safe: true }]
      }, pToken);
      assert.equal(sRes.status, 201);
    }

    // 3. Longitudinal endpoint returns 5-point series and divergence flag
    const longRes = await reqJson(`/api/doctor/patients/${patient._id}/longitudinal`, 'GET', null, d1Token);
    assert.equal(longRes.status, 200);
    assert.equal(longRes.data.exercises.length, 1);
    assert.equal(longRes.data.exercises[0].series.length, 5);
    assert.equal(longRes.data.exercises[0].analysis.flag, 'divergence');

    // 4. Open alerts include ONLY real divergence alert (not synthetic alert!)
    const alertsRes = await reqJson('/api/doctor/alerts', 'GET', null, d1Token);
    assert.equal(alertsRes.status, 200);
    assert.equal(alertsRes.data.length, 1);
    const alertId = alertsRes.data[0]._id;

    // 5. Acknowledge alert -> resolved + audit log
    const ackRes = await reqJson(`/api/doctor/alerts/${alertId}/acknowledge`, 'PATCH', null, d1Token);
    assert.equal(ackRes.status, 200);
    assert.equal(ackRes.data.resolved, true);

    const afterAck = await reqJson('/api/doctor/alerts', 'GET', null, d1Token);
    assert.equal(afterAck.data.length, 0);

    const logs = await AuditLog.find({ actor_id: doctor1._id, action: 'ACKNOWLEDGE_ALERT' }).lean();
    assert.equal(logs.length, 1);

    // 6. Synthetic patient/sessions excluded from doctor lists and admin stats
    const allPats = await reqJson('/api/doctor/patients/all', 'GET', null, d1Token);
    assert.equal(allPats.data.some(p => p._id === synthPatient._id.toString()), false);

    const stats = await reqJson('/api/admin/stats', 'GET', null, aToken);
    assert.equal(stats.data.patients, 1); // Only real patient, not synthPatient
    assert.equal(stats.data.sessionsThisWeek, 5); // Only 5 real sessions, not synthetic session
  });
});
