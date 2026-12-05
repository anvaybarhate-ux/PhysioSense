const express = require('express');
const router = express.Router();
const Session = require('../db/Session');
const { authenticate, verifyPatientPlanOwnership, verifyExerciseInPlan } = require('../auth/middleware');

router.post('/', authenticate, verifyPatientPlanOwnership, verifyExerciseInPlan, async (req, res) => {
  try {
    let { plan_id, exercise_id, reps_completed, form_score, pain_rating, threshold_mode, assessment_breakdown, landmark_summary } = req.body;

    // Validate required fields
    if (!exercise_id || typeof reps_completed !== 'number' || typeof form_score !== 'number' || typeof pain_rating !== 'number') {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Missing or invalid fields' } });
    }

    const mode = threshold_mode || 'fixed';
    if (mode !== 'fixed' && mode !== 'adaptive') {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'threshold_mode must be fixed or adaptive' } });
    }

    const session = new Session({
      patient_id: req.user.id,
      plan_id: plan_id || null,
      exercise_id,
      reps_completed,
      form_score,
      pain_rating,
      threshold_mode: mode,
      assessment_breakdown: assessment_breakdown || null,
      landmark_summary: landmark_summary || []
    });

    await session.save();
    res.status(201).json(session);
  } catch (error) {
    console.error('Session save error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to save session' } });
  }
});

module.exports = router;
