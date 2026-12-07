const express = require('express');
const router = express.Router();
const ResearchRecording = require('../db/ResearchRecording');
const Exercise = require('../db/Exercise');
const { authenticate, requireResearcherOrAdmin } = require('../auth/middleware');

router.use(authenticate, requireResearcherOrAdmin);

const FORBIDDEN_MEDIA_KEYS = ['video', 'raw_video', 'image', 'audio', 'frames_base64', 'blob'];

// POST /api/research/recordings
router.post('/recordings', async (req, res) => {
  try {
    const body = req.body || {};
    for (const k of FORBIDDEN_MEDIA_KEYS) {
      if (body[k] !== undefined) {
        return res.status(400).json({ error: { code: 'BAD_REQUEST', message: `Media field "${k}" is not allowed` } });
      }
    }

    if (!body.subject_id || typeof body.subject_id !== 'string' || !body.subject_id.trim()) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'subject_id is required' } });
    }
    if (body.consent !== true) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Subject consent is required' } });
    }
    if (!body.exercise_id) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'exercise_id is required' } });
    }

    const exercise = await Exercise.findById(body.exercise_id).select('name').lean();
    if (!exercise) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Exercise not found' } });
    }

    const recording = new ResearchRecording({
      recorded_by: req.user.id,
      subject_id: body.subject_id.trim(),
      consent: true,
      exercise_id: body.exercise_id,
      exercise_name: exercise.name,
      intended_label: body.intended_label,
      viewpoint: body.viewpoint,
      lighting: body.lighting,
      distance: body.distance,
      background: body.background,
      occlusion: body.occlusion,
      threshold_mode: body.threshold_mode || 'fixed',
      frames: Array.isArray(body.frames) ? body.frames : [],
      reps: Array.isArray(body.reps) ? body.reps : []
    });

    await recording.save();
    res.status(201).json(recording);
  } catch (error) {
    if (error.name === 'ValidationError') {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: error.message } });
    }
    console.error('Save research recording error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to save recording' } });
  }
});

// GET /api/research/recordings
router.get('/recordings', async (req, res) => {
  try {
    const recordings = await ResearchRecording.find()
      .select('subject_id exercise_id exercise_name intended_label viewpoint lighting distance background occlusion threshold_mode reps created_at')
      .sort({ created_at: -1 })
      .lean();
    res.json(recordings);
  } catch (error) {
    console.error('List research recordings error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to list recordings' } });
  }
});

// GET /api/research/recordings/:id
router.get('/recordings/:id', async (req, res) => {
  try {
    const recording = await ResearchRecording.findById(req.params.id).lean();
    if (!recording) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recording not found' } });
    }
    res.json(recording);
  } catch (error) {
    console.error('Fetch research recording error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch recording' } });
  }
});

module.exports = router;
