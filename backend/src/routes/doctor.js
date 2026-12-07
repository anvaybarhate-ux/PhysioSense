const express = require('express');
const router = express.Router();
const User = require('../db/User');
const Plan = require('../db/Plan');
const Session = require('../db/Session');
const Exercise = require('../db/Exercise');
const PatientBaseline = require('../db/PatientBaseline');
const Alert = require('../db/Alert');
const AuditLog = require('../db/AuditLog');
const { validateTrackingConfig } = require('../utils/trackingConfig');
const {
  INJURY_PROFILES,
  VALID_INJURY_PROFILES,
  validateLimitOverrides,
  computeEffectiveInjuryLimits
} = require('../config/injuryProfiles');
const { buildLongitudinalSeries, analyzeLongitudinalTrends } = require('../utils/longitudinal');
const { buildPatientReportPdf } = require('../reporting/pdfReport');
const { authenticate, requireRole, requireVerifiedDoctor, verifyDoctorPatientLink, verifyExerciseApproved } = require('../auth/middleware');

// Apply generic doctor auth middleware to all routes in this file
router.use(authenticate, requireRole(['doctor']), requireVerifiedDoctor);

// GET /api/doctor/patients/all
// Fetch all registered patients for the assignment dropdown (excludes synthetic by default)
router.get('/patients/all', async (req, res) => {
  try {
    const filter = { role: 'patient' };
    if (req.query.includeSynthetic !== 'true') filter.synthetic = { $ne: true };
    const patients = await User.find(filter).select('_id name email synthetic');
    res.json(patients);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch patients' } });
  }
});

// GET /api/doctor/patients
// Fetch patients specifically linked to this doctor via an active plan (excludes synthetic by default)
router.get('/patients', async (req, res) => {
  try {
    const planFilter = { doctor_id: req.user.id };
    if (req.query.includeSynthetic !== 'true') planFilter.synthetic = { $ne: true };
    const plans = await Plan.find(planFilter).populate('patient_id', '_id name email synthetic');
    
    // Deduplicate patients (in case of multiple historical plans, though we replace them)
    const patientMap = new Map();
    plans.forEach(plan => {
      if (plan.patient_id && !patientMap.has(plan.patient_id._id.toString())) {
        if (req.query.includeSynthetic === 'true' || !plan.patient_id.synthetic) {
          patientMap.set(plan.patient_id._id.toString(), plan.patient_id);
        }
      }
    });

    res.json(Array.from(patientMap.values()));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch linked patients' } });
  }
});

// GET /api/doctor/injury-profiles
router.get('/injury-profiles', (req, res) => {
  res.json(INJURY_PROFILES);
});

// POST /api/doctor/patients/:patientId/plan
// Creates a new plan, replacing the old one
router.post('/patients/:patientId/plan', verifyExerciseApproved, async (req, res) => {
  try {
    const { items } = req.body;
    const patient_id = req.params.patientId;
    const doctor_id = req.user.id;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Plan must contain at least one exercise' } });
    }

    // Validate injury_profile and limit_overrides (widening is rejected)
    const exIds = items.map(i => i.exercise_id);
    const exDocs = await Exercise.find({ _id: { $in: exIds } });
    const exMap = new Map(exDocs.map(e => [e._id.toString(), e]));

    for (const item of items) {
      const profileKey = item.injury_profile || 'none';
      if (!VALID_INJURY_PROFILES.includes(profileKey)) {
        return res.status(400).json({ error: { code: 'BAD_REQUEST', message: `Invalid injury_profile: ${profileKey}` } });
      }
      const exDoc = exMap.get(String(item.exercise_id));
      if (exDoc) {
        const ovCheck = validateLimitOverrides(exDoc, item.limit_overrides);
        if (!ovCheck.valid) {
          return res.status(400).json({ error: { code: 'BAD_REQUEST', message: ovCheck.error } });
        }
        const eff = computeEffectiveInjuryLimits(exDoc, item);
        if (Number.isFinite(eff.safe_min) && Number.isFinite(eff.safe_max) && eff.safe_min >= eff.safe_max) {
          return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Combined injury profile and overrides produce an invalid empty range' } });
        }
      }
    }

    // Fix 1: Deactivate existing active plans instead of hard deleting, and log the action
    const existingActivePlans = await Plan.find({ doctor_id, patient_id, active: true });
    if (existingActivePlans.length > 0) {
      await Plan.updateMany({ doctor_id, patient_id, active: true }, { active: false });
      
      // Log the reassignment
      const auditLog = new AuditLog({
        actor_id: doctor_id,
        action: 'reassign_plan',
        target_type: 'Plan',
        target_id: patient_id // Tracking the patient ID as target
      });
      await auditLog.save();
    }

    const newPlan = new Plan({
      patient_id,
      doctor_id,
      items
    });

    await newPlan.save();
    
    // Log the assignment
    const initialAuditLog = new AuditLog({
      actor_id: doctor_id,
      action: 'ASSIGN_PLAN',
      target_type: 'Plan',
      target_id: patient_id
    });
    await initialAuditLog.save();

    res.status(201).json(newPlan);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to create plan' } });
  }
});

// GET /api/doctor/patients/:patientId/trends
// Fetch session history. verifyDoctorPatientLink ensures doctor can only see their own active patients.
router.get('/patients/:patientId/trends', verifyDoctorPatientLink, async (req, res) => {
  try {
    // We only fetch sessions that are linked to this doctor's plan for this patient.
    // verifyDoctorPatientLink already guarantees a plan exists between them.
    const activePlan = await Plan.findOne({ doctor_id: req.user.id, patient_id: req.params.patientId, active: true });
    
    if (!activePlan) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No active plan' }});
    }

    const sessionFilter = {
      patient_id: req.params.patientId,
      plan_id: activePlan._id,
      self_guided: { $ne: true }
    };
    if (req.query.includeSynthetic !== 'true') {
      sessionFilter.synthetic = { $ne: true };
    }

    const [sessions, selfGuidedSessions, approvedBaselines] = await Promise.all([
      Session.find(sessionFilter)
        .populate('exercise_id', 'name')
        .sort({ createdAt: -1 }),
      Session.find({
        patient_id: req.params.patientId,
        self_guided: true,
        synthetic: { $ne: true }
      })
        .populate('exercise_id', 'name')
        .sort({ createdAt: -1 }),
      PatientBaseline.find({
        patient_id: req.params.patientId,
        status: 'approved'
      }).sort({ created_at: -1 })
    ]);

    res.json({
      activePlan,
      sessions,
      selfGuidedSessions,
      approvedBaselines
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch trends' } });
  }
});

// GET /api/doctor/exercises/pending
// Patient-submitted exercises with status 'pending' from THIS doctor's active patients only
router.get('/exercises/pending', async (req, res) => {
  try {
    const patientIds = await Plan.distinct('patient_id', { doctor_id: req.user.id, active: true });
    const pendingExercises = await Exercise.find({
      source: 'patient_submitted',
      status: 'pending',
      submitted_by_patient_id: { $in: patientIds }
    }).populate('submitted_by_patient_id', 'name email');

    res.json(pendingExercises);
  } catch (error) {
    console.error('Fetch pending personal exercises error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch pending personal exercises' } });
  }
});

// PATCH /api/doctor/exercises/:exerciseId/approve
// Doctor sets tracking_config (+ optional demo_video_url) and approves a patient's personal exercise
router.patch('/exercises/:exerciseId/approve', async (req, res) => {
  try {
    const exercise = await Exercise.findById(req.params.exerciseId);
    if (!exercise || exercise.source !== 'patient_submitted') {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Personal exercise not found' } });
    }
    if (exercise.status !== 'pending') {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: `Exercise is already ${exercise.status}` } });
    }

    const link = await Plan.findOne({
      doctor_id: req.user.id,
      patient_id: exercise.submitted_by_patient_id,
      active: true
    });
    if (!link) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not authorized to review exercises for this patient' } });
    }

    const validation = validateTrackingConfig(req.body.tracking_config);
    if (!validation.valid) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: validation.error } });
    }

    exercise.tracking_config = validation.config;
    if (typeof req.body.demo_video_url === 'string' && req.body.demo_video_url.trim()) {
      exercise.demo_video_url = req.body.demo_video_url.trim();
    }
    exercise.status = 'approved';
    exercise.approved_by_doctor_id = req.user.id;
    await exercise.save();

    await AuditLog.create({
      actor_id: req.user.id,
      action: 'APPROVE_PERSONAL_EXERCISE',
      target_type: 'Exercise',
      target_id: exercise._id
    });

    res.json(exercise);
  } catch (error) {
    console.error('Approve personal exercise error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to approve personal exercise' } });
  }
});

// PATCH /api/doctor/exercises/:exerciseId/reject
// Doctor rejects a patient's personal exercise with a reason
router.patch('/exercises/:exerciseId/reject', async (req, res) => {
  try {
    const { reason } = req.body;
    if (!reason || typeof reason !== 'string' || !reason.trim()) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Rejection reason is required' } });
    }

    const exercise = await Exercise.findById(req.params.exerciseId);
    if (!exercise || exercise.source !== 'patient_submitted') {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Personal exercise not found' } });
    }
    if (exercise.status !== 'pending') {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: `Exercise is already ${exercise.status}` } });
    }

    const link = await Plan.findOne({
      doctor_id: req.user.id,
      patient_id: exercise.submitted_by_patient_id,
      active: true
    });
    if (!link) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not authorized to review exercises for this patient' } });
    }

    exercise.status = 'rejected';
    exercise.rejection_reason = reason.trim();
    await exercise.save();

    await AuditLog.create({
      actor_id: req.user.id,
      action: 'REJECT_PERSONAL_EXERCISE',
      target_type: 'Exercise',
      target_id: exercise._id
    });

    res.json(exercise);
  } catch (error) {
    console.error('Reject personal exercise error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to reject personal exercise' } });
  }
});

// GET /api/doctor/baselines/pending
// Pending patient baselines for THIS doctor's active patients only
router.get('/baselines/pending', async (req, res) => {
  try {
    const patientIds = await Plan.distinct('patient_id', { doctor_id: req.user.id, active: true });
    const baselines = await PatientBaseline.find({
      status: 'pending',
      patient_id: { $in: patientIds }
    })
      .populate('patient_id', 'name email')
      .populate('exercise_id', 'name tracking_config')
      .sort({ created_at: -1 });

    res.json(baselines);
  } catch (error) {
    console.error('Fetch pending baselines error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch pending baselines' } });
  }
});

// PATCH /api/doctor/baselines/:baselineId/approve
// Doctor approves a patient's calibration baseline (ownership check against active plan)
router.patch('/baselines/:baselineId/approve', async (req, res) => {
  try {
    const baseline = await PatientBaseline.findById(req.params.baselineId);
    if (!baseline) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Baseline not found' } });
    }
    if (baseline.status !== 'pending') {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: `Baseline is already ${baseline.status}` } });
    }

    const link = await Plan.findOne({
      doctor_id: req.user.id,
      patient_id: baseline.patient_id,
      active: true
    });
    if (!link) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not authorized to review baselines for this patient' } });
    }

    baseline.status = 'approved';
    baseline.approved_by_doctor_id = req.user.id;
    await baseline.save();

    await AuditLog.create({
      actor_id: req.user.id,
      action: 'APPROVE_BASELINE',
      target_type: 'PatientBaseline',
      target_id: baseline._id
    });

    res.json(baseline);
  } catch (error) {
    console.error('Approve baseline error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to approve baseline' } });
  }
});

// PATCH /api/doctor/baselines/:baselineId/reject
// Doctor rejects a patient's calibration baseline (ownership check against active plan)
router.patch('/baselines/:baselineId/reject', async (req, res) => {
  try {
    const baseline = await PatientBaseline.findById(req.params.baselineId);
    if (!baseline) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Baseline not found' } });
    }
    if (baseline.status !== 'pending') {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: `Baseline is already ${baseline.status}` } });
    }

    const link = await Plan.findOne({
      doctor_id: req.user.id,
      patient_id: baseline.patient_id,
      active: true
    });
    if (!link) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not authorized to review baselines for this patient' } });
    }

    baseline.status = 'rejected';
    if (typeof req.body?.reason === 'string' && req.body.reason.trim()) {
      baseline.rejection_reason = req.body.reason.trim();
    }
    await baseline.save();

    await AuditLog.create({
      actor_id: req.user.id,
      action: 'REJECT_BASELINE',
      target_type: 'PatientBaseline',
      target_id: baseline._id
    });

    res.json(baseline);
  } catch (error) {
    console.error('Reject baseline error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to reject baseline' } });
  }
});

// GET /api/doctor/patients/:patientId/longitudinal
router.get('/patients/:patientId/longitudinal', verifyDoctorPatientLink, async (req, res) => {
  try {
    const windowSize = Math.max(2, parseInt(req.query.n, 10) || 5);
    const activePlan = await Plan.findOne({
      doctor_id: req.user.id,
      patient_id: req.params.patientId,
      active: true
    }).populate('items.exercise_id', 'name');

    if (!activePlan) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No active plan' } });
    }

    const sessionFilter = {
      patient_id: req.params.patientId,
      plan_id: activePlan._id
    };
    if (req.query.includeSynthetic !== 'true') {
      sessionFilter.synthetic = { $ne: true };
    }

    const sessions = await Session.find(sessionFilter)
      .populate('exercise_id', 'name')
      .sort({ createdAt: 1 })
      .lean();

    const byExercise = new Map();
    for (const s of sessions) {
      const exId = s.exercise_id?._id?.toString() || s.exercise_id?.toString();
      if (!exId) continue;
      if (!byExercise.has(exId)) {
        byExercise.set(exId, {
          exercise_id: exId,
          exercise_name: s.exercise_id?.name || 'Exercise',
          sessions: []
        });
      }
      byExercise.get(exId).sessions.push(s);
    }

    const exercises = Array.from(byExercise.values()).map(group => {
      const series = buildLongitudinalSeries(group.sessions, activePlan);
      const analysis = analyzeLongitudinalTrends(series, { windowSize });
      return {
        exercise_id: group.exercise_id,
        exercise_name: group.exercise_name,
        series,
        analysis
      };
    });

    res.json({
      patient_id: req.params.patientId,
      window_size: windowSize,
      exercises
    });
  } catch (error) {
    console.error('Fetch longitudinal trends error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch longitudinal trends' } });
  }
});

// GET /api/doctor/alerts
router.get('/alerts', async (req, res) => {
  try {
    const filter = { doctor_id: req.user.id, resolved: false };
    if (req.query.includeSynthetic !== 'true') {
      filter.synthetic = { $ne: true };
    }
    const alerts = await Alert.find(filter)
      .populate('patient_id', 'name email')
      .populate('exercise_id', 'name')
      .sort({ created_at: -1 });
    res.json(alerts);
  } catch (error) {
    console.error('Fetch alerts error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch alerts' } });
  }
});

// PATCH /api/doctor/alerts/:alertId/acknowledge
router.patch('/alerts/:alertId/acknowledge', async (req, res) => {
  try {
    const alert = await Alert.findById(req.params.alertId);
    if (!alert) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Alert not found' } });
    }
    if (alert.doctor_id.toString() !== req.user.id) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not authorized to acknowledge this alert' } });
    }

    alert.resolved = true;
    alert.resolved_at = new Date();
    await alert.save();

    await AuditLog.create({
      actor_id: req.user.id,
      action: 'ACKNOWLEDGE_ALERT',
      target_type: 'Alert',
      target_id: alert._id
    });

    res.json(alert);
  } catch (error) {
    console.error('Acknowledge alert error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to acknowledge alert' } });
  }
});

// GET /api/doctor/patients/:patientId/report.pdf
router.get('/patients/:patientId/report.pdf', verifyDoctorPatientLink, async (req, res) => {
  try {
    const activePlan = await Plan.findOne({
      doctor_id: req.user.id,
      patient_id: req.params.patientId,
      active: true
    })
      .populate('patient_id', 'name email')
      .populate('doctor_id', 'name email')
      .populate('items.exercise_id', 'name');

    if (!activePlan) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No active plan' } });
    }

    const sessions = await Session.find({
      patient_id: req.params.patientId,
      plan_id: activePlan._id,
      synthetic: { $ne: true }
    })
      .populate('exercise_id', 'name')
      .sort({ createdAt: 1 })
      .lean();

    const pdfBuffer = await buildPatientReportPdf({
      patient: activePlan.patient_id,
      doctor: activePlan.doctor_id,
      plan: activePlan,
      sessions
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="physiosense-report-${req.params.patientId}.pdf"`);
    res.send(pdfBuffer);
  } catch (error) {
    console.error('Doctor PDF report error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to generate PDF report' } });
  }
});

module.exports = router;
