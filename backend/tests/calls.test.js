const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../src/db/User');
const Plan = require('../src/db/Plan');
const Exercise = require('../src/db/Exercise');
const CallRoom = require('../src/db/CallRoom');
const AuditLog = require('../src/db/AuditLog');
const { createCallsRouter, deriveChannelName } = require('../src/routes/calls');

describe('Agora Video Calls API (token ownership, CallRoom lifecycle, audit logs)', () => {
  let mongod;
  let server;
  let baseUrl;
  let doctor1;
  let doctor2;
  let patient1;
  let patient2;
  let d1Token;
  let d2Token;
  let p1Token;
  let p2Token;
  let mockCalls = [];

  before(async () => {
    process.env.JWT_SECRET = 'test-secret-calls';
    process.env.AGORA_APP_ID = 'test-agora-app-id';
    process.env.AGORA_APP_CERTIFICATE = 'test-agora-cert';

    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    const mockTokenBuilder = {
      buildTokenWithUid(appId, appCert, channelName, uid, role, expire, privExpire) {
        mockCalls.push({ appId, appCert, channelName, uid, role, expire, privExpire });
        return `mock-agora-token-${channelName}-${uid}`;
      }
    };

    const app = express();
    app.use(express.json());
    app.use('/api/calls', createCallsRouter({ tokenBuilder: mockTokenBuilder }));

    await new Promise(resolve => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    doctor1 = await User.create({
      name: 'Dr. One',
      email: 'd1-call@test.com',
      password_hash: 'x',
      role: 'doctor',
      is_verified: true
    });
    doctor2 = await User.create({
      name: 'Dr. Two',
      email: 'd2-call@test.com',
      password_hash: 'x',
      role: 'doctor',
      is_verified: true
    });
    patient1 = await User.create({
      name: 'Pat One',
      email: 'p1-call@test.com',
      password_hash: 'x',
      role: 'patient'
    });
    patient2 = await User.create({
      name: 'Pat Two',
      email: 'p2-call@test.com',
      password_hash: 'x',
      role: 'patient'
    });

    const ex = await Exercise.create({
      name: 'Knee Flexion',
      body_part: 'knee',
      source: 'library',
      status: 'approved',
      tracking_config: {
        landmark_triplet: ['24', '26', '28'],
        safe_min: 30,
        safe_max: 150,
        phase_low_threshold: 45,
        phase_high_threshold: 135
      }
    });

    // Link doctor1 <-> patient1 via active Plan; doctor2 and patient2 are unlinked
    await Plan.create({
      doctor_id: doctor1._id,
      patient_id: patient1._id,
      active: true,
      items: [{ exercise_id: ex._id, sets: 3, reps: 10, frequency: '3x/week' }]
    });

    d1Token = jwt.sign({ id: doctor1._id, role: 'doctor' }, process.env.JWT_SECRET);
    d2Token = jwt.sign({ id: doctor2._id, role: 'doctor' }, process.env.JWT_SECRET);
    p1Token = jwt.sign({ id: patient1._id, role: 'patient' }, process.env.JWT_SECRET);
    p2Token = jwt.sign({ id: patient2._id, role: 'patient' }, process.env.JWT_SECRET);
  });

  after(async () => {
    await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('enforces doctor-patient ownership on /token, manages CallRoom lifecycle, and audit-logs start/end', async () => {
    // 1. Unauthenticated blocked
    const noAuth = await fetch(`${baseUrl}/api/calls/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doctor_id: doctor1._id, patient_id: patient1._id })
    });
    assert.equal(noAuth.status, 401);

    // 2. Unlinked doctor2 cannot start call or get token for patient1
    const unlinkedStart = await fetch(`${baseUrl}/api/calls/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${d2Token}` },
      body: JSON.stringify({ patient_id: patient1._id })
    });
    assert.equal(unlinkedStart.status, 403);

    const unlinkedTok = await fetch(`${baseUrl}/api/calls/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${d2Token}` },
      body: JSON.stringify({ doctor_id: doctor2._id, patient_id: patient1._id })
    });
    assert.equal(unlinkedTok.status, 403);

    // 3. Unrelated patient2 cannot get token for doctor1 <-> patient1
    const otherPatientTok = await fetch(`${baseUrl}/api/calls/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p2Token}` },
      body: JSON.stringify({ doctor_id: doctor1._id, patient_id: patient1._id })
    });
    assert.equal(otherPatientTok.status, 403);

    // 4. Linked doctor1 starts call -> CallRoom created + audit log
    const startRes = await fetch(`${baseUrl}/api/calls/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${d1Token}` },
      body: JSON.stringify({ patient_id: patient1._id })
    });
    assert.equal(startRes.status, 201);
    const room = await startRes.json();
    assert.equal(room.status, 'active');
    const expectedChannel = deriveChannelName(doctor1._id, patient1._id);
    assert.equal(room.channel_name, expectedChannel);

    // 5. Patient1 polls /active and sees the active room
    const activeRes = await fetch(`${baseUrl}/api/calls/active`, {
      headers: { Authorization: `Bearer ${p1Token}` }
    });
    assert.equal(activeRes.status, 200);
    const activeData = await activeRes.json();
    assert.equal(activeData.room._id, room._id);

    // 6. Both linked doctor1 and linked patient1 get valid mocked Agora tokens for the same channel
    const d1TokRes = await fetch(`${baseUrl}/api/calls/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${d1Token}` },
      body: JSON.stringify({ room_id: room._id })
    });
    assert.equal(d1TokRes.status, 200);
    const d1TokData = await d1TokRes.json();
    assert.equal(d1TokData.channelName, expectedChannel);
    assert.equal(d1TokData.appId, 'test-agora-app-id');
    assert.ok(d1TokData.token.startsWith(`mock-agora-token-${expectedChannel}-`));

    const p1TokRes = await fetch(`${baseUrl}/api/calls/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p1Token}` },
      body: JSON.stringify({ room_id: room._id })
    });
    assert.equal(p1TokRes.status, 200);
    const p1TokData = await p1TokRes.json();
    assert.equal(p1TokData.channelName, expectedChannel);
    assert.notEqual(p1TokData.uid, d1TokData.uid);
    assert.equal(mockCalls.length, 2);

    // 7. Unrelated user cannot end the call
    const badEnd = await fetch(`${baseUrl}/api/calls/${room._id}/end`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${p2Token}` }
    });
    assert.equal(badEnd.status, 403);

    // 8. Patient1 ends the call -> status='ended' + audit logs
    const endRes = await fetch(`${baseUrl}/api/calls/${room._id}/end`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${p1Token}` }
    });
    assert.equal(endRes.status, 200);
    const endedRoom = await endRes.json();
    assert.equal(endedRoom.status, 'ended');
    assert.ok(endedRoom.ended_at);

    const dbRoom = await CallRoom.findById(room._id).lean();
    assert.equal(dbRoom.status, 'ended');

    const logs = await AuditLog.find({ target_id: room._id }).lean();
    assert.ok(logs.some(l => l.action === 'START_VIDEO_CALL'));
    assert.ok(logs.some(l => l.action === 'END_VIDEO_CALL'));
  });
});
