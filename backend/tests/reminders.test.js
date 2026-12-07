const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { isExerciseMissed, runMissedSessionReminders } = require('../src/scheduling/reminders');
const User = require('../src/db/User');
const Plan = require('../src/db/Plan');
const Exercise = require('../src/db/Exercise');
const Notification = require('../src/db/Notification');
const notificationRoutes = require('../src/routes/notifications');
const adminRoutes = require('../src/routes/admin');

describe('Missed-session rule unit tests (mocked clock)', () => {
  it('evaluates daily and 3x/week intervals with grace period accurately', () => {
    const start = new Date('2026-12-01T09:00:00Z');

    // Daily (1d + 1d grace = 2d)
    assert.equal(
      isExerciseMissed({
        planStartDate: start,
        frequency: 'daily',
        lastSessionDate: null,
        now: new Date('2026-12-02T21:00:00Z'), // 1.5d
        graceDays: 1
      }).missed,
      false
    );
    assert.equal(
      isExerciseMissed({
        planStartDate: start,
        frequency: 'daily',
        lastSessionDate: null,
        now: new Date('2026-12-03T12:00:00Z'), // 2.125d > 2d
        graceDays: 1
      }).missed,
      true
    );

    // 3x/week (7/3 = 2.33d + 1d grace = 3.33d)
    assert.equal(
      isExerciseMissed({
        planStartDate: start,
        frequency: '3x/week',
        lastSessionDate: new Date('2026-12-02T09:00:00Z'),
        now: new Date('2026-12-05T09:00:00Z'), // 3.0d <= 3.33d
        graceDays: 1
      }).missed,
      false
    );
    assert.equal(
      isExerciseMissed({
        planStartDate: start,
        frequency: '3x/week',
        lastSessionDate: new Date('2026-12-02T09:00:00Z'),
        now: new Date('2026-12-06T09:00:00Z'), // 4.0d > 3.33d
        graceDays: 1
      }).missed,
      true
    );
  });
});

describe('Daily reminder job idempotency & notification endpoints', () => {
  let mongod, server, baseUrl;
  let admin, doctor, patient, caregiver;
  let aToken, pToken, dToken;
  let exercise;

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
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-reminders';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    const app = express();
    app.use(express.json());
    app.use('/api/notifications', notificationRoutes);
    app.use('/api/admin', adminRoutes);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    admin = await User.create({ name: 'Admin R', email: 'adminr@test.com', password_hash: 'x', role: 'admin', is_verified: true });
    doctor = await User.create({ name: 'Doc R', email: 'docrem@test.com', password_hash: 'x', role: 'doctor', is_verified: true });
    patient = await User.create({ name: 'Pat R', email: 'patrem@test.com', password_hash: 'x', role: 'patient', is_verified: true });
    caregiver = new mongoose.Types.ObjectId();

    exercise = await Exercise.create({
      name: 'Curl Rem', body_part: 'arm', source: 'library', approved_by_admin: true, status: 'approved',
      tracking_config: { landmark_triplet: ['12', '14', '16'], safe_min: 30, phase_low_threshold: 45, phase_high_threshold: 135, safe_max: 150 }
    });

    await Plan.create({
      patient_id: patient._id,
      doctor_id: doctor._id,
      start_date: new Date('2026-12-01T09:00:00Z'),
      items: [{ exercise_id: exercise._id, sets: 3, reps: 10, frequency: 'daily' }],
      active: true
    });

    aToken = signToken(admin);
    pToken = signToken(patient);
    dToken = signToken(doctor);
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('creates idempotent per-day notifications for patient, doctor, and caregiver, and serves notification endpoints', async () => {
    const cgResolver = async (pid) => (pid.toString() === patient._id.toString() ? [caregiver] : []);

    // Day 2 (1 day after start, within daily+1d grace) -> 0 notifications
    const day2 = await runMissedSessionReminders({
      now: new Date('2026-12-02T09:00:00Z'),
      findApprovedCaregivers: cgResolver
    });
    assert.equal(day2.created_count, 0);

    // Day 4 (3 days after start > 2d) -> creates 3 notifications (patient, doctor, caregiver)
    const day4Run1 = await runMissedSessionReminders({
      now: new Date('2026-12-04T09:00:00Z'),
      findApprovedCaregivers: cgResolver
    });
    assert.equal(day4Run1.created_count, 3);

    // Re-run same day -> idempotent, creates 0 new notifications
    const day4Run2 = await runMissedSessionReminders({
      now: new Date('2026-12-04T18:00:00Z'),
      findApprovedCaregivers: cgResolver
    });
    assert.equal(day4Run2.created_count, 0);

    // Next day (Day 5) -> creates 3 new notifications
    const day5 = await runMissedSessionReminders({
      now: new Date('2026-12-05T09:00:00Z'),
      findApprovedCaregivers: cgResolver
    });
    assert.equal(day5.created_count, 3);

    const totalForPatient = await Notification.countDocuments({ user_id: patient._id });
    assert.equal(totalForPatient, 2);

    // GET /api/notifications & PATCH /api/notifications/:id/read
    const listRes = await reqJson('/api/notifications', 'GET', null, pToken);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.unread_count, 2);
    const notifId = listRes.data.notifications[0]._id;

    // Doctor cannot mark patient's notification read
    const forbiddenRead = await reqJson(`/api/notifications/${notifId}/read`, 'PATCH', null, dToken);
    assert.equal(forbiddenRead.status, 403);

    const okRead = await reqJson(`/api/notifications/${notifId}/read`, 'PATCH', null, pToken);
    assert.equal(okRead.status, 200);
    assert.equal(okRead.data.read, true);

    const afterRead = await reqJson('/api/notifications', 'GET', null, pToken);
    assert.equal(afterRead.data.unread_count, 1);

    // POST /api/admin/run-reminders: 403 for patient, 200 for admin
    const patTrigger = await reqJson('/api/admin/run-reminders', 'POST', { now: '2026-12-06T09:00:00Z' }, pToken);
    assert.equal(patTrigger.status, 403);

    const adminTrigger = await reqJson('/api/admin/run-reminders', 'POST', { now: '2026-12-06T09:00:00Z' }, aToken);
    assert.equal(adminTrigger.status, 200);
    assert.equal(adminTrigger.data.created_count, 2); // patient + doctor (no CaregiverLink doc in DB)
  });
});
