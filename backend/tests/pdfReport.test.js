const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { generateSummaryParagraph, buildTemplateSummary } = require('../src/reporting/pdfReport');
const User = require('../src/db/User');
const Plan = require('../src/db/Plan');
const Exercise = require('../src/db/Exercise');
const Session = require('../src/db/Session');
const doctorRoutes = require('../src/routes/doctor');
const patientRoutes = require('../src/routes/patient');

describe('PDF summary generation unit tests (template & LLM fallback)', () => {
  it('uses template by default when LLM_API_KEY is unset and falls back on LLM error', async () => {
    const prevKey = process.env.LLM_API_KEY;
    delete process.env.LLM_API_KEY;

    const stats = {
      adherence: 80,
      totalSessions: 4,
      avgForm: 90,
      avgPain: 2.5,
      flags: [{ exercise_name: 'Curl', flag: 'improving' }]
    };

    const defaultSummary = await generateSummaryParagraph(stats);
    assert.equal(defaultSummary, buildTemplateSummary(stats));

    process.env.LLM_API_KEY = 'fake-key';
    let sentBody = '';
    const failingFetch = async (_url, opts) => {
      sentBody = opts.body;
      return { ok: false, status: 500 };
    };
    const fallbackSummary = await generateSummaryParagraph(stats, { fetchImpl: failingFetch });
    assert.equal(fallbackSummary, buildTemplateSummary(stats));
    // Ensure no PII or IDs in prompt payload
    assert.equal(sentBody.includes('email'), false);

    if (prevKey !== undefined) process.env.LLM_API_KEY = prevKey;
    else delete process.env.LLM_API_KEY;
  });
});

describe('PDF report endpoints & ownership enforcement', () => {
  let mongod, server, baseUrl;
  let doctor1, doctor2, patient;
  let d1Token, d2Token, pToken;
  let exercise, plan;

  const signToken = (user) =>
    jwt.sign({ id: user._id.toString(), role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' });

  before(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-pdf';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    const app = express();
    app.use(express.json());
    app.use('/api/doctor', doctorRoutes);
    app.use('/api/patient', patientRoutes);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    doctor1 = await User.create({ name: 'Doc PDF1', email: 'docpdf1@test.com', password_hash: 'x', role: 'doctor', is_verified: true });
    doctor2 = await User.create({ name: 'Doc PDF2', email: 'docpdf2@test.com', password_hash: 'x', role: 'doctor', is_verified: true });
    patient = await User.create({ name: 'Pat PDF', email: 'patpdf@test.com', password_hash: 'x', role: 'patient', is_verified: true });

    exercise = await Exercise.create({
      name: 'Curl PDF', body_part: 'arm', source: 'library', approved_by_admin: true, status: 'approved',
      tracking_config: { landmark_triplet: ['12', '14', '16'], safe_min: 30, phase_low_threshold: 45, phase_high_threshold: 135, safe_max: 150 }
    });
    plan = await Plan.create({
      patient_id: patient._id,
      doctor_id: doctor1._id,
      items: [{ exercise_id: exercise._id, sets: 3, reps: 10, frequency: 'daily' }],
      active: true
    });
    await Session.create({
      patient_id: patient._id,
      plan_id: plan._id,
      exercise_id: exercise._id,
      reps_completed: 10,
      form_score: 92,
      pain_rating: 2,
      landmark_summary: [{ rep_number: 1, peak_flex_angle: 40, peak_extend_angle: 145, was_safe: true }]
    });

    d1Token = signToken(doctor1);
    d2Token = signToken(doctor2);
    pToken = signToken(patient);
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('returns application/pdf for linked doctor and patient, and 403 for unauthorized callers', async () => {
    // Unlinked doctor2 -> 403
    const unlinkedRes = await fetch(`${baseUrl}/api/doctor/patients/${patient._id}/report.pdf`, {
      headers: { Authorization: `Bearer ${d2Token}` }
    });
    assert.equal(unlinkedRes.status, 403);

    // Linked doctor1 -> 200 application/pdf
    const docPdfRes = await fetch(`${baseUrl}/api/doctor/patients/${patient._id}/report.pdf`, {
      headers: { Authorization: `Bearer ${d1Token}` }
    });
    assert.equal(docPdfRes.status, 200);
    assert.ok(docPdfRes.headers.get('content-type').includes('application/pdf'));
    const docBuf = Buffer.from(await docPdfRes.arrayBuffer());
    assert.equal(docBuf.subarray(0, 5).toString('ascii'), '%PDF-');

    // Doctor hitting patient report endpoint -> 403
    const docOnPatRes = await fetch(`${baseUrl}/api/patient/report.pdf`, {
      headers: { Authorization: `Bearer ${d1Token}` }
    });
    assert.equal(docOnPatRes.status, 403);

    // Patient hitting own report endpoint -> 200 application/pdf
    const patPdfRes = await fetch(`${baseUrl}/api/patient/report.pdf`, {
      headers: { Authorization: `Bearer ${pToken}` }
    });
    assert.equal(patPdfRes.status, 200);
    assert.ok(patPdfRes.headers.get('content-type').includes('application/pdf'));
    const patBuf = Buffer.from(await patPdfRes.arrayBuffer());
    assert.equal(patBuf.subarray(0, 5).toString('ascii'), '%PDF-');
  });
});
