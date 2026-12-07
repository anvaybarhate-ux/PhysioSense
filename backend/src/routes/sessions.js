const express = require('express');
const router = express.Router();
const Session = require('../db/Session');
const { validateAssessmentBreakdown } = require('../utils/validateBreakdown');
const { VALID_INJURY_PROFILES } = require('../config/injuryProfiles');
const { evaluateAndAwardBadges } = require('../utils/gamification');
const { authenticate, requireRole, verifyPatientPlanOwnership, verifyExerciseInPlan } = require('../auth/middleware');

router.post('/', authenticate, requireRole(['patient']), verifyPatientPlanOwnership, verifyExerciseInPlan, async (req, res) => {
  try {
    let { plan_id, exercise_id, reps_completed, form_score, breakdown_score, pain_rating, threshold_mode, angle_space, injury_profile, confidence, stability, low_confidence, assessment_breakdown, landmark_summary } = req.body;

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
      plan_id: plan_id || null,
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
      assessment_breakdown: assessment_breakdown || null,
      landmark_summary: landmark_summary || []
    });

    await session.save();
    const progress = await evaluateAndAwardBadges({
      patientId: req.user.id,
      timeZone: req.body.time_zone || 'UTC'
    });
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
