const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../src/db/User');
const Plan = require('../src/db/Plan');
const Exercise = require('../src/db/Exercise');

const authRoutes = require('../src/routes/auth');
const doctorRoutes = require('../src/routes/doctor');
const sessionRoutes = require('../src/routes/sessions');

describe('Self-guided practice & public role tests', () => {
  let mongod, server, baseUrl;
  let doctor, patient, publicUser;
  let dToken, pToken, pubToken;
  let libApprovedEx, libUnassignedEx, libPendingEx, personalApprovedEx, plan;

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
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-selfguided';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    const app = express();
    app.use(express.json());
    app.use('/api/auth', authRoutes);
    app.use('/api/doctor', doctorRoutes);
    app.use('/api/sessions', sessionRoutes);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    await reqJson('/api/auth/register', 'POST', { name: 'Pat SG', email: 'patsg@test.com', password: 'password123', role: 'patient' });
    await reqJson('/api/auth/register', 'POST', { name: 'Pub User', email: 'pub@test.com', password: 'password123', role: 'public' });
    await reqJson('/api/auth/register', 'POST', { name: 'Doc SG', email: 'docsg@test.com', password: 'password123', role: 'doctor' });

    const pLogin = await reqJson('/api/auth/login', 'POST', { email: 'patsg@test.com', password: 'password123' });
    const pubLogin = await reqJson('/api/auth/login', 'POST', { email: 'pub@test.com', password: 'password123' });
    await User.updateOne({ email: 'docsg@test.com' }, { is_verified: true });
    const dLogin = await reqJson('/api/auth/login', 'POST', { email: 'docsg@test.com', password: 'password123' });

    pToken = pLogin.data.token;
    patient = pLogin.data.user;
    pubToken = pubLogin.data.token;
    publicUser = pubLogin.data.user;
    dToken = dLogin.data.token;
    doctor = dLogin.data.user;

    libApprovedEx = await Exercise.create({
      name: 'Library Curl SG', body_part: 'arm', source: 'library', approved_by_admin: true, status: 'approved',
      tracking_config: { landmark_triplet: ['12', '14', '16'], safe_min: 30, phase_low_threshold: 45, phase_high_threshold: 135, safe_max: 150 }
    });
    libUnassignedEx = await Exercise.create({
      name: 'Library Squat SG', body_part: 'leg', source: 'library', approved_by_admin: true, status: 'approved',
      tracking_config: { landmark_triplet: ['23', '25', '27'], safe_min: 70, phase_low_threshold: 100, phase_high_threshold: 160, safe_max: 175 }
    });
    libPendingEx = await Exercise.create({
      name: 'Library Pending SG', body_part: 'leg', source: 'library', approved_by_admin: false, status: 'pending',
      tracking_config: { landmark_triplet: ['23', '25', '27'], safe_min: 70, phase_low_threshold: 100, phase_high_threshold: 160, safe_max: 175 }
    });
    personalApprovedEx = await Exercise.create({
      name: 'Personal Approved SG', body_part: 'arm', source: 'patient_submitted', submitted_by_patient_id: patient.id,
      status: 'approved', approved_by_doctor_id: doctor.id,
      tracking_config: { landmark_triplet: ['12', '14', '16'], safe_min: 30, phase_low_threshold: 45, phase_high_threshold: 135, safe_max: 150 }
    });

    plan = await Plan.create({
      patient_id: patient.id,
      doctor_id: doctor.id,
      items: [{ exercise_id: libApprovedEx._id, sets: 3, reps: 10, frequency: 'daily' }],
      active: true
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('keeps public users out of doctor patient lists, enforces library-only in self-guided, enforces plan checks in normal mode, and excludes self-guided from doctor adherence', async () => {
    // 1. Public user never appears in doctor's patient list
    const allPatients = await reqJson('/api/doctor/patients/all', 'GET', null, dToken);
    assert.equal(allPatients.status, 200);
    assert.equal(allPatients.data.some(u => u._id === publicUser.id), false);

    // 2. Self-guided rejects pending library exercise and patient-submitted exercise
    const sgPending = await reqJson('/api/sessions', 'POST', {
      self_guided: true, plan_id: null, exercise_id: libPendingEx._id, reps_completed: 8, form_score: 90, pain_rating: 1
    }, pubToken);
    assert.equal(sgPending.status, 400);

    const sgPersonal = await reqJson('/api/sessions', 'POST', {
      self_guided: true, plan_id: null, exercise_id: personalApprovedEx._id, reps_completed: 8, form_score: 90, pain_rating: 1
    }, pToken);
    assert.equal(sgPersonal.status, 400);

    // 3. Public user cannot submit normal (non-self-guided) session
    const pubNormal = await reqJson('/api/sessions', 'POST', {
      exercise_id: libApprovedEx._id, reps_completed: 8, form_score: 90, pain_rating: 1
    }, pubToken);
    assert.equal(pubNormal.status, 403);

    // 4. Normal mode still enforces plan checks for patient
    const patUnassigned = await reqJson('/api/sessions', 'POST', {
      plan_id: plan._id, exercise_id: libUnassignedEx._id, reps_completed: 8, form_score: 90, pain_rating: 1
    }, pToken);
    assert.equal(patUnassigned.status, 400);

    // 5. Public and Patient can submit self_guided:true with approved library exercise
    const pubSgOk = await reqJson('/api/sessions', 'POST', {
      self_guided: true, plan_id: null, exercise_id: libApprovedEx._id, reps_completed: 10, form_score: 95, pain_rating: 2
    }, pubToken);
    assert.equal(pubSgOk.status, 201);
    assert.equal(pubSgOk.data.self_guided, true);
    assert.equal(pubSgOk.data.plan_id, null);

    const patSgOk = await reqJson('/api/sessions', 'POST', {
      self_guided: true, plan_id: null, exercise_id: libUnassignedEx._id, reps_completed: 10, form_score: 88, pain_rating: 3
    }, pToken);
    assert.equal(patSgOk.status, 201);
    assert.equal(patSgOk.data.self_guided, true);

    // 6. Self-guided sessions never count toward doctor adherence / trends.sessions
    const trends = await reqJson(`/api/doctor/patients/${patient.id}/trends`, 'GET', null, dToken);
    assert.equal(trends.status, 200);
    assert.equal(trends.data.sessions.length, 0);
    assert.equal(trends.data.selfGuidedSessions.length, 1);

    // 7. Patient self-guided history returns only self-guided sessions
    const sgHist = await reqJson('/api/sessions/self-guided', 'GET', null, pToken);
    assert.equal(sgHist.status, 200);
    assert.equal(sgHist.data.length, 1);
    assert.equal(sgHist.data[0].self_guided, true);
  });
});
