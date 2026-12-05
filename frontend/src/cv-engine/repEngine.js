export const HYS_BUFFER = 5;
export const MIN_REP_DURATION_MS = 350;
export const CALIBRATION_TARGET_REPS = 5;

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
  const landmarkSummary = [];
  const calibrationReps = [];

  function processFrame(jointAngle, nowMs) {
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

      if (repState === 'START') {
        if (jointAngle > trackingConfig.phase_high_threshold) {
          repState = 'EXTENDED';
          currentRepSafe = true;
          currentRepAngles = { min: jointAngle, max: jointAngle };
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
              duration_s: Number((durationMs / 1000).toFixed(3))
            };

            landmarkSummary.push({
              rep_number: completedRepData.rep_number,
              peak_flex_angle: completedRepData.peak_flex_angle,
              peak_extend_angle: completedRepData.peak_extend_angle,
              was_safe: completedRepData.was_safe
            });
            calibrationReps.push(completedRepData);

            currentRepSafe = true;
            currentRepAngles = { min: jointAngle, max: jointAngle };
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
    getSummary: () => ({
      reps,
      safeRepsCount,
      formScore: reps > 0 ? Math.round((safeRepsCount / reps) * 100) : 0,
      landmarkSummary: [...landmarkSummary],
      calibrationReps: [...calibrationReps],
      effectiveRange
    })
  };
}
