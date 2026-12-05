const express = require('express');
const router = express.Router();
const Exercise = require('../db/Exercise');
const { authenticate, requireRole } = require('../auth/middleware');

// GET /api/exercises/approved
// Returns approved library exercises, plus approved personal exercises ONLY for ?patientId=...
router.get('/approved', authenticate, async (req, res) => {
  try {
    const { patientId } = req.query;
    const query = patientId
      ? {
          $or: [
            { source: 'library', approved_by_admin: true },
            { source: 'patient_submitted', status: 'approved', submitted_by_patient_id: patientId }
          ]
        }
      : { source: 'library', approved_by_admin: true };

    const exercises = await Exercise.find(query);
    res.json(exercises);
  } catch (error) {
    console.error('Fetch approved exercises error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to load exercises' } });
  }
});

// POST /api/exercises/personal
// Patient submits a personal exercise for doctor review (status defaults to 'pending')
router.post('/personal', authenticate, requireRole(['patient']), async (req, res) => {
  try {
    const { name, body_part, instructions, demo_video_url } = req.body;
    if (!name || typeof name !== 'string' || !name.trim() || !body_part || typeof body_part !== 'string' || !body_part.trim()) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'name and body_part are required' } });
    }

    const exercise = new Exercise({
      name: name.trim(),
      body_part: body_part.trim(),
      instructions: typeof instructions === 'string' ? instructions.trim() : '',
      demo_video_url: typeof demo_video_url === 'string' && demo_video_url.trim() ? demo_video_url.trim() : undefined,
      source: 'patient_submitted',
      submitted_by_patient_id: req.user.id,
      status: 'pending',
      approved_by_admin: false
    });

    await exercise.save();
    res.status(201).json(exercise);
  } catch (error) {
    console.error('Submit personal exercise error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to submit personal exercise' } });
  }
});

// GET /api/exercises
// Temporary route for Phase 4 to load exercises into the frontend dropdown
router.get('/', authenticate, async (req, res) => {
  try {
    // Return all library exercises (approved_by_admin = true)
    // Or just all library exercises for this simple demo
    const exercises = await Exercise.find({ source: 'library' });
    res.json(exercises);
  } catch (error) {
    console.error('Fetch exercises error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to load exercises' } });
  }
});

module.exports = router;
