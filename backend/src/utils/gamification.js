const Session = require('../db/Session');
const Plan = require('../db/Plan');
const Badge = require('../db/Badge');
const { BADGES, BADGE_MAP } = require('../config/badges');

const FREQ_MAP = {
  daily: 7,
  '6x/week': 6,
  '5x/week': 5,
  '4x/week': 4,
  '3x/week': 3,
  '2x/week': 2,
  '1x/week': 1
};

function toLocalDateKey(dateInput, timeZone = 'UTC') {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(date);
  }
}

function dateKeyToDayNumber(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

/**
 * Returns max consecutive rest days allowed between two session days
 * based on the highest-frequency item in the patient's active plan.
 * Defaults to 0 rest days (daily) when no plan is provided.
 */
function getAllowedRestDays(plan) {
  if (!plan || !Array.isArray(plan.items) || plan.items.length === 0) {
    return 0;
  }
  let maxFreq = 0;
  for (const item of plan.items) {
    const f = FREQ_MAP[item.frequency] || 0;
    if (f > maxFreq) maxFreq = f;
  }
  if (maxFreq <= 0 || maxFreq >= 7) return 0;
  if (maxFreq === 1) return 6;
  return Math.floor(7 / maxFreq);
}

function getExpectedWeeklySessions(plan) {
  if (!plan || !Array.isArray(plan.items)) return 0;
  return plan.items.reduce((sum, item) => sum + (FREQ_MAP[item.frequency] || 0), 0);
}

/**
 * Derives current_streak, longest_streak, and total_sessions from Session data only,
 * respecting rest days allowed by plan frequency and the caller's timeZone.
 */
function calculateStreaks({ sessions, plan = null, timeZone = 'UTC', now = new Date() }) {
  const total_sessions = Array.isArray(sessions) ? sessions.length : 0;
  if (total_sessions === 0) {
    return { current_streak: 0, longest_streak: 0, total_sessions: 0 };
  }

  const allowedRestDays = getAllowedRestDays(plan);
  const uniqueDays = Array.from(
    new Set(sessions.map(s => dateKeyToDayNumber(toLocalDateKey(s.createdAt || s.created_at || now, timeZone))))
  ).sort((a, b) => a - b);

  let longest_streak = 1;
  let running = 1;
  for (let i = 1; i < uniqueDays.length; i++) {
    const missedDays = uniqueDays[i] - uniqueDays[i - 1] - 1;
    if (missedDays <= allowedRestDays) {
      running += 1;
      if (running > longest_streak) longest_streak = running;
    } else {
      running = 1;
    }
  }

  const todayNum = dateKeyToDayNumber(toLocalDateKey(now, timeZone));
  const lastDayNum = uniqueDays[uniqueDays.length - 1];
  const missedSinceLast = todayNum - lastDayNum - 1;

  // Streak is active if today has a session (missedSinceLast = -1) or missed days since last <= allowedRestDays
  const current_streak = missedSinceLast <= allowedRestDays ? running : 0;

  return {
    current_streak,
    longest_streak,
    total_sessions
  };
}

function getNextBadgeHint({ earnedCodes, streaks, expectedWeeklySessions, sessionsThisWeek }) {
  const has = (code) => earnedCodes.has(code);

  if (!has('FIRST_SESSION')) {
    return { code: 'FIRST_SESSION', name: 'First Session', hint: 'Complete 1 exercise session to unlock First Session.' };
  }
  if (!has('STREAK_3')) {
    const rem = Math.max(1, 3 - streaks.current_streak);
    return { code: 'STREAK_3', name: '3-Day Streak', hint: `Complete ${rem} more day(s) on your streak to unlock 3-Day Streak.` };
  }
  if (!has('PERFECT_SET')) {
    return { code: 'PERFECT_SET', name: 'Perfect Set', hint: 'Score 100% form on a session to unlock Perfect Set.' };
  }
  if (!has('STREAK_7')) {
    const rem = Math.max(1, 7 - streaks.current_streak);
    return { code: 'STREAK_7', name: '7-Day Streak', hint: `Complete ${rem} more day(s) on your streak to unlock 7-Day Streak.` };
  }
  if (!has('TEN_SESSIONS')) {
    const rem = Math.max(1, 10 - streaks.total_sessions);
    return { code: 'TEN_SESSIONS', name: '10 Sessions', hint: `Complete ${rem} more session(s) to unlock 10 Sessions.` };
  }
  if (!has('FULL_WEEK') && expectedWeeklySessions > 0) {
    const rem = Math.max(1, expectedWeeklySessions - sessionsThisWeek);
    return { code: 'FULL_WEEK', name: 'Full Week', hint: `Complete ${rem} more session(s) this week to unlock Full Week.` };
  }
  return null;
}

/**
 * Evaluates and idempotently awards any newly earned badges for a patient.
 */
async function evaluateAndAwardBadges({ patientId, timeZone = 'UTC', now = new Date() }) {
  const [sessions, activePlan, existingBadges] = await Promise.all([
    Session.find({ patient_id: patientId }).lean(),
    Plan.findOne({ patient_id: patientId, active: true }).lean(),
    Badge.find({ patient_id: patientId }).lean()
  ]);

  const streaks = calculateStreaks({ sessions, plan: activePlan, timeZone, now });
  const expectedWeeklySessions = getExpectedWeeklySessions(activePlan);
  const oneWeekAgo = new Date(now.getTime() - 7 * 86400000);
  const sessionsThisWeek = sessions.filter(s => new Date(s.createdAt) > oneWeekAgo).length;
  const hasPerfectSet = sessions.some(s => s.form_score === 100);

  const earnedSet = new Set(existingBadges.map(b => b.code));
  const candidates = [];

  if (streaks.total_sessions >= 1) candidates.push('FIRST_SESSION');
  if (streaks.longest_streak >= 3) candidates.push('STREAK_3');
  if (streaks.longest_streak >= 7) candidates.push('STREAK_7');
  if (hasPerfectSet) candidates.push('PERFECT_SET');
  if (streaks.total_sessions >= 10) candidates.push('TEN_SESSIONS');
  if (expectedWeeklySessions > 0 && sessionsThisWeek >= expectedWeeklySessions) candidates.push('FULL_WEEK');

  const newlyAwarded = [];
  for (const code of candidates) {
    if (!earnedSet.has(code)) {
      try {
        const doc = await Badge.findOneAndUpdate(
          { patient_id: patientId, code },
          { $setOnInsert: { patient_id: patientId, code, awarded_at: now } },
          { upsert: true, new: true }
        );
        earnedSet.add(code);
        newlyAwarded.push(doc);
      } catch (err) {
        // Ignore duplicate key race (idempotent)
        if (err.code !== 11000) throw err;
      }
    }
  }

  const allBadges = await Badge.find({ patient_id: patientId }).sort({ awarded_at: 1 }).lean();
  const formattedBadges = allBadges.map(b => ({
    code: b.code,
    name: BADGE_MAP.get(b.code)?.name || b.code,
    description: BADGE_MAP.get(b.code)?.description || '',
    awarded_at: b.awarded_at
  }));

  const next_badge_hint = getNextBadgeHint({
    earnedCodes: earnedSet,
    streaks,
    expectedWeeklySessions,
    sessionsThisWeek
  });

  return {
    ...streaks,
    badges: formattedBadges,
    newly_awarded: newlyAwarded.map(b => b.code),
    next_badge_hint
  };
}

module.exports = {
  toLocalDateKey,
  getAllowedRestDays,
  getExpectedWeeklySessions,
  calculateStreaks,
  getNextBadgeHint,
  evaluateAndAwardBadges
};
