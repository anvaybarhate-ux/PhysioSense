const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../src/db/User');
const Plan = require('../src/db/Plan');
const Exercise = require('../src/db/Exercise');
const Session = require('../src/db/Session');
const AuditLog = require('../src/db/AuditLog');

const authRoutes = require('../src/routes/auth');
const patientRoutes = require('../src/routes/patient');
const caregiverRoutes = require('../src/routes/caregiver');
const doctorRoutes = require('../src/routes/doctor');
const sessionRoutes = require('../src/routes/sessions');
const exerciseRoutes = require('../src/routes/exercises');

describe('Caregiver portal, link lifecycle, and read-only / 403 enforcement', () => {
  let mongod, server, baseUrl;
  let doctor, patient, exercise, plan;
  let pToken, cToken;
  let caregiverId;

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
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-caregiver';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    const app = express();
    app.use(express.json());
    app.use('/api/auth', authRoutes);
    app.use('/api/patient', patientRoutes);
    app.use('/api/caregiver', caregiverRoutes);
    app.use('/api/doctor', doctorRoutes);
    app.use('/api/sessions', sessionRoutes);
    app.use('/api/exercises', exerciseRoutes);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    await reqJson('/api/auth/register', 'POST', {
      name: 'Pat CG',
      email: 'patcg@test.com',
      password: 'password123',
      role: 'patient'
    });
    const pLogin = await reqJson('/api/auth/login', 'POST', {
      email: 'patcg@test.com',
      password: 'password123'
    });
    pToken = pLogin.data.token;
    patient = pLogin.data.user;

    doctor = await User.create({
      name: 'Doc CG',
      email: 'doccg@test.com',
      password_hash: 'x',
      role: 'doctor',
      is_verified: true
    });
    exercise = await Exercise.create({
      name: 'Curl CG',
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
      patient_id: patient.id,
      doctor_id: doctor._id,
      items: [{ exercise_id: exercise._id, sets: 3, reps: 10, frequency: '3x/week' }],
      active: true
    });
    await Session.create({
      patient_id: patient.id,
      plan_id: plan._id,
      exercise_id: exercise._id,
      reps_completed: 10,
      form_score: 90,
      pain_rating: 2,
      landmark_summary: [{ rep_number: 1, peak_flex_angle: 40, peak_extend_angle: 145, was_safe: true }]
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('enforces invite -> accept -> revoke, blocks unapproved/revoked links with 403, strips raw landmarks, and blocks doctor/patient write routes', async () => {
    // 1. Register and login caregiver
    const regCg = await reqJson('/api/auth/register', 'POST', {
      name: 'Care Giver',
      email: 'cg@test.com',
      password: 'password123',
      role: 'caregiver'
    });
    assert.equal(regCg.status, 201);

    const cgLogin = await reqJson('/api/auth/login', 'POST', {
      email: 'cg@test.com',
      password: 'password123'
    });
    assert.equal(cgLogin.status, 200);
    cToken = cgLogin.data.token;
    caregiverId = cgLogin.data.user.id;

    // 2. Patient invites caregiver
    const invRes = await reqJson('/api/patient/caregivers/invite', 'POST', { email: 'cg@test.com' }, pToken);
    assert.equal(invRes.status, 201);
    assert.equal(invRes.data.status, 'pending');
    const linkId = invRes.data._id;

    // 3. While pending (unapproved): summary returns 403 and /patients returns []
    const unapprovedSum = await reqJson(`/api/caregiver/patients/${patient.id}/summary`, 'GET', null, cToken);
    assert.equal(unapprovedSum.status, 403);
    const unapprovedList = await reqJson('/api/caregiver/patients', 'GET', null, cToken);
    assert.equal(unapprovedList.data.length, 0);

    // 4. Caregiver accepts invite
    const accRes = await reqJson(`/api/caregiver/invitations/${linkId}/accept`, 'PATCH', null, cToken);
    assert.equal(accRes.status, 200);
    assert.equal(accRes.data.status, 'approved');

    // 5. Approved caregiver can view patient & read-only summary (with NO landmark_summary)
    const patList = await reqJson('/api/caregiver/patients', 'GET', null, cToken);
    assert.equal(patList.status, 200);
    assert.equal(patList.data.length, 1);

    const sumRes = await reqJson(`/api/caregiver/patients/${patient.id}/summary`, 'GET', null, cToken);
    assert.equal(sumRes.status, 200);
    assert.equal(sumRes.data.plan_overview.length, 1);
    assert.equal(sumRes.data.recent_sessions.length, 1);
    assert.equal(sumRes.data.recent_sessions[0].landmark_summary, undefined);
    assert.equal(sumRes.data.streak.total_sessions, 1);

    // 6. Caregiver CANNOT reach any doctor or patient write routes
    const docWrite = await reqJson(`/api/doctor/patients/${patient.id}/plan`, 'POST', {
      items: [{ exercise_id: exercise._id, sets: 1, reps: 5, frequency: 'daily' }]
    }, cToken);
    assert.equal(docWrite.status, 403);

    const patSessWrite = await reqJson('/api/sessions', 'POST', {
      plan_id: plan._id, exercise_id: exercise._id, reps_completed: 5, form_score: 100, pain_rating: 0
    }, cToken);
    assert.equal(patSessWrite.status, 403);

    const patExWrite = await reqJson('/api/exercises/personal', 'POST', {
      name: 'Hack Ex', body_part: 'arm'
    }, cToken);
    assert.equal(patExWrite.status, 403);

    const patInvWrite = await reqJson('/api/patient/caregivers/invite', 'POST', {
      email: 'someone@test.com'
    }, cToken);
    assert.equal(patInvWrite.status, 403);

    // 7. Patient revokes link -> caregiver gets 403 immediately
    const revRes = await reqJson(`/api/patient/caregivers/${linkId}/revoke`, 'PATCH', null, pToken);
    assert.equal(revRes.status, 200);
    assert.equal(revRes.data.status, 'revoked');

    const revokedSum = await reqJson(`/api/caregiver/patients/${patient.id}/summary`, 'GET', null, cToken);
    assert.equal(revokedSum.status, 403);

    const revokedList = await reqJson('/api/caregiver/patients', 'GET', null, cToken);
    assert.equal(revokedList.data.length, 0);

    // Audit logs recorded invite, accept, revoke
    const logs = await AuditLog.find({ target_id: linkId }).lean();
    assert.ok(logs.some(l => l.action === 'INVITE_CAREGIVER' && l.actor_id.toString() === patient.id));
    assert.ok(logs.some(l => l.action === 'ACCEPT_CAREGIVER_INVITE' && l.actor_id.toString() === caregiverId));
    assert.ok(logs.some(l => l.action === 'REVOKE_CAREGIVER' && l.actor_id.toString() === patient.id));
  });
});
