const express = require('express');
const router = express.Router();
const ResearchRecording = require('../db/ResearchRecording');
const VideoEvalRun = require('../db/VideoEvalRun');
const Exercise = require('../db/Exercise');
const { authenticate, requireResearcherOrAdmin } = require('../auth/middleware');
const { buildVideoEvalCsv } = require('../../export-video-eval');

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
      reps: Array.isArray(body.reps) ? body.reps : [],
      instrumentation: body.instrumentation && typeof body.instrumentation === 'object' ? body.instrumentation : null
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
      .select('subject_id exercise_id exercise_name intended_label viewpoint lighting distance background occlusion threshold_mode reps instrumentation created_at')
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

// POST /api/research/video-evals (derived JSON metrics only, never video)
router.post('/video-evals', async (req, res) => {
  try {
    const body = req.body || {};
    for (const k of FORBIDDEN_MEDIA_KEYS) {
      if (body[k] !== undefined) {
        return res.status(400).json({ error: { code: 'BAD_REQUEST', message: `Media field "${k}" is not allowed` } });
      }
    }

    if (!body.exercise_id) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'exercise_id is required' } });
    }
    if (!body.url_or_id || typeof body.url_or_id !== 'string' || !body.url_or_id.trim()) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'url_or_id is required' } });
    }

    const exercise = await Exercise.findById(body.exercise_id).select('name').lean();
    if (!exercise) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Exercise not found' } });
    }

    const rSys = Number(body.system_rep_count);
    const rMan = Number(body.manual_rep_count);
    if (!Number.isFinite(rSys) || rSys < 0 || !Number.isFinite(rMan) || rMan < 0) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Valid system_rep_count and manual_rep_count are required' } });
    }
    const accuracy = rMan > 0 ? Number(((1 - Math.abs(rSys - rMan) / rMan) * 100).toFixed(2)) : (rSys === 0 ? 100 : 0);

    const run = new VideoEvalRun({
      evaluated_by: req.user.id,
      exercise_id: body.exercise_id,
      exercise_name: exercise.name,
      source: body.source,
      url_or_id: body.url_or_id.trim(),
      license: typeof body.license === 'string' ? body.license.trim() : '',
      clip_start_s: Number(body.clip_start_s) || 0,
      clip_end_s: Number(body.clip_end_s) || 0,
      system_rep_count: rSys,
      manual_rep_count: rMan,
      rep_count_accuracy_pct: accuracy,
      median_latency_ms: Number(body.median_latency_ms) || 0,
      p95_latency_ms: Number(body.p95_latency_ms) || 0,
      average_fps: Number(body.average_fps) || 0,
      valid_landmark_pct: Number(body.valid_landmark_pct) || 0,
      total_frames: Number(body.total_frames) || 0,
      valid_landmark_frames: Number(body.valid_landmark_frames) || 0
    });

    await run.save();
    res.status(201).json(run);
  } catch (error) {
    if (error.name === 'ValidationError') {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: error.message } });
    }
    console.error('Save video eval run error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to save video eval run' } });
  }
});

// GET /api/research/video-evals
router.get('/video-evals', async (req, res) => {
  try {
    const runs = await VideoEvalRun.find().sort({ created_at: -1 }).lean();
    res.json(runs);
  } catch (error) {
    console.error('List video eval runs error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to list video eval runs' } });
  }
});

// GET /api/research/video-evals/export.csv (excludes synthetic runs)
router.get('/video-evals/export.csv', async (req, res) => {
  try {
    const runs = await VideoEvalRun.find({ source: { $ne: 'synthetic' } })
      .sort({ created_at: 1 })
      .lean();
    const csv = buildVideoEvalCsv(runs);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="video_eval.csv"');
    res.send(csv);
  } catch (error) {
    console.error('Export video eval CSV error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to export video eval CSV' } });
  }
});

module.exports = router;
