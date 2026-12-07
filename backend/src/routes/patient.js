const express = require('express');
const router = express.Router();
const Plan = require('../db/Plan');
const Exercise = require('../db/Exercise');
const Session = require('../db/Session');
const PatientBaseline = require('../db/PatientBaseline');
const { computeBaselineMetrics } = require('../utils/baseline');
const { computeEffectiveInjuryLimits } = require('../config/injuryProfiles');
const { evaluateAndAwardBadges } = require('../utils/gamification');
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

module.exports = router;
