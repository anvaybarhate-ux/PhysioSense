/**
 * Baseline ROM & Kinematic Definitions:
 * Given n calibration reps, where rep i has flexion extreme f_i (peak_flex_angle, deg)
 * and extension extreme e_i (peak_extend_angle, deg), and per-rep amplitude a_i = |e_i - f_i|:
 * - rom_min: min_i(f_i) — deepest flexion angle observed across the calibration reps (deg)
 * - rom_max: max_i(e_i) — fullest extension angle observed across the calibration reps (deg)
 * - rom_mean: mean_i(a_i) — average per-rep angular amplitude (e_i - f_i) (deg)
 * - rom_sd: population SD of per-rep amplitude sqrt(mean_i((a_i - rom_mean)^2)) (deg)
 * - mean_rep_duration_s: mean_i(duration_s) (s)
 * - mean_velocity: mean_i(a_i / duration_s) (deg/s)
 * - consistency_cv: rom_sd / rom_mean (0 when rom_mean == 0)
 *
 * Computes baseline ROM and kinematic metrics from an array of calibration reps.
 * Each rep: { peak_flex_angle, peak_extend_angle, duration_s }.
 */
function computeBaselineMetrics(reps) {
  if (!Array.isArray(reps) || reps.length === 0) {
    throw new Error('At least one rep is required to compute baseline metrics');
  }

  const flexAngles = [];
  const extendAngles = [];
  const amplitudes = [];
  const durations = [];
  const velocities = [];

  for (const rep of reps) {
    const flex = Number(rep.peak_flex_angle);
    const ext = Number(rep.peak_extend_angle);
    const dur = Number(rep.duration_s);

    if (!Number.isFinite(flex) || !Number.isFinite(ext) || !Number.isFinite(dur) || dur <= 0) {
      throw new Error('Each rep must have finite peak_flex_angle, peak_extend_angle, and positive duration_s');
    }

    const amplitude = Math.abs(ext - flex);
    flexAngles.push(flex);
    extendAngles.push(ext);
    amplitudes.push(amplitude);
    durations.push(dur);
    velocities.push(amplitude / dur);
  }

  const n_reps = amplitudes.length;
  const rom_min = Math.min(...flexAngles);
  const rom_max = Math.max(...extendAngles);
  const rom_mean = amplitudes.reduce((acc, v) => acc + v, 0) / n_reps;
  const variance = amplitudes.reduce((acc, v) => acc + (v - rom_mean) ** 2, 0) / n_reps;
  const rom_sd = Math.sqrt(variance);
  const mean_rep_duration_s = durations.reduce((acc, v) => acc + v, 0) / n_reps;
  const mean_velocity = velocities.reduce((acc, v) => acc + v, 0) / n_reps;
  const consistency_cv = rom_mean > 0 ? rom_sd / rom_mean : 0;

  return {
    n_reps,
    rom_min: Number(rom_min.toFixed(2)),
    rom_max: Number(rom_max.toFixed(2)),
    rom_mean: Number(rom_mean.toFixed(2)),
    rom_sd: Number(rom_sd.toFixed(2)),
    mean_velocity: Number(mean_velocity.toFixed(2)),
    mean_rep_duration_s: Number(mean_rep_duration_s.toFixed(3)),
    consistency_cv: Number(consistency_cv.toFixed(4))
  };
}

/**
 * Computes effective safe range [safe_min, safe_max] and adaptive phase thresholds
 * [phase_low_threshold, phase_high_threshold] from an approved baseline:
 *   raw_min = rom_min - k * rom_sd
 *   raw_max = rom_max + k * rom_sd
 * Both are CLAMPED inside the exercise's clinical safety envelope [clinical_min, clinical_max].
 * Adaptation can NEVER widen the clinical safety envelope.
 *
 * Adaptive phase thresholds are derived as a 15% inset inside [safe_min, safe_max]:
 *   span = safe_max - safe_min
 *   phase_low_threshold  = safe_min + 0.15 * span
 *   phase_high_threshold = safe_max - 0.15 * span
 * so a limited-ROM patient can complete reps within their adapted range.
 */
function computeEffectiveSafeRange(safetyEnvelope, baseline, k = 2) {
  const clinicalMin = Number(safetyEnvelope?.safe_min);
  const clinicalMax = Number(safetyEnvelope?.safe_max);

  if (!Number.isFinite(clinicalMin) || !Number.isFinite(clinicalMax)) {
    throw new Error('Exercise safety envelope safe_min and safe_max must be finite numbers');
  }

  if (!baseline || !Number.isFinite(baseline.rom_min) || !Number.isFinite(baseline.rom_max) || !Number.isFinite(baseline.rom_sd)) {
    return {
      safe_min: clinicalMin,
      safe_max: clinicalMax,
      phase_low_threshold: Number(safetyEnvelope?.phase_low_threshold),
      phase_high_threshold: Number(safetyEnvelope?.phase_high_threshold),
      mode: 'fixed'
    };
  }

  const kVal = Number(k);
  if (!Number.isFinite(kVal) || kVal < 0) {
    throw new Error('k must be a non-negative number');
  }

  const rawMin = baseline.rom_min - kVal * baseline.rom_sd;
  const rawMax = baseline.rom_max + kVal * baseline.rom_sd;

  const clampedMin = Math.min(clinicalMax, Math.max(clinicalMin, rawMin));
  const clampedMax = Math.max(clinicalMin, Math.min(clinicalMax, rawMax));

  if (clampedMin >= clampedMax) {
    return {
      safe_min: clinicalMin,
      safe_max: clinicalMax,
      phase_low_threshold: Number(safetyEnvelope?.phase_low_threshold),
      phase_high_threshold: Number(safetyEnvelope?.phase_high_threshold),
      mode: 'adaptive_clamped_fallback'
    };
  }

  const span = clampedMax - clampedMin;
  const phaseLow = Number((clampedMin + 0.15 * span).toFixed(2));
  const phaseHigh = Number((clampedMax - 0.15 * span).toFixed(2));

  return {
    safe_min: Number(clampedMin.toFixed(2)),
    safe_max: Number(clampedMax.toFixed(2)),
    phase_low_threshold: phaseLow,
    phase_high_threshold: phaseHigh,
    mode: 'adaptive'
  };
}

module.exports = {
  computeBaselineMetrics,
  computeEffectiveSafeRange
};

