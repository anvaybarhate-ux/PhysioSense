const express = require('express');
const router = express.Router();
const Plan = require('../db/Plan');
const Exercise = require('../db/Exercise');
const Session = require('../db/Session');
const PatientBaseline = require('../db/PatientBaseline');
const User = require('../db/User');
const CaregiverLink = require('../db/CaregiverLink');
const AuditLog = require('../db/AuditLog');
const { computeBaselineMetrics } = require('../utils/baseline');
const { computeEffectiveInjuryLimits } = require('../config/injuryProfiles');
const { evaluateAndAwardBadges } = require('../utils/gamification');
const { buildPatientReportPdf } = require('../reporting/pdfReport');
const { authenticate, requireRole } = require('../auth/middleware');

router.use(authenticate, requireRole(['patient']));

// GET /api/patient/plan
router.get('/plan', async (req, res) => {
  try {
    const activePlan = await Plan.findOne({ patient_id: req.user.id, active: true })
                                 .populate('items.exercise_id');
    if (!activePlan) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'No active plan found' } });
    }
    const planObj = activePlan.toObject();
    planObj.items = planObj.items.map(item => ({
      ...item,
      effective_limits: computeEffectiveInjuryLimits(item.exercise_id, item)
    }));
    res.json(planObj);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch plan' } });
  }
});

// GET /api/patient/baselines?exerciseId=...
router.get('/baselines', async (req, res) => {
  try {
    const { exerciseId } = req.query;
    const filter = { patient_id: req.user.id };
    if (exerciseId) filter.exercise_id = exerciseId;

    const baselines = await PatientBaseline.find(filter).sort({ created_at: -1 });
    const approvedBaseline = baselines.find(b => b.status === 'approved') || null;
    const hasPriorSession = exerciseId
      ? Boolean(await Session.exists({ patient_id: req.user.id, exercise_id: exerciseId }))
      : false;

    res.json({ baselines, approvedBaseline, hasPriorSession });
  } catch (error) {
    console.error('Fetch patient baselines error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch baselines' } });
  }
});

// POST /api/patient/baselines
router.post('/baselines', async (req, res) => {
  try {
    const { exercise_id, reps, angle_space } = req.body;
    if (!exercise_id || !Array.isArray(reps) || reps.length < 5) {
      return res.status(400).json({
        error: { code: 'BAD_REQUEST', message: 'exercise_id and at least 5 calibration reps are required' }
      });
    }

    const angleSpace = angle_space || '2d';
    if (angleSpace !== '2d' && angleSpace !== '3d') {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'angle_space must be 2d or 3d' } });
    }

    const exercise = await Exercise.findById(exercise_id);
    if (!exercise) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Exercise not found' } });
    }

    let metrics;
    try {
      metrics = computeBaselineMetrics(reps);
    } catch (err) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: err.message } });
    }

    const baseline = new PatientBaseline({
      patient_id: req.user.id,
      exercise_id,
      ...metrics,
      angle_space: angleSpace,
      status: 'pending'
    });
    await baseline.save();
    res.status(201).json(baseline);
  } catch (error) {
    console.error('Save patient baseline error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to save baseline' } });
  }
});

// GET /api/patient/progress
router.get('/progress', async (req, res) => {
  try {
    const timeZone = typeof req.query.tz === 'string' && req.query.tz.trim() ? req.query.tz.trim() : 'UTC';
    const progress = await evaluateAndAwardBadges({
      patientId: req.user.id,
      timeZone
    });
    res.json({
      current_streak: progress.current_streak,
      longest_streak: progress.longest_streak,
      total_sessions: progress.total_sessions,
      badges: progress.badges,
      next_badge_hint: progress.next_badge_hint
    });
  } catch (error) {
    console.error('Fetch patient progress error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch progress' } });
  }
});

// GET /api/patient/caregivers
router.get('/caregivers', async (req, res) => {
  try {
    const links = await CaregiverLink.find({ patient_id: req.user.id })
      .populate('caregiver_id', 'name email')
      .sort({ created_at: -1 });
    res.json(links);
  } catch (error) {
    console.error('Fetch caregivers error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch caregiver links' } });
  }
});

// POST /api/patient/caregivers/invite
router.post('/caregivers/invite', async (req, res) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Valid caregiver email is required' } });
    }

    const existing = await CaregiverLink.findOne({
      patient_id: req.user.id,
      invited_email: email,
      status: { $in: ['pending', 'approved'] }
    });
    if (existing) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'An active or pending invitation already exists for this email' } });
    }

    const caregiverUser = await User.findOne({ email, role: 'caregiver' });
    const link = new CaregiverLink({
      patient_id: req.user.id,
      caregiver_id: caregiverUser ? caregiverUser._id : null,
      invited_email: email,
      invited_by: req.user.id,
      status: 'pending'
    });
    await link.save();

    await AuditLog.create({
      actor_id: req.user.id,
      action: 'INVITE_CAREGIVER',
      target_type: 'CaregiverLink',
      target_id: link._id
    });

    res.status(201).json(link);
  } catch (error) {
    console.error('Invite caregiver error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to invite caregiver' } });
  }
});

// PATCH /api/patient/caregivers/:linkId/revoke
router.patch('/caregivers/:linkId/revoke', async (req, res) => {
  try {
    const link = await CaregiverLink.findById(req.params.linkId);
    if (!link) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Caregiver link not found' } });
    }
    if (link.patient_id.toString() !== req.user.id) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not authorized to revoke this link' } });
    }

    link.status = 'revoked';
    await link.save();

    await AuditLog.create({
      actor_id: req.user.id,
      action: 'REVOKE_CAREGIVER',
      target_type: 'CaregiverLink',
      target_id: link._id
    });

    res.json(link);
  } catch (error) {
    console.error('Revoke caregiver error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to revoke caregiver link' } });
  }
});

// GET /api/patient/report.pdf
router.get('/report.pdf', async (req, res) => {
  try {
    const [patient, activePlan] = await Promise.all([
      User.findById(req.user.id).select('name email').lean(),
      Plan.findOne({ patient_id: req.user.id, active: true })
        .populate('doctor_id', 'name email')
        .populate('items.exercise_id', 'name')
        .lean()
    ]);

    const sessionFilter = {
      patient_id: req.user.id,
      synthetic: { $ne: true },
      self_guided: { $ne: true }
    };
    if (activePlan?._id) {
      sessionFilter.plan_id = activePlan._id;
    }

    const sessions = await Session.find(sessionFilter)
      .populate('exercise_id', 'name')
      .sort({ createdAt: 1 })
      .lean();

    const pdfBuffer = await buildPatientReportPdf({
      patient,
      doctor: activePlan?.doctor_id || null,
      plan: activePlan,
      sessions
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="physiosense-my-report.pdf"');
    res.send(pdfBuffer);
  } catch (error) {
    console.error('Patient PDF report error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to generate PDF report' } });
  }
});

module.exports = router;
