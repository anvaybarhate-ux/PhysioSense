const express = require('express');
const router = express.Router();
const Exercise = require('../db/Exercise');
const { authenticate } = require('../auth/middleware');

// GET /api/exercises/approved
// Only returns approved library or approved patient-submitted exercises
router.get('/approved', authenticate, async (req, res) => {
  try {
    const exercises = await Exercise.find({
      $or: [
        { source: 'library', approved_by_admin: true },
        { source: 'patient_submitted', status: 'approved' }
      ]
    });
    res.json(exercises);
  } catch (error) {
    console.error('Fetch approved exercises error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to load exercises' } });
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
