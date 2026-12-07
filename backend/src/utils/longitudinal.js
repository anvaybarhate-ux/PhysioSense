const FREQ_MAP = {
  daily: 7,
  '6x/week': 6,
  '5x/week': 5,
  '4x/week': 4,
  '3x/week': 3,
  '2x/week': 2,
  '1x/week': 1
};

/**
 * Ordinary least squares linear regression slope over x = 0, 1, ..., n-1.
 * Returns 0 if fewer than 2 finite values.
 */
function linearRegressionSlope(values) {
  const nums = (values || []).filter(v => typeof v === 'number' && Number.isFinite(v));
  const n = nums.length;
  if (n < 2) return 0;

  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;

  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += nums[i];
    sumXY += i * nums[i];
    sumXX += i * i;
  }

  const denom = n * sumXX - sumX * sumX;
  if (denom === 0) return 0;
  return Number(((n * sumXY - sumX * sumY) / denom).toFixed(3));
}

function extractSessionRomDeg(session) {
  if (Array.isArray(session.landmark_summary) && session.landmark_summary.length > 0) {
    const amps = session.landmark_summary
      .filter(r => r && Number.isFinite(Number(r.peak_extend_angle)) && Number.isFinite(Number(r.peak_flex_angle)))
      .map(r => Math.abs(Number(r.peak_extend_angle) - Number(r.peak_flex_angle)));
    if (amps.length > 0) {
      return Number((amps.reduce((a, b) => a + b, 0) / amps.length).toFixed(2));
    }
  }
  const romMeasured = session.assessment_breakdown?.criteria?.rom?.measured;
  if (romMeasured && Number.isFinite(Number(romMeasured.max)) && Number.isFinite(Number(romMeasured.min))) {
    return Number(Math.abs(Number(romMeasured.max) - Number(romMeasured.min)).toFixed(2));
  }
  return null;
}

/**
 * Builds chronological per-session series of ROM, form_score, pain_rating, and rolling 7-day adherence.
 */
function buildLongitudinalSeries(sessions, plan) {
  const sorted = [...(sessions || [])].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  const expectedWeekly = (plan?.items || []).reduce(
    (sum, item) => sum + (FREQ_MAP[item.frequency] || 0),
    0
  );

  return sorted.map((s, idx) => {
    const sTime = new Date(s.createdAt).getTime();
    const weekStart = sTime - 7 * 86400000;
    const count7d = sorted
      .slice(0, idx + 1)
      .filter(prev => new Date(prev.createdAt).getTime() > weekStart).length;

    const adherence_pct =
      expectedWeekly > 0 ? Math.min(100, Math.round((count7d / expectedWeekly) * 100)) : 0;

    return {
      session_id: s._id,
      date: s.createdAt,
      rom_deg: extractSessionRomDeg(s),
      form_score: s.form_score,
      pain_rating: s.pain_rating,
      adherence_pct
    };
  });
}

/**
 * Computes longitudinal trend flags over the last N sessions (default 5).
 * Flags are decision support for the doctor, never diagnoses; every flag includes
 * the underlying slope and latest values.
 */
function analyzeLongitudinalTrends(series, { windowSize = 5 } = {}) {
  const total = Array.isArray(series) ? series.length : 0;
  const disclaimer = 'Decision support only — not a clinical diagnosis.';

  if (total < windowSize) {
    return {
      flag: 'insufficient_data',
      message: `Insufficient data (${total}/${windowSize} sessions)`,
      numbers: {
        sessions_available: total,
        window_size: windowSize,
        rom_slope: null,
        form_slope: null,
        pain_slope: null
      },
      disclaimer
    };
  }

  const win = series.slice(-windowSize);
  const romVals = win.map(p => p.rom_deg).filter(v => v !== null && v !== undefined);
  const formVals = win.map(p => p.form_score);
  const painVals = win.map(p => p.pain_rating);

  const rom_slope = romVals.length >= 2 ? linearRegressionSlope(romVals) : 0;
  const form_slope = linearRegressionSlope(formVals);
  const pain_slope = linearRegressionSlope(painVals);

  const latest = win[win.length - 1];
  const numbers = {
    window_size: windowSize,
    rom_slope,
    form_slope,
    pain_slope,
    latest_rom_deg: latest.rom_deg,
    latest_form_score: latest.form_score,
    latest_pain_rating: latest.pain_rating
  };

  const romEps = 0.5;
  const formEps = 0.5;
  const painEps = 0.15;

  // Divergence: ROM (or form) trending down while pain trending up
  if ((rom_slope < -romEps || form_slope < -formEps) && pain_slope > painEps) {
    return {
      flag: 'divergence',
      message: `Divergence: ROM slope ${rom_slope}/session, Form slope ${form_slope}/session while Pain slope +${pain_slope}/session`,
      numbers,
      disclaimer
    };
  }

  // Improving: ROM or form trending up while pain stable or down
  if ((rom_slope > romEps || form_slope > formEps) && pain_slope <= painEps) {
    return {
      flag: 'improving',
      message: `Improving: ROM slope ${rom_slope}/session, Form slope ${form_slope}/session, Pain slope ${pain_slope}/session`,
      numbers,
      disclaimer
    };
  }

  // Plateau
  return {
    flag: 'plateau',
    message: `Plateau: ROM slope ${rom_slope}/session, Form slope ${form_slope}/session, Pain slope ${pain_slope}/session`,
    numbers,
    disclaimer
  };
}

module.exports = {
  linearRegressionSlope,
  extractSessionRomDeg,
  buildLongitudinalSeries,
  analyzeLongitudinalTrends
};
