/**
 * Pure per-rep temporal & kinematic feature extractor (no React / DOM dependencies).
 * Handles missing frames gracefully and resamples angle trajectories to 50 points.
 */

export const TRAJECTORY_POINTS = 50;

/**
 * Resamples an array of valid { timestamp_ms, angle } points to `nPoints` evenly spaced
 * samples using linear interpolation over normalized time [0, 1].
 */
export function resampleTrajectory(validFrames, nPoints = TRAJECTORY_POINTS) {
  if (!Array.isArray(validFrames) || validFrames.length === 0) {
    return Array(nPoints).fill(0);
  }
  if (validFrames.length === 1) {
    const v = Number(validFrames[0].angle.toFixed(2));
    return Array(nPoints).fill(v);
  }

  const t0 = validFrames[0].timestamp_ms;
  const tEnd = validFrames[validFrames.length - 1].timestamp_ms;
  const totalDt = tEnd - t0;

  if (totalDt <= 0) {
    const v = Number(validFrames[0].angle.toFixed(2));
    return Array(nPoints).fill(v);
  }

  const out = [];
  let cursor = 0;

  for (let i = 0; i < nPoints; i++) {
    const targetT = t0 + (i / (nPoints - 1)) * totalDt;
    while (cursor < validFrames.length - 2 && validFrames[cursor + 1].timestamp_ms < targetT) {
      cursor += 1;
    }
    const p0 = validFrames[cursor];
    const p1 = validFrames[cursor + 1];
    const segDt = p1.timestamp_ms - p0.timestamp_ms;
    const alpha = segDt > 0 ? Math.max(0, Math.min(1, (targetT - p0.timestamp_ms) / segDt)) : 0;
    const interp = p0.angle + alpha * (p1.angle - p0.angle);
    out.push(Number(interp.toFixed(2)));
  }
  return out;
}

/**
 * Computes per-rep temporal features from raw rep samples (which may contain missing/null angles)
 * and optional state-machine phase timestamps { start_ms, flex_enter_ms, end_ms }.
 */
export function computeRepTemporalFeatures(frames = [], phaseTimestamps = null) {
  const valid = (frames || [])
    .filter(
      f =>
        f &&
        f.angle !== null &&
        f.angle !== undefined &&
        Number.isFinite(Number(f.angle)) &&
        Number.isFinite(Number(f.timestamp_ms))
    )
    .map(f => ({
      timestamp_ms: Number(f.timestamp_ms),
      angle: Number(f.angle)
    }))
    .sort((a, b) => a.timestamp_ms - b.timestamp_ms);

  if (valid.length < 2) {
    const singleAngle = valid.length === 1 ? Number(valid[0].angle.toFixed(2)) : 0;
    return {
      rom: 0,
      rep_duration_s: 0,
      phase_durations: { flex_phase_s: 0, extend_phase_s: 0 },
      mean_velocity: 0,
      peak_velocity: 0,
      smoothness_normalized_jerk: 0,
      trajectory_50: Array(TRAJECTORY_POINTS).fill(singleAngle),
      valid_frame_count: valid.length
    };
  }

  const angles = valid.map(f => f.angle);
  const minAngle = Math.min(...angles);
  const maxAngle = Math.max(...angles);
  const rom = Number((maxAngle - minAngle).toFixed(2));

  const tStart = phaseTimestamps?.start_ms ?? valid[0].timestamp_ms;
  const tEnd = phaseTimestamps?.end_ms ?? valid[valid.length - 1].timestamp_ms;
  const rep_duration_s = Number(Math.max(0, (tEnd - tStart) / 1000).toFixed(3));

  let flex_phase_s = 0;
  let extend_phase_s = 0;
  if (
    phaseTimestamps &&
    Number.isFinite(phaseTimestamps.start_ms) &&
    Number.isFinite(phaseTimestamps.flex_enter_ms) &&
    Number.isFinite(phaseTimestamps.end_ms)
  ) {
    flex_phase_s = Number(Math.max(0, (phaseTimestamps.flex_enter_ms - phaseTimestamps.start_ms) / 1000).toFixed(3));
    extend_phase_s = Number(Math.max(0, (phaseTimestamps.end_ms - phaseTimestamps.flex_enter_ms) / 1000).toFixed(3));
  }

  // First-order finite differences for velocity (deg/s)
  const velocities = [];
  const velTimes = [];
  for (let i = 1; i < valid.length; i++) {
    const dt = (valid[i].timestamp_ms - valid[i - 1].timestamp_ms) / 1000;
    if (dt > 0) {
      const v = (valid[i].angle - valid[i - 1].angle) / dt;
      velocities.push(v);
      velTimes.push((valid[i].timestamp_ms + valid[i - 1].timestamp_ms) / 2000);
    }
  }

  const absVelocities = velocities.map(v => Math.abs(v));
  const mean_velocity =
    absVelocities.length > 0
      ? Number((absVelocities.reduce((a, b) => a + b, 0) / absVelocities.length).toFixed(2))
      : 0;
  const peak_velocity =
    absVelocities.length > 0 ? Number(Math.max(...absVelocities).toFixed(2)) : 0;

  // Dimensionless normalized jerk: sqrt(0.5 * sum(jerk^2 * dt) * T^5 / ROM^2)
  let smoothness_normalized_jerk = 0;
  if (velocities.length >= 3 && rom > 0 && rep_duration_s > 0) {
    const accels = [];
    const accTimes = [];
    for (let i = 1; i < velocities.length; i++) {
      const dt = velTimes[i] - velTimes[i - 1];
      if (dt > 0) {
        accels.push((velocities[i] - velocities[i - 1]) / dt);
        accTimes.push((velTimes[i] + velTimes[i - 1]) / 2);
      }
    }

    let jerkSqIntegral = 0;
    for (let i = 1; i < accels.length; i++) {
      const dt = accTimes[i] - accTimes[i - 1];
      if (dt > 0) {
        const jerk = (accels[i] - accels[i - 1]) / dt;
        jerkSqIntegral += jerk * jerk * dt;
      }
    }

    const normFactor = Math.pow(rep_duration_s, 5) / (rom * rom);
    const nj = Math.sqrt(0.5 * jerkSqIntegral * normFactor);
    smoothness_normalized_jerk = Number.isFinite(nj) ? Number(nj.toFixed(2)) : 0;
  }

  const trajectory_50 = resampleTrajectory(valid, TRAJECTORY_POINTS);

  return {
    rom,
    rep_duration_s,
    phase_durations: { flex_phase_s, extend_phase_s },
    mean_velocity,
    peak_velocity,
    smoothness_normalized_jerk,
    trajectory_50,
    valid_frame_count: valid.length
  };
}
