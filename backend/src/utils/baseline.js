/**
 * Computes baseline ROM and kinematic metrics from an array of calibration reps.
 * Each rep: { peak_flex_angle, peak_extend_angle, duration_s }.
 */
function computeBaselineMetrics(reps) {
  if (!Array.isArray(reps) || reps.length === 0) {
    throw new Error('At least one rep is required to compute baseline metrics');
  }

  const roms = [];
  const durations = [];
  const velocities = [];

  for (const rep of reps) {
    const flex = Number(rep.peak_flex_angle);
    const ext = Number(rep.peak_extend_angle);
    const dur = Number(rep.duration_s);

    if (!Number.isFinite(flex) || !Number.isFinite(ext) || !Number.isFinite(dur) || dur <= 0) {
      throw new Error('Each rep must have finite peak_flex_angle, peak_extend_angle, and positive duration_s');
    }

    const rom = Math.abs(ext - flex);
    roms.push(rom);
    durations.push(dur);
    velocities.push(rom / dur);
  }

  const n_reps = roms.length;
  const rom_min = Math.min(...roms);
  const rom_max = Math.max(...roms);
  const rom_mean = roms.reduce((acc, v) => acc + v, 0) / n_reps;
  const variance = roms.reduce((acc, v) => acc + (v - rom_mean) ** 2, 0) / n_reps;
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
 * Computes effective safe range [safe_min, safe_max] from baseline (mean +/- k*SD)
 * clamped inside the exercise's clinical safety envelope (safetyEnvelope.safe_min / safe_max).
 * Clinical envelope always wins: adaptation can never widen it.
 */
function computeEffectiveSafeRange(safetyEnvelope, baseline, k = 2) {
  const clinicalMin = Number(safetyEnvelope?.safe_min);
  const clinicalMax = Number(safetyEnvelope?.safe_max);

  if (!Number.isFinite(clinicalMin) || !Number.isFinite(clinicalMax)) {
    throw new Error('Exercise safety envelope safe_min and safe_max must be finite numbers');
  }

  if (!baseline || !Number.isFinite(baseline.rom_mean) || !Number.isFinite(baseline.rom_sd)) {
    return { safe_min: clinicalMin, safe_max: clinicalMax, mode: 'fixed' };
  }

  const kVal = Number(k);
  if (!Number.isFinite(kVal) || kVal < 0) {
    throw new Error('k must be a non-negative number');
  }

  const rawMin = baseline.rom_mean - kVal * baseline.rom_sd;
  const rawMax = baseline.rom_mean + kVal * baseline.rom_sd;

  const clampedMin = Math.min(clinicalMax, Math.max(clinicalMin, rawMin));
  const clampedMax = Math.max(clinicalMin, Math.min(clinicalMax, rawMax));

  if (clampedMin >= clampedMax) {
    return { safe_min: clinicalMin, safe_max: clinicalMax, mode: 'adaptive_clamped_fallback' };
  }

  return {
    safe_min: Number(clampedMin.toFixed(2)),
    safe_max: Number(clampedMax.toFixed(2)),
    mode: 'adaptive'
  };
}

module.exports = {
  computeBaselineMetrics,
  computeEffectiveSafeRange
};

