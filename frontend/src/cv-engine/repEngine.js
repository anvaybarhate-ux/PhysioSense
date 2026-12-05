export const HYS_BUFFER = 5;
export const MIN_REP_DURATION_MS = 350;
export const CALIBRATION_TARGET_REPS = 5;
export const DEFAULT_SPEED_MIN_S = 0.8;
export const DEFAULT_SPEED_MAX_S = 5.0;
export const DEFAULT_CONSISTENCY_MAX_SD = 15;

export function calculateAngle(a, b, c) {
  const radians = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
  let angle = Math.abs((radians * 180.0) / Math.PI);
  if (angle > 180.0) angle = 360.0 - angle;
  return angle;
}

export function getSafeState(angle, currentState, minIn, maxIn, minOut, maxOut) {
  if (currentState) {
    if (angle < minOut || angle > maxOut) return false;
    return true;
  } else {
    if (angle >= minIn && angle <= maxIn) return true;
    return false;
  }
}

export function computeEffectiveSafeRange(safetyEnvelope, baseline, k = 2) {
  const clinicalMin = Number(safetyEnvelope?.safe_min);
  const clinicalMax = Number(safetyEnvelope?.safe_max);

  if (!baseline || !Number.isFinite(baseline.rom_mean) || !Number.isFinite(baseline.rom_sd)) {
    return { safe_min: clinicalMin, safe_max: clinicalMax, mode: 'fixed' };
  }

  const rawMin = baseline.rom_mean - k * baseline.rom_sd;
  const rawMax = baseline.rom_mean + k * baseline.rom_sd;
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

function scoreRange(minMeasured, maxMeasured, targetMin, targetMax, warnMargin = 10) {
  if (minMeasured >= targetMin && maxMeasured <= targetMax) return 'pass';
  if (minMeasured >= targetMin - warnMargin && maxMeasured <= targetMax + warnMargin) return 'warn';
  return 'fail';
}

function scoreScalarRange(value, targetMin, targetMax, warnFactor = 0.25) {
  if (value >= targetMin && value <= targetMax) return 'pass';
  const minWarn = targetMin * (1 - warnFactor);
  const maxWarn = targetMax * (1 + warnFactor);
  if (value >= minWarn && value <= maxWarn) return 'warn';
  return 'fail';
}

function aggregateStatuses(statuses) {
  if (statuses.length === 0) return 'not assessed';
  const failCount = statuses.filter(s => s === 'fail').length;
  const warnCount = statuses.filter(s => s === 'warn').length;
  if (failCount === 0 && warnCount === 0) return 'pass';
  if (failCount / statuses.length > 0.2) return 'fail';
  return 'warn';
}

/**
 * Evaluates session-level and per-rep explainable breakdown across:
 * rom, speed, alignment (optional secondary_check), and consistency.
 */
export function evaluateSessionBreakdown({
  trackingConfig,
  repsData = [],
  thresholdMode = 'fixed',
  baseline = null,
  k = 2
}) {
  const useAdaptive = thresholdMode === 'adaptive' && baseline?.status === 'approved';
  const effectiveRange = useAdaptive
    ? computeEffectiveSafeRange(trackingConfig, baseline, k)
    : { safe_min: trackingConfig.safe_min, safe_max: trackingConfig.safe_max, mode: 'fixed' };

  const mode_used = effectiveRange.mode === 'adaptive' ? 'adaptive' : 'fixed';
  const speedMin = Number.isFinite(Number(trackingConfig.speed_min_s))
    ? Number(trackingConfig.speed_min_s)
    : DEFAULT_SPEED_MIN_S;
  const speedMax = Number.isFinite(Number(trackingConfig.speed_max_s))
    ? Number(trackingConfig.speed_max_s)
    : DEFAULT_SPEED_MAX_S;
  const consistencyMaxSd = Number.isFinite(Number(trackingConfig.consistency_max_sd))
    ? Number(trackingConfig.consistency_max_sd)
    : DEFAULT_CONSISTENCY_MAX_SD;

  const secCheck = trackingConfig.secondary_check &&
    Array.isArray(trackingConfig.secondary_check.landmark_triplet) &&
    trackingConfig.secondary_check.landmark_triplet.length === 3
    ? trackingConfig.secondary_check
    : null;

  const per_rep = repsData.map((rep, idx) => {
    const romStatus = scoreRange(
      rep.peak_flex_angle,
      rep.peak_extend_angle,
      effectiveRange.safe_min,
      effectiveRange.safe_max
    );
    const speedStatus = scoreScalarRange(rep.duration_s, speedMin, speedMax);

    let alignment;
    if (!secCheck || rep.secondary_min_angle == null || rep.secondary_max_angle == null) {
      alignment = {
        status: 'not assessed',
        measured: null,
        target: secCheck ? { min: secCheck.safe_min, max: secCheck.safe_max } : null,
        label: secCheck?.label || null
      };
    } else {
      alignment = {
        status: scoreRange(rep.secondary_min_angle, rep.secondary_max_angle, secCheck.safe_min, secCheck.safe_max),
        measured: { min: rep.secondary_min_angle, max: rep.secondary_max_angle },
        target: { min: secCheck.safe_min, max: secCheck.safe_max },
        label: secCheck.label || 'alignment'
      };
    }

    return {
      rep_number: rep.rep_number ?? idx + 1,
      rom: {
        status: romStatus,
        measured: { min: rep.peak_flex_angle, max: rep.peak_extend_angle },
        target: { min: effectiveRange.safe_min, max: effectiveRange.safe_max }
      },
      speed: {
        status: speedStatus,
        measured: rep.duration_s,
        target: { min: speedMin, max: speedMax }
      },
      alignment
    };
  });

  // Session-level ROM
  const romStatus = aggregateStatuses(per_rep.map(r => r.rom.status));
  const romMeasured = repsData.length > 0
    ? {
        min: Math.min(...repsData.map(r => r.peak_flex_angle)),
        max: Math.max(...repsData.map(r => r.peak_extend_angle))
      }
    : null;

  // Session-level Speed
  const meanDuration = repsData.length > 0
    ? Number((repsData.reduce((s, r) => s + r.duration_s, 0) / repsData.length).toFixed(2))
    : null;
  const speedStatus = repsData.length > 0
    ? aggregateStatuses(per_rep.map(r => r.speed.status))
    : 'not assessed';

  // Session-level Alignment
  const assessedAlignments = per_rep.filter(r => r.alignment.status !== 'not assessed');
  const alignmentCriterion = !secCheck || assessedAlignments.length === 0
    ? { status: 'not assessed', measured: null, target: null, label: secCheck?.label || null }
    : {
        status: aggregateStatuses(assessedAlignments.map(r => r.alignment.status)),
        measured: {
          min: Math.min(...assessedAlignments.map(r => r.alignment.measured.min)),
          max: Math.max(...assessedAlignments.map(r => r.alignment.measured.max))
        },
        target: { min: secCheck.safe_min, max: secCheck.safe_max },
        label: secCheck.label || 'alignment'
      };

  // Session-level Consistency (SD of peak_flex_angle across reps)
  let consistencyCriterion;
  if (repsData.length < 2) {
    consistencyCriterion = {
      status: repsData.length === 1 ? 'pass' : 'not assessed',
      measured: repsData.length === 1 ? 0 : null,
      target: { min: 0, max: consistencyMaxSd }
    };
  } else {
    const peaks = repsData.map(r => r.peak_flex_angle);
    const meanPeak = peaks.reduce((a, b) => a + b, 0) / peaks.length;
    const sd = Number(Math.sqrt(peaks.reduce((a, b) => a + (b - meanPeak) ** 2, 0) / peaks.length).toFixed(2));
    const status = sd <= consistencyMaxSd ? 'pass' : sd <= consistencyMaxSd + 10 ? 'warn' : 'fail';
    consistencyCriterion = {
      status,
      measured: sd,
      target: { min: 0, max: consistencyMaxSd }
    };
  }

  const criteria = {
    rom: {
      status: romStatus,
      measured: romMeasured,
      target: { min: effectiveRange.safe_min, max: effectiveRange.safe_max }
    },
    speed: {
      status: speedStatus,
      measured: meanDuration,
      target: { min: speedMin, max: speedMax }
    },
    alignment: alignmentCriterion,
    consistency: consistencyCriterion
  };

  const statusPoints = { pass: 100, warn: 60, fail: 0 };
  const assessedCriteria = Object.values(criteria).filter(c => c.status !== 'not assessed');
  const form_score = assessedCriteria.length > 0
    ? Math.round(assessedCriteria.reduce((acc, c) => acc + statusPoints[c.status], 0) / assessedCriteria.length)
    : 0;

  return {
    mode_used,
    form_score,
    criteria,
    per_rep
  };
}

/**
 * Returns one short plain-language line per failed criterion for patient feedback.
 */
export function getFailedCriterionMessages(breakdown) {
  if (!breakdown?.criteria) return [];
  const { rom, speed, alignment, consistency } = breakdown.criteria;
  const messages = [];

  if (rom?.status === 'fail') {
    messages.push(`ROM: Keep your movement between ${rom.target.min}° and ${rom.target.max}°.`);
  }
  if (speed?.status === 'fail') {
    messages.push(`Speed: Aim for ${speed.target.min}s to ${speed.target.max}s per rep.`);
  }
  if (alignment?.status === 'fail') {
    const label = alignment.label ? ` (${alignment.label})` : '';
    messages.push(`Alignment${label}: Stay within ${alignment.target.min}° to ${alignment.target.max}°.`);
  }
  if (consistency?.status === 'fail') {
    messages.push(`Consistency: Keep your peak angle steady across reps (spread ≤ ${consistency.target.max}°).`);
  }

  return messages;
}

/**
 * Pure rep-counting and safety-evaluation state machine.
 * In `fixed` mode (default), behaviour is identical to the Phase 3c/3d CameraView loop.
 */
export function createRepTracker({
  trackingConfig,
  thresholdMode = 'fixed',
  baseline = null,
  k = 2,
  targetReps = 10,
  minRepDurationMs = MIN_REP_DURATION_MS,
  isCalibration = false
}) {
  const useAdaptive = !isCalibration && thresholdMode === 'adaptive' && baseline?.status === 'approved';
  const effectiveRange = useAdaptive
    ? computeEffectiveSafeRange(trackingConfig, baseline, k)
    : { safe_min: trackingConfig.safe_min, safe_max: trackingConfig.safe_max, mode: 'fixed' };

  const minInner = effectiveRange.safe_min + HYS_BUFFER;
  const maxInner = effectiveRange.safe_max - HYS_BUFFER;
  const minOuter = effectiveRange.safe_min - HYS_BUFFER;
  const maxOuter = effectiveRange.safe_max + HYS_BUFFER;

  let jointSafe = true;
  let repState = 'START';
  let reps = 0;
  let repStartTimeMs = 0;
  let safeRepsCount = 0;
  let currentRepSafe = true;
  let currentRepAngles = { min: 180, max: 0 };
  let currentRepSecondary = { min: 180, max: 0, count: 0 };
  const landmarkSummary = [];
  const repRecords = [];

  function processFrame(jointAngle, nowMs, secondaryAngle = null) {
    if (jointAngle === null || jointAngle === undefined || !Number.isFinite(jointAngle)) {
      return {
        jointSafe,
        reps,
        safeRepsCount,
        setComplete: reps >= targetReps,
        repState,
        justCompletedRep: false,
        effectiveRange
      };
    }

    if (!isCalibration) {
      jointSafe = getSafeState(jointAngle, jointSafe, minInner, maxInner, minOuter, maxOuter);
    } else {
      jointSafe = true; // No scoring during calibration
    }

    let justCompletedRep = false;
    let completedRepData = null;

    if (reps < targetReps) {
      if (!isCalibration && !jointSafe) {
        currentRepSafe = false;
      }

      if (jointAngle > currentRepAngles.max) currentRepAngles.max = jointAngle;
      if (jointAngle < currentRepAngles.min) currentRepAngles.min = jointAngle;

      if (secondaryAngle !== null && secondaryAngle !== undefined && Number.isFinite(secondaryAngle)) {
        if (secondaryAngle > currentRepSecondary.max) currentRepSecondary.max = secondaryAngle;
        if (secondaryAngle < currentRepSecondary.min) currentRepSecondary.min = secondaryAngle;
        currentRepSecondary.count += 1;
      }

      if (repState === 'START') {
        if (jointAngle > trackingConfig.phase_high_threshold) {
          repState = 'EXTENDED';
          currentRepSafe = true;
          currentRepAngles = { min: jointAngle, max: jointAngle };
          currentRepSecondary = { min: 180, max: 0, count: 0 };
        }
      } else if (repState === 'EXTENDED') {
        if (jointAngle < trackingConfig.phase_low_threshold) {
          repState = 'FLEXED';
          repStartTimeMs = nowMs;
        }
      } else if (repState === 'FLEXED') {
        if (jointAngle > trackingConfig.phase_high_threshold) {
          const durationMs = nowMs - repStartTimeMs;
          if (durationMs >= minRepDurationMs) {
            repState = 'EXTENDED';
            reps += 1;
            justCompletedRep = true;

            if (!isCalibration && currentRepSafe) {
              safeRepsCount += 1;
            }

            completedRepData = {
              rep_number: reps,
              peak_flex_angle: Math.round(currentRepAngles.min),
              peak_extend_angle: Math.round(currentRepAngles.max),
              was_safe: isCalibration ? true : currentRepSafe,
              duration_s: Number((durationMs / 1000).toFixed(3)),
              secondary_min_angle: currentRepSecondary.count > 0 ? Math.round(currentRepSecondary.min) : null,
              secondary_max_angle: currentRepSecondary.count > 0 ? Math.round(currentRepSecondary.max) : null
            };

            landmarkSummary.push({
              rep_number: completedRepData.rep_number,
              peak_flex_angle: completedRepData.peak_flex_angle,
              peak_extend_angle: completedRepData.peak_extend_angle,
              was_safe: completedRepData.was_safe
            });
            repRecords.push(completedRepData);

            currentRepSafe = true;
            currentRepAngles = { min: jointAngle, max: jointAngle };
            currentRepSecondary = { min: 180, max: 0, count: 0 };
          }
        }
      }
    }

    return {
      jointSafe,
      reps,
      safeRepsCount,
      setComplete: reps >= targetReps,
      repState,
      justCompletedRep,
      completedRepData,
      effectiveRange
    };
  }

  return {
    processFrame,
    getSummary: () => {
      const assessmentBreakdown = evaluateSessionBreakdown({
        trackingConfig,
        repsData: repRecords,
        thresholdMode,
        baseline,
        k
      });
      return {
        reps,
        safeRepsCount,
        formScore: reps > 0 ? Math.round((safeRepsCount / reps) * 100) : 0,
        breakdownFormScore: assessmentBreakdown.form_score,
        assessmentBreakdown,
        landmarkSummary: [...landmarkSummary],
        calibrationReps: [...repRecords],
        effectiveRange
      };
    }
  };
}
