const express = require('express');
const router = express.Router();
const Session = require('../db/Session');
const Exercise = require('../db/Exercise');
const Plan = require('../db/Plan');
const Alert = require('../db/Alert');
const { validateAssessmentBreakdown } = require('../utils/validateBreakdown');
const { VALID_INJURY_PROFILES } = require('../config/injuryProfiles');
const { evaluateAndAwardBadges } = require('../utils/gamification');
const { buildLongitudinalSeries, analyzeLongitudinalTrends } = require('../utils/longitudinal');
const { authenticate, requireRole, verifyPatientPlanOwnership, verifyExerciseInPlan } = require('../auth/middleware');

const runPlanMiddlewareIfNeeded = (req, res, next) => {
  if (req.body?.self_guided === true) {
    if (req.body.plan_id !== undefined && req.body.plan_id !== null) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Self-guided sessions must have plan_id null' } });
    }
    return next();
  }
  if (req.user.role === 'public') {
    return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Public users can only submit self-guided sessions' } });
  }
  return verifyPatientPlanOwnership(req, res, (err) => {
    if (err) return next(err);
    return verifyExerciseInPlan(req, res, next);
  });
};

// GET /api/sessions/self-guided
router.get('/self-guided', authenticate, requireRole(['patient', 'public']), async (req, res) => {
  try {
    const sessions = await Session.find({ patient_id: req.user.id, self_guided: true })
      .populate('exercise_id', 'name body_part')
      .sort({ createdAt: -1 });
    res.json(sessions);
  } catch (error) {
    console.error('Fetch self-guided sessions error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch self-guided sessions' } });
  }
});

router.post('/', authenticate, requireRole(['patient', 'public']), runPlanMiddlewareIfNeeded, async (req, res) => {
  try {
    let { plan_id, exercise_id, reps_completed, form_score, breakdown_score, pain_rating, threshold_mode, angle_space, injury_profile, confidence, stability, low_confidence, self_guided, assessment_breakdown, landmark_summary } = req.body;

    // Validate required fields
    if (!exercise_id || typeof reps_completed !== 'number' || typeof form_score !== 'number' || typeof pain_rating !== 'number') {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Missing or invalid fields' } });
    }

    const isSelfGuided = self_guided === true;
    if (isSelfGuided) {
      const libEx = await Exercise.findOne({
        _id: exercise_id,
        source: 'library',
        approved_by_admin: true,
        status: 'approved'
      });
      if (!libEx) {
        return res.status(400).json({
          error: { code: 'BAD_REQUEST', message: 'Self-guided sessions require an approved library exercise' }
        });
      }
    }

    const mode = isSelfGuided ? 'fixed' : (threshold_mode || 'fixed');
    if (mode !== 'fixed' && mode !== 'adaptive') {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'threshold_mode must be fixed or adaptive' } });
    }

    const angleSpace = angle_space || '2d';
    if (angleSpace !== '2d' && angleSpace !== '3d') {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'angle_space must be 2d or 3d' } });
    }

    const injuryProfile = injury_profile || 'none';
    if (!VALID_INJURY_PROFILES.includes(injuryProfile)) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid injury_profile' } });
    }

    if (assessment_breakdown !== undefined && assessment_breakdown !== null) {
      const check = validateAssessmentBreakdown(assessment_breakdown);
      if (!check.valid) {
        return res.status(400).json({ error: { code: 'BAD_REQUEST', message: check.error } });
      }
    }

    if (breakdown_score !== undefined && breakdown_score !== null) {
      if (typeof breakdown_score !== 'number' || !Number.isFinite(breakdown_score) || breakdown_score < 0 || breakdown_score > 100) {
        return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'breakdown_score must be between 0 and 100' } });
      }
    }

    if (confidence !== undefined && confidence !== null) {
      if (typeof confidence !== 'number' || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
        return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'confidence must be between 0 and 1' } });
      }
    }
    if (stability !== undefined && stability !== null) {
      if (typeof stability !== 'number' || !Number.isFinite(stability) || stability < 0 || stability > 1) {
        return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'stability must be between 0 and 1' } });
      }
    }

    const isLowConf =
      typeof low_confidence === 'boolean'
        ? low_confidence
        : (confidence !== undefined && confidence !== null ? confidence < 0.6 : false) ||
          (Array.isArray(landmark_summary) && landmark_summary.some(r => r && r.low_confidence === true));

    const session = new Session({
      patient_id: req.user.id,
      plan_id: isSelfGuided ? null : (plan_id || null),
      exercise_id,
      reps_completed,
      form_score,
      breakdown_score: breakdown_score ?? assessment_breakdown?.breakdown_score ?? null,
      pain_rating,
      threshold_mode: mode,
      angle_space: angleSpace,
      injury_profile: injuryProfile,
      confidence: confidence ?? null,
      stability: stability ?? null,
      low_confidence: isLowConf,
      self_guided: isSelfGuided,
      assessment_breakdown: assessment_breakdown || null,
      landmark_summary: landmark_summary || []
    });

    await session.save();
    const progress = await evaluateAndAwardBadges({
      patientId: req.user.id,
      timeZone: req.body.time_zone || 'UTC'
    });

    // Check for longitudinal divergence and create an Alert for the doctor if triggered
    if (session.plan_id && !session.synthetic) {
      const plan = await Plan.findById(session.plan_id).lean();
      if (plan?.doctor_id) {
        const recent = await Session.find({
          patient_id: req.user.id,
          plan_id: session.plan_id,
          exercise_id: session.exercise_id,
          synthetic: { $ne: true }
        })
          .sort({ createdAt: 1 })
          .lean();

        const series = buildLongitudinalSeries(recent, plan);
        const analysis = analyzeLongitudinalTrends(series, { windowSize: 5 });
        if (analysis.flag === 'divergence') {
          await Alert.create({
            patient_id: req.user.id,
            doctor_id: plan.doctor_id,
            exercise_id: session.exercise_id,
            type: 'divergence',
            details: analysis
          });
        }
      }
    }

    res.status(201).json({
      ...session.toObject(),
      newly_awarded_badges: progress.newly_awarded
    });
  } catch (error) {
    console.error('Session save error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to save session' } });
  }
});

module.exports = router;
