const express = require('express');
const router = express.Router();
const User = require('../db/User');
const Exercise = require('../db/Exercise');
const Session = require('../db/Session');
const AuditLog = require('../db/AuditLog');
const { runMissedSessionReminders } = require('../scheduling/reminders');
const { authenticate, requireRole } = require('../auth/middleware');

// Apply admin auth middleware to all routes in this file
router.use(authenticate, requireRole(['admin']));

// GET /api/admin/stats
// Returns aggregate statistics
router.get('/stats', async (req, res) => {
  try {
    const patientCount = await User.countDocuments({ role: 'patient', synthetic: { $ne: true } });
    const doctorCount = await User.countDocuments({ role: 'doctor', synthetic: { $ne: true } });
    
    const oneWeekAgo = new Date();
    oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
    const sessionsThisWeek = await Session.countDocuments({ createdAt: { $gte: oneWeekAgo }, synthetic: { $ne: true } });
    
    const pendingDoctors = await User.countDocuments({ role: 'doctor', is_verified: false });
    const pendingExercises = await Exercise.countDocuments({ source: 'library', approved_by_admin: false });

    res.json({
      patients: patientCount,
      doctors: doctorCount,
      sessionsThisWeek,
      pendingDoctors,
      pendingExercises
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch stats' } });
  }
});

// GET /api/admin/doctors/pending
// Fetch unverified doctors
router.get('/doctors/pending', async (req, res) => {
  try {
    const doctors = await User.find({ role: 'doctor', is_verified: false }).select('-password_hash');
    res.json(doctors);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch pending doctors' } });
  }
});

// PATCH /api/admin/doctors/:id/verify
// Verify a doctor
router.patch('/doctors/:id/verify', async (req, res) => {
  try {
    const doctor = await User.findById(req.params.id);
    if (!doctor || doctor.role !== 'doctor') {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Doctor not found' } });
    }

    doctor.is_verified = true;
    await doctor.save();

    const auditLog = new AuditLog({
      actor_id: req.user.id,
      action: 'verify_doctor',
      target_type: 'User',
      target_id: doctor._id
    });
    await auditLog.save();

    res.json(doctor);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to verify doctor' } });
  }
});

// GET /api/admin/exercises/pending
// Fetch unapproved library exercises
router.get('/exercises/pending', async (req, res) => {
  try {
    const exercises = await Exercise.find({ source: 'library', approved_by_admin: false });
    res.json(exercises);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch pending exercises' } });
  }
});

// PATCH /api/admin/exercises/:id/approve
// Approve a library exercise
router.patch('/exercises/:id/approve', async (req, res) => {
  try {
    const exercise = await Exercise.findById(req.params.id);
    if (!exercise || exercise.source !== 'library') {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Library exercise not found' } });
    }

    // Note: Intentional duplication to be consolidated into `status` alone in a later cleanup pass.
    exercise.approved_by_admin = true;
    exercise.status = 'approved';
    await exercise.save();

    const auditLog = new AuditLog({
      actor_id: req.user.id,
      action: 'approve_exercise',
      target_type: 'Exercise',
      target_id: exercise._id
    });
    await auditLog.save();

    res.json(exercise);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to approve exercise' } });
  }
});

// GET /api/admin/audit-logs
// Fetch paginated audit logs
router.get('/audit-logs', async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const skip = (page - 1) * limit;

    const logs = await AuditLog.find()
      .populate('actor_id', 'name email role')
      .sort({ timestamp: -1 })
      .skip(skip)
      .limit(limit);

    const total = await AuditLog.countDocuments();

    res.json({
      data: logs,
      total,
      page,
      limit
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch audit logs' } });
  }
});

// POST /api/admin/run-reminders
// Manual trigger for testing missed-session reminders without waiting a day
router.post('/run-reminders', async (req, res) => {
  try {
    const now = req.body?.now ? new Date(req.body.now) : new Date();
    if (Number.isNaN(now.getTime())) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid now date' } });
    }
    const result = await runMissedSessionReminders({ now });
    res.json(result);
  } catch (error) {
    console.error('Run reminders error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to run reminders' } });
  }
});

module.exports = router;
