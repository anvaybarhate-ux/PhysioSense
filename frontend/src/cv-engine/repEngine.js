export const HYS_BUFFER = 5;
export const MIN_REP_DURATION_MS = 350;
export const CALIBRATION_TARGET_REPS = 5;
export const CALIBRATION_MIN_EXCURSION_DEG = 15;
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

/**
 * Computes effective safe range [safe_min, safe_max] and adaptive phase thresholds
 * [phase_low_threshold, phase_high_threshold] from an approved baseline:
 *   raw_min = rom_min - k * rom_sd
 *   raw_max = rom_max + k * rom_sd
 * Both are CLAMPED inside the exercise's clinical safety envelope [clinical_min, clinical_max].
 */
export function computeEffectiveSafeRange(safetyEnvelope, baseline, k = 2) {
  const clinicalMin = Number(safetyEnvelope?.safe_min);
  const clinicalMax = Number(safetyEnvelope?.safe_max);

  if (
    !baseline ||
    !Number.isFinite(baseline.rom_min) ||
    !Number.isFinite(baseline.rom_max) ||
    !Number.isFinite(baseline.rom_sd)
  ) {
    return {
      safe_min: clinicalMin,
      safe_max: clinicalMax,
      phase_low_threshold: Number(safetyEnvelope?.phase_low_threshold),
      phase_high_threshold: Number(safetyEnvelope?.phase_high_threshold),
      mode: 'fixed'
    };
  }

  const rawMin = baseline.rom_min - k * baseline.rom_sd;
  const rawMax = baseline.rom_max + k * baseline.rom_sd;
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
  return {
    safe_min: Number(clampedMin.toFixed(2)),
    safe_max: Number(clampedMax.toFixed(2)),
    phase_low_threshold: Number((clampedMin + 0.15 * span).toFixed(2)),
    phase_high_threshold: Number((clampedMax - 0.15 * span).toFixed(2)),
    mode: 'adaptive'
  };
}

function scoreRange(minMeasured, maxMeasured, targetMin, targetMax, warnMargin = 10) {
  const hasMin = targetMin !== null && targetMin !== undefined && Number.isFinite(Number(targetMin));
  const hasMax = targetMax !== null && targetMax !== undefined && Number.isFinite(Number(targetMax));

  const passMin = !hasMin || minMeasured >= Number(targetMin);
  const passMax = !hasMax || maxMeasured <= Number(targetMax);
  if (passMin && passMax) return 'pass';

  const warnMin = !hasMin || minMeasured >= Number(targetMin) - warnMargin;
  const warnMax = !hasMax || maxMeasured <= Number(targetMax) + warnMargin;
  if (warnMin && warnMax) return 'warn';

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
 * rom, speed, alignment (optional secondary_check evaluated at target rep phase),
 * and consistency (>= 3 reps required).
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
    : {
        safe_min: trackingConfig.safe_min,
        safe_max: trackingConfig.safe_max,
        phase_low_threshold: trackingConfig.phase_low_threshold,
        phase_high_threshold: trackingConfig.phase_high_threshold,
        mode: 'fixed'
      };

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

  const secCheck =
    trackingConfig.secondary_check &&
    Array.isArray(trackingConfig.secondary_check.landmark_triplet) &&
    trackingConfig.secondary_check.landmark_triplet.length === 3
      ? trackingConfig.secondary_check
      : null;

  const secTargetMin = secCheck && secCheck.safe_min != null ? Number(secCheck.safe_min) : null;
  const secTargetMax = secCheck && secCheck.safe_max != null ? Number(secCheck.safe_max) : null;

  const per_rep = repsData.map((rep, idx) => {
    const romStatus = scoreRange(
      rep.peak_flex_angle,
      rep.peak_extend_angle,
      effectiveRange.safe_min,
      effectiveRange.safe_max
    );
    const speedStatus = scoreScalarRange(rep.duration_s, speedMin, speedMax);

    let alignment;
    const secVal = rep.secondary_angle_at_target;
    if (!secCheck || secVal === null || secVal === undefined || !Number.isFinite(Number(secVal))) {
      alignment = {
        status: 'not assessed',
        measured: null,
        target: secCheck ? { min: secTargetMin, max: secTargetMax } : null,
        label: secCheck?.label || null
      };
    } else {
      const val = Number(secVal);
      alignment = {
        status: scoreRange(val, val, secTargetMin, secTargetMax),
        measured: val,
        target: { min: secTargetMin, max: secTargetMax },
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
  const romMeasured =
    repsData.length > 0
      ? {
          min: Math.min(...repsData.map(r => r.peak_flex_angle)),
          max: Math.max(...repsData.map(r => r.peak_extend_angle))
        }
      : null;

  // Session-level Speed
  const meanDuration =
    repsData.length > 0
      ? Number((repsData.reduce((s, r) => s + r.duration_s, 0) / repsData.length).toFixed(2))
      : null;
  const speedStatus = repsData.length > 0 ? aggregateStatuses(per_rep.map(r => r.speed.status)) : 'not assessed';

  // Session-level Alignment
  const assessedAlignments = per_rep.filter(r => r.alignment.status !== 'not assessed');
  const alignmentCriterion =
    !secCheck || assessedAlignments.length === 0
      ? { status: 'not assessed', measured: null, target: null, label: secCheck?.label || null }
      : {
          status: aggregateStatuses(assessedAlignments.map(r => r.alignment.status)),
          measured: {
            min: Math.min(...assessedAlignments.map(r => r.alignment.measured)),
            max: Math.max(...assessedAlignments.map(r => r.alignment.measured))
          },
          target: { min: secTargetMin, max: secTargetMax },
          label: secCheck.label || 'alignment'
        };

  // Session-level Consistency: requires >= 3 reps
  let consistencyCriterion;
  if (repsData.length < 3) {
    consistencyCriterion = {
      status: 'not assessed',
      measured: null,
      target: { min: 0, max: consistencyMaxSd }
    };
  } else {
    const peaks = repsData.map(r => r.peak_flex_angle);
    const meanPeak = peaks.reduce((a, b) => a + b, 0) / peaks.length;
    const sd = Number(
      Math.sqrt(peaks.reduce((a, b) => a + (b - meanPeak) ** 2, 0) / peaks.length).toFixed(2)
    );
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
  const breakdown_score =
    assessedCriteria.length > 0
      ? Math.round(assessedCriteria.reduce((acc, c) => acc + statusPoints[c.status], 0) / assessedCriteria.length)
      : 0;

  return {
    mode_used,
    breakdown_score,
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
    const { min, max } = alignment.target || {};
    if (min != null && max != null) {
      messages.push(`Alignment${label}: Stay within ${min}° to ${max}°.`);
    } else if (min != null) {
      messages.push(`Alignment${label}: Keep angle at or above ${min}°.`);
    } else if (max != null) {
      messages.push(`Alignment${label}: Keep angle at or below ${max}°.`);
    }
  }
  if (consistency?.status === 'fail') {
    messages.push(`Consistency: Keep your peak angle steady across reps (spread ≤ ${consistency.target.max}°).`);
  }

  return messages;
}

/**
 * Calibration rep detector using peak-and-valley detection on the angle curve
 * (with minimum excursion prominence and minimum rep duration), completely
 * independent of fixed phase thresholds.
 */
export function createCalibrationTracker({
  targetReps = CALIBRATION_TARGET_REPS,
  minRepDurationMs = MIN_REP_DURATION_MS,
  minExcursionDeg = CALIBRATION_MIN_EXCURSION_DEG
} = {}) {
  let direction = 'UNKNOWN';
  let runMin = Infinity;
  let runMax = -Infinity;
  let startPeak = 0;
  let valleyAngle = Infinity;
  let peakAngle = -Infinity;
  let cycleStartTimeMs = 0;
  let reps = 0;
  const calibrationReps = [];

  function processFrame(jointAngle, nowMs) {
    if (jointAngle === null || jointAngle === undefined || !Number.isFinite(jointAngle)) {
      return {
        jointSafe: true,
        reps,
        safeRepsCount: reps,
        setComplete: reps >= targetReps,
        justCompletedRep: false
      };
    }

    let justCompletedRep = false;
    let completedRepData = null;

    if (reps < targetReps) {
      if (direction === 'UNKNOWN') {
        if (jointAngle < runMin) runMin = jointAngle;
        if (jointAngle > runMax) runMax = jointAngle;

        if (runMax - jointAngle >= minExcursionDeg) {
          startPeak = runMax;
          valleyAngle = jointAngle;
          cycleStartTimeMs = nowMs;
          direction = 'DECREASING';
        } else if (jointAngle - runMin >= minExcursionDeg) {
          startPeak = jointAngle;
          valleyAngle = runMin;
          cycleStartTimeMs = nowMs;
          direction = 'INCREASING';
          peakAngle = jointAngle;
        }
      } else if (direction === 'DECREASING') {
        if (jointAngle < valleyAngle) {
          valleyAngle = jointAngle;
        }
        if (jointAngle >= valleyAngle + minExcursionDeg) {
          direction = 'INCREASING';
          peakAngle = jointAngle;
        }
      } else if (direction === 'INCREASING') {
        if (jointAngle > peakAngle) {
          peakAngle = jointAngle;
        }
        const returnedToStartPeak =
          jointAngle >= startPeak - 5 && peakAngle - valleyAngle >= minExcursionDeg;
        const reversedDownward =
          jointAngle <= peakAngle - minExcursionDeg && peakAngle - valleyAngle >= minExcursionDeg;

        if (returnedToStartPeak || reversedDownward) {
          const durationMs = nowMs - cycleStartTimeMs;
          if (durationMs >= minRepDurationMs) {
            reps += 1;
            justCompletedRep = true;
            completedRepData = {
              rep_number: reps,
              peak_flex_angle: Math.round(valleyAngle),
              peak_extend_angle: Math.round(Math.max(startPeak, peakAngle)),
              was_safe: true,
              duration_s: Number((durationMs / 1000).toFixed(3))
            };
            calibrationReps.push(completedRepData);
          }

          startPeak = peakAngle;
          valleyAngle = jointAngle;
          cycleStartTimeMs = nowMs;
          direction = 'DECREASING';
        }
      }
    }

    return {
      jointSafe: true,
      reps,
      safeRepsCount: reps,
      setComplete: reps >= targetReps,
      justCompletedRep,
      completedRepData
    };
  }

  return {
    processFrame,
    getSummary: () => ({
      reps,
      safeRepsCount: reps,
      formScore: 100,
      calibrationReps: [...calibrationReps],
      landmarkSummary: calibrationReps.map(r => ({
        rep_number: r.rep_number,
        peak_flex_angle: r.peak_flex_angle,
        peak_extend_angle: r.peak_extend_angle,
        was_safe: true
      }))
    })
  };
}

/**
 * Pure rep-counting and safety-evaluation state machine.
 * In `fixed` mode (default), behaviour is identical to the Phase 3c/3d CameraView loop.
 * In `adaptive` mode, uses baseline-derived effective range and phase thresholds.
 * In `isCalibration` mode, delegates to peak/valley detection (`createCalibrationTracker`).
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
  if (isCalibration) {
    return createCalibrationTracker({ targetReps, minRepDurationMs });
  }

  const useAdaptive = thresholdMode === 'adaptive' && baseline?.status === 'approved';
  const effectiveRange = useAdaptive
    ? computeEffectiveSafeRange(trackingConfig, baseline, k)
    : {
        safe_min: trackingConfig.safe_min,
        safe_max: trackingConfig.safe_max,
        phase_low_threshold: trackingConfig.phase_low_threshold,
        phase_high_threshold: trackingConfig.phase_high_threshold,
        mode: 'fixed'
      };

  const minInner = effectiveRange.safe_min + HYS_BUFFER;
  const maxInner = effectiveRange.safe_max - HYS_BUFFER;
  const minOuter = effectiveRange.safe_min - HYS_BUFFER;
  const maxOuter = effectiveRange.safe_max + HYS_BUFFER;

  const phaseLow = effectiveRange.phase_low_threshold;
  const phaseHigh = effectiveRange.phase_high_threshold;
  const evaluateAt = trackingConfig.secondary_check?.evaluate_at || 'peak_flexion';

  let jointSafe = true;
  let repState = 'START';
  let reps = 0;
  let repStartTimeMs = 0;
  let safeRepsCount = 0;
  let currentRepSafe = true;
  let currentRepAngles = { min: 180, max: 0 };
  let secondaryAtTarget = null;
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

    jointSafe = getSafeState(jointAngle, jointSafe, minInner, maxInner, minOuter, maxOuter);

    let justCompletedRep = false;
    let completedRepData = null;

    if (reps < targetReps) {
      if (!jointSafe) {
        currentRepSafe = false;
      }

      const hasSec = secondaryAngle !== null && secondaryAngle !== undefined && Number.isFinite(secondaryAngle);
      if (jointAngle < currentRepAngles.min) {
        currentRepAngles.min = jointAngle;
        if (hasSec && (evaluateAt === 'peak_flexion' || evaluateAt === 'bottom')) {
          secondaryAtTarget = secondaryAngle;
        }
      }
      if (jointAngle > currentRepAngles.max) {
        currentRepAngles.max = jointAngle;
        if (hasSec && evaluateAt === 'peak_extension') {
          secondaryAtTarget = secondaryAngle;
        }
      }

      if (repState === 'START') {
        if (jointAngle > phaseHigh) {
          repState = 'EXTENDED';
          currentRepSafe = true;
          currentRepAngles = { min: jointAngle, max: jointAngle };
          secondaryAtTarget = null;
        }
      } else if (repState === 'EXTENDED') {
        if (jointAngle < phaseLow) {
          repState = 'FLEXED';
          repStartTimeMs = nowMs;
        }
      } else if (repState === 'FLEXED') {
        if (jointAngle > phaseHigh) {
          const durationMs = nowMs - repStartTimeMs;
          if (durationMs >= minRepDurationMs) {
            repState = 'EXTENDED';
            reps += 1;
            justCompletedRep = true;

            if (currentRepSafe) {
              safeRepsCount += 1;
            }

            completedRepData = {
              rep_number: reps,
              peak_flex_angle: Math.round(currentRepAngles.min),
              peak_extend_angle: Math.round(currentRepAngles.max),
              was_safe: currentRepSafe,
              duration_s: Number((durationMs / 1000).toFixed(3)),
              secondary_angle_at_target: secondaryAtTarget !== null ? Math.round(secondaryAtTarget) : null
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
            secondaryAtTarget = null;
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
        breakdownScore: assessmentBreakdown.breakdown_score,
        assessmentBreakdown,
        landmarkSummary: [...landmarkSummary],
        calibrationReps: [...repRecords],
        effectiveRange
      };
    }
  };
}
