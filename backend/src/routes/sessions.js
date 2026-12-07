const express = require('express');
const router = express.Router();
const Session = require('../db/Session');
const Plan = require('../db/Plan');
const Alert = require('../db/Alert');
const { validateAssessmentBreakdown } = require('../utils/validateBreakdown');
const { buildLongitudinalSeries, analyzeLongitudinalTrends } = require('../utils/longitudinal');
const { authenticate, verifyPatientPlanOwnership, verifyExerciseInPlan } = require('../auth/middleware');

router.post('/', authenticate, verifyPatientPlanOwnership, verifyExerciseInPlan, async (req, res) => {
  try {
    let { plan_id, exercise_id, reps_completed, form_score, breakdown_score, pain_rating, threshold_mode, angle_space, assessment_breakdown, landmark_summary } = req.body;

    // Validate required fields
    if (!exercise_id || typeof reps_completed !== 'number' || typeof form_score !== 'number' || typeof pain_rating !== 'number') {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Missing or invalid fields' } });
    }

    const mode = threshold_mode || 'fixed';
    if (mode !== 'fixed' && mode !== 'adaptive') {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'threshold_mode must be fixed or adaptive' } });
    }

    const angleSpace = angle_space || '2d';
    if (angleSpace !== '2d' && angleSpace !== '3d') {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'angle_space must be 2d or 3d' } });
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

    const session = new Session({
      patient_id: req.user.id,
      plan_id: plan_id || null,
      exercise_id,
      reps_completed,
      form_score,
      breakdown_score: breakdown_score ?? assessment_breakdown?.breakdown_score ?? null,
      pain_rating,
      threshold_mode: mode,
      angle_space: angleSpace,
      assessment_breakdown: assessment_breakdown || null,
      landmark_summary: landmark_summary || []
    });

    await session.save();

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

    res.status(201).json(session);
  } catch (error) {
    console.error('Session save error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to save session' } });
  }
});

module.exports = router;
