const express = require('express');
const router = express.Router();
const User = require('../db/User');
const Plan = require('../db/Plan');
const Session = require('../db/Session');
const CaregiverLink = require('../db/CaregiverLink');
const AuditLog = require('../db/AuditLog');
const { authenticate, requireRole, verifyCaregiverLink } = require('../auth/middleware');

const FREQ_MAP = {
  daily: 7,
  '6x/week': 6,
  '5x/week': 5,
  '4x/week': 4,
  '3x/week': 3,
  '2x/week': 2,
  '1x/week': 1
};

function computeSummaryStreak(sessions, plan) {
  if (!sessions || sessions.length === 0) return { current_streak: 0, longest_streak: 0, total_sessions: 0 };
  let maxFreq = 0;
  for (const item of plan?.items || []) {
    const f = FREQ_MAP[item.frequency] || 0;
    if (f > maxFreq) maxFreq = f;
  }
  const allowedRestDays = maxFreq <= 0 || maxFreq >= 7 ? 0 : maxFreq === 1 ? 6 : Math.floor(7 / maxFreq);
  const days = Array.from(
    new Set(sessions.map(s => Math.floor(new Date(s.createdAt).setUTCHours(0, 0, 0, 0) / 86400000)))
  ).sort((a, b) => a - b);

  let longest = 1;
  let running = 1;
  for (let i = 1; i < days.length; i++) {
    if (days[i] - days[i - 1] - 1 <= allowedRestDays) {
      running += 1;
      if (running > longest) longest = running;
    } else {
      running = 1;
    }
  }
  const todayNum = Math.floor(new Date().setUTCHours(0, 0, 0, 0) / 86400000);
  const missedSinceLast = todayNum - days[days.length - 1] - 1;
  return {
    current_streak: missedSinceLast <= allowedRestDays ? running : 0,
    longest_streak: longest,
    total_sessions: sessions.length
  };
}

router.use(authenticate, requireRole(['caregiver']));

// GET /api/caregiver/invitations
router.get('/invitations', async (req, res) => {
  try {
    const caregiver = await User.findById(req.user.id).select('email').lean();
    const orFilter = [{ caregiver_id: req.user.id }];
    if (caregiver?.email) {
      orFilter.push({ invited_email: caregiver.email.toLowerCase() });
    }
    const invites = await CaregiverLink.find({
      status: 'pending',
      $or: orFilter
    })
      .populate('patient_id', 'name email')
      .sort({ created_at: -1 });
    res.json(invites);
  } catch (error) {
    console.error('Fetch caregiver invitations error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch invitations' } });
  }
});

// PATCH /api/caregiver/invitations/:linkId/accept
router.patch('/invitations/:linkId/accept', async (req, res) => {
  try {
    const link = await CaregiverLink.findById(req.params.linkId);
    if (!link) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Invitation not found' } });
    }
    if (link.status !== 'pending') {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: `Invitation is ${link.status}` } });
    }

    const caregiver = await User.findById(req.user.id).select('email').lean();
    const matchesId = link.caregiver_id && link.caregiver_id.toString() === req.user.id;
    const matchesEmail = caregiver?.email && link.invited_email === caregiver.email.toLowerCase();

    if (!matchesId && !matchesEmail) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not authorized to accept this invitation' } });
    }

    link.caregiver_id = req.user.id;
    link.status = 'approved';
    await link.save();

    await AuditLog.create({
      actor_id: req.user.id,
      action: 'ACCEPT_CAREGIVER_INVITE',
      target_type: 'CaregiverLink',
      target_id: link._id
    });

    res.json(link);
  } catch (error) {
    console.error('Accept caregiver invitation error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to accept invitation' } });
  }
});

// GET /api/caregiver/patients (approved links only)
router.get('/patients', async (req, res) => {
  try {
    const links = await CaregiverLink.find({
      caregiver_id: req.user.id,
      status: 'approved'
    }).populate('patient_id', '_id name email');

    const patients = links.map(l => l.patient_id).filter(Boolean);
    res.json(patients);
  } catch (error) {
    console.error('Fetch caregiver patients error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch linked patients' } });
  }
});

// GET /api/caregiver/patients/:patientId/summary (read-only, verifyCaregiverLink enforced, no raw landmarks)
router.get('/patients/:patientId/summary', verifyCaregiverLink, async (req, res) => {
  try {
    const patientId = req.params.patientId;
    const [patient, activePlan, sessions] = await Promise.all([
      User.findById(patientId).select('_id name email').lean(),
      Plan.findOne({ patient_id: patientId, active: true }).populate('items.exercise_id', 'name body_part').lean(),
      Session.find({ patient_id: patientId })
        .select('exercise_id reps_completed form_score pain_rating createdAt')
        .populate('exercise_id', 'name')
        .sort({ createdAt: -1 })
        .lean()
    ]);

    const oneWeekAgo = new Date(Date.now() - 7 * 86400000);
    const sessionsThisWeek = sessions.filter(s => new Date(s.createdAt) > oneWeekAgo);
    const expectedWeeklySessions = (activePlan?.items || []).reduce(
      (sum, item) => sum + (FREQ_MAP[item.frequency] || 0),
      0
    );
    const adherence =
      expectedWeeklySessions > 0
        ? Math.min(100, Math.round((sessionsThisWeek.length / expectedWeeklySessions) * 100))
        : 0;

    const streak = computeSummaryStreak(sessions, activePlan);

    // Missed-session alert if active plan exists and no session in > 3 days (or > allowed rest days + 1)
    let missed_session_alert = null;
    if (activePlan && expectedWeeklySessions > 0) {
      const lastDate = sessions[0]?.createdAt ? new Date(sessions[0].createdAt) : new Date(activePlan.start_date);
      const daysSinceLast = (Date.now() - lastDate.getTime()) / 86400000;
      if (daysSinceLast > 3) {
        missed_session_alert = `No recorded session in ${Math.floor(daysSinceLast)} days.`;
      }
    }

    const plan_overview = (activePlan?.items || []).map(item => ({
      exercise_name: item.exercise_id?.name || 'Exercise',
      body_part: item.exercise_id?.body_part || '',
      sets: item.sets,
      reps: item.reps,
      frequency: item.frequency
    }));

    const recent_sessions = sessions.slice(0, 10).map(s => ({
      _id: s._id,
      exercise_name: s.exercise_id?.name || 'Exercise',
      reps_completed: s.reps_completed,
      form_score: s.form_score,
      pain_rating: s.pain_rating,
      date: s.createdAt
    }));

    res.json({
      patient,
      plan_overview,
      adherence,
      streak,
      missed_session_alert,
      recent_sessions
    });
  } catch (error) {
    console.error('Fetch caregiver patient summary error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch patient summary' } });
  }
});

module.exports = router;
