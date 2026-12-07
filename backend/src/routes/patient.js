const express = require('express');
const router = express.Router();
const Plan = require('../db/Plan');
const Exercise = require('../db/Exercise');
const Session = require('../db/Session');
const PatientBaseline = require('../db/PatientBaseline');
const User = require('../db/User');
const { computeBaselineMetrics } = require('../utils/baseline');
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
    res.json(activePlan);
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
