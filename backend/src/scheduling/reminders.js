const cron = require('node-cron');
const mongoose = require('mongoose');
const Plan = require('../db/Plan');
const Session = require('../db/Session');
const Notification = require('../db/Notification');

const FREQ_MAP = {
  daily: 7,
  '6x/week': 6,
  '5x/week': 5,
  '4x/week': 4,
  '3x/week': 3,
  '2x/week': 2,
  '1x/week': 1
};

const DEFAULT_GRACE_DAYS = 1;
const MS_PER_DAY = 86400000;

function getExpectedPerWeek(frequency) {
  return FREQ_MAP[frequency] || 0;
}

/**
 * Computes whether an exercise in an active plan is missed at `now`.
 * Missed rule: no completed session for that exercise within
 * (7 / expected_per_week) + graceDays.
 */
function isExerciseMissed({ planStartDate, frequency, lastSessionDate, now = new Date(), graceDays = DEFAULT_GRACE_DAYS }) {
  const expectedPerWeek = getExpectedPerWeek(frequency);
  if (expectedPerWeek <= 0) return { missed: false, expectedPerWeek: 0, thresholdDays: 0 };

  const expectedIntervalDays = 7 / expectedPerWeek;
  const thresholdDays = expectedIntervalDays + graceDays;

  const refDate = lastSessionDate ? new Date(lastSessionDate) : new Date(planStartDate);
  const elapsedDays = (new Date(now).getTime() - refDate.getTime()) / MS_PER_DAY;

  return {
    missed: elapsedDays > thresholdDays,
    expectedPerWeek,
    expectedIntervalDays: Number(expectedIntervalDays.toFixed(2)),
    thresholdDays: Number(thresholdDays.toFixed(2)),
    elapsedDays: Number(elapsedDays.toFixed(2))
  };
}

async function defaultFindApprovedCaregivers(patientId) {
  if (mongoose.models.CaregiverLink) {
    const links = await mongoose.models.CaregiverLink.find({
      patient_id: patientId,
      status: 'approved'
    }).select('caregiver_id').lean();
    return links.map(l => l.caregiver_id).filter(Boolean);
  }
  if (mongoose.connection?.db) {
    const links = await mongoose.connection.db
      .collection('caregiverlinks')
      .find({ patient_id: patientId, status: 'approved' })
      .toArray();
    return links.map(l => l.caregiver_id).filter(Boolean);
  }
  return [];
}

async function createNotificationIdempotent({ user_id, type, message, patient_id, exercise_id, day_key, now }) {
  try {
    const res = await Notification.updateOne(
      { user_id, type, patient_id, exercise_id, day_key },
      {
        $setOnInsert: {
          user_id,
          type,
          message,
          read: false,
          created_at: now,
          patient_id,
          exercise_id,
          day_key
        }
      },
      { upsert: true }
    );
    return res.upsertedCount > 0 ? 1 : 0;
  } catch (err) {
    if (err.code === 11000) return 0;
    throw err;
  }
}

/**
 * Checks all active non-synthetic plans and creates per-day idempotent in-app
 * notifications for the patient, linked doctor, and approved caregivers when
 * an exercise has no completed session within expected_interval + grace_days.
 */
async function runMissedSessionReminders({
  now = new Date(),
  graceDays = DEFAULT_GRACE_DAYS,
  findApprovedCaregivers = defaultFindApprovedCaregivers
} = {}) {
  const nowDate = now instanceof Date ? now : new Date(now);
  const day_key = nowDate.toISOString().slice(0, 10);

  const activePlans = await Plan.find({ active: true })
    .populate('patient_id', 'name synthetic')
    .populate('doctor_id', 'name synthetic')
    .populate('items.exercise_id', 'name')
    .lean();

  let created_count = 0;
  let checked_plans = 0;

  for (const plan of activePlans) {
    if (!plan.patient_id || plan.patient_id.synthetic) continue;
    checked_plans += 1;

    const patientId = plan.patient_id._id;
    const patientName = plan.patient_id.name || 'Patient';
    const doctorId = plan.doctor_id?._id || plan.doctor_id;

    const caregiverIds = await findApprovedCaregivers(patientId);

    for (const item of plan.items || []) {
      const exId = item.exercise_id?._id || item.exercise_id;
      const exName = item.exercise_id?.name || 'Exercise';
      if (!exId) continue;

      const lastSession = await Session.findOne({
        patient_id: patientId,
        exercise_id: exId,
        self_guided: { $ne: true },
        synthetic: { $ne: true },
        createdAt: { $lte: nowDate }
      })
        .sort({ createdAt: -1 })
        .select('createdAt')
        .lean();

      const check = isExerciseMissed({
        planStartDate: plan.start_date,
        frequency: item.frequency,
        lastSessionDate: lastSession?.createdAt || null,
        now: nowDate,
        graceDays
      });

      if (!check.missed) continue;

      // 1. Patient reminder
      created_count += await createNotificationIdempotent({
        user_id: patientId,
        type: 'missed_session_reminder',
        message: `Reminder: you haven't logged "${exName}" (${item.frequency}) in the last ${check.thresholdDays} days.`,
        patient_id: patientId,
        exercise_id: exId,
        day_key,
        now: nowDate
      });

      // 2. Linked doctor notification
      if (doctorId) {
        created_count += await createNotificationIdempotent({
          user_id: doctorId,
          type: 'patient_missed_session',
          message: `${patientName} missed "${exName}" (${item.frequency}; ${check.elapsedDays}d since last activity).`,
          patient_id: patientId,
          exercise_id: exId,
          day_key,
          now: nowDate
        });
      }

      // 3. Approved caregivers notifications
      for (const cgId of caregiverIds) {
        created_count += await createNotificationIdempotent({
          user_id: cgId,
          type: 'caregiver_missed_session',
          message: `${patientName} has a missed session for "${exName}" (${item.frequency}).`,
          patient_id: patientId,
          exercise_id: exId,
          day_key,
          now: nowDate
        });
      }
    }
  }

  return { day_key, checked_plans, created_count };
}

let scheduledTask = null;

function startReminderScheduler() {
  if (scheduledTask) return scheduledTask;
  // Daily at 09:00 server time
  scheduledTask = cron.schedule('0 9 * * *', () => {
    runMissedSessionReminders().catch(err => {
      console.error('Daily reminder job failed:', err);
    });
  });
  return scheduledTask;
}

module.exports = {
  DEFAULT_GRACE_DAYS,
  getExpectedPerWeek,
  isExerciseMissed,
  runMissedSessionReminders,
  startReminderScheduler
};
